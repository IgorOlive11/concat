//! Descoberta de contas autenticadas e abertura do login oficial de cada provedor.
//! O Concat nunca pede senha, token ou chave de API: tudo acontece no fluxo oficial do programa.
use concat_motor::{Agente, achar};
use serde_json::Value;
use std::{
    fs,
    path::{Path, PathBuf},
    process::{Command, Stdio},
};

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Perfil {
    pub conectada: bool,
    pub email: Option<String>,
    pub organizacao: Option<String>,
    pub plano: Option<String>,
    pub usado: Option<u8>,
    pub volta: Option<i64>,
}

pub fn home_usuario() -> PathBuf {
    PathBuf::from(std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).unwrap_or_default())
}

pub fn casa(agente: Agente) -> PathBuf {
    let h = home_usuario();
    match agente {
        Agente::Claude => h.join(".claude"),
        Agente::Codex => h.join(".codex"),
        Agente::Gemini => h.join(".gemini"),
        Agente::Antigravity => h.join(".gemini"),
        Agente::Opencode => {
            // O OpenCode segue o padrao XDG em todo sistema, inclusive no Windows.
            std::env::var_os("XDG_DATA_HOME")
                .map(PathBuf::from)
                .unwrap_or_else(|| h.join(".local").join("share"))
                .join("opencode")
        }
    }
}

fn sem_janela(c: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000);
    }
    #[cfg(not(windows))]
    {
        let _ = c;
    }
}

fn limpa_chaves(c: &mut Command) {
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
}

/// O programa do agente, sem janela e sem as chaves que cobrariam por uso.
pub fn programa(a: Agente) -> Result<Command, String> {
    let mut c = Command::new(achar(a).ok_or_else(|| format!("Instale o {} nesta maquina", a.nome()))?);
    limpa_chaves(&mut c);
    sem_janela(&mut c);
    Ok(c)
}
fn capitaliza_plano(s: &str) -> Option<String> {
    let limpo = s.trim();
    if limpo.is_empty() {
        return None;
    }
    let formatado = match limpo.to_lowercase().as_str() {
        "pro" => "Pro".into(),
        "max" => "Max".into(),
        "plus" => "Plus".into(),
        "team" => "Team".into(),
        "enterprise" => "Enterprise".into(),
        "free" => "Gratuito".into(),
        outro => {
            let mut cs = outro.chars();
            match cs.next() {
                Some(p) => p.to_uppercase().collect::<String>() + cs.as_str(),
                None => return None,
            }
        }
    };
    Some(formatado)
}

fn le_json(p: &Path) -> Option<Value> {
    let txt = fs::read_to_string(p).ok()?;
    serde_json::from_str(&txt).ok()
}

/// Decodifica base64url sem dependencias extras para ler apenas o payload publico do JWT (email/plano).
fn base64url_decode(s: &str) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(s.len() * 3 / 4);
    let mut buf: u32 = 0;
    let mut bits: u8 = 0;
    for b in s.bytes() {
        let v = match b {
            b'A'..=b'Z' => b - b'A',
            b'a'..=b'z' => b - b'a' + 26,
            b'0'..=b'9' => b - b'0' + 52,
            b'-' | b'+' => 62,
            b'_' | b'/' => 63,
            b'=' | b'\n' | b'\r' | b' ' => continue,
            _ => return None,
        };
        buf = (buf << 6) | u32::from(v);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((buf >> bits) as u8);
        }
    }
    Some(out)
}

fn jwt_payload(token: &str) -> Option<Value> {
    let parte = token.split('.').nth(1)?;
    let bytes = base64url_decode(parte)?;
    serde_json::from_slice(&bytes).ok()
}

fn inspeciona_claude(pasta: Option<&Path>) -> Perfil {
    if let Some(bin) = achar(Agente::Claude) {
        let mut c = Command::new(bin);
        limpa_chaves(&mut c);
        c.args(["auth", "status", "--json"]);
        if let Some(d) = pasta {
            c.env("CLAUDE_CONFIG_DIR", d);
        }
        sem_janela(&mut c);
        if let Ok(out) = c.stdin(Stdio::null()).output() {
            if let Ok(v) = serde_json::from_slice::<Value>(&out.stdout) {
                let conectada = v["loggedIn"].as_bool().unwrap_or(false);
                let email = v["email"].as_str().map(str::trim).filter(|s| !s.is_empty()).map(String::from);
                let organizacao = v["orgName"].as_str().map(str::trim).filter(|s| !s.is_empty()).map(String::from);
                let plano = v["subscriptionType"].as_str().and_then(capitaliza_plano);
                return Perfil {
                    conectada,
                    email,
                    organizacao,
                    plano,
                    usado: None,
                    volta: None,
                };
            }
        }
    }
    inspeciona_claude_arquivos(pasta)
}

fn inspeciona_claude_arquivos(pasta: Option<&Path>) -> Perfil {
    let base = pasta.map(PathBuf::from).unwrap_or_else(|| casa(Agente::Claude));
    let candidatos = [base.join(".claude.json"), home_usuario().join(".claude.json")];
    for arq in candidatos.iter().take(if pasta.is_some() { 1 } else { 2 }) {
        if let Some(v) = le_json(arq) {
            if let Some(conta) = v.get("oauthAccount") {
                let email = conta["emailAddress"]
                    .as_str()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(String::from);
                let organizacao = conta["organizationName"]
                    .as_str()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(String::from);
                let plano = conta["billingType"]
                    .as_str()
                    .or_else(|| conta["organizationRole"].as_str())
                    .and_then(capitaliza_plano);
                if email.is_some() {
                    return Perfil {
                        conectada: true,
                        email,
                        organizacao,
                        plano,
                        usado: None,
                        volta: None,
                    };
                }
            }
        }
    }
    let cred = base.join(".credentials.json").is_file();
    Perfil {
        conectada: cred,
        ..Default::default()
    }
}

fn inspeciona_codex(pasta: Option<&Path>) -> Perfil {
    let base = pasta.map(PathBuf::from).unwrap_or_else(|| casa(Agente::Codex));
    let Some(v) = le_json(&base.join("auth.json")) else {
        return Perfil::default();
    };
    let id_token = v.pointer("/tokens/id_token").and_then(Value::as_str);
    let access_token = v.pointer("/tokens/access_token").and_then(Value::as_str);
    let conectada = id_token.is_some() || access_token.is_some();
    let mut email = None;
    let mut plano = None;
    if let Some(tok) = id_token {
        if let Some(p) = jwt_payload(tok) {
            email = p["email"].as_str().map(str::trim).filter(|s| !s.is_empty()).map(String::from);
            plano = p
                .pointer("/https:~1~1api.openai.com~1auth/chatgpt_plan_type")
                .and_then(Value::as_str)
                .and_then(capitaliza_plano);
        }
    }
    Perfil {
        conectada,
        email,
        organizacao: None,
        plano,
        usado: None,
        volta: None,
    }
}

fn inspeciona_gemini(pasta: Option<&Path>) -> Perfil {
    let base = match pasta {
        Some(d) => d.join(".gemini"),
        None => casa(Agente::Gemini),
    };
    let mut email = None;
    if let Some(v) = le_json(&base.join("google_accounts.json")) {
        email = v["active"].as_str().map(str::trim).filter(|s| !s.is_empty()).map(String::from);
    }
    let cred = base.join("oauth_creds.json").is_file() || email.is_some();
    Perfil {
        conectada: cred,
        email,
        organizacao: None,
        plano: None,
        usado: None,
        volta: None,
    }
}

fn inspeciona_antigravity(pasta: Option<&Path>) -> Perfil {
    let mut perfil = inspeciona_gemini(pasta);
    if pasta.is_none() {
        if let Some(bin) = achar(Agente::Antigravity) {
            let mut c = Command::new(bin);
            limpa_chaves(&mut c);
            c.args(["usage", "--json"]);
            sem_janela(&mut c);
            if let Ok(out) = c.stdin(Stdio::null()).output() {
                if out.status.success() {
                    if let Ok(v) = serde_json::from_slice::<Value>(&out.stdout) {
                        perfil.conectada = true;
                        if let Some(e) = v["email"].as_str().or_else(|| v.pointer("/account/email").and_then(Value::as_str)) {
                            let e = e.trim();
                            if !e.is_empty() {
                                perfil.email = Some(e.into());
                            }
                        }
                        if let Some(p) = v["plan"]
                            .as_str()
                            .or_else(|| v["tier"].as_str())
                            .or_else(|| v.pointer("/account/plan").and_then(Value::as_str))
                        {
                            perfil.plano = capitaliza_plano(p);
                        }
                        if let Some(u) = v["usedPercent"].as_f64().or_else(|| v["used_percent"].as_f64()) {
                            perfil.usado = Some(u.round().clamp(0.0, 100.0) as u8);
                        }
                    }
                }
            }
        }
    }
    perfil
}

fn inspeciona_opencode(pasta: Option<&Path>) -> Perfil {
    let auth = match pasta {
        Some(d) => d.join("data").join("opencode").join("auth.json"),
        None => casa(Agente::Opencode).join("auth.json"),
    };
    let Some(v) = le_json(&auth) else { return Perfil::default() };
    let Some(obj) = v.as_object() else { return Perfil::default() };
    if obj.is_empty() {
        return Perfil::default();
    }
    let provedores: Vec<&str> = obj.keys().map(String::as_str).take(2).collect();
    Perfil {
        conectada: true,
        email: None,
        organizacao: None,
        plano: (!provedores.is_empty()).then(|| provedores.join(", ")),
        usado: None,
        volta: None,
    }
}

pub fn inspecionar(agente: Agente, pasta: Option<&Path>) -> Perfil {
    match agente {
        Agente::Claude => inspeciona_claude(pasta),
        Agente::Codex => inspeciona_codex(pasta),
        Agente::Gemini => inspeciona_gemini(pasta),
        Agente::Antigravity => inspeciona_antigravity(pasta),
        Agente::Opencode => inspeciona_opencode(pasta),
    }
}

/// O comando de login de cada agente, para rodar num terminal.
pub fn comando_de_login(a: Agente) -> &'static [&'static str] {
    match a {
        Agente::Claude => &["claude", "auth", "login", "--claudeai"],
        Agente::Codex => &["codex", "login"],
        Agente::Gemini => &["gemini"],
        Agente::Antigravity => &["agy", "acp", "--login"],
        Agente::Opencode => &["opencode", "auth", "login"],
    }
}

/// O login dentro de um terminal do Concat, para os agentes que fazem perguntas antes de abrir o navegador.
pub fn login_no_terminal(a: Agente, pasta: Option<&Path>) -> Result<portable_pty::CommandBuilder, String> {
    let bin = achar(a).ok_or_else(|| format!("Instale o {} nesta maquina antes de conectar uma conta.", a.nome()))?;
    let mut c = portable_pty::CommandBuilder::new(bin);
    c.args(&comando_de_login(a)[1..]);
    for v in [
        "ANTHROPIC_API_KEY",
        "ANTHROPIC_AUTH_TOKEN",
        "OPENAI_API_KEY",
        "CODEX_API_KEY",
        "GEMINI_API_KEY",
        "GOOGLE_API_KEY",
    ] {
        c.env_remove(v);
    }
    if let Some(d) = pasta {
        match a {
            Agente::Claude => c.env("CLAUDE_CONFIG_DIR", d),
            Agente::Codex => c.env("CODEX_HOME", d),
            Agente::Gemini => c.env("GEMINI_CLI_HOME", d),
            Agente::Antigravity => {
                c.arg("--app-data-dir");
                c.arg(d);
                c.arg("--gemini-dir");
                c.arg(d.join(".gemini"));
            }
            Agente::Opencode => {
                c.env("XDG_CONFIG_HOME", d.join("config"));
                c.env("XDG_DATA_HOME", d.join("data"));
            }
        }
    }
    Ok(c)
}

/// Abre o fluxo oficial de login do provedor. Nenhuma credencial passa pelo Concat.
pub fn autenticar(agente: Agente, pasta: Option<&Path>) -> Result<(), String> {
    let bin = achar(agente).ok_or_else(|| format!("Instale o {} nesta maquina antes de conectar uma conta.", agente.nome()))?;
    if let Some(d) = pasta {
        fs::create_dir_all(d).map_err(|e| e.to_string())?;
        if matches!(agente, Agente::Gemini | Agente::Antigravity) {
            fs::create_dir_all(d.join(".gemini")).map_err(|e| e.to_string())?;
        }
        if agente == Agente::Opencode {
            fs::create_dir_all(d.join("config")).map_err(|e| e.to_string())?;
            fs::create_dir_all(d.join("data")).map_err(|e| e.to_string())?;
        }
    }
    let mut c = Command::new(bin);
    limpa_chaves(&mut c);
    match agente {
        Agente::Claude => {
            c.args(["auth", "login", "--claudeai"]);
            if let Some(d) = pasta {
                c.env("CLAUDE_CONFIG_DIR", d);
            }
        }
        Agente::Codex => {
            c.arg("login");
            if let Some(d) = pasta {
                c.env("CODEX_HOME", d);
            }
        }
        Agente::Gemini => {
            c.args(["-p", "Responda apenas: ok", "--output-format", "json"]);
            if let Some(d) = pasta {
                c.env("GEMINI_CLI_HOME", d);
            }
        }
        Agente::Antigravity => {
            c.args(["acp", "--login"]);
            if let Some(d) = pasta {
                c.arg("--app-data-dir").arg(d).arg("--gemini-dir").arg(d.join(".gemini"));
            }
        }
        Agente::Opencode => {
            c.args(["auth", "login"]);
            if let Some(d) = pasta {
                c.env("XDG_CONFIG_HOME", d.join("config")).env("XDG_DATA_HOME", d.join("data"));
            }
        }
    }
    sem_janela(&mut c);
    let out = c.stdin(Stdio::null()).output().map_err(|e| e.to_string())?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        let linha = err
            .lines()
            .rev()
            .find(|l| !l.trim().is_empty())
            .unwrap_or("O login nao foi concluido");
        return Err(linha.chars().take(240).collect());
    }
    Ok(())
}

#[cfg(test)]
mod testes {
    use super::*;

    fn temp(n: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("concat-contas-{n}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn le_email_e_plano_do_codex() {
        let d = temp("codex");
        // payload: {"email":"pessoa@exemplo.com","https://api.openai.com/auth":{"chatgpt_plan_type":"plus"}}
        let payload =
            "eyJlbWFpbCI6InBlc3NvYUBleGVtcGxvLmNvbSIsImh0dHBzOi8vYXBpLm9wZW5haS5jb20vYXV0aCI6eyJjaGF0Z3B0X3BsYW5fdHlwZSI6InBsdXMifX0";
        let auth = serde_json::json!({ "tokens": { "id_token": format!("a.{payload}.c") } });
        fs::write(d.join("auth.json"), auth.to_string()).unwrap();
        let p = inspeciona_codex(Some(&d));
        assert!(p.conectada);
        assert_eq!(p.email.as_deref(), Some("pessoa@exemplo.com"));
        assert_eq!(p.plano.as_deref(), Some("Plus"));
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn le_email_do_gemini() {
        let d = temp("gemini");
        fs::create_dir_all(d.join(".gemini")).unwrap();
        fs::write(d.join(".gemini").join("google_accounts.json"), r#"{"active":"conta@exemplo.com"}"#).unwrap();
        let p = inspeciona_gemini(Some(&d));
        assert!(p.conectada);
        assert_eq!(p.email.as_deref(), Some("conta@exemplo.com"));
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn le_fallback_do_claude() {
        let d = temp("claude");
        fs::write(
            d.join(".claude.json"),
            r#"{"oauthAccount":{"emailAddress":"dev@exemplo.com","billingType":"pro"}}"#,
        )
        .unwrap();
        let p = inspeciona_claude_arquivos(Some(&d));
        assert!(p.conectada);
        assert_eq!(p.email.as_deref(), Some("dev@exemplo.com"));
        assert_eq!(p.plano.as_deref(), Some("Pro"));
        let _ = fs::remove_dir_all(&d);
    }
}
