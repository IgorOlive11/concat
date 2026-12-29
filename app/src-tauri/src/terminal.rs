//! Terminal de verdade, aqui ou na VPS. Tambem abre o login dos agentes que fazem perguntas no terminal.
use crate::{App, R, contas};
use concat_motor::Agente;
use concat_projeto::{
    Lugar,
    lugar::{achar, aspas, maquina_valida},
};
use portable_pty::{ChildKiller, CommandBuilder, MasterPty, PtySize, native_pty_system};
use std::{
    collections::HashMap,
    io::{Read, Write},
    sync::Mutex,
};
use tauri::{
    AppHandle, Emitter, Manager, State,
    ipc::{Channel, InvokeResponseBody},
};

pub struct Aberto {
    mestre: Box<dyn MasterPty + Send>,
    escreve: Box<dyn Write + Send>,
    mata: Box<dyn ChildKiller + Send + Sync>,
}
#[derive(Default)]
pub struct Terminais(Mutex<HashMap<String, Aberto>>);
fn tamanho(colunas: u16, linhas: u16) -> PtySize {
    PtySize {
        rows: linhas.max(2),
        cols: colunas.max(10),
        pixel_width: 0,
        pixel_height: 0,
    }
}

/// O `wsl.exe` vem em todo Windows, mesmo sem nenhum Linux: sem um instalado, ele so oferece a instalacao.
fn tem_linux() -> bool {
    let Some(p) = achar("wsl") else { return false };
    let mut c = std::process::Command::new(p);
    c.args(["--list", "--quiet"]).stdin(std::process::Stdio::null());
    concat_projeto::lugar::sem_janela(&mut c);
    // A saida vem em UTF-16; basta saber se ha algum nome nela.
    c.output()
        .is_ok_and(|s| s.status.success() && s.stdout.iter().any(u8::is_ascii_alphanumeric))
}

/// Os interpretadores que existem nesta maquina, o melhor primeiro.
#[tauri::command]
pub fn interpretadores() -> Vec<(String, String)> {
    let lista: &[(&str, &str)] = if cfg!(windows) {
        &[
            ("PowerShell", "pwsh"),
            ("Windows PowerShell", "powershell"),
            ("Prompt", "cmd"),
            ("WSL", "wsl"),
            ("Git Bash", r"C:\Program Files\Git\bin\bash.exe"),
        ]
    } else {
        &[("zsh", "zsh"), ("bash", "bash"), ("fish", "fish")]
    };
    let mut v: Vec<(String, String)> = lista
        .iter()
        .filter(|(n, _)| *n != "WSL" || tem_linux())
        .filter_map(|(n, p)| achar(p).map(|c| (n.to_string(), c.to_string_lossy().into())))
        .collect();
    if let Ok(s) = std::env::var("SHELL") {
        if let Some(i) = v
            .iter()
            .position(|(_, c)| *c == s || c.ends_with(s.rsplit('/').next().unwrap_or("?")))
        {
            let x = v.remove(i);
            v.insert(0, x);
        }
    }
    v
}

/// `entrar`: abre o login do agente em vez de um interpretador. `maquina`: um SSH solto, antes de existir projeto la.
#[tauri::command(async)]
#[allow(clippy::too_many_arguments)]
pub fn terminal_abrir(
    app: AppHandle,
    s: State<App>,
    id: String,
    projeto: Option<String>,
    maquina: Option<String>,
    interpretador: Option<String>,
    entrar: Option<(Agente, Option<String>)>,
    comando: Option<String>,
    colunas: u16,
    linhas: u16,
    saida: Channel<InvokeResponseBody>,
) -> R<()> {
    let l = match (&projeto, maquina) {
        (_, Some(m)) => Some(Lugar::Ssh {
            maquina: m,
            pasta: ".".into(),
        }),
        (Some(p), _) => Some(crate::projeto::lugar(&s, p)?),
        _ => None,
    };
    let mut c = match &l {
        Some(Lugar::Ssh { maquina, pasta }) => {
            if !maquina_valida(maquina) {
                return Err("Esse nome de maquina nao serve".into());
            }
            let mut c = CommandBuilder::new(achar("ssh").ok_or("Instale o OpenSSH nesta maquina")?);
            c.arg("-t");
            let (m, porta) = maquina
                .rsplit_once(':')
                .filter(|(m, p)| !m.contains(':') && p.parse::<u16>().is_ok())
                .map_or((maquina.as_str(), None), |(m, p)| (m, Some(p)));
            if let Some(p) = porta {
                c.args(["-p", p]);
            }
            let faz = if let Some((a, _)) = &entrar {
                contas::comando_de_login(*a).join(" ")
            } else {
                comando.clone().unwrap_or_else(|| "exec \"${SHELL:-sh}\" -l".into())
            };
            c.args(["--", m, &format!("cd {} 2>/dev/null; {faz}", aspas(pasta))]);
            c
        }
        _ => {
            let mut c = if let Some((a, conta)) = &entrar {
                let pasta = conta.as_ref().and_then(|c| {
                    s.estado
                        .lock()
                        .unwrap()
                        .contas
                        .iter()
                        .find(|x| x.id == *c)
                        .and_then(|x| x.pasta.clone())
                });
                contas::login_no_terminal(*a, pasta.as_deref())?
            } else {
                let i = interpretador
                    .filter(|i| interpretadores().iter().any(|(_, c)| c == i))
                    .or_else(|| interpretadores().first().map(|(_, c)| c.clone()))
                    .ok_or("Nao achei um interpretador nesta maquina")?;
                let mut c = CommandBuilder::new(&i);
                if let Some(x) = &comando {
                    if i.to_lowercase().contains("powershell") || i.to_lowercase().contains("pwsh") {
                        c.args(["-NoLogo", "-NoExit", "-Command", x]);
                    } else if i.to_lowercase().ends_with("cmd.exe") {
                        c.args(["/K", x]);
                    } else {
                        c.args(["-c", &format!("{x}; exec \"$0\"")]);
                    }
                }
                c
            };
            if let Some(Lugar::Local { pasta }) = &l {
                c.cwd(pasta);
            }
            c
        }
    };
    c.env("TERM", "xterm-256color");
    c.env("COLORTERM", "truecolor");
    c.env("TERM_PROGRAM", "Concat");
    let par = native_pty_system().openpty(tamanho(colunas, linhas)).map_err(|e| e.to_string())?;
    let mut filho = par.slave.spawn_command(c).map_err(|e| format!("Nao consegui abrir: {e}"))?;
    drop(par.slave);
    let mut le = par.master.try_clone_reader().map_err(|e| e.to_string())?;
    let escreve = par.master.take_writer().map_err(|e| e.to_string())?;
    app.state::<Terminais>().0.lock().unwrap().insert(
        id.clone(),
        Aberto {
            mestre: par.master,
            escreve,
            mata: filho.clone_killer(),
        },
    );
    std::thread::spawn(move || {
        let mut b = [0u8; 16 << 10];
        while let Ok(n) = le.read(&mut b) {
            if n == 0 || saida.send(InvokeResponseBody::Raw(b[..n].to_vec())).is_err() {
                break;
            }
        }
    });
    // No Windows a leitura so acaba quando o terminal fecha: quem avisa o fim e o processo.
    std::thread::spawn(move || {
        let ok = filho.wait().is_ok_and(|s| s.success());
        app.state::<Terminais>().0.lock().unwrap().remove(&id);
        let _ = app.emit("terminal-fim", (id, ok));
    });
    Ok(())
}
#[tauri::command]
pub fn terminal_escrever(t: State<Terminais>, id: String, dados: String) -> R<()> {
    let mut t = t.0.lock().unwrap();
    let a = t.get_mut(&id).ok_or("Esse terminal fechou")?;
    a.escreve
        .write_all(dados.as_bytes())
        .and_then(|()| a.escreve.flush())
        .map_err(|e| e.to_string())
}
#[tauri::command]
pub fn terminal_medir(t: State<Terminais>, id: String, colunas: u16, linhas: u16) -> R<()> {
    if let Some(a) = t.0.lock().unwrap().get(&id) {
        a.mestre.resize(tamanho(colunas, linhas)).map_err(|e| e.to_string())?;
    }
    Ok(())
}
#[tauri::command]
pub fn terminal_fechar(t: State<Terminais>, id: String) {
    if let Some(mut a) = t.0.lock().unwrap().remove(&id) {
        let _ = a.mata.kill();
    }
}
impl Terminais {
    pub fn fechar_tudo(&self) {
        for (_, mut a) in self.0.lock().unwrap().drain() {
            let _ = a.mata.kill();
        }
    }
}
