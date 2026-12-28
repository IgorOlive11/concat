//! Onde o projeto mora. Local roda direto; na VPS, o mesmo comando vai pelo `ssh` da pessoa, com as chaves dela.
use crate::{R, motivo};
use base64::{Engine, engine::general_purpose::STANDARD as B64};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    io::{BufRead, BufReader, Read, Write},
    path::{Path, PathBuf},
    process::{Child, ChildStdin, ChildStdout, Command, Stdio},
    sync::{Arc, LazyLock, Mutex},
};

#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Lugar {
    Local {
        pasta: PathBuf,
    },
    /// `maquina` e um nome do `~/.ssh/config` ou `pessoa@endereco`.
    Ssh {
        maquina: String,
        pasta: String,
    },
}

#[derive(Clone, Debug, Default)]
pub struct Saida {
    pub codigo: i32,
    pub saida: Vec<u8>,
    pub erro: String,
}
impl Saida {
    pub fn texto(&self) -> String {
        String::from_utf8_lossy(&self.saida).into_owned()
    }
    /// A saida, ou o motivo de ter falhado.
    pub fn certa(self) -> R<String> {
        if self.codigo == 0 {
            Ok(self.texto())
        } else {
            Err(motivo(
                if self.erro.trim().is_empty() {
                    std::str::from_utf8(&self.saida).unwrap_or("")
                } else {
                    &self.erro
                },
                "O comando falhou",
            ))
        }
    }
}

pub fn sem_janela(c: &mut Command) -> &mut Command {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000);
    }
    c
}

/// Entre aspas simples para o `sh` da VPS. Nada dentro vira comando.
pub fn aspas(s: &str) -> String {
    format!("'{}'", s.replace('\'', r"'\''"))
}

/// Nome de maquina que nao pode virar opcao do ssh nem comando.
pub fn maquina_valida(m: &str) -> bool {
    !m.is_empty() && !m.starts_with('-') && m.len() < 256 && m.chars().all(|c| c.is_ascii_alphanumeric() || "._-@:[]".contains(c))
}

/// Base de todo `ssh`: nunca pergunta nada escondido e cai se a rede sumir.
pub fn ssh(maquina: &str) -> R<Command> {
    if !maquina_valida(maquina) {
        return Err("Esse nome de maquina nao serve".into());
    }
    let mut c = Command::new(std::env::var_os("CONCAT_SSH").unwrap_or_else(|| "ssh".into()));
    c.args([
        "-o",
        "BatchMode=yes",
        "-o",
        "ConnectTimeout=12",
        "-o",
        "ServerAliveInterval=15",
        "-o",
        "ServerAliveCountMax=3",
    ]);
    // Porta no fim do endereco: `pessoa@endereco:2222`.
    match maquina.rsplit_once(':') {
        Some((m, p)) if !m.contains(':') && p.parse::<u16>().is_ok() => {
            c.args(["-p", p, "--", m]);
        }
        _ => {
            c.args(["--", maquina]);
        }
    }
    sem_janela(&mut c);
    Ok(c)
}

/// Um `sh` aberto na VPS que atende varios pedidos, para nao abrir uma conexao por arquivo.
struct Linha {
    filho: Child,
    entrada: ChildStdin,
    saida: BufReader<ChildStdout>,
}
impl Drop for Linha {
    fn drop(&mut self) {
        let _ = self.filho.kill();
        let _ = self.filho.wait();
    }
}
type Vaga = Arc<Mutex<Option<Linha>>>;
static LINHAS: LazyLock<Mutex<HashMap<String, Vaga>>> = LazyLock::new(Mutex::default);

impl Linha {
    fn abrir(maquina: &str) -> R<Self> {
        let mut filho = ssh(maquina)?
            .arg("exec sh")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| format!("Nao consegui abrir o ssh: {e}"))?;
        let (entrada, saida, mut erro) = (
            filho.stdin.take().ok_or("sem entrada")?,
            BufReader::new(filho.stdout.take().ok_or("sem saida")?),
            filho.stderr.take().ok_or("sem erro")?,
        );
        let mut l = Linha { filho, entrada, saida };
        // Um eco prova que a conexao abriu; sem ele, o motivo esta no erro do ssh.
        if l.pede("echo ok", b"").is_err() {
            let _ = l.filho.kill();
            let mut m = String::new();
            let _ = erro.read_to_string(&mut m);
            return Err(motivo(&m, "Nao consegui entrar nessa maquina"));
        }
        std::thread::spawn(move || {
            let _ = std::io::copy(&mut erro, &mut std::io::sink());
        });
        Ok(l)
    }
    /// A entrada e a saida viajam em base64, para nenhum byte se confundir com a marca do fim.
    fn pede(&mut self, comando: &str, dados: &[u8]) -> Result<Saida, ()> {
        let roteiro = format!(
            "d=$(mktemp -d) || exit 9\nbase64 -d > \"$d/i\" <<'FIM_CONCAT'\n{}\nFIM_CONCAT\n( {comando}\n) < \"$d/i\" > \"$d/o\" 2> \"$d/e\"; c=$?\nbase64 < \"$d/o\"; echo '#'; base64 < \"$d/e\"; echo \"#$c\"; rm -rf \"$d\"\n",
            dobra(&B64.encode(dados))
        );
        self.entrada
            .write_all(roteiro.as_bytes())
            .and_then(|()| self.entrada.flush())
            .map_err(|_| ())?;
        let (mut partes, mut atual, mut linha) = (vec![], String::new(), String::new());
        loop {
            linha.clear();
            if self.saida.read_line(&mut linha).map_err(|_| ())? == 0 {
                return Err(());
            }
            let l = linha.trim_end();
            if let Some(c) = l.strip_prefix('#') {
                partes.push(B64.decode(std::mem::take(&mut atual)).unwrap_or_default());
                if partes.len() == 2 {
                    let erro = String::from_utf8_lossy(&partes.pop().unwrap_or_default()).into_owned();
                    return Ok(Saida {
                        codigo: c.parse().unwrap_or(1),
                        saida: partes.pop().unwrap_or_default(),
                        erro,
                    });
                }
            } else {
                atual.push_str(l);
            }
        }
    }
}
fn dobra(s: &str) -> String {
    s.as_bytes()
        .chunks(76)
        .map(|c| std::str::from_utf8(c).unwrap_or(""))
        .collect::<Vec<_>>()
        .join("\n")
}

/// Roda um pedaco de `sh` na VPS. Se a linha caiu, abre outra uma vez.
pub fn remoto(maquina: &str, comando: &str, dados: &[u8]) -> R<Saida> {
    let vaga = LINHAS.lock().unwrap().entry(maquina.into()).or_default().clone();
    let mut v = vaga.lock().unwrap();
    for tentativa in 0..2 {
        if v.is_none() {
            *v = Some(Linha::abrir(maquina)?);
        }
        match v.as_mut().map(|l| l.pede(comando, dados)) {
            Some(Ok(s)) => return Ok(s),
            _ => {
                *v = None;
                if tentativa == 1 {
                    break;
                }
            }
        }
    }
    Err("A conexao com a VPS caiu".into())
}

impl Lugar {
    pub fn local(p: impl Into<PathBuf>) -> Self {
        Lugar::Local { pasta: p.into() }
    }
    pub fn raiz(&self) -> String {
        match self {
            Lugar::Local { pasta } => pasta.to_string_lossy().into(),
            Lugar::Ssh { pasta, .. } => pasta.clone(),
        }
    }
    pub fn eh_local(&self) -> bool {
        matches!(self, Lugar::Local { .. })
    }

    /// Roda um programa dentro da pasta do projeto.
    pub fn roda(&self, programa: &str, args: &[&str], dados: &[u8]) -> R<Saida> {
        match self {
            Lugar::Local { pasta } => {
                let mut c = Command::new(achar(programa).unwrap_or_else(|| programa.into()));
                sem_janela(&mut c);
                let mut f = c
                    .args(args)
                    .current_dir(pasta)
                    .env("GIT_TERMINAL_PROMPT", "0")
                    .env("LC_ALL", "C.UTF-8")
                    .stdin(Stdio::piped())
                    .stdout(Stdio::piped())
                    .stderr(Stdio::piped())
                    .spawn()
                    .map_err(|e| {
                        if e.kind() == std::io::ErrorKind::NotFound {
                            format!("Instale o {programa} nesta maquina")
                        } else {
                            e.to_string()
                        }
                    })?;
                let mut entrada = f.stdin.take().ok_or("sem entrada")?;
                let d = dados.to_vec();
                let t = std::thread::spawn(move || {
                    let _ = entrada.write_all(&d);
                });
                let o = f.wait_with_output().map_err(|e| e.to_string())?;
                let _ = t.join();
                Ok(Saida {
                    codigo: o.status.code().unwrap_or(1),
                    saida: o.stdout,
                    erro: String::from_utf8_lossy(&o.stderr).into(),
                })
            }
            Lugar::Ssh { maquina, pasta } => {
                let linha = std::iter::once(programa)
                    .chain(args.iter().copied())
                    .map(aspas)
                    .collect::<Vec<_>>()
                    .join(" ");
                remoto(
                    maquina,
                    &format!("cd {} && GIT_TERMINAL_PROMPT=0 LC_ALL=C.UTF-8 {linha}", aspas(pasta)),
                    dados,
                )
            }
        }
    }
}

/// Procura um programa como o terminal da pessoa acharia, com as extensoes do Windows.
pub fn achar(programa: &str) -> Option<PathBuf> {
    let p = Path::new(programa);
    if p.components().count() > 1 {
        return p.is_file().then(|| p.into());
    }
    let casa = std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).map(PathBuf::from);
    let mut pastas: Vec<PathBuf> = std::env::var_os("PATH")
        .map(|v| std::env::split_paths(&v).collect())
        .unwrap_or_default();
    if let Some(c) = casa {
        pastas.push(c.join(".local").join("bin"));
        pastas.push(c.join(".cargo").join("bin"));
    }
    if cfg!(windows) {
        if let Some(a) = std::env::var_os("APPDATA") {
            pastas.push(PathBuf::from(a).join("npm"));
        }
        if let Some(a) = std::env::var_os("ProgramFiles") {
            let a = PathBuf::from(a);
            pastas.push(a.join("Git").join("cmd"));
            pastas.push(a.join("GitHub CLI"));
        }
    }
    let fins: &[&str] = if cfg!(windows) { &[".exe", ".cmd", ".bat"] } else { &[""] };
    pastas
        .iter()
        .flat_map(|d| fins.iter().map(move |f| d.join(format!("{programa}{f}"))))
        .find(|c| c.is_file())
}

/// Maquinas que a pessoa ja tem no `~/.ssh/config`. So nomes; nenhuma chave e lida.
pub fn maquinas(config: &str) -> Vec<String> {
    config
        .lines()
        .filter_map(|l| l.trim().split_once(|c: char| c.is_whitespace() || c == '='))
        .filter(|(k, _)| k.eq_ignore_ascii_case("host"))
        .flat_map(|(_, v)| v.split_whitespace())
        .filter(|h| !h.contains(['*', '?', '!']) && maquina_valida(h))
        .map(String::from)
        .collect()
}

#[cfg(test)]
mod testes {
    use super::*;
    #[test]
    fn aspas_seguram_qualquer_texto() {
        assert_eq!(aspas("a'b; rm -rf /"), r"'a'\''b; rm -rf /'");
    }
    #[test]
    fn maquina_nao_vira_opcao() {
        assert!(maquina_valida("eu@casa.exemplo:2222"));
        for r in ["-oProxyCommand=x", "a b", "a;b", "$(x)", ""] {
            assert!(!maquina_valida(r), "{r}");
        }
    }
    #[test]
    fn le_maquinas_sem_curinga() {
        assert_eq!(
            maquinas("Host vps outra\n  HostName 1.2.3.4\nHost *\n  User x\nhost=casa"),
            ["vps", "outra", "casa"]
        );
    }
    #[cfg(unix)]
    #[test]
    fn mesmo_resultado_por_ssh() {
        // Um "ssh" de mentira que so roda o sh daqui: prova o protocolo sem precisar de rede.
        use std::os::unix::fs::PermissionsExt;
        let d = std::env::temp_dir().join(format!("concat-ssh-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        let f = d.join("ssh");
        std::fs::write(&f, "#!/bin/sh\nexec sh\n").unwrap();
        std::fs::set_permissions(&f, std::fs::Permissions::from_mode(0o755)).unwrap();
        unsafe {
            std::env::set_var("CONCAT_SSH", &f);
        }
        let l = Lugar::Ssh {
            maquina: "vps".into(),
            pasta: d.to_string_lossy().into(),
        };
        let bytes: Vec<u8> = (0..=255).cycle().take(9000).collect();
        assert_eq!(l.roda("cat", &[], &bytes).unwrap().saida, bytes);
        assert_eq!(
            l.roda("printf", &["%s", "ol\u{e1} '#' $HOME"], b"").unwrap().texto(),
            "ol\u{e1} '#' $HOME"
        );
        let r = l.roda("ls", &["nao-existe"], b"").unwrap();
        assert_ne!(r.codigo, 0);
        assert!(r.certa().unwrap_err().contains("nao-existe"));
        crate::arquivos::escrever(&l, "a/b.txt", "um\ndois", None).unwrap();
        assert_eq!(crate::arquivos::ler(&l, "a/b.txt").unwrap().texto.as_deref(), Some("um\ndois"));
        assert_eq!(
            crate::arquivos::listar(&l, "")
                .unwrap()
                .iter()
                .map(|e| e.nome.as_str())
                .collect::<Vec<_>>(),
            ["a", "ssh"]
        );
        assert_eq!(crate::arquivos::buscar(&l, "dois", false, false, "").unwrap().len(), 1);
        let _ = std::fs::remove_dir_all(d);
    }
}
