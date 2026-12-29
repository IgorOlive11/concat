//! Servicos que o agente alcanca (servidores MCP). Quem guarda a lista e a senha e o programa do proprio agente, na pasta da
//! conta; o Concat so pede, pelo comando oficial, e mostra.
use crate::{App, R, contas};
use concat_motor::Agente;
use serde::Serialize;
use serde_json::Value;
use std::process::{Command, Stdio};
use tauri::State;

#[derive(Serialize, Debug, PartialEq, Eq)]
pub struct Conector {
    nome: String,
    onde: String,
    /// `pronto`, `entrar` (falta autorizar), `falhou` ou `parado`.
    estado: &'static str,
    motivo: String,
    /// Veio da conta do claude.ai: muda la, nao aqui.
    da_conta: bool,
}
fn comando(s: &App, conta: &str) -> R<(Agente, Command)> {
    let (agente, pasta) = {
        let e = s.estado.lock().unwrap();
        let c = e.contas.iter().find(|c| c.id == conta).ok_or("Essa conta nao existe mais")?;
        (c.agente, c.pasta.clone())
    };
    let var = match agente {
        Agente::Claude => "CLAUDE_CONFIG_DIR",
        Agente::Codex => "CODEX_HOME",
        _ => return Err(format!("O {} cuida dos conectores no programa dele", agente.nome())),
    };
    let mut c = contas::programa(agente)?;
    if let Some(d) = pasta {
        c.env(var, d);
    }
    // Numa pasta neutra: so aparece o que vale para a conta toda.
    c.current_dir(s.raiz.join("geral")).stdin(Stdio::null()).arg("mcp");
    Ok((agente, c))
}
fn roda(mut c: Command) -> R<String> {
    let o = c.output().map_err(|e| e.to_string())?;
    let (saida, erro) = (
        String::from_utf8_lossy(&o.stdout).to_string(),
        String::from_utf8_lossy(&o.stderr).to_string(),
    );
    if o.status.success() {
        return Ok(saida);
    }
    let m = if erro.trim().is_empty() { saida } else { erro };
    Err(m
        .lines()
        .filter(|l| !l.trim().is_empty())
        .next_back()
        .unwrap_or("Nao deu certo")
        .trim()
        .into())
}
/// `nome: onde (HTTP) - sinal texto`, uma por linha.
fn le_claude(t: &str) -> Vec<Conector> {
    t.lines()
        .filter_map(|l| {
            let (nome, resto) = l.split_once(": ")?;
            let (onde, diz) = resto.rsplit_once(" - ")?;
            let b = diz.to_lowercase();
            let estado = match () {
                _ if b.contains("needs authentication") => "entrar",
                _ if b.contains("not checked") || b.contains("pending") || b.contains("disabled") => "parado",
                _ if b.contains("failed") || b.contains("error") => "falhou",
                _ if b.contains("connected") => "pronto",
                _ => "parado",
            };
            let onde = onde.trim_end_matches(" -").trim();
            let onde = onde.strip_suffix(" (HTTP)").or(onde.strip_suffix(" (SSE)")).unwrap_or(onde);
            Some(Conector {
                nome: nome.trim().into(),
                onde: onde.into(),
                estado,
                motivo: if estado == "falhou" {
                    diz.split_once(" — ").map_or("", |x| x.1).into()
                } else {
                    String::new()
                },
                da_conta: nome.starts_with("claude.ai "),
            })
        })
        .collect()
}
fn le_codex(t: &str) -> Vec<Conector> {
    let v: Value = serde_json::from_str(t).unwrap_or_default();
    (v.as_array().into_iter().flatten())
        .map(|x| {
            let tr = &x["transport"];
            let args = tr["args"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
                .collect::<Vec<_>>()
                .join(" ");
            let onde = tr["url"].as_str().map_or_else(
                || format!("{} {args}", tr["command"].as_str().unwrap_or("")).trim().into(),
                String::from,
            );
            let estado = match () {
                _ if x["enabled"] == false => "parado",
                _ if x["auth_status"].as_str().is_some_and(|a| a.contains("not_logged")) => "entrar",
                _ => "pronto",
            };
            Conector {
                nome: x["name"].as_str().unwrap_or("").into(),
                onde,
                estado,
                motivo: String::new(),
                da_conta: false,
            }
        })
        .collect()
}

#[tauri::command(async)]
pub fn conectores(s: State<App>, conta: String) -> R<Vec<Conector>> {
    let (a, mut c) = comando(&s, &conta)?;
    if a == Agente::Codex {
        c.args(["list", "--json"]);
        return roda(c).map(|t| le_codex(&t));
    }
    c.arg("list");
    roda(c).map(|t| le_claude(&t))
}
/// `onde`: um endereco https, ou o comando que abre o servidor neste computador.
#[tauri::command(async)]
pub fn conector_por(s: State<App>, conta: String, nome: String, onde: String) -> R<()> {
    let nome: String = nome
        .trim()
        .chars()
        .map(|c| if c.is_alphanumeric() || c == '-' || c == '_' { c } else { '-' })
        .collect();
    let onde = onde.trim();
    if nome.is_empty() || onde.is_empty() {
        return Err("Diga o nome e o endereco".into());
    }
    let web = onde.starts_with("https://") || onde.starts_with("http://");
    let (a, mut c) = comando(&s, &conta)?;
    match (a, web) {
        (Agente::Codex, true) => c.args(["add", &nome, "--url", onde]),
        (Agente::Codex, false) => c.args(["add", &nome, "--"]).args(partes(onde)),
        (_, true) => c.args(["add", "-s", "user", "-t", "http", &nome, onde]),
        (_, false) => c.args(["add", "-s", "user", &nome, "--"]).args(partes(onde)),
    };
    roda(c).map(drop)
}
#[tauri::command(async)]
pub fn conector_tirar(s: State<App>, conta: String, nome: String) -> R<()> {
    let (a, mut c) = comando(&s, &conta)?;
    c.args(["remove", &nome]);
    if a == Agente::Claude {
        c.args(["-s", "user"]);
    }
    roda(c).map(drop)
}
/// Abre o navegador na pagina do servico e espera a pessoa autorizar. A autorizacao fica com o programa do agente.
#[tauri::command(async)]
pub fn conector_entrar(s: State<App>, conta: String, nome: String) -> R<()> {
    let (_, mut c) = comando(&s, &conta)?;
    c.args(["login", &nome]);
    roda(c).map(drop)
}
/// Separa um comando em partes, com aspas valendo como no terminal.
fn partes(t: &str) -> Vec<String> {
    let (mut v, mut atual, mut aspas, mut tem) = (vec![], String::new(), None, false);
    for c in t.chars() {
        match (c, aspas) {
            ('"' | '\'', None) => (aspas, tem) = (Some(c), true),
            (c, Some(a)) if c == a => aspas = None,
            (c, None) if c.is_whitespace() => {
                if tem {
                    v.push(std::mem::take(&mut atual));
                    tem = false;
                }
            }
            _ => {
                atual.push(c);
                tem = true;
            }
        }
    }
    if tem {
        v.push(atual);
    }
    v
}

#[cfg(test)]
mod testes {
    use super::*;
    use serde_json::json;
    #[test]
    fn le_a_lista_do_claude() {
        let t = "Checking MCP server health…\n\nteste: https://exemplo.com/mcp (HTTP) - × Failed to connect — ECONNREFUSED\narq: node nada.js - - Not checked (folder not trusted)\nclaude.ai Gmail: https://exemplo.com/g - ✓ Connected\nnotas: https://exemplo.com/n (HTTP) - ! Needs authentication\n";
        let v = le_claude(t);
        let c: Vec<_> = v.iter().map(|x| (x.nome.as_str(), x.onde.as_str(), x.estado, x.da_conta)).collect();
        assert_eq!(
            c,
            [
                ("teste", "https://exemplo.com/mcp", "falhou", false),
                ("arq", "node nada.js", "parado", false),
                ("claude.ai Gmail", "https://exemplo.com/g", "pronto", true),
                ("notas", "https://exemplo.com/n", "entrar", false),
            ]
        );
        assert_eq!(v[0].motivo, "ECONNREFUSED");
    }
    #[test]
    fn le_a_lista_do_codex() {
        let v = le_codex(&json!([{ "name": "x", "enabled": true, "transport": { "command": "npx", "args": ["-y", "x"] } }]).to_string());
        assert_eq!((v[0].onde.as_str(), v[0].estado), ("npx -y x", "pronto"));
    }
    #[test]
    fn separa_o_comando() {
        assert_eq!(
            partes(r#"npx -y "pasta com espaco/x.js" --a='b c'"#),
            ["npx", "-y", "pasta com espaco/x.js", "--a=b c"]
        );
    }
}
