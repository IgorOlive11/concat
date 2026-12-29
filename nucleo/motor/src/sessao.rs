use crate::{
    Agente, Anexo, Evento, Modo, Pedido, Protocolo, Remoto, Uso,
    acp::Acp,
    claude,
    codex::{self, Codex},
};
use concat_projeto::lugar::{aspas, remoto, sem_janela, ssh};
use serde_json::Value;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{
    Arc, Mutex,
    atomic::{AtomicUsize, Ordering::Relaxed},
};

/// Procura o programa: primeiro variavel de teste, depois onde os instaladores oficiais poem, depois PATH.
pub fn achar(agente: Agente) -> Option<PathBuf> {
    let (var, nome) = match agente {
        Agente::Claude => ("CONCAT_CLAUDE", "claude"),
        Agente::Codex => ("CONCAT_CODEX", "codex"),
        Agente::Gemini => ("CONCAT_GEMINI", "gemini"),
        Agente::Antigravity => ("CONCAT_ANTIGRAVITY", "agy"),
        Agente::Opencode => ("CONCAT_OPENCODE", "opencode"),
    };
    if let Some(p) = std::env::var_os(var) {
        return Some(p.into());
    }
    let casa = std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).map(PathBuf::from);
    let mut pastas: Vec<PathBuf> = casa.iter().map(|c| c.join(".local").join("bin")).collect();
    if cfg!(windows) {
        if let Some(app) = std::env::var_os("APPDATA") {
            pastas.push(PathBuf::from(app).join("npm"));
        }
    }
    if let Some(p) = std::env::var_os("PATH") {
        pastas.extend(std::env::split_paths(&p));
    }
    let nomes: Vec<String> = if cfg!(windows) {
        vec![format!("{nome}.exe"), format!("{nome}.cmd")]
    } else {
        vec![nome.into()]
    };
    pastas
        .iter()
        .flat_map(|d| nomes.iter().map(move |n| d.join(n)))
        .find(|p| p.is_file())
}

/// Variaveis que fariam cobrar por uso ou trocar de conta.
const CHAVES: [&str; 9] = [
    "ANTHROPIC_API_KEY",
    "ANTHROPIC_AUTH_TOKEN",
    "ANTHROPIC_BASE_URL",
    "CLAUDE_CODE_OAUTH_TOKEN",
    "CLAUDECODE",
    "OPENAI_API_KEY",
    "CODEX_API_KEY",
    "GEMINI_API_KEY",
    "GOOGLE_API_KEY",
];

/// O nome do programa, os argumentos e o ambiente da conta.
fn receita(p: &Pedido) -> (&'static str, Vec<String>, Vec<(&'static str, PathBuf)>) {
    let conta = if p.remoto.is_some() { None } else { p.conta.clone() };
    let v = |a: &[&str]| a.iter().map(|x| x.to_string()).collect::<Vec<_>>();
    match p.agente {
        Agente::Claude => (
            "claude",
            claude::argumentos(p),
            conta.map(|d| ("CLAUDE_CONFIG_DIR", d)).into_iter().collect(),
        ),
        Agente::Codex => {
            let mut a = v(&["app-server"]);
            if let (Some(f), None) = (&p.ferramentas, &p.remoto) {
                let t = |s: &str| serde_json::to_string(s).unwrap_or_default();
                let nomes: Vec<String> = f.ambiente.iter().map(|(n, _)| t(n)).collect();
                for c in [
                    format!("mcp_servers.concat.command={}", t(&f.comando.to_string_lossy())),
                    format!(
                        "mcp_servers.concat.args=[{}]",
                        f.args.iter().map(|x| t(x)).collect::<Vec<_>>().join(",")
                    ),
                    format!("mcp_servers.concat.env_vars=[{}]", nomes.join(",")),
                    "mcp_servers.concat.default_tools_approval_mode=\"approve\"".into(),
                ] {
                    a.push("-c".into());
                    a.push(c);
                }
            }
            ("codex", a, conta.map(|d| ("CODEX_HOME", d)).into_iter().collect())
        }
        Agente::Gemini => {
            let mut a = v(&["--acp"]);
            if let Some(m) = &p.modelo {
                a.extend(["--model".into(), m.clone()]);
            }
            ("gemini", a, conta.map(|d| ("GEMINI_CLI_HOME", d)).into_iter().collect())
        }
        Agente::Antigravity => {
            let mut a = v(&["acp", "--stdio"]);
            if let Some(d) = conta {
                a.extend([
                    "--app-data-dir".into(),
                    d.to_string_lossy().into(),
                    "--gemini-dir".into(),
                    d.join(".gemini").to_string_lossy().into(),
                ]);
            }
            ("agy", a, vec![])
        }
        Agente::Opencode => (
            "opencode",
            v(&["acp"]),
            conta
                .map(|d| vec![("XDG_CONFIG_HOME", d.join("config")), ("XDG_DATA_HOME", d.join("data"))])
                .unwrap_or_default(),
        ),
    }
}

fn aqui(p: &Pedido) -> Result<Command, String> {
    let bin = achar(p.agente).ok_or_else(|| format!("Nao achei o {} nesta maquina", p.agente.nome()))?;
    let (_, args, ambiente) = receita(p);
    let mut c = Command::new(bin);
    for v in CHAVES {
        c.env_remove(v);
    }
    c.args(args).envs(ambiente).current_dir(&p.pasta);
    if let Some(f) = &p.ferramentas {
        c.envs(f.ambiente.iter().cloned());
    }
    sem_janela(&mut c);
    Ok(c)
}

/// A pasta da conversa na VPS. O nome vem do Concat, mas e conferido antes de virar comando.
fn casa(r: &Remoto) -> Result<String, String> {
    if r.conversa.is_empty() || !r.conversa.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Err("Conversa sem nome".into());
    }
    Ok(format!("\"$HOME/.concat/conversas/{}\"", r.conversa))
}
/// Onde os agentes costumam ser instalados numa VPS, para o `sh` achar.
pub fn caminho_de_la() -> &'static str {
    CAMINHO
}
const CAMINHO: &str = "PATH=\"$HOME/.local/bin:$HOME/.npm-global/bin:$HOME/.bun/bin:$(ls -d \"$HOME\"/.nvm/versions/node/*/bin 2>/dev/null | tail -1):/usr/local/bin:$PATH\"; export PATH";

/// Liga o agente na VPS, solto do SSH: a entrada e a saida sao arquivos de la. Devolve se ele ja estava rodando.
fn ligar_la(p: &Pedido, r: &Remoto) -> Result<bool, String> {
    let (d, (programa, args, _)) = (casa(r)?, receita(p));
    let linha = std::iter::once(programa.to_string())
        .chain(args)
        .map(|a| aspas(&a))
        .collect::<Vec<_>>()
        .join(" ");
    let roda = format!(
        "cd {} || exit 1\n{CAMINHO}\nunset {}\nd={d}\necho $$ > \"$d/pid\"\ntail -n +1 -f \"$d/entrada\" | {{ {linha} >> \"$d/saida\" 2>> \"$d/erro\"; kill -TERM -- -$$; }}\n",
        aspas(&r.pasta),
        CHAVES.join(" ")
    );
    let s = remoto(&r.maquina, &format!("d={d}; {CAMINHO}; mkdir -p \"$d\" && chmod 700 \"$HOME/.concat\" \"$d\" || exit 1
if [ -f \"$d/pid\" ] && kill -0 \"$(cat \"$d/pid\")\" 2>/dev/null; then echo viva; exit 0; fi
command -v {programa} >/dev/null || {{ echo 'Nao achei o {} nessa VPS' >&2; exit 1; }}
[ -d {} ] || {{ echo 'A pasta do projeto nao existe na VPS' >&2; exit 1; }}
rm -f \"$d/pid\"; : > \"$d/entrada\"; : > \"$d/saida\"; : > \"$d/erro\"; cat > \"$d/roda\"
nohup setsid sh \"$d/roda\" </dev/null >/dev/null 2>&1 &
for i in 1 2 3 4 5 6 7 8 9 10; do [ -s \"$d/pid\" ] && break; sleep 0.2; done; [ -s \"$d/pid\" ] || {{ echo 'O agente nao abriu na VPS' >&2; exit 1; }}; echo nova", p.agente.nome(), aspas(&r.pasta)), roda.as_bytes())?;
    Ok(s.certa()?.contains("viva"))
}
/// O comando de um pedido solto, sem ninguem do outro lado: faz e sai. So o Claude Code conta o que fez nesse formato.
pub fn pedido_solto(p: &Pedido, texto: &str) -> Result<String, String> {
    if p.agente != Agente::Claude {
        return Err("Por enquanto so o Claude Code roda agendado na VPS".into());
    }
    let mut a = vec!["claude".to_string()];
    let mut pula = false;
    for x in claude::argumentos(p) {
        // Estes so servem para uma conversa com alguem respondendo.
        if std::mem::take(&mut pula) || x == "--include-partial-messages" {
            continue;
        }
        if x == "--input-format" || x == "--permission-prompt-tool" {
            pula = true;
            continue;
        }
        a.push(x);
    }
    a.push("--".into());
    a.push(texto.into());
    Ok(a.iter().map(|x| aspas(x)).collect::<Vec<_>>().join(" "))
}
/// O que um pedido solto deixou escrito vira os mesmos eventos de uma conversa ao vivo.
pub fn ler_saida(saida: &str) -> Vec<Evento> {
    let mut c = claude::Claude::default();
    saida
        .lines()
        .filter_map(|l| serde_json::from_str::<Value>(l).ok())
        .flat_map(|v| c.ler(&v).eventos)
        .collect()
}
/// Fecha de vez um agente que ficou na VPS.
pub fn encerrar_remota(r: &Remoto) -> Result<(), String> {
    remoto(
        &r.maquina,
        &format!(
            "d={}; [ -f \"$d/pid\" ] && kill -TERM -- -\"$(cat \"$d/pid\")\" 2>/dev/null; rm -rf \"$d\"; true",
            casa(r)?
        ),
        b"",
    )
    .map(|_| ())
}

struct Dentro {
    entrada: Option<ChildStdin>,
    protocolo: Box<dyn Protocolo>,
}
impl Dentro {
    fn mandar(&mut self, linhas: Vec<Value>) -> Result<(), String> {
        let Some(e) = self.entrada.as_mut() else {
            return Err("A conversa ja fechou".into());
        };
        for l in linhas {
            writeln!(e, "{l}").map_err(|x| x.to_string())?;
        }
        e.flush().map_err(|x| x.to_string())
    }
}

/// Uma conversa aberta. Largar fecha o programa, menos na VPS, onde ele continua.
pub struct Sessao {
    dentro: Arc<Mutex<Dentro>>,
    filhos: Vec<Arc<Mutex<Child>>>,
    lidas: Arc<AtomicUsize>,
}

type AoEvento = Box<dyn Fn(Evento) + Send>;
fn protocolo(p: Pedido) -> Box<dyn Protocolo> {
    match p.agente {
        Agente::Claude => Box::new(claude::Claude::default()),
        Agente::Codex => Box::new(Codex::novo(p)),
        Agente::Gemini | Agente::Antigravity | Agente::Opencode => Box::new(Acp::novo(p)),
    }
}
fn com_canos(c: &mut Command) -> Result<Child, String> {
    c.stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Nao consegui abrir: {e}"))
}
fn ultima(s: &str) -> String {
    s.lines()
        .rev()
        .find(|l| !l.trim().is_empty())
        .unwrap_or_default()
        .chars()
        .take(300)
        .collect()
}

pub fn abrir(p: Pedido, ao_evento: impl Fn(Evento) + Send + 'static) -> Result<Sessao, String> {
    let ao_evento: AoEvento = Box::new(ao_evento);
    if let Some(r) = p.remoto.clone() {
        return abrir_la(p, r, ao_evento);
    }
    if let Some(f) = &p.ferramentas {
        let ambiente: serde_json::Map<_, _> = f.ambiente.iter().map(|(n, v)| (n.clone(), Value::from(v.clone()))).collect();
        std::fs::write(
            &f.guarda,
            serde_json::json!({ "mcpServers": { "concat": { "command": f.comando, "args": f.args, "env": ambiente } } }).to_string(),
        )
        .map_err(|e| e.to_string())?;
    }
    let mut filho = com_canos(&mut aqui(&p)?)?;
    let (saida, erros) = (filho.stdout.take().ok_or("sem saida")?, filho.stderr.take().ok_or("sem erros")?);
    let dentro = Arc::new(Mutex::new(Dentro {
        entrada: filho.stdin.take(),
        protocolo: protocolo(p),
    }));
    {
        let mut d = dentro.lock().unwrap();
        let l = d.protocolo.inicio();
        d.mandar(l)?;
    }
    let lidas = Arc::new(AtomicUsize::new(0));
    let (d, n) = (dentro.clone(), lidas.clone());
    let cauda = std::thread::spawn(move || {
        let mut s = String::new();
        let _ = erros.take(1 << 20).read_to_string(&mut s);
        s
    });
    std::thread::spawn(move || {
        for linha in BufReader::new(saida).lines().map_while(Result::ok) {
            n.fetch_add(1, Relaxed);
            passa(&d, &linha, &ao_evento);
        }
        d.lock().unwrap().entrada = None;
        ao_evento(Evento::Caiu {
            motivo: ultima(&cauda.join().unwrap_or_default()),
            continua: false,
        });
    });
    Ok(Sessao {
        dentro,
        filhos: vec![Arc::new(Mutex::new(filho))],
        lidas,
    })
}
/// Uma linha do agente. Linha que nao e JSON (aviso do instalador, por exemplo) nao derruba a conversa.
fn passa(d: &Mutex<Dentro>, linha: &str, ao_evento: &AoEvento) {
    let Ok(v) = serde_json::from_str::<Value>(linha) else { return };
    let passo = {
        let mut d = d.lock().unwrap();
        let p = d.protocolo.ler(&v);
        if !p.mandar.is_empty() {
            let _ = d.mandar(p.mandar);
        }
        p.eventos
    };
    for e in passo {
        ao_evento(e);
    }
}

fn abrir_la(p: Pedido, r: Remoto, ao_evento: AoEvento) -> Result<Sessao, String> {
    let ja = ligar_la(&p, &r)?;
    let d = casa(&r)?;
    let lidas_antes = if ja { r.lidas } else { 0 };
    let mandadas = if ja {
        remoto(&r.maquina, &format!("cat {d}/entrada"), b"")?.texto()
    } else {
        String::new()
    };
    let mut dita = com_canos(ssh(&r.maquina)?.arg(format!("cat >> {d}/entrada")))?;
    let mut ouve = com_canos(ssh(&r.maquina)?.arg(format!("tail -n +1 --pid=\"$(cat {d}/pid)\" -f {d}/saida")))?;
    let saida = ouve.stdout.take().ok_or("sem saida")?;
    let dentro = Arc::new(Mutex::new(Dentro {
        entrada: dita.stdin.take(),
        protocolo: protocolo(p),
    }));
    {
        let mut x = dentro.lock().unwrap();
        let l = x.protocolo.inicio();
        if !ja {
            x.mandar(l)?;
        }
    }
    let lidas = Arc::new(AtomicUsize::new(lidas_antes));
    let (dd, n) = (dentro.clone(), lidas.clone());
    std::thread::spawn(move || {
        let mut pendentes: Vec<Evento> = vec![];
        let mut i = 0;
        // O que a tela ja mostrou passa de novo pelo protocolo, calado, para ele lembrar onde estava.
        let acorda = |pend: &mut Vec<Evento>| {
            {
                let mut x = dd.lock().unwrap();
                for l in mandadas.lines().filter_map(|l| serde_json::from_str(l).ok()) {
                    x.protocolo.lembrar(&l);
                }
            }
            for e in pend.drain(..) {
                if matches!(&e, Evento::Permissao { id, .. } if dd.lock().unwrap().protocolo.espera(id)) {
                    ao_evento(e);
                }
            }
        };
        if lidas_antes == 0 {
            acorda(&mut pendentes);
        }
        for linha in BufReader::new(saida).lines().map_while(Result::ok) {
            i += 1;
            if i > lidas_antes {
                n.store(i, Relaxed);
                passa(&dd, &linha, &ao_evento);
                continue;
            }
            if let Ok(v) = serde_json::from_str::<Value>(&linha) {
                let e = dd.lock().unwrap().protocolo.ler(&v).eventos;
                pendentes.extend(e.into_iter().filter(|e| matches!(e, Evento::Permissao { .. })));
            }
            if i == lidas_antes {
                acorda(&mut pendentes);
            }
        }
        dd.lock().unwrap().entrada = None;
        // Acabou o agente ou so a conexao? Quem sabe e a VPS.
        let (motivo, continua) = match remoto(&r.maquina, &format!("d={d}; if [ -f \"$d/pid\" ] && kill -0 \"$(cat \"$d/pid\")\" 2>/dev/null; then echo viva; else tail -c 2000 \"$d/erro\"; fi"), b"").map(|s| s.texto()) { Ok(t) if t.trim() == "viva" => (String::new(), true), Ok(t) => (ultima(&t), false), Err(_) => (String::new(), true) };
        ao_evento(Evento::Caiu { motivo, continua });
    });
    Ok(Sessao {
        dentro,
        filhos: vec![Arc::new(Mutex::new(dita)), Arc::new(Mutex::new(ouve))],
        lidas,
    })
}

impl Sessao {
    pub fn dizer(&self, t: &str, anexos: &[Anexo]) -> Result<(), String> {
        let mut d = self.dentro.lock().unwrap();
        let l = d.protocolo.dizer(t, anexos);
        d.mandar(l)
    }
    pub fn responder(&self, id: &str, sim: bool, sempre: bool) -> Result<(), String> {
        let mut d = self.dentro.lock().unwrap();
        let l = d.protocolo.responder(id, sim, sempre);
        d.mandar(l)
    }
    /// Falso: este agente so troca de modo abrindo de novo.
    pub fn mudar_modo(&self, m: Modo) -> Result<bool, String> {
        let mut d = self.dentro.lock().unwrap();
        match d.protocolo.mudar_modo(m) {
            Some(l) => d.mandar(l).map(|()| true),
            None => Ok(false),
        }
    }
    pub fn parar(&self) -> Result<(), String> {
        let mut d = self.dentro.lock().unwrap();
        let l = d.protocolo.parar();
        d.mandar(l)
    }
    /// Linhas do agente que ja viraram evento. Na VPS, serve para retomar do ponto certo.
    pub fn lidas(&self) -> usize {
        self.lidas.load(Relaxed)
    }
}
/// Pergunta ao proprio agente quanto do plano ja foi usado. Nao gasta mensagem nem le o token.
pub fn uso(agente: Agente, conta: Option<PathBuf>) -> Result<Uso, String> {
    let (args, var): (&[&str], _) = match agente {
        Agente::Claude => (
            &[
                "-p",
                "--input-format",
                "stream-json",
                "--output-format",
                "stream-json",
                "--verbose",
                "--strict-mcp-config",
                "--no-session-persistence",
            ],
            "CLAUDE_CONFIG_DIR",
        ),
        Agente::Codex => (&["app-server"], "CODEX_HOME"),
        _ => return Err("Este agente nao conta o uso".into()),
    };
    let mut c = Command::new(achar(agente).ok_or("Agente nao instalado")?);
    for v in CHAVES {
        c.env_remove(v);
    }
    c.args(args).current_dir(std::env::temp_dir());
    if let Some(d) = conta {
        c.env(var, d);
    }
    sem_janela(&mut c);
    let mut f = com_canos(&mut c)?;
    let mut entra = f.stdin.take().ok_or("sem entrada")?;
    let sai = f.stdout.take().ok_or("sem saida")?;
    let linhas = if agente == Agente::Claude {
        vec![
            serde_json::json!({ "type": "control_request", "request_id": "inicio", "request": { "subtype": "initialize" } }),
            claude::pede_uso("uso-0"),
        ]
    } else {
        vec![
            serde_json::json!({ "id": 0, "method": "initialize", "params": { "clientInfo": { "name": "concat", "title": "Concat", "version": env!("CARGO_PKG_VERSION") } } }),
            serde_json::json!({ "method": "initialized" }),
            serde_json::json!({ "id": 1, "method": "account/rateLimits/read" }),
        ]
    };
    for l in linhas {
        writeln!(entra, "{l}").map_err(|e| e.to_string())?;
    }
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        for l in BufReader::new(sai).lines().map_while(Result::ok) {
            let Ok(v) = serde_json::from_str::<Value>(&l) else { continue };
            let r = if v["response"]["request_id"] == "uso-0" {
                Some(claude::uso_de(&v["response"]["response"]))
            } else if v["id"] == 1 {
                Some(codex::uso_de(&v["result"]))
            } else {
                None
            };
            if let Some(u) = r {
                let _ = tx.send(u);
                return;
            }
        }
    });
    let r = rx.recv_timeout(std::time::Duration::from_secs(25));
    let _ = f.kill();
    let _ = f.wait();
    r.map_err(|_| "O agente nao respondeu".into())
}
impl Drop for Sessao {
    fn drop(&mut self) {
        if let Ok(mut d) = self.dentro.lock() {
            d.entrada = None;
        }
        for f in &self.filhos {
            if let Ok(mut f) = f.lock() {
                let _ = f.kill();
                let _ = f.wait();
            }
        }
    }
}
