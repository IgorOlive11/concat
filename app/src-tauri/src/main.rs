#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod atualiza;
mod avisos;
mod banco;
mod conectores;
mod contas;
mod copia;
mod encaminhar;
mod estado;
mod ferramentas;
mod filme;
mod janelas;
mod nascer;
mod navegador;
mod oficina;
mod planilha;
mod projeto;
mod quadro;
mod rotinas;
mod saida;
mod terminal;
mod trazer;
mod vigia;
use base64::{Engine, engine::general_purpose::STANDARD as B64};
use concat_motor::{Agente, Anexo, Evento, Modo, Pedido, Remoto, Sessao, abrir, achar, encerrar_remota};
use concat_projeto::Lugar;
use contas::{autenticar, casa, inspecionar};
use estado::{Conta, Estado, Oficio, Projeto, Thread, anotar, conversa, levar_sessao};
use serde_json::{Value, json};
use std::{
    collections::{HashMap, HashSet},
    path::PathBuf,
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Emitter, Manager, State};

/// `vez` separa a sessao de agora da que foi trocada: evento de sessao velha e ignorado.
struct Aberta {
    sessao: Sessao,
    vez: u64,
    conta: String,
}
pub struct App {
    raiz: PathBuf,
    estado: Mutex<Estado>,
    abertas: Mutex<HashMap<String, Aberta>>,
    /// Conversas com o agente trabalhando agora: ninguem troca a conta delas no meio.
    ocupadas: Mutex<HashSet<String>>,
    /// Destas, as que pararam numa permissao.
    esperam: Mutex<HashSet<String>>,
    vez: Mutex<u64>,
    quadro: Mutex<quadro::Quadro>,
}
pub type R<T> = Result<T, String>;

fn agora() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}
/// Sempre cresce, mesmo com dois pedidos no mesmo instante.
fn id() -> String {
    static ULTIMO: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let n = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos() as u64)
        .unwrap_or(0);
    let u = ULTIMO.fetch_max(n, std::sync::atomic::Ordering::Relaxed);
    format!(
        "{:x}",
        if u >= n {
            ULTIMO.fetch_add(1, std::sync::atomic::Ordering::Relaxed) + 1
        } else {
            n
        }
    )
}

impl App {
    /// Marca se o agente esta trabalhando, tambem no disco: assim o app sabe quem ficou no meio se fechar.
    fn ocupa(&self, thread: &str, sim: bool) {
        if sim {
            self.ocupadas.lock().unwrap().insert(thread.into());
            let _ = std::fs::write(indo(&self.raiz, thread), "");
        } else {
            self.ocupadas.lock().unwrap().remove(thread);
            self.esperam.lock().unwrap().remove(thread);
            let _ = std::fs::remove_file(indo(&self.raiz, thread));
        }
    }
    fn muda<T>(&self, f: impl FnOnce(&mut Estado) -> R<T>) -> R<T> {
        let mut e = self.estado.lock().unwrap();
        let r = f(&mut e)?;
        e.guardar(&self.raiz)?;
        Ok(r)
    }
    fn thread(&self, id: &str) -> R<Thread> {
        self.estado
            .lock()
            .unwrap()
            .threads
            .iter()
            .find(|t| t.id == id)
            .cloned()
            .ok_or_else(|| "Essa thread nao existe mais".into())
    }
}

pub fn conta(app: &AppHandle, thread: &str, mut linha: Value) {
    linha["quando"] = json!(agora());
    anotar(&app.state::<App>().raiz, thread, &linha);
    let _ = app.emit("linha", json!({ "thread": thread, "linha": linha }));
}

fn aplica_perfil(c: &mut Conta, p: contas::Perfil) {
    c.conectada = p.conectada;
    if p.email.is_some() {
        c.email = p.email;
    }
    if p.organizacao.is_some() {
        c.organizacao = p.organizacao;
    }
    if p.plano.is_some() {
        c.plano = p.plano;
        c.sem_plano = false;
    }
    if p.usado.is_some() {
        c.usado = p.usado;
    }
    if p.volta.is_some() {
        c.volta = p.volta;
    }
    if !c.padrao && (c.nome == "Conta do sistema" || c.nome == "Pessoal") {
        if let Some(e) = &c.email {
            c.nome = e.clone();
        }
    }
}

/// A barra mostra a janela mais cheia; a conta so para quando uma delas acaba.
fn aplica_uso(c: &mut Conta, u: concat_motor::Uso) {
    if u.janelas.is_empty() {
        return;
    }
    let cheia = u.janelas.iter().max_by_key(|j| j.usado);
    c.usado = cheia.map(|j| j.usado);
    c.volta = cheia.filter(|j| j.usado >= 100).and_then(|j| j.volta);
    c.janelas = u.janelas;
}

const ORQUESTRA: &str = "Voce e o Orquestrador deste projeto no Concat. A pessoa fala com voce sobre o todo. Para trabalho que cabe a um especialista, veja quem ja existe com ver_projeto: para quem existe, use encaminhar, ou falar_com_agente para seguir numa conversa; propor_agentes e so para quem falta. Escreva pedidos completos, porque o outro agente nao ve esta conversa. Coisa pequena voce mesmo resolve. Se faltar uma decisao que muda o resultado, use perguntar. Responda curto, em portugues, comecando pelo resultado.";
const GERAL: &str = "Voce e o agente geral do Concat. Voce cuida do todo: os projetos da pessoa e o quadro de tarefas dela. Use ver_projetos para saber o que existe e em que pe esta, ver_tarefas, anotar_tarefa, mudar_tarefa e mover_tarefa para organizar o dia (ao anotar, ja mande etiquetas, projeto e nota), ver_projeto com o nome do projeto para saber quem mora la, e encaminhar para passar trabalho e tarefas a quem ja existe. propor_agentes e so para quando falta alguem. Nao mude codigo de projeto daqui: passe o pedido. Antes de reorganizar muita coisa, diga o plano em poucas linhas. Use agendar para trabalho com hora marcada. Responda curto, em portugues, comecando pelo resultado.";
const TODOS: &str = "Voce trabalha dentro do Concat, que tem ferramentas proprias (servidor concat): perguntar a pessoa, ver o projeto e as tarefas, e um navegador que ela ve ao vivo. Para testar uma tela, use o navegador do Concat, com um balao curto em cada passo. Trabalho grande ou incerto comeca por uma especificacao em .concat/specs/<nome>/ (requisitos.md, desenho.md, tarefas.md): escreva, mostre para a pessoa, combine e so entao faca, marcando cada tarefa pronta em tarefas.md. Trabalho pequeno vai direto. Quando comecar ou terminar algo que esta no quadro, mova a tarefa. O que a pessoa pedir para lembrar sempre, guarde com lembrar.";

const LONGE: &str = "Voce esta numa copia do projeto dentro da VPS da pessoa, e ela pode estar com o computador desligado. Decida sozinho o que der para decidir, deixe escrito o que escolheu e por que, e junte as perguntas para o fim em vez de parar no meio. O que faltar para rodar o projeto, como as dependencias, instale na propria pasta. As mudancas voltam para o computador dela quando ela pedir.";

/// Existe enquanto o agente trabalha nesta conversa.
fn indo(raiz: &std::path::Path, thread: &str) -> PathBuf {
    raiz.join("conversas").join(format!("{thread}.indo"))
}
/// Marca de conversa viva na VPS: existe enquanto o agente roda la e guarda ate onde a tela leu.
fn marca(raiz: &std::path::Path, thread: &str) -> PathBuf {
    raiz.join("conversas").join(format!("{thread}.vps"))
}
fn remoto_de(raiz: &std::path::Path, l: Lugar, thread: &str) -> Option<Remoto> {
    let Lugar::Ssh { maquina, pasta } = l else { return None };
    Some(Remoto {
        maquina,
        pasta,
        conversa: thread.into(),
        lidas: std::fs::read_to_string(marca(raiz, thread))
            .ok()
            .and_then(|t| t.trim().parse().ok())
            .unwrap_or(0),
    })
}

fn ligar(app: &AppHandle, thread: &str) -> R<()> {
    let s = app.state::<App>();
    if s.abertas.lock().unwrap().contains_key(thread) {
        return Ok(());
    }
    let mut t = s.thread(thread)?;
    let (p, c, velha, o) = {
        let e = s.estado.lock().unwrap();
        (
            e.projetos
                .iter()
                .find(|p| p.id == t.projeto)
                .cloned()
                .ok_or("Esse projeto nao existe mais")?,
            e.conta(&t, agora()).cloned().ok_or("Nenhuma conta para este agente")?,
            e.contas
                .iter()
                .find(|c| Some(&c.id) == t.conta.as_ref() && c.agente == t.agente)
                .cloned(),
            e.oficios.iter().find(|o| o.id == t.oficio).cloned(),
        )
    };
    let onde = t.lugar(&p);
    if let Lugar::Local { pasta } = &onde {
        if !pasta.is_dir() {
            return Err(if t.copia.is_some() {
                "A copia desta conversa nao existe mais".into()
            } else {
                "A pasta do projeto nao existe mais".into()
            });
        }
    }
    // A conta mudou desde a ultima fala: a conversa vai junto, ou recomeca com o resumo do que ja foi dito.
    if let (Some(v), Some(x)) = (velha.filter(|v| v.id != c.id), &t.sessao) {
        let d = |c: &Conta| c.pasta.clone().unwrap_or_else(|| casa(c.agente));
        if d(&v) != d(&c) && !levar_sessao(x, &d(&v), &d(&c)) {
            t.sessao = None;
            s.muda(|e| {
                if let Some(t) = e.threads.iter_mut().find(|t| t.id == thread) {
                    t.sessao = None;
                }
                Ok(())
            })?;
        }
    }
    let vez = {
        let mut v = s.vez.lock().unwrap();
        *v += 1;
        *v
    };
    let (a, th) = (app.clone(), thread.to_string());
    let remoto = remoto_de(&s.raiz, onde.clone(), thread);
    let la = remoto.is_some();
    let papel = o
        .map(|o| {
            if p.geral {
                GERAL.to_string()
            } else if o.orquestra {
                ORQUESTRA.to_string()
            } else {
                format!("Voce e {}. {}", o.nome, o.papel)
            }
        })
        .unwrap_or_default();
    let memoria = std::fs::read_to_string(ferramentas::memoria(&s.raiz)).unwrap_or_default();
    let lembra: String = memoria.trim().chars().take(8000).collect();
    let papel = if la && t.copia.is_some() {
        format!(
            "{papel}\n\n{LONGE}{}",
            if lembra.is_empty() {
                String::new()
            } else {
                format!("\n\nO que a pessoa pediu para lembrar:\n{lembra}")
            }
        )
    } else if la {
        papel
    } else if memoria.trim().is_empty() {
        format!("{papel}\n\n{TODOS}")
    } else {
        format!("{papel}\n\n{TODOS}\n\nO que a pessoa pediu para lembrar:\n{lembra}")
    };
    let anexos = s.raiz.join("anexos").join(thread);
    let _ = std::fs::create_dir_all(&anexos);
    let sessao = abrir(
        Pedido {
            agente: t.agente,
            pasta: onde.raiz().into(),
            conta: c.pasta.clone(),
            modelo: t.modelo,
            retomar: t.sessao,
            papel: Some(papel),
            modo: t.modo,
            anexos: (!la).then(|| anexos.to_string_lossy().into()),
            ferramentas: if la { None } else { ferramentas::para(app, thread, &s.raiz) },
            remoto,
        },
        move |e| chegou(&a, &th, vez, e),
    )?;
    if la {
        let _ = std::fs::write(marca(&s.raiz, thread), sessao.lidas().to_string());
    }
    s.abertas.lock().unwrap().insert(
        thread.into(),
        Aberta {
            sessao,
            vez,
            conta: c.id.clone(),
        },
    );
    s.muda(|e| {
        if let Some(t) = e.threads.iter_mut().find(|t| t.id == thread) {
            t.conta = Some(c.id);
        }
        Ok(())
    })?;
    let _ = app.emit("estado", ());
    Ok(())
}

/// Tenta voltar para o agente que ficou na VPS, cada vez com mais calma, ate conseguir ou a pessoa fechar.
fn religar(app: AppHandle, thread: String) {
    std::thread::spawn(move || {
        for espera in [0u64, 3, 8, 20, 45].into_iter().chain(std::iter::repeat_n(120, 60)) {
            std::thread::sleep(std::time::Duration::from_secs(espera));
            let s = app.state::<App>();
            if s.abertas.lock().unwrap().contains_key(&thread) || !marca(&s.raiz, &thread).exists() {
                return;
            }
            if ligar(&app, &thread).is_ok() {
                let _ = app.emit("evento", json!({ "thread": thread, "evento": { "tipo": "perto" } }));
                return;
            }
            let _ = app.emit("evento", json!({ "thread": thread, "evento": { "tipo": "longe" } }));
        }
    });
}

/// Arquivo que a pessoa juntou. `caminho` completo: do projeto ou da pasta de anexos da conversa.
#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
pub struct Juntado {
    nome: String,
    caminho: PathBuf,
    #[serde(default)]
    tipo: String,
    /// Imagem pequena para a tela.
    #[serde(default)]
    miniatura: Option<String>,
}
/// O agente ve imagem direto; o resto ele abre pelo caminho. Na VPS, o arquivo vai antes para la.
fn prepara(s: &App, thread: &str, v: &[Juntado]) -> R<Vec<Anexo>> {
    const MAX: usize = 5 * 1024 * 1024;
    if v.is_empty() {
        return Ok(vec![]);
    }
    let la = {
        let t = s.thread(thread)?;
        let e = s.estado.lock().unwrap();
        e.projetos.iter().find(|p| p.id == t.projeto).and_then(|p| match t.lugar(p) {
            Lugar::Ssh { maquina, .. } => Some(maquina),
            Lugar::Local { .. } => None,
        })
    };
    v.iter()
        .map(|a| {
            let ve = matches!(a.tipo.as_str(), "image/png" | "image/jpeg" | "image/gif" | "image/webp");
            let daqui = a.caminho.starts_with(s.raiz.join("anexos"));
            let bytes = if ve || (la.is_some() && daqui) {
                Some(std::fs::read(&a.caminho).map_err(|_| format!("Nao achei {}", a.nome))?)
            } else {
                None
            };
            let caminho = match (&la, &bytes, daqui) {
                (Some(m), Some(b), true) => {
                    let q = concat_projeto::lugar::aspas(&a.caminho.file_name().unwrap_or_default().to_string_lossy());
                    concat_projeto::lugar::remoto(
                        m,
                        &format!("d=\"$HOME/.concat/anexos/{thread}\"; mkdir -p \"$d\" && cat > \"$d\"/{q} && printf %s \"$d\"/{q}"),
                        b,
                    )?
                    .certa()?
                }
                _ => a.caminho.to_string_lossy().into(),
            };
            Ok(Anexo {
                caminho,
                tipo: a.tipo.clone(),
                dados: bytes.filter(|b| ve && b.len() <= MAX).map(|b| B64.encode(b)),
            })
        })
        .collect()
}
/// A conversa em texto, para um agente que nao tem a sessao dela.
fn resumo(raiz: &std::path::Path, thread: &str) -> String {
    let mut l: Vec<String> = conversa(raiz, thread)
        .iter()
        .filter(|l| l["de"] == "voce" || l["de"] == "agente")
        .rev()
        .take(20)
        .map(|l| format!("{}: {}", l["de"].as_str().unwrap_or(""), l["texto"].as_str().unwrap_or("")))
        .collect();
    l.reverse();
    l.join("\n\n")
}

/// Manda uma mensagem, da pessoa ou de outro agente. A primeira da nome a conversa.
pub fn dizer_a(app: &AppHandle, thread: &str, texto: &str, juntou: &[Juntado]) -> R<()> {
    let x = texto.trim();
    if x.is_empty() && juntou.is_empty() {
        return Ok(());
    }
    let s = app.state::<App>();
    let anexos = prepara(&s, thread, juntou)?;
    let antes = if s.thread(thread)?.sessao.is_none() {
        resumo(&s.raiz, thread)
    } else {
        String::new()
    };
    troca_de_conta(&s, thread)?;
    ligar(app, thread)?;
    let sem_sessao = s.thread(thread)?.sessao.is_none();
    let mut linha = json!({ "de": "voce", "texto": x });
    if !juntou.is_empty() {
        linha["anexos"] = json!(juntou);
    }
    conta(app, thread, linha);
    let _ = s.muda(|e| {
        if let Some(t) = e.threads.iter_mut().find(|t| t.id == thread) {
            t.mexida = agora();
            t.arquivada = false;
            if !t.batizada {
                t.nome = if x.is_empty() { juntou[0].nome.clone() } else { titulo(x) };
                t.batizada = true;
            }
        }
        Ok(())
    });
    let mut pedido = x.to_string();
    if !anexos.is_empty() {
        let l: Vec<String> = anexos.iter().map(|a| format!("- {}", a.caminho)).collect();
        pedido = format!("{pedido}\n\nArquivos que a pessoa juntou:\n{}", l.join("\n"));
    }
    if sem_sessao && !antes.is_empty() {
        pedido = format!("Esta conversa ja vinha de antes:\n\n{antes}\n\nAgora a pessoa disse:\n{pedido}");
    }
    manda(app, thread, &pedido, &anexos)
}
/// A conta ativa mudou e a conversa esta parada: fecha para abrir de novo na conta certa.
fn troca_de_conta(s: &App, thread: &str) -> R<()> {
    let t = s.thread(thread)?;
    let quer = s.estado.lock().unwrap().conta(&t, agora()).map(|c| c.id.clone());
    let mut a = s.abertas.lock().unwrap();
    let outra = a.get(thread).is_some_and(|x| Some(&x.conta) != quer.as_ref());
    if outra && !s.ocupadas.lock().unwrap().contains(thread) {
        a.remove(thread);
    }
    Ok(())
}
fn manda(app: &AppHandle, thread: &str, x: &str, anexos: &[Anexo]) -> R<()> {
    let s = app.state::<App>();
    s.ocupa(thread, true);
    let _ = app.emit("estado", ());
    let _ = app.emit("evento", json!({ "thread": thread, "evento": { "tipo": "comecou" } }));
    s.abertas
        .lock()
        .unwrap()
        .get(thread)
        .ok_or("A conversa fechou. Mande de novo.")?
        .sessao
        .dizer(x, anexos)
}
/// Acha uma conversa pelo que foi dito nela.
#[tauri::command(async)]
fn buscar_conversas(s: State<App>, projeto: String, texto: String) -> Vec<Value> {
    let q = texto.trim().to_lowercase();
    if q.chars().count() < 3 {
        return vec![];
    }
    let mut v: Vec<(i64, String)> = (s.estado.lock().unwrap().threads.iter())
        .filter(|t| t.projeto == projeto)
        .map(|t| (t.mexida, t.id.clone()))
        .collect();
    v.sort_by_key(|x| std::cmp::Reverse(x.0));
    // Uma fala por conversa, a mais nova: a lista leva ate ela, nao e um extrato.
    v.into_iter()
        .filter_map(|(_, id)| {
            conversa(&s.raiz, &id)
                .iter()
                .rev()
                .filter(|l| l["de"] == "voce" || l["de"] == "agente")
                .find_map(|l| {
                    let t = l["texto"].as_str()?;
                    let i = t.to_lowercase().find(&q)?;
                    let antes = t.char_indices().map(|c| c.0).filter(|c| *c <= i).next_back()?;
                    let de = t[..antes].char_indices().rev().nth(40).map_or(0, |c| c.0);
                    let trecho: String = t[de..].chars().take(140).collect();
                    Some(json!({ "thread": id, "trecho": trecho.replace('\n', " "), "quando": l["quando"] }))
                })
        })
        .take(40)
        .collect()
}
/// Depois de um erro ou de parar: repete o pedido se nada saiu, ou manda seguir de onde estava.
#[tauri::command(async)]
fn tentar_de_novo(app: AppHandle, s: State<App>, thread: String) -> R<()> {
    let l = conversa(&s.raiz, &thread);
    let i = l.iter().rposition(|x| x["de"] == "voce").ok_or("Ainda nao ha o que repetir")?;
    let andou = l[i..].iter().any(|x| x["de"] == "agente" || x["de"] == "acao");
    let juntou: Vec<Juntado> = serde_json::from_value(l[i]["anexos"].clone()).unwrap_or_default();
    let anexos = prepara(&s, &thread, &juntou)?;
    troca_de_conta(&s, &thread)?;
    ligar(&app, &thread)?;
    if andou && s.thread(&thread)?.sessao.is_some() {
        manda(&app, &thread, "Continue de onde parou.", &[])
    } else {
        manda(&app, &thread, l[i]["texto"].as_str().unwrap_or(""), &anexos)
    }
}
/// Guarda um arquivo que a pessoa colou ou arrastou, para o agente ler.
#[tauri::command(async)]
fn juntar(s: State<App>, thread: String, nome: String, dados: String) -> R<PathBuf> {
    s.thread(&thread)?;
    let b = B64.decode(dados).map_err(|e| e.to_string())?;
    if b.len() > 40 * 1024 * 1024 {
        return Err("Esse arquivo e grande demais para juntar".into());
    }
    let limpo: String = nome
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || matches!(c, '.' | '-' | '_') {
                c
            } else {
                '-'
            }
        })
        .collect();
    let d = s.raiz.join("anexos").join(&thread);
    std::fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    let p = d.join(format!("{}-{}", id(), limpo.trim_start_matches('.')));
    std::fs::write(&p, b).map_err(|e| e.to_string())?;
    Ok(p)
}
pub fn titulo(x: &str) -> String {
    let l = x.lines().next().unwrap_or("").trim();
    if l.chars().count() <= 48 {
        return l.trim_end_matches(['.', ':']).into();
    }
    let c: String = l.chars().take(48).collect();
    format!("{}…", c.rsplit_once(' ').map_or(c.as_str(), |(a, _)| a))
}

pub fn nova_conversa(
    s: &App,
    projeto: &str,
    oficio: Option<&str>,
    novo: Option<(&str, &str, usize, Agente)>,
    nome: Option<&str>,
    origem: Option<String>,
) -> R<Thread> {
    s.muda(|e| {
        if !e.projetos.iter().any(|p| p.id == projeto) {
            return Err("Esse projeto nao existe mais".into());
        }
        let o = if let Some((n, papel, gato, agente)) = novo {
            let n = n.trim();
            if n.is_empty() {
                return Err("Escreva um nome".into());
            }
            if let Some(o) = e
                .oficios
                .iter()
                .find(|o| o.projeto == projeto && !o.orquestra && o.nome.eq_ignore_ascii_case(n))
            {
                o.clone()
            } else {
                let o = Oficio {
                    id: id(),
                    projeto: projeto.into(),
                    nome: n.into(),
                    agente,
                    papel: papel.trim().into(),
                    gato,
                    orquestra: false,
                };
                e.oficios.push(o.clone());
                o
            }
        } else {
            e.oficios
                .iter()
                .find(|o| o.projeto == projeto && Some(o.id.as_str()) == oficio)
                .cloned()
                .ok_or("Esse agente nao existe mais")?
        };
        let t = Thread {
            id: id(),
            projeto: projeto.into(),
            agente: o.agente,
            nome: nome.map(str::trim).filter(|n| !n.is_empty()).unwrap_or("Nova conversa").into(),
            batizada: nome.is_some_and(|n| !n.trim().is_empty()),
            oficio: o.id,
            mexida: agora(),
            origem,
            ..Default::default()
        };
        e.threads.push(t.clone());
        Ok(t)
    })
}

/// Aviso do sistema, so quando a pessoa esta olhando para outro programa.
pub fn avisa(app: &AppHandle, thread: &str, texto: &str) {
    let olhando = app
        .get_webview_window("main")
        .is_some_and(|j| j.is_focused().unwrap_or(false) && !j.is_minimized().unwrap_or(false));
    let s = app.state::<App>();
    let e = s.estado.lock().unwrap();
    if olhando || e.gosto["semAviso"].as_bool().unwrap_or(false) {
        return;
    }
    let Some(t) = e.threads.iter().find(|t| t.id == thread) else {
        return;
    };
    let nome = e.oficios.iter().find(|o| o.id == t.oficio).map_or("Concat", |o| o.nome.as_str());
    avisos::mostra(app, &format!("{nome}: {}", t.nome), texto, &avisos::Destino::Conversa(t.id.clone()));
}

fn chegou(app: &AppHandle, thread: &str, vez: u64, e: Evento) {
    let s = app.state::<App>();
    // A primeira linha pode chegar antes de a sessao entrar no mapa; so a de vez diferente e velha.
    let conta_id = {
        let a = s.abertas.lock().unwrap();
        match a.get(thread) {
            Some(x) if x.vez != vez => return,
            Some(x) => Some(x.conta.clone()),
            None => None,
        }
    };
    match &e {
        Evento::Pronto { sessao } => {
            let _ = s.muda(|x| {
                if let Some(t) = x.threads.iter_mut().find(|t| t.id == thread) {
                    t.sessao = Some(sessao.clone());
                }
                Ok(())
            });
        }
        Evento::Mensagem { texto, .. } => conta(app, thread, json!({ "de": "agente", "texto": texto })),
        // As ferramentas do Concat ja aparecem na tela de outro jeito: pergunta, proposta, ponteiro.
        Evento::Acao { nome, .. } if nome.starts_with("mcp__concat__") || nome == "concat" || nome == "ToolSearch" => {}
        Evento::Acao { nome, alvo, id } => {
            conta(app, thread, json!({ "de": "acao", "nome": nome, "texto": alvo, "id": id }));
            if matches!(nome.as_str(), "Edit" | "Write" | "MultiEdit") {
                let _ = s.muda(|x| {
                    let raiz = x
                        .threads
                        .iter()
                        .find(|t| t.id == thread)
                        .and_then(|t| x.projetos.iter().find(|p| p.id == t.projeto).map(|p| t.lugar(p)))
                        .map(|l| l.raiz().replace('\\', "/"))
                        .unwrap_or_default();
                    let c = alvo.split(", ").next().unwrap_or("").replace('\\', "/");
                    let c = c.strip_prefix(&raiz).unwrap_or(&c).trim_start_matches('/').to_string();
                    if let Some(t) = x.threads.iter_mut().find(|t| t.id == thread) {
                        t.arquivo = Some(c);
                    }
                    Ok(())
                });
                let _ = app.emit("estado", ());
            }
        }
        Evento::Uso { usado, volta } => {
            let _ = s.muda(|x| {
                if let Some(c) = x.contas.iter_mut().find(|c| Some(&c.id) == conta_id.as_ref()) {
                    c.usado = Some(*usado);
                    if *usado < 100 {
                        c.volta = None;
                    } else {
                        c.volta = *volta;
                    }
                }
                Ok(())
            });
            let _ = app.emit("estado", ());
        }
        Evento::Janelas(u) => {
            let _ = s.muda(|x| {
                if let Some(c) = x.contas.iter_mut().find(|c| Some(&c.id) == conta_id.as_ref()) {
                    aplica_uso(c, u.clone());
                }
                Ok(())
            });
            let _ = app.emit("estado", ());
        }
        Evento::Modo { modo } => {
            let mudou = s.muda(|x| {
                Ok(x.threads
                    .iter_mut()
                    .find(|t| t.id == thread && t.modo != *modo)
                    .map(|t| t.modo = *modo)
                    .is_some())
            });
            if mudou == Ok(true) {
                let _ = app.emit("estado", ());
            }
        }
        Evento::SemPlano => {
            let _ = s.muda(|x| {
                if let Some(c) = x.contas.iter_mut().find(|c| Some(&c.id) == conta_id.as_ref()) {
                    c.sem_plano = true;
                }
                Ok(())
            });
            let _ = app.emit("estado", ());
        }
        Evento::Limite { volta } => {
            let (a, t, v) = (app.clone(), thread.to_string(), *volta);
            std::thread::spawn(move || trocar(&a, &t, v));
        }
        Evento::Fim { erro } => {
            s.ocupa(thread, false);
            let _ = s.muda(|x| {
                if let Some(t) = x.threads.iter_mut().find(|t| t.id == thread) {
                    t.mexida = agora();
                }
                Ok(())
            });
            if let Some(m) = erro {
                conta(app, thread, json!({ "de": "aviso", "texto": m, "erro": true }));
            }
            avisa(app, thread, if erro.is_some() { "Parou com um erro" } else { "Terminou" });
        }
        Evento::Permissao { .. } => {
            s.esperam.lock().unwrap().insert(thread.into());
            avisa(app, thread, "Espera a sua resposta");
        }
        Evento::Caiu { motivo, continua } => {
            let tinha = s.abertas.lock().unwrap().remove(thread);
            if !continua {
                s.ocupa(thread, false);
            }
            ferramentas::soltar(app, thread);
            if *continua {
                if let Some(a) = &tinha {
                    let _ = std::fs::write(marca(&s.raiz, thread), a.sessao.lidas().to_string());
                    religar(app.clone(), thread.into());
                }
            } else {
                let _ = std::fs::remove_file(marca(&s.raiz, thread));
                if tinha.is_some() && !motivo.is_empty() {
                    conta(app, thread, json!({ "de": "aviso", "texto": motivo, "erro": true }));
                }
            }
        }
        _ => {}
    }
    if marca(&s.raiz, thread).exists() {
        if let Some(a) = s.abertas.lock().unwrap().get(thread) {
            let _ = std::fs::write(marca(&s.raiz, thread), a.sessao.lidas().to_string());
        }
    }
    let _ = app.emit("evento", json!({ "thread": thread, "evento": e }));
}

/// A conta acabou: marca a volta, passa a conversa para a proxima e continua.
fn trocar(app: &AppHandle, thread: &str, volta: Option<i64>) {
    let s = app.state::<App>();
    let Some(velha) = s.abertas.lock().unwrap().remove(thread) else {
        return;
    };
    let atual = velha.conta.clone();
    drop(velha);
    let Ok(t) = s.thread(thread) else { return };
    let prox = s
        .muda(|e| {
            if let Some(c) = e.contas.iter_mut().find(|c| c.id == atual) {
                c.volta = Some(volta.unwrap_or(agora() + 3600));
                c.usado = Some(100);
            }
            let la = e.projetos.iter().any(|p| p.id == t.projeto && !t.lugar(p).eh_local()); // na VPS so existe o login de la
            Ok(if e.trocar && !la {
                e.livre(t.agente, &atual, agora()).cloned()
            } else {
                None
            })
        })
        .ok()
        .flatten();
    let dir = |c: Option<&Conta>| c.and_then(|c| c.pasta.clone()).unwrap_or_else(|| casa(t.agente));
    let Some(p) = prox else {
        conta(app, thread, json!({ "de": "limite", "volta": volta }));
        let _ = app.emit("estado", ());
        let _ = app.emit("evento", json!({ "thread": thread, "evento": { "tipo": "semConta" } }));
        return;
    };
    let de = {
        let e = s.estado.lock().unwrap();
        dir(e.contas.iter().find(|c| c.id == atual))
    };
    let levou = t.sessao.as_deref().is_some_and(|x| levar_sessao(x, &de, &dir(Some(&p))));
    let _ = s.muda(|e| {
        if let Some(t) = e.threads.iter_mut().find(|t| t.id == thread) {
            t.conta = Some(p.id.clone());
            t.fixa = false;
            if !levou {
                t.sessao = None;
            }
        }
        Ok(())
    });
    conta(app, thread, json!({ "de": "troca", "texto": p.nome }));
    // Sem a sessao na conta nova, o agente recebe a conversa em texto.
    let volta_a = if levou {
        "Continue de onde parou.".to_string()
    } else {
        format!("Continue esta conversa de onde parou.\n\n{}", resumo(&s.raiz, thread))
    };
    if let Err(m) = ligar(app, thread).and_then(|_| manda(app, thread, &volta_a, &[])) {
        conta(app, thread, json!({ "de": "aviso", "texto": m }));
    }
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
    // A conta que vale para a proxima fala, e nao a da ultima.
    let ocupadas = s.ocupadas.lock().unwrap();
    for (t, x) in e.threads.iter().zip(v["threads"].as_array_mut().into_iter().flatten()) {
        if !ocupadas.contains(&t.id) {
            x["conta"] = json!(e.conta(t, agora()).map(|c| &c.id));
        }
    }
    v
}

#[tauri::command(async)]
fn sincronizar_contas(app: AppHandle, s: State<App>) -> R<()> {
    let lista: Vec<(String, Agente, Option<PathBuf>)> = {
        let e = s.estado.lock().unwrap();
        e.contas.iter().map(|c| (c.id.clone(), c.agente, c.pasta.clone())).collect()
    };
    let fios: Vec<_> = lista
        .into_iter()
        .map(|(cid, ag, pasta)| {
            let app = app.clone();
            // Cada conta pergunta ao seu agente ao mesmo tempo: uma lenta nao segura as outras.
            std::thread::spawn(move || {
                let p = inspecionar(ag, pasta.as_deref());
                let conectada = p.conectada;
                let s = app.state::<App>();
                let poe = |f: &dyn Fn(&mut Conta)| {
                    let _ = s.muda(|e| {
                        if let Some(c) = e.contas.iter_mut().find(|x| x.id == cid) {
                            f(c);
                        }
                        Ok(())
                    });
                    let _ = app.emit("estado", ());
                };
                poe(&|c| aplica_perfil(c, p.clone()));
                if conectada && matches!(ag, Agente::Claude | Agente::Codex) {
                    if let Ok(u) = concat_motor::uso(ag, pasta) {
                        poe(&|c| {
                            // Sem plano e sem janela nenhuma: o login existe, mas nao serve para trabalhar.
                            c.sem_plano = ag == Agente::Claude && u.plano.is_none() && c.plano.is_none();
                            aplica_uso(c, u.clone());
                        });
                    }
                }
            })
        })
        .collect();
    for r in fios {
        let _ = r.join();
    }
    let _ = app.emit("estado", ());
    Ok(())
}

#[tauri::command]
fn historico(s: State<App>, thread: String) -> R<Vec<Value>> {
    s.thread(&thread)?;
    Ok(conversa(&s.raiz, &thread))
}
#[tauri::command(async)]
fn abrir_projeto(app: AppHandle, s: State<App>, pasta: PathBuf, maquina: Option<String>) -> R<Projeto> {
    let maquina = maquina.map(|m| m.trim().to_string()).filter(|m| !m.is_empty());
    let pasta = if let Some(m) = &maquina {
        let p = pasta.to_string_lossy();
        let r = concat_projeto::lugar::remoto(
            m,
            &format!(
                "cd {} && pwd",
                if p.is_empty() || p == "~" {
                    "\"$HOME\"".into()
                } else if let Some(r) = p.strip_prefix("~/") {
                    format!("\"$HOME\"/{}", concat_projeto::lugar::aspas(r))
                } else {
                    concat_projeto::lugar::aspas(&p)
                }
            ),
            b"",
        )?
        .certa()
        .map_err(|_| "Nao achei essa pasta na VPS")?;
        PathBuf::from(r.trim())
    } else {
        if !pasta.is_dir() {
            return Err("Escolha uma pasta".into());
        }
        pasta
    };
    let p = s.muda(|e| Ok(e.junta_projeto(Projeto::novo(id(), pasta, maquina, None))))?;
    let _ = app.emit("estado", ());
    Ok(p)
}
#[tauri::command]
fn renomear_projeto(app: AppHandle, s: State<App>, projeto: String, nome: String) -> R<()> {
    let n = nome.trim().to_string();
    if n.is_empty() {
        return Err("Escreva um nome".into());
    }
    s.muda(|e| {
        if let Some(p) = e.projetos.iter_mut().find(|p| p.id == projeto) {
            p.nome = n;
        }
        Ok(())
    })?;
    let _ = app.emit("estado", ());
    Ok(())
}
/// Maquinas do `~/.ssh/config`, para escolher sem digitar.
#[tauri::command]
fn maquinas() -> Vec<String> {
    concat_projeto::lugar::maquinas(&std::fs::read_to_string(contas::home_usuario().join(".ssh").join("config")).unwrap_or_default())
}
/// Pastas de uma maquina, para escolher onde o projeto mora.
#[tauri::command(async)]
fn pastas_da_maquina(maquina: String, dir: String) -> R<Value> {
    let d = if dir.is_empty() {
        "\"$HOME\"".into()
    } else {
        concat_projeto::lugar::aspas(&dir)
    };
    let t = concat_projeto::lugar::remoto(&maquina, &format!("cd {d} && pwd && ls -1pL"), b"")?.certa()?;
    let mut l = t.lines();
    let aqui = l.next().unwrap_or("/").to_string();
    Ok(json!({ "aqui": aqui, "pastas": l.filter_map(|x| x.strip_suffix('/')).collect::<Vec<_>>() }))
}
/// Fecha a conversa e espera a VPS confirmar: depois disso ninguem mais escreve na copia.
fn encerra(app: &AppHandle, s: &App, thread: &str, precisa: bool) -> R<()> {
    let r = {
        let e = s.estado.lock().unwrap();
        e.threads
            .iter()
            .find(|x| x.id == thread)
            .and_then(|x| e.projetos.iter().find(|p| p.id == x.projeto).map(|p| x.lugar(p)))
            .and_then(|l| remoto_de(&s.raiz, l, thread))
    };
    if let Some(r) = r {
        let foi = encerrar_remota(&r);
        if precisa {
            foi?;
        }
    }
    let _ = std::fs::remove_file(marca(&s.raiz, thread));
    fecha_conversas(app, s, &[thread.to_string()]);
    Ok(())
}
/// A volta falhou no meio: se o agente ainda esta la, a tela liga nele de novo.
fn religar_se_viva(app: &AppHandle, thread: &str) {
    if marca(&app.state::<App>().raiz, thread).exists() {
        religar(app.clone(), thread.into());
    }
}
fn fecha_conversas(app: &AppHandle, s: &App, quais: &[String]) {
    for t in quais {
        ferramentas::soltar(app, t);
        let r = {
            let e = s.estado.lock().unwrap();
            e.threads
                .iter()
                .find(|x| x.id == *t)
                .and_then(|x| e.projetos.iter().find(|p| p.id == x.projeto).map(|p| x.lugar(p)))
                .and_then(|l| remoto_de(&s.raiz, l, t))
        };
        let viva = marca(&s.raiz, t).exists();
        let _ = std::fs::remove_file(marca(&s.raiz, t));
        s.abertas.lock().unwrap().remove(t);
        s.ocupa(t, false);
        if let (Some(r), true) = (r, viva) {
            std::thread::spawn(move || {
                let _ = encerrar_remota(&r);
            });
        }
    }
}
#[tauri::command]
fn tirar_projeto(app: AppHandle, s: State<App>, projeto: String) -> R<()> {
    if s.estado.lock().unwrap().projetos.iter().any(|p| p.id == projeto && p.geral) {
        return Err("O agente geral fica".into());
    }
    let ids: Vec<String> = s
        .estado
        .lock()
        .unwrap()
        .threads
        .iter()
        .filter(|t| t.projeto == projeto)
        .map(|t| t.id.clone())
        .collect();
    fecha_conversas(&app, &s, &ids);
    s.muda(|e| {
        e.projetos.retain(|p| p.id != projeto);
        e.threads.retain(|t| t.projeto != projeto);
        e.oficios.retain(|o| o.projeto != projeto);
        Ok(())
    })?;
    let _ = app.emit("estado", ());
    Ok(())
}
#[tauri::command]
fn novo_oficio(app: AppHandle, s: State<App>, projeto: String, agente: Agente, nome: String, papel: String, gato: usize) -> R<Thread> {
    let t = nova_conversa(&s, &projeto, None, Some((&nome, &papel, gato, agente)), None, None)?;
    let _ = app.emit("estado", ());
    Ok(t)
}
#[tauri::command]
fn mudar_oficio(app: AppHandle, s: State<App>, oficio: Oficio) -> R<()> {
    if oficio.nome.trim().is_empty() {
        return Err("Escreva um nome".into());
    }
    s.muda(|e| {
        let o = e
            .oficios
            .iter_mut()
            .find(|o| o.id == oficio.id)
            .ok_or("Esse agente nao existe mais")?;
        let (projeto, orquestra) = (o.projeto.clone(), o.orquestra);
        *o = Oficio {
            projeto,
            orquestra,
            ..oficio
        };
        Ok(())
    })?;
    let _ = app.emit("estado", ());
    Ok(())
}
#[tauri::command]
fn tirar_oficio(app: AppHandle, s: State<App>, oficio: String) -> R<()> {
    if s.estado.lock().unwrap().oficios.iter().any(|o| o.id == oficio && o.orquestra) {
        return Err("O Orquestrador fica".into());
    }
    let ids: Vec<String> = s
        .estado
        .lock()
        .unwrap()
        .threads
        .iter()
        .filter(|t| t.oficio == oficio)
        .map(|t| t.id.clone())
        .collect();
    fecha_conversas(&app, &s, &ids);
    s.muda(|e| {
        e.threads.retain(|t| t.oficio != oficio);
        e.oficios.retain(|o| o.id != oficio);
        Ok(())
    })?;
    let _ = app.emit("estado", ());
    Ok(())
}
#[tauri::command]
fn nova_thread(app: AppHandle, s: State<App>, projeto: String, oficio: String) -> R<Thread> {
    let t = nova_conversa(&s, &projeto, Some(&oficio), None, None, None)?;
    let _ = app.emit("estado", ());
    Ok(t)
}
#[derive(serde::Deserialize)]
struct MudaThread {
    nome: Option<String>,
    modo: Option<Modo>,
    modelo: Option<String>,
    fixada: Option<bool>,
    arquivada: Option<bool>,
}
#[tauri::command]
fn mudar_thread(app: AppHandle, s: State<App>, thread: String, muda: MudaThread) -> R<()> {
    let MudaThread {
        nome,
        modo,
        modelo,
        fixada,
        arquivada,
    } = muda;
    s.muda(|e| {
        let t = e
            .threads
            .iter_mut()
            .find(|t| t.id == thread)
            .ok_or("Essa conversa nao existe mais")?;
        if let Some(n) = nome.as_deref().map(str::trim).filter(|n| !n.is_empty()) {
            t.nome = n.into();
            t.batizada = true;
        }
        if let Some(x) = modo {
            t.modo = x;
        }
        if let Some(x) = fixada {
            t.fixada = x;
        }
        if let Some(x) = arquivada {
            t.arquivada = x;
        }
        if let Some(m) = &modelo {
            t.modelo = (!m.trim().is_empty()).then(|| m.trim().into());
        }
        Ok(())
    })?;
    // Modelo entra na linha de comando: a conversa fecha e retoma do mesmo ponto na proxima mensagem.
    // O modo troca na hora em quem sabe; nos outros, do mesmo jeito que o modelo.
    let na_hora = modo.is_none_or(|m| {
        s.abertas
            .lock()
            .unwrap()
            .get(&thread)
            .is_none_or(|a| a.sessao.mudar_modo(m).unwrap_or(false))
    });
    if !na_hora || modelo.is_some() {
        fecha_conversas(&app, &s, std::slice::from_ref(&thread));
    }
    let _ = app.emit("estado", ());
    Ok(())
}
#[tauri::command]
fn tirar_thread(app: AppHandle, s: State<App>, thread: String) -> R<()> {
    fecha_conversas(&app, &s, std::slice::from_ref(&thread));
    if thread.chars().all(|c| c.is_ascii_alphanumeric()) {
        let _ = std::fs::remove_dir_all(s.raiz.join("anexos").join(&thread));
    }
    if let Ok(t) = s.thread(&thread) {
        copia::esquece(&app, &t);
    }
    s.muda(|e| {
        e.threads.retain(|t| t.id != thread);
        Ok(())
    })?;
    let _ = app.emit("estado", ());
    Ok(())
}
#[tauri::command(async)]
fn dizer(app: AppHandle, thread: String, texto: String, anexos: Option<Vec<Juntado>>) -> R<()> {
    dizer_a(&app, &thread, &texto, &anexos.unwrap_or_default())
}
#[tauri::command]
fn mudar_gosto(app: AppHandle, s: State<App>, gosto: Value) -> R<()> {
    // So mexe no atalho quando ele mudou: senao um atalho tomado por outro programa viraria aviso a cada escolha.
    let mudou = s.muda(|e| {
        let mudou = e.gosto["atalho"] != gosto["atalho"];
        e.gosto = gosto;
        Ok(mudou)
    })?;
    if mudou { atalhos(&app) } else { Ok(()) }
}
#[tauri::command]
fn versao_do_app(app: AppHandle) -> String {
    app.package_info().version.to_string()
}
/// Fecha o que o app abriu. Quem trabalha na VPS continua la.
fn encerrar(app: &AppHandle) {
    app.state::<App>().abertas.lock().unwrap().clear();
    app.state::<terminal::Terminais>().fechar_tudo();
    app.state::<navegador::Navegadores>().fechar_tudo();
}

/// O atalho de anotar vale em qualquer programa. Combinacao tomada por outro app volta como erro para a tela.
fn atalhos(app: &AppHandle) -> R<()> {
    use tauri_plugin_global_shortcut::GlobalShortcutExt;
    let g = app.global_shortcut();
    let _ = g.unregister_all();
    let a = app.state::<App>().estado.lock().unwrap().gosto["atalho"]
        .as_str()
        .unwrap_or("Ctrl+Alt+Space")
        .to_string();
    if a.is_empty() {
        return Ok(());
    }
    g.on_shortcut(a.as_str(), |app, _, e| {
        if e.state == tauri_plugin_global_shortcut::ShortcutState::Pressed {
            let _ = captura(app);
        }
    })
    .map_err(|_| format!("Outro programa ja usa {a}"))
}
/// A caixinha de anotar: uma janela pequena, por cima de tudo, que some depois.
fn captura(app: &AppHandle) -> tauri::Result<()> {
    if let Some(j) = app.get_webview_window("captura") {
        if j.is_visible()? {
            return j.hide();
        }
        no_alto(app, &j)?;
        j.show()?;
        j.set_focus()?;
        return app.emit_to("captura", "captura", ());
    }
    let b = tauri::WebviewWindowBuilder::new(app, "captura", tauri::WebviewUrl::App("index.html#captura".into()))
        .title("Anotar")
        .inner_size(CAPTURA.0, CAPTURA.1)
        .resizable(false)
        .decorations(false)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(true)
        .browser_accelerator_keys(false);
    // Os cantos redondos sao da tela; a janela em volta nao aparece. No macOS isso pede uma API privada.
    #[cfg(not(target_os = "macos"))]
    let b = b.transparent(true);
    no_alto(app, &b.build()?)
}
/// Largura e altura da barra de anotar, antes de qualquer pergunta.
const CAPTURA: (f64, f64) = (680.0, 64.0);
/// No monitor em que esta o ponteiro, no meio e um pouco acima, onde a barra pode crescer para baixo.
fn no_alto(app: &AppHandle, j: &tauri::WebviewWindow) -> tauri::Result<()> {
    let c = app.cursor_position()?;
    let dentro = |m: &tauri::Monitor| {
        let (p, t) = (m.position(), m.size());
        c.x >= f64::from(p.x)
            && c.y >= f64::from(p.y)
            && c.x < f64::from(p.x) + f64::from(t.width)
            && c.y < f64::from(p.y) + f64::from(t.height)
    };
    let Some(m) = app.available_monitors()?.into_iter().find(dentro).or(app.primary_monitor()?) else {
        return j.center();
    };
    let (p, t) = (m.position(), m.size());
    j.set_position(tauri::PhysicalPosition::new(
        f64::from(p.x) + (f64::from(t.width) - CAPTURA.0 * m.scale_factor()) / 2.0,
        f64::from(p.y) + f64::from(t.height) * 0.24,
    ))
}
#[tauri::command]
fn captura_altura(app: AppHandle, alto: f64) -> R<()> {
    let Some(j) = app.get_webview_window("captura") else {
        return Ok(());
    };
    j.set_size(tauri::LogicalSize::new(CAPTURA.0, alto.clamp(48.0, 400.0)))
        .map_err(|e| e.to_string())
}
#[tauri::command]
fn responder(app: AppHandle, s: State<App>, thread: String, id: String, sim: bool, sempre: Option<bool>, texto: String) -> R<()> {
    s.abertas
        .lock()
        .unwrap()
        .get(&thread)
        .ok_or("A conversa fechou")?
        .sessao
        .responder(&id, sim, sempre.unwrap_or(false))?;
    s.esperam.lock().unwrap().remove(&thread);
    conta(&app, &thread, json!({ "de": "resposta", "sim": sim, "texto": texto }));
    Ok(())
}
#[tauri::command]
fn parar(s: State<App>, thread: String) -> R<()> {
    match s.abertas.lock().unwrap().get(&thread) {
        Some(a) => a.sessao.parar(),
        None => Ok(()),
    }
}
#[tauri::command]
fn mudar_tema(s: State<App>, tema: Value) -> R<()> {
    s.muda(|e| {
        e.tema = tema;
        Ok(())
    })
}
#[tauri::command]
fn mudar_troca(s: State<App>, trocar: bool) -> R<()> {
    s.muda(|e| {
        e.trocar = trocar;
        Ok(())
    })
}

/// Troca a conta (e, se necessario, o proprio provedor) de uma conversa.
#[tauri::command]
fn usar_conta(app: AppHandle, s: State<App>, thread: String, conta_id: String) -> R<()> {
    let t = s.thread(&thread)?;
    let (de, alvo) = {
        let e = s.estado.lock().unwrap();
        let d = |c: &Conta| c.pasta.clone().unwrap_or_else(|| casa(c.agente));
        let origem = e.contas.iter().find(|c| Some(&c.id) == t.conta.as_ref()).map(d);
        let destino = e
            .contas
            .iter()
            .find(|c| c.id == conta_id)
            .cloned()
            .ok_or("Essa conta nao existe mais")?;
        (origem, destino)
    };
    let para = alvo.pasta.clone().unwrap_or_else(|| casa(alvo.agente));
    let mesmo_agente = alvo.agente == t.agente;
    s.abertas.lock().unwrap().remove(&thread);
    let levou = if mesmo_agente {
        match (&t.sessao, de) {
            (Some(x), Some(d)) if d != para => levar_sessao(x, &d, &para),
            _ => true,
        }
    } else {
        false
    };
    s.ocupa(&thread, false);
    s.muda(|e| {
        // Escolher a propria conta ativa e voltar a seguir a escolha geral.
        let segue = e.ativas.get(&alvo.agente) == Some(&alvo.id);
        if let Some(th) = e.threads.iter_mut().find(|th| th.id == thread) {
            th.agente = alvo.agente;
            th.conta = Some(alvo.id.clone());
            th.fixa = !segue;
            if !levou {
                th.sessao = None;
            }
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
            janelas: vec![],
            sem_plano: false,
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
            c.sem_plano = false;
        }
        Ok(())
    })?;
    let _ = app.emit("estado", ());
    Ok(())
}

#[tauri::command]
fn renomear_conta(app: AppHandle, s: State<App>, conta_id: String, nome: String) -> R<()> {
    let limpo = nome.trim().to_string();
    if limpo.is_empty() {
        return Err("Escreva um nome".into());
    }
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
        let agente = e
            .contas
            .iter()
            .find(|c| c.id == conta_id)
            .map(|c| c.agente)
            .ok_or("Conta nao encontrada")?;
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
        if e.contas[pos].padrao {
            return Err("A conta padrao do sistema nao pode ser removida".into());
        }
        let removida = e.contas.remove(pos);
        for t in &mut e.threads {
            if t.conta.as_deref() == Some(&conta_id) {
                t.conta = None;
            }
        }
        e.garantir_padroes();
        Ok(removida.pasta)
    })?;
    if let Some(d) = pasta {
        let _ = std::fs::remove_dir_all(d);
    }
    let _ = app.emit("estado", ());
    Ok(())
}

/// A pagina de um projeto abre dentro da janela, e no Windows recebe a ponte do Tauri.
/// So a tela do Concat manda comandos: qualquer outra origem ouve nao.
fn da_casa(origem: Option<&str>) -> bool {
    origem.is_none_or(|o| {
        matches!(o, "tauri://localhost" | "http://tauri.localhost" | "https://tauri.localhost")
            || (cfg!(dev) && o == "http://localhost:1420")
    })
}
fn so_do_concat(
    faz: impl Fn(tauri::ipc::Invoke) -> bool + Send + Sync + 'static,
) -> impl Fn(tauri::ipc::Invoke) -> bool + Send + Sync + 'static {
    move |i| {
        let o = i.message.headers().get("origin").map(|v| v.to_str().unwrap_or("?").to_string());
        if da_casa(o.as_deref()) {
            return faz(i);
        }
        i.resolver.reject("Esta pagina nao pode mandar no Concat");
        true
    }
}

fn main() {
    // O agente abriu este programa so para falar com o app que ja esta aberto.
    if std::env::args().any(|a| a == "--ferramentas") {
        if let Err(e) = ferramentas::ponte() {
            eprintln!("{e}");
            std::process::exit(1);
        }
        return;
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(j) = app.get_webview_window("main") {
                let _ = j.show();
                let _ = j.unminimize();
                let _ = j.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .register_asynchronous_uri_scheme_protocol("arquivo", saida::arquivo)
        .setup(|app| {
            // A janela nasce aqui, e nao pelo arquivo, para colar sem o navegador perguntar se pode ler a area de transferencia.
            let janela = app
                .config()
                .app
                .windows
                .first()
                .cloned()
                .ok_or("falta a janela em tauri.conf.json")?;
            let raiz = std::env::var_os("CONCAT_DADOS")
                .map(PathBuf::from)
                .map_or_else(|| app.path().app_data_dir(), Ok)?;
            std::fs::create_dir_all(raiz.join("conversas"))?;
            let e = Estado::ler(&raiz);
            let vivas: Vec<String> = e
                .threads
                .iter()
                .filter(|t| marca(&raiz, &t.id).exists())
                .map(|t| t.id.clone())
                .collect();
            // Quem estava no meio do trabalho quando o app fechou diz isso, e a pessoa pode mandar seguir.
            for t in e.threads.iter().filter(|t| indo(&raiz, &t.id).exists()) {
                let _ = std::fs::remove_file(indo(&raiz, &t.id));
                if !vivas.contains(&t.id) {
                    let l = json!({ "de": "aviso", "texto": "Parou porque o Concat fechou", "erro": true, "quando": agora() });
                    estado::anotar(&raiz, &t.id, &l);
                }
            }
            app.manage(rotinas::Rotinas::ler(&raiz));
            app.manage(App {
                estado: Mutex::new(e),
                quadro: Mutex::new(quadro::Quadro::ler(&raiz)),
                raiz,
                abertas: Mutex::default(),
                ocupadas: Mutex::default(),
                esperam: Mutex::default(),
                vez: Mutex::new(0),
            });
            app.manage(atualiza::Atualiza::default());
            app.manage(terminal::Terminais::default());
            app.manage(vigia::Vigia::default());
            app.manage(quadro::Lembretes::default());
            app.manage(navegador::Navegadores::default());
            app.manage(planilha::Planilhas::default());
            app.manage(oficina::Oficinas::default());
            app.manage(filme::Filmes::default());
            app.manage(ferramentas::Perguntas::default());
            let h = app.handle();
            ferramentas::atender(h)?;
            avisos::ouvir(h);
            quadro::vigiar(h.clone());
            rotinas::vigiar(h.clone());
            if let Err(m) = atalhos(h) {
                eprintln!("{m}");
            }
            for t in vivas {
                religar(h.clone(), t);
            }
            tauri::WebviewWindowBuilder::from_config(h, &janela)?
                .enable_clipboard_access()
                .build()?;
            janelas::ao_abrir(h);
            Ok(())
        })
        .on_window_event(|j, e| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = e {
                if j.label() == "main" && janelas::fica(j.app_handle()) {
                    api.prevent_close();
                    let _ = j.hide();
                }
            }
            if let (tauri::WindowEvent::Focused(false), "widget") = (e, j.label()) {
                janelas::soltou(j.app_handle());
            }
            // Fechar a janela principal fecha o app, mesmo com a caixinha de anotar escondida.
            if let tauri::WindowEvent::Destroyed = e {
                if j.label() == "main" {
                    j.app_handle().exit(0);
                }
            }
            if let tauri::WindowEvent::Focused(false) = e {
                if j.label() == "captura" {
                    let _ = j.hide();
                }
            }
        })
        .invoke_handler(so_do_concat(tauri::generate_handler![
            estado,
            sincronizar_contas,
            historico,
            abrir_projeto,
            captura_altura,
            nascer::novo_projeto,
            nascer::onde_nasce,
            renomear_projeto,
            tirar_projeto,
            janelas::widget,
            janelas::mostrar,
            janelas::sair,
            janelas::trabalhando,
            maquinas,
            copia::vps_ver,
            copia::copia_ver,
            copia::copia_levar,
            copia::copia_trazer,
            copia::copia_largar,
            pastas_da_maquina,
            novo_oficio,
            mudar_oficio,
            tirar_oficio,
            nova_thread,
            mudar_thread,
            tirar_thread,
            dizer,
            tentar_de_novo,
            buscar_conversas,
            juntar,
            responder,
            parar,
            mudar_tema,
            mudar_troca,
            mudar_gosto,
            versao_do_app,
            atualiza::versao_nova,
            atualiza::instalar_versao,
            usar_conta,
            selecionar_conta_ativa,
            nova_conta,
            conectar_conta,
            renomear_conta,
            remover_conta,
            projeto::projeto,
            conectores::conectores,
            conectores::conector_por,
            conectores::conector_tirar,
            conectores::conector_entrar,
            vigia::vigiar,
            terminal::interpretadores,
            terminal::terminal_abrir,
            terminal::terminal_escrever,
            terminal::terminal_medir,
            terminal::terminal_fechar,
            quadro::quadro,
            quadro::quadro_entender,
            quadro::quadro_anotar,
            quadro::quadro_mover,
            quadro::quadro_mudar,
            quadro::quadro_tirar,
            quadro::quadro_repor,
            quadro::quadro_adiar,
            quadro::quadro_colunas,
            rotinas::rotinas,
            rotinas::rotina_guardar,
            rotinas::rotina_tirar,
            rotinas::rotina_ja,
            rotinas::rotinas_buscar,
            trazer::orca_ver,
            trazer::trazer,
            trazer::trazer_do_claude,
            banco::banco_consultar,
            banco::banco_tabelas,
            banco::banco_senha,
            ferramentas::responder_pergunta,
            ferramentas::decidir_proposta,
            encaminhar::decidir_encaminhamento,
            navegador::navegador_ver,
            navegador::navegador_largar,
            navegador::navegador_tamanho,
            navegador::navegador_ir,
            navegador::navegador_mao,
            navegador::navegador_apontar,
            navegador::navegador_passos,
            navegador::navegador_teste,
            navegador::navegador_fechar,
            saida::exportar,
            saida::onde_salvar,
            saida::abrir_no_sistema,
            saida::ditar,
            planilha::planilha,
            oficina::oficina,
            oficina::oficina_pinta,
            filme::filme,
            filme::filme_efeitos,
            filme::filme_quadro,
            filme::filme_toca,
            filme::filme_para,
            saida::fazer_pdf,
        ]))
        .build(tauri::generate_context!())
        .expect("o app nao abriu")
        .run(|app, e| {
            if let tauri::RunEvent::Exit = e {
                encerrar(app);
                atualiza::ao_sair(app);
            }
        });
}

#[cfg(test)]
mod tests {
    use super::da_casa;
    #[test]
    fn so_a_tela_do_concat_manda() {
        assert!(da_casa(None) && da_casa(Some("tauri://localhost")) && da_casa(Some("http://tauri.localhost")));
        for o in [
            "null",
            "arquivo://localhost",
            "http://arquivo.localhost",
            "https://exemplo.com",
            "?",
        ] {
            assert!(!da_casa(Some(o)), "{o}");
        }
    }
}
