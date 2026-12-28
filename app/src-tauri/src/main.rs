#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod estado;
use concat_motor::{Agente, Evento, Pedido, Sessao, abrir, achar};
use estado::{Conta, Estado, Projeto, Thread, anotar, conversa, levar_sessao};
use serde_json::{Value, json};
use std::{collections::HashMap, path::PathBuf, process::Command, sync::Mutex, time::{SystemTime, UNIX_EPOCH}};
use tauri::{AppHandle, Emitter, Manager, State};

/// `vez` separa a sessao de agora da que foi trocada: evento de sessao velha e ignorado.
struct Aberta { sessao: Sessao, vez: u64, conta: String }
struct App { raiz: PathBuf, estado: Mutex<Estado>, abertas: Mutex<HashMap<String, Aberta>>, vez: Mutex<u64> }
type R<T> = Result<T, String>;

fn agora() -> i64 { SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0) }
fn id() -> String { format!("{:x}", SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0)) }
fn casa(a: Agente) -> PathBuf { PathBuf::from(std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).unwrap_or_default()).join(if a == Agente::Claude { ".claude" } else { ".codex" }) }

impl App {
    fn muda<T>(&self, f: impl FnOnce(&mut Estado) -> R<T>) -> R<T> { let mut e = self.estado.lock().unwrap(); let r = f(&mut e)?; e.guardar(&self.raiz)?; Ok(r) }
    fn thread(&self, id: &str) -> R<Thread> { self.estado.lock().unwrap().threads.iter().find(|t| t.id == id).cloned().ok_or_else(|| "Essa thread nao existe mais".into()) }
}

fn conta(app: &AppHandle, thread: &str, linha: Value) { anotar(&app.state::<App>().raiz, thread, &linha); let _ = app.emit("linha", json!({ "thread": thread, "linha": linha })); }

fn ligar(app: &AppHandle, thread: &str) -> R<()> {
    let s = app.state::<App>(); if s.abertas.lock().unwrap().contains_key(thread) { return Ok(()); }
    let t = s.thread(thread)?;
    let (pasta, c) = { let e = s.estado.lock().unwrap(); (e.projetos.iter().find(|p| p.id == t.projeto).map(|p| p.pasta.clone()).ok_or("Esse projeto nao existe mais")?, e.conta(&t, agora()).cloned().ok_or("Nenhuma conta para este agente")?) };
    if !pasta.is_dir() { return Err("A pasta do projeto nao existe mais".into()); }
    let vez = { let mut v = s.vez.lock().unwrap(); *v += 1; *v }; let (a, th) = (app.clone(), thread.to_string());
    let sessao = abrir(Pedido { agente: t.agente, pasta, conta: c.pasta.clone(), modelo: t.modelo, retomar: t.sessao, papel: (!t.papel.is_empty()).then_some(t.papel) }, move |e| chegou(&a, &th, vez, e))?;
    s.abertas.lock().unwrap().insert(thread.into(), Aberta { sessao, vez, conta: c.id.clone() });
    s.muda(|e| { if let Some(t) = e.threads.iter_mut().find(|t| t.id == thread) { t.conta = Some(c.id); } Ok(()) })?; let _ = app.emit("estado", ()); Ok(())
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
    let prox = s.muda(|e| { if let Some(c) = e.contas.iter_mut().find(|c| c.id == atual) { c.volta = Some(volta.unwrap_or(agora() + 3600)); c.usado = Some(100); } Ok(if e.trocar { e.livre(t.agente, &atual, agora()).cloned() } else { None }) }).ok().flatten();
    let dir = |c: Option<&Conta>| c.and_then(|c| c.pasta.clone()).unwrap_or_else(|| casa(t.agente));
    let Some(p) = prox else { conta(app, thread, json!({ "de": "limite", "volta": volta })); let _ = app.emit("estado", ()); let _ = app.emit("evento", json!({ "thread": thread, "evento": { "tipo": "semConta" } })); return };
    let de = { let e = s.estado.lock().unwrap(); dir(e.contas.iter().find(|c| c.id == atual)) };
    let levou = t.sessao.as_deref().is_some_and(|x| levar_sessao(x, &de, &dir(Some(&p))));
    let _ = s.muda(|e| { if let Some(t) = e.threads.iter_mut().find(|t| t.id == thread) { t.conta = Some(p.id.clone()); if !levou { t.sessao = None; } } Ok(()) });
    conta(app, thread, json!({ "de": "troca", "texto": p.nome }));
    // Sem a sessao na conta nova, o agente recebe a conversa em texto.
    let volta_a = if levou { "Continue de onde parou.".to_string() } else { let l: Vec<String> = conversa(&s.raiz, thread).iter().filter(|l| l["de"] == "voce" || l["de"] == "agente").rev().take(20).map(|l| format!("{}: {}", l["de"].as_str().unwrap_or(""), l["texto"].as_str().unwrap_or(""))).collect(); format!("Continue esta conversa de onde parou.\n\n{}", l.into_iter().rev().collect::<Vec<_>>().join("\n\n")) };
    if let Err(m) = ligar(app, thread).and_then(|_| s.abertas.lock().unwrap().get(thread).ok_or("Fechou")?.sessao.dizer(&volta_a)) { conta(app, thread, json!({ "de": "aviso", "texto": m })); }
}

#[tauri::command] fn estado(s: State<App>) -> Value { let e = s.estado.lock().unwrap(); let mut v = serde_json::to_value(&*e).unwrap_or_default(); v["tem"] = json!({ "claude": achar(Agente::Claude).is_some(), "codex": achar(Agente::Codex).is_some() }); v }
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
#[tauri::command] fn usar_conta(s: State<App>, thread: String, conta: String) -> R<()> {
    let t = s.thread(&thread)?; let (de, para) = { let e = s.estado.lock().unwrap(); let d = |c: &Conta| c.pasta.clone().unwrap_or_else(|| casa(c.agente)); (e.contas.iter().find(|c| Some(&c.id) == t.conta.as_ref()).map(d), e.contas.iter().find(|c| c.id == conta && c.agente == t.agente).map(d).ok_or("Essa conta nao serve para este agente")?) };
    s.abertas.lock().unwrap().remove(&thread); let levou = match (&t.sessao, de) { (Some(x), Some(d)) if d != para => levar_sessao(x, &d, &para), _ => true };
    s.muda(|e| { if let Some(t) = e.threads.iter_mut().find(|t| t.id == thread) { t.conta = Some(conta); if !levou { t.sessao = None; } } Ok(()) })
}
/// Cria a pasta da conta e abre o login oficial. A senha nunca passa por aqui.
#[tauri::command(async)] fn nova_conta(app: AppHandle, s: State<App>, agente: Agente, nome: String) -> R<()> {
    let nome = nome.trim().to_string(); if nome.is_empty() { return Err("Escreva um nome".into()); } let bin = achar(agente).ok_or("Instale o programa do agente primeiro")?;
    let i = id(); let pasta = s.raiz.join("contas").join(&i); std::fs::create_dir_all(&pasta).map_err(|e| e.to_string())?;
    let mut c = Command::new(bin); match agente { Agente::Claude => c.args(["auth", "login", "--claudeai"]).env("CLAUDE_CONFIG_DIR", &pasta), Agente::Codex => c.arg("login").env("CODEX_HOME", &pasta) };
    #[cfg(windows)] { use std::os::windows::process::CommandExt; c.creation_flags(0x0800_0000); }
    let ok = c.stdin(std::process::Stdio::null()).output().map_err(|e| e.to_string())?; if !ok.status.success() { let _ = std::fs::remove_dir_all(&pasta); return Err("O login nao terminou".into()); }
    s.muda(|e| { e.contas.push(Conta { id: i, agente, nome, pasta: Some(pasta), volta: None, usado: None }); Ok(()) })?; let _ = app.emit("estado", ()); Ok(())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| { if let Some(j) = app.get_webview_window("main") { let _ = j.unminimize(); let _ = j.set_focus(); } }))
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| { let raiz = std::env::var_os("CONCAT_DADOS").map(PathBuf::from).map_or_else(|| app.path().app_data_dir(), Ok)?; std::fs::create_dir_all(&raiz)?; app.manage(App { estado: Mutex::new(Estado::ler(&raiz)), raiz, abertas: Mutex::default(), vez: Mutex::new(0) }); Ok(()) })
        .invoke_handler(tauri::generate_handler![estado, historico, abrir_projeto, tirar_projeto, nova_thread, tirar_thread, dizer, responder, parar, mudar_tema, mudar_troca, usar_conta, nova_conta])
        .build(tauri::generate_context!()).expect("o app nao abriu")
        .run(|app, e| if let tauri::RunEvent::Exit = e { app.state::<App>().abertas.lock().unwrap().clear(); });
}
