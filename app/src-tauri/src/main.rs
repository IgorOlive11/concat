#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod contas;
mod estado;
use concat_motor::{Agente, Evento, Pedido, Sessao, abrir, achar};
use contas::{autenticar, casa, inspecionar};
use estado::{Conta, Estado, Projeto, Thread, anotar, conversa, levar_sessao};
use serde_json::{Value, json};
use std::{collections::HashMap, path::PathBuf, sync::Mutex, time::{SystemTime, UNIX_EPOCH}};
use tauri::{AppHandle, Emitter, Manager, State};

/// `vez` separa a sessao de agora da que foi trocada: evento de sessao velha e ignorado.
struct Aberta { sessao: Sessao, vez: u64, conta: String }
struct App { raiz: PathBuf, estado: Mutex<Estado>, abertas: Mutex<HashMap<String, Aberta>>, vez: Mutex<u64> }
type R<T> = Result<T, String>;

fn agora() -> i64 { SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0) }
fn id() -> String { format!("{:x}", SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0)) }

impl App {
    fn muda<T>(&self, f: impl FnOnce(&mut Estado) -> R<T>) -> R<T> { let mut e = self.estado.lock().unwrap(); let r = f(&mut e)?; e.guardar(&self.raiz)?; Ok(r) }
    fn thread(&self, id: &str) -> R<Thread> { self.estado.lock().unwrap().threads.iter().find(|t| t.id == id).cloned().ok_or_else(|| "Essa thread nao existe mais".into()) }
}

fn conta(app: &AppHandle, thread: &str, linha: Value) { anotar(&app.state::<App>().raiz, thread, &linha); let _ = app.emit("linha", json!({ "thread": thread, "linha": linha })); }

fn aplica_perfil(c: &mut Conta, p: contas::Perfil) {
    c.conectada = p.conectada;
    if p.email.is_some() { c.email = p.email; }
    if p.organizacao.is_some() { c.organizacao = p.organizacao; }
    if p.plano.is_some() { c.plano = p.plano; }
    if p.usado.is_some() { c.usado = p.usado; }
    if p.volta.is_some() { c.volta = p.volta; }
    if !c.padrao && (c.nome == "Conta do sistema" || c.nome == "Pessoal") {
        if let Some(e) = &c.email {
            c.nome = e.clone();
        }
    }
}

fn ligar(app: &AppHandle, thread: &str) -> R<()> {
    let s = app.state::<App>(); if s.abertas.lock().unwrap().contains_key(thread) { return Ok(()); }
    let t = s.thread(thread)?;
    let (pasta, c) = {
        let e = s.estado.lock().unwrap();
        (
            e.projetos.iter().find(|p| p.id == t.projeto).map(|p| p.pasta.clone()).ok_or("Esse projeto nao existe mais")?,
            e.conta(&t, agora()).cloned().ok_or("Nenhuma conta para este agente")?,
        )
    };
    if !pasta.is_dir() { return Err("A pasta do projeto nao existe mais".into()); }
    let vez = { let mut v = s.vez.lock().unwrap(); *v += 1; *v };
    let (a, th) = (app.clone(), thread.to_string());
    let sessao = abrir(
        Pedido { agente: t.agente, pasta, conta: c.pasta.clone(), modelo: t.modelo, retomar: t.sessao, papel: (!t.papel.is_empty()).then_some(t.papel) },
        move |e| chegou(&a, &th, vez, e),
    )?;
    s.abertas.lock().unwrap().insert(thread.into(), Aberta { sessao, vez, conta: c.id.clone() });
    s.muda(|e| { if let Some(t) = e.threads.iter_mut().find(|t| t.id == thread) { t.conta = Some(c.id); } Ok(()) })?;
    let _ = app.emit("estado", ());
    Ok(())
}

fn chegou(app: &AppHandle, thread: &str, vez: u64, e: Evento) {
    let s = app.state::<App>();
    // A primeira linha pode chegar antes de a sessao entrar no mapa; so a de vez diferente e velha.
    let conta_id = { let a = s.abertas.lock().unwrap(); match a.get(thread) { Some(x) if x.vez != vez => return, Some(x) => Some(x.conta.clone()), None => None } };
    match &e {
        Evento::Pronto { sessao } => { let _ = s.muda(|x| { if let Some(t) = x.threads.iter_mut().find(|t| t.id == thread) { t.sessao = Some(sessao.clone()); } Ok(()) }); }
        Evento::Mensagem { texto, .. } => conta(app, thread, json!({ "de": "agente", "texto": texto })),
        Evento::Acao { nome, alvo, id } => conta(app, thread, json!({ "de": "acao", "nome": nome, "texto": alvo, "id": id })),
        Evento::Uso { usado, volta } => { let _ = s.muda(|x| { if let Some(c) = x.contas.iter_mut().find(|c| Some(&c.id) == conta_id.as_ref()) { c.usado = Some(*usado); if *usado < 100 { c.volta = None; } else { c.volta = *volta; } } Ok(()) }); let _ = app.emit("estado", ()); }
        Evento::Limite { volta } => { let (a, t, v) = (app.clone(), thread.to_string(), *volta); std::thread::spawn(move || trocar(&a, &t, v)); }
        Evento::Fim { erro: Some(m) } => conta(app, thread, json!({ "de": "aviso", "texto": m })),
        Evento::Caiu { motivo } => { let tinha = s.abertas.lock().unwrap().remove(thread).is_some(); if tinha && !motivo.is_empty() { conta(app, thread, json!({ "de": "aviso", "texto": motivo })); } }
        _ => {}
    }
    let _ = app.emit("evento", json!({ "thread": thread, "evento": e }));
}

/// A conta acabou: marca a volta, passa a conversa para a proxima e continua.
fn trocar(app: &AppHandle, thread: &str, volta: Option<i64>) {
    let s = app.state::<App>(); let Some(velha) = s.abertas.lock().unwrap().remove(thread) else { return }; let atual = velha.conta.clone(); drop(velha);
    let Ok(t) = s.thread(thread) else { return };
    let prox = s.muda(|e| {
        if let Some(c) = e.contas.iter_mut().find(|c| c.id == atual) { c.volta = Some(volta.unwrap_or(agora() + 3600)); c.usado = Some(100); }
        Ok(if e.trocar { e.livre(t.agente, &atual, agora()).cloned() } else { None })
    }).ok().flatten();
    let dir = |c: Option<&Conta>| c.and_then(|c| c.pasta.clone()).unwrap_or_else(|| casa(t.agente));
    let Some(p) = prox else { conta(app, thread, json!({ "de": "limite", "volta": volta })); let _ = app.emit("estado", ()); let _ = app.emit("evento", json!({ "thread": thread, "evento": { "tipo": "semConta" } })); return };
    let de = { let e = s.estado.lock().unwrap(); dir(e.contas.iter().find(|c| c.id == atual)) };
    let levou = t.sessao.as_deref().is_some_and(|x| levar_sessao(x, &de, &dir(Some(&p))));
    let _ = s.muda(|e| { if let Some(t) = e.threads.iter_mut().find(|t| t.id == thread) { t.conta = Some(p.id.clone()); if !levou { t.sessao = None; } } Ok(()) });
    conta(app, thread, json!({ "de": "troca", "texto": p.nome }));
    // Sem a sessao na conta nova, o agente recebe a conversa em texto.
    let volta_a = if levou {
        "Continue de onde parou.".to_string()
    } else {
        let l: Vec<String> = conversa(&s.raiz, thread).iter().filter(|l| l["de"] == "voce" || l["de"] == "agente").rev().take(20).map(|l| format!("{}: {}", l["de"].as_str().unwrap_or(""), l["texto"].as_str().unwrap_or(""))).collect();
        format!("Continue esta conversa de onde parou.\n\n{}", l.into_iter().rev().collect::<Vec<_>>().join("\n\n"))
    };
    if let Err(m) = ligar(app, thread).and_then(|_| s.abertas.lock().unwrap().get(thread).ok_or("Fechou")?.sessao.dizer(&volta_a)) { conta(app, thread, json!({ "de": "aviso", "texto": m })); }
}

#[tauri::command]
fn estado(s: State<App>) -> Value {
    let e = s.estado.lock().unwrap();
    let mut v = serde_json::to_value(&*e).unwrap_or_default();
    let mut tem = serde_json::Map::new();
    for a in Agente::TODOS {
        tem.insert(a.chave().into(), Value::Bool(achar(a).is_some()));
    }
    v["tem"] = Value::Object(tem);
    v
}

#[tauri::command(async)]
fn sincronizar_contas(app: AppHandle, s: State<App>) -> R<()> {
    let lista: Vec<(String, Agente, Option<PathBuf>)> = {
        let e = s.estado.lock().unwrap();
        e.contas.iter().map(|c| (c.id.clone(), c.agente, c.pasta.clone())).collect()
    };
    let resultados: Vec<(String, contas::Perfil)> = lista
        .into_iter()
        .map(|(cid, ag, pasta)| (cid, inspecionar(ag, pasta.as_deref())))
        .collect();
    s.muda(|e| {
        for (cid, perfil) in resultados {
            if let Some(c) = e.contas.iter_mut().find(|x| x.id == cid) {
                aplica_perfil(c, perfil);
            }
        }
        Ok(())
    })?;
    let _ = app.emit("estado", ());
    Ok(())
}

#[tauri::command] fn historico(s: State<App>, thread: String) -> R<Vec<Value>> { s.thread(&thread)?; Ok(conversa(&s.raiz, &thread)) }
#[tauri::command] fn abrir_projeto(s: State<App>, pasta: PathBuf) -> R<Projeto> {
    if !pasta.is_dir() { return Err("Escolha uma pasta".into()); }
    s.muda(|e| { if let Some(p) = e.projetos.iter().find(|p| p.pasta == pasta) { return Ok(p.clone()); } let p = Projeto { id: id(), nome: pasta.file_name().map(|n| n.to_string_lossy().into()).unwrap_or_else(|| "Projeto".into()), pasta }; e.projetos.push(p.clone()); Ok(p) })
}
#[tauri::command] fn tirar_projeto(s: State<App>, projeto: String) -> R<()> { let ids: Vec<String> = s.estado.lock().unwrap().threads.iter().filter(|t| t.projeto == projeto).map(|t| t.id.clone()).collect(); s.abertas.lock().unwrap().retain(|k, _| !ids.contains(k)); s.muda(|e| { e.projetos.retain(|p| p.id != projeto); e.threads.retain(|t| t.projeto != projeto); Ok(()) }) }
#[tauri::command] fn nova_thread(s: State<App>, projeto: String, agente: Agente, nome: String, papel: String, gato: usize) -> R<Thread> {
    let nome = nome.trim().to_string(); if nome.is_empty() { return Err("Escreva um nome".into()); }
    s.muda(|e| { if !e.projetos.iter().any(|p| p.id == projeto) { return Err("Esse projeto nao existe mais".into()); } let t = Thread { id: id(), projeto, agente, nome, papel, gato, modelo: None, sessao: None, conta: None }; e.threads.push(t.clone()); Ok(t) })
}
#[tauri::command] fn tirar_thread(s: State<App>, thread: String) -> R<()> { s.abertas.lock().unwrap().remove(&thread); s.muda(|e| { e.threads.retain(|t| t.id != thread); Ok(()) }) }
#[tauri::command(async)] fn dizer(app: AppHandle, s: State<App>, thread: String, texto: String) -> R<()> { let t = texto.trim(); if t.is_empty() { return Ok(()); } ligar(&app, &thread)?; conta(&app, &thread, json!({ "de": "voce", "texto": t })); s.abertas.lock().unwrap().get(&thread).ok_or("A conversa fechou. Mande de novo.")?.sessao.dizer(t) }
#[tauri::command] fn responder(app: AppHandle, s: State<App>, thread: String, id: String, sim: bool, texto: String) -> R<()> { s.abertas.lock().unwrap().get(&thread).ok_or("A conversa fechou")?.sessao.responder(&id, sim)?; conta(&app, &thread, json!({ "de": "resposta", "sim": sim, "texto": texto })); Ok(()) }
#[tauri::command] fn parar(s: State<App>, thread: String) -> R<()> { match s.abertas.lock().unwrap().get(&thread) { Some(a) => a.sessao.parar(), None => Ok(()) } }
#[tauri::command] fn mudar_tema(s: State<App>, tema: Value) -> R<()> { s.muda(|e| { e.tema = tema; Ok(()) }) }
#[tauri::command] fn mudar_troca(s: State<App>, trocar: bool) -> R<()> { s.muda(|e| { e.trocar = trocar; Ok(()) }) }

/// Troca a conta (e, se necessario, o proprio provedor) de uma conversa.
#[tauri::command]
fn usar_conta(app: AppHandle, s: State<App>, thread: String, conta_id: String) -> R<()> {
    let t = s.thread(&thread)?;
    let (de, alvo) = {
        let e = s.estado.lock().unwrap();
        let d = |c: &Conta| c.pasta.clone().unwrap_or_else(|| casa(c.agente));
        let origem = e.contas.iter().find(|c| Some(&c.id) == t.conta.as_ref()).map(d);
        let destino = e.contas.iter().find(|c| c.id == conta_id).cloned().ok_or("Essa conta nao existe mais")?;
        (origem, destino)
    };
    let para = alvo.pasta.clone().unwrap_or_else(|| casa(alvo.agente));
    let mesmo_agente = alvo.agente == t.agente;
    s.abertas.lock().unwrap().remove(&thread);
    let levou = if mesmo_agente {
        match (&t.sessao, de) { (Some(x), Some(d)) if d != para => levar_sessao(x, &d, &para), _ => true }
    } else {
        false
    };
    s.muda(|e| {
        if let Some(th) = e.threads.iter_mut().find(|th| th.id == thread) {
            th.agente = alvo.agente;
            th.conta = Some(alvo.id.clone());
            if !levou { th.sessao = None; }
        }
        Ok(())
    })?;
    let _ = app.emit("estado", ());
    Ok(())
}

/// Cria uma pasta isolada, abre o login oficial do provedor e captura email e plano automaticamente.
#[tauri::command(async)]
fn nova_conta(app: AppHandle, s: State<App>, agente: Agente, nome: Option<String>) -> R<Conta> {
    let i = id();
    let pasta = s.raiz.join("contas").join(&i);
    if let Err(e) = autenticar(agente, Some(&pasta)) {
        let _ = std::fs::remove_dir_all(&pasta);
        return Err(e);
    }
    let perfil = inspecionar(agente, Some(&pasta));
    let criada = s.muda(|e| {
        let qtd = e.contas.iter().filter(|c| c.agente == agente).count();
        let apelido = nome
            .as_deref()
            .map(str::trim)
            .filter(|x| !x.is_empty())
            .map(String::from)
            .or_else(|| perfil.email.clone())
            .unwrap_or_else(|| format!("Conta {}", qtd + 1));
        let nova = Conta {
            id: i.clone(),
            agente,
            nome: apelido,
            email: perfil.email.clone(),
            organizacao: perfil.organizacao.clone(),
            plano: perfil.plano.clone(),
            padrao: false,
            conectada: true,
            pasta: Some(pasta.clone()),
            volta: perfil.volta,
            usado: perfil.usado,
        };
        e.contas.push(nova.clone());
        e.ativas.insert(agente, nova.id.clone());
        Ok(nova)
    })?;
    let _ = app.emit("estado", ());
    Ok(criada)
}

/// Abre o login oficial para conectar ou reconectar uma conta ja cadastrada (inclusive a do sistema).
#[tauri::command(async)]
fn conectar_conta(app: AppHandle, s: State<App>, conta_id: String) -> R<()> {
    let (agente, pasta) = {
        let e = s.estado.lock().unwrap();
        let c = e.contas.iter().find(|c| c.id == conta_id).ok_or("Conta nao encontrada")?;
        (c.agente, c.pasta.clone())
    };
    autenticar(agente, pasta.as_deref())?;
    let perfil = inspecionar(agente, pasta.as_deref());
    s.muda(|e| {
        if let Some(c) = e.contas.iter_mut().find(|x| x.id == conta_id) {
            aplica_perfil(c, perfil);
            c.conectada = true;
        }
        Ok(())
    })?;
    let _ = app.emit("estado", ());
    Ok(())
}

#[tauri::command]
fn renomear_conta(app: AppHandle, s: State<App>, conta_id: String, nome: String) -> R<()> {
    let limpo = nome.trim().to_string();
    if limpo.is_empty() { return Err("Escreva um nome".into()); }
    s.muda(|e| {
        let c = e.contas.iter_mut().find(|x| x.id == conta_id).ok_or("Conta nao encontrada")?;
        c.nome = limpo;
        Ok(())
    })?;
    let _ = app.emit("estado", ());
    Ok(())
}

#[tauri::command]
fn selecionar_conta_ativa(app: AppHandle, s: State<App>, conta_id: String) -> R<()> {
    s.muda(|e| {
        let agente = e.contas.iter().find(|c| c.id == conta_id).map(|c| c.agente).ok_or("Conta nao encontrada")?;
        e.ativas.insert(agente, conta_id);
        Ok(())
    })?;
    let _ = app.emit("estado", ());
    Ok(())
}

#[tauri::command]
fn remover_conta(app: AppHandle, s: State<App>, conta_id: String) -> R<()> {
    let pasta = s.muda(|e| {
        let pos = e.contas.iter().position(|x| x.id == conta_id).ok_or("Conta nao encontrada")?;
        if e.contas[pos].padrao { return Err("A conta padrao do sistema nao pode ser removida".into()); }
        let removida = e.contas.remove(pos);
        for t in &mut e.threads {
            if t.conta.as_deref() == Some(&conta_id) { t.conta = None; }
        }
        e.garantir_padroes();
        Ok(removida.pasta)
    })?;
    if let Some(d) = pasta { let _ = std::fs::remove_dir_all(d); }
    let _ = app.emit("estado", ());
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| { if let Some(j) = app.get_webview_window("main") { let _ = j.unminimize(); let _ = j.set_focus(); } }))
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| { let raiz = std::env::var_os("CONCAT_DADOS").map(PathBuf::from).map_or_else(|| app.path().app_data_dir(), Ok)?; std::fs::create_dir_all(&raiz)?; app.manage(App { estado: Mutex::new(Estado::ler(&raiz)), raiz, abertas: Mutex::default(), vez: Mutex::new(0) }); Ok(()) })
        .invoke_handler(tauri::generate_handler![
            estado, sincronizar_contas, historico, abrir_projeto, tirar_projeto,
            nova_thread, tirar_thread, dizer, responder, parar,
            mudar_tema, mudar_troca, usar_conta, selecionar_conta_ativa, nova_conta, conectar_conta, renomear_conta, remover_conta
        ])
        .build(tauri::generate_context!()).expect("o app nao abriu")
        .run(|app, e| if let tauri::RunEvent::Exit = e { app.state::<App>().abertas.lock().unwrap().clear(); });
}
