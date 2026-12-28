use crate::{Agente, Evento, Pedido, Protocolo, acp::Acp, claude, codex::Codex};
use serde_json::Value;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex};

/// Procura o programa: primeiro variavel de teste, depois onde os instaladores oficiais poem, depois PATH.
pub fn achar(agente: Agente) -> Option<PathBuf> {
    let (var, nome) = match agente {
        Agente::Claude => ("CONCAT_CLAUDE", "claude"),
        Agente::Codex => ("CONCAT_CODEX", "codex"),
        Agente::Gemini => ("CONCAT_GEMINI", "gemini"),
        Agente::Antigravity => ("CONCAT_ANTIGRAVITY", "agy"),
        Agente::Opencode => ("CONCAT_OPENCODE", "opencode"),
    };
    if let Some(p) = std::env::var_os(var) { return Some(p.into()); }
    let casa = std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).map(PathBuf::from);
    let mut pastas: Vec<PathBuf> = casa.iter().map(|c| c.join(".local").join("bin")).collect();
    if cfg!(windows) {
        if let Some(app) = std::env::var_os("APPDATA") {
            pastas.push(PathBuf::from(app).join("npm"));
        }
    }
    if let Some(p) = std::env::var_os("PATH") { pastas.extend(std::env::split_paths(&p)); }
    let nomes: Vec<String> = if cfg!(windows) {
        vec![format!("{nome}.exe"), format!("{nome}.cmd")]
    } else {
        vec![nome.into()]
    };
    pastas.iter().flat_map(|d| nomes.iter().map(move |n| d.join(n))).find(|p| p.is_file())
}

/// Sem janela de console e sem variavel que faria cobrar por uso ou trocar de conta.
fn comando(p: &Pedido) -> Result<Command, String> {
    let bin = achar(p.agente).ok_or_else(|| format!("Nao achei o {} nesta maquina", p.agente.nome()))?;
    let mut c = Command::new(bin);
    for v in [
        "ANTHROPIC_API_KEY",
        "ANTHROPIC_AUTH_TOKEN",
        "ANTHROPIC_BASE_URL",
        "CLAUDE_CODE_OAUTH_TOKEN",
        "CLAUDECODE",
        "OPENAI_API_KEY",
        "CODEX_API_KEY",
        "GEMINI_API_KEY",
        "GOOGLE_API_KEY",
    ] {
        c.env_remove(v);
    }
    match p.agente {
        Agente::Claude => {
            c.args(claude::argumentos(p));
            if let Some(d) = &p.conta { c.env("CLAUDE_CONFIG_DIR", d); }
        }
        Agente::Codex => {
            c.arg("app-server");
            if let Some(d) = &p.conta { c.env("CODEX_HOME", d); }
        }
        Agente::Gemini => {
            c.arg("--acp");
            if let Some(m) = &p.modelo { c.args(["--model", m]); }
            if let Some(d) = &p.conta { c.env("GEMINI_CLI_HOME", d); }
        }
        Agente::Antigravity => {
            c.args(["acp", "--stdio"]);
            if let Some(d) = &p.conta {
                c.arg("--app-data-dir").arg(d).arg("--gemini-dir").arg(d.join(".gemini"));
            }
        }
        Agente::Opencode => {
            c.arg("acp");
            if let Some(d) = &p.conta {
                c.env("XDG_CONFIG_HOME", d.join("config")).env("XDG_DATA_HOME", d.join("data"));
            }
        }
    }
    #[cfg(windows)] { use std::os::windows::process::CommandExt; c.creation_flags(0x0800_0000); }
    c.current_dir(&p.pasta).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    Ok(c)
}

struct Dentro { entrada: Option<ChildStdin>, protocolo: Box<dyn Protocolo> }
impl Dentro {
    fn mandar(&mut self, linhas: Vec<Value>) -> Result<(), String> {
        let Some(e) = self.entrada.as_mut() else { return Err("A conversa ja fechou".into()) };
        for l in linhas { writeln!(e, "{l}").map_err(|x| x.to_string())?; }
        e.flush().map_err(|x| x.to_string())
    }
}

/// Uma conversa aberta. Largar fecha o programa.
pub struct Sessao { dentro: Arc<Mutex<Dentro>>, filho: Arc<Mutex<Child>> }

pub fn abrir(p: Pedido, ao_evento: impl Fn(Evento) + Send + 'static) -> Result<Sessao, String> {
    let mut filho = comando(&p)?.spawn().map_err(|e| format!("Nao consegui abrir: {e}"))?;
    let (saida, erros) = (filho.stdout.take().ok_or("sem saida")?, filho.stderr.take().ok_or("sem erros")?);
    let protocolo: Box<dyn Protocolo> = match p.agente {
        Agente::Claude => Box::new(claude::Claude::default()),
        Agente::Codex => Box::new(Codex::novo(p)),
        Agente::Gemini | Agente::Antigravity | Agente::Opencode => Box::new(Acp::novo(p)),
    };
    let dentro = Arc::new(Mutex::new(Dentro { entrada: filho.stdin.take(), protocolo }));
    { let mut d = dentro.lock().unwrap(); let l = d.protocolo.inicio(); d.mandar(l)?; }
    let filho = Arc::new(Mutex::new(filho));
    let d = dentro.clone();
    let cauda = std::thread::spawn(move || { let mut s = String::new(); let _ = erros.take(1 << 20).read_to_string(&mut s); s });
    std::thread::spawn(move || {
        for linha in BufReader::new(saida).lines().map_while(Result::ok) {
            // Linha que nao e JSON (aviso do instalador, por exemplo) nao derruba a conversa.
            let Ok(v) = serde_json::from_str::<Value>(&linha) else { continue };
            let passo = { let mut d = d.lock().unwrap(); let p = d.protocolo.ler(&v); if !p.mandar.is_empty() { let _ = d.mandar(p.mandar); } p.eventos };
            for e in passo { ao_evento(e); }
        }
        d.lock().unwrap().entrada = None;
        let motivo = cauda.join().unwrap_or_default().lines().rev().find(|l| !l.trim().is_empty()).unwrap_or_default().chars().take(300).collect();
        ao_evento(Evento::Caiu { motivo });
    });
    Ok(Sessao { dentro, filho })
}

impl Sessao {
    pub fn dizer(&self, t: &str) -> Result<(), String> { let mut d = self.dentro.lock().unwrap(); let l = d.protocolo.dizer(t); d.mandar(l) }
    pub fn responder(&self, id: &str, sim: bool) -> Result<(), String> { let mut d = self.dentro.lock().unwrap(); let l = d.protocolo.responder(id, sim); d.mandar(l) }
    pub fn parar(&self) -> Result<(), String> { let mut d = self.dentro.lock().unwrap(); let l = d.protocolo.parar(); d.mandar(l) }
}
impl Drop for Sessao { fn drop(&mut self) { if let Ok(mut d) = self.dentro.lock() { d.entrada = None; } if let Ok(mut f) = self.filho.lock() { let _ = f.kill(); let _ = f.wait(); } } }
