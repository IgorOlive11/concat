//! Traz o que a pessoa ja tinha: a lista de projetos do Orca e as conversas que o Claude Code guardou de cada pasta.
//! So le. Nada do Orca nem do Claude Code e mudado, e nenhum login e copiado.
use crate::{
    App, R, contas,
    estado::{Projeto, Thread, anotar},
    id,
};
use concat_motor::Agente;
use rusqlite::{Connection, OpenFlags};
use serde::Serialize;
use serde_json::{Value, json};
use std::{
    fs,
    io::{BufRead, BufReader},
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};
use tauri::{AppHandle, Emitter, State};

#[derive(Serialize)]
pub struct Achado {
    nome: String,
    pasta: PathBuf,
    conversas: usize,
    /// Ja esta no Concat.
    tem: bool,
}

fn pasta_do_orca() -> Option<PathBuf> {
    if let Some(p) = std::env::var_os("CONCAT_ORCA") {
        return Some(p.into());
    }
    let h = contas::home_usuario();
    let base = if cfg!(windows) {
        std::env::var_os("APPDATA").map(PathBuf::from)?
    } else if cfg!(target_os = "macos") {
        h.join("Library").join("Application Support")
    } else {
        std::env::var_os("XDG_CONFIG_HOME").map_or_else(|| h.join(".config"), PathBuf::from)
    };
    ["orca", "Orca"].into_iter().map(|n| base.join(n)).find(|p| p.is_dir())
}
/// Os projetos de um perfil: banco novo, arquivo por perfil ou o arquivo unico das versoes antigas.
fn repos_de(d: &Path) -> Option<Vec<Value>> {
    let banco = d.join("profile-state.db");
    if banco.is_file() {
        let c = Connection::open_with_flags(&banco, OpenFlags::SQLITE_OPEN_READ_ONLY).ok()?;
        let inteiro: Option<Vec<Value>> = c
            .query_row("SELECT payload FROM profile_state_documents WHERE domain = 'repos'", [], |l| {
                l.get::<_, String>(0)
            })
            .ok()
            .and_then(|t| serde_json::from_str(&t).ok());
        if let Some(v) = inteiro.filter(|v| !v.is_empty()) {
            return Some(v);
        }
        let mut s = c
            .prepare("SELECT payload FROM profile_state_document_parts WHERE domain = 'repos' ORDER BY ordinal")
            .ok()?;
        let v: Vec<Value> = s
            .query_map([], |l| l.get::<_, String>(0))
            .ok()?
            .flatten()
            .filter_map(|t| serde_json::from_str(&t).ok())
            .collect();
        return Some(v);
    }
    let v: Value = serde_json::from_str(&fs::read_to_string(d.join("orca-data.json")).ok()?).ok()?;
    v["repos"].as_array().cloned()
}
fn repos() -> Vec<(String, PathBuf)> {
    let Some(d) = pasta_do_orca() else { return vec![] };
    let perfis = fs::read_dir(d.join("profiles")).into_iter().flatten().flatten().map(|e| e.path());
    let mut v: Vec<(String, PathBuf)> = vec![];
    for r in std::iter::once(d.clone()).chain(perfis).filter_map(|p| repos_de(&p)).flatten() {
        // Projeto que mora em outra maquina entra pela tela de VPS, com o SSH da pessoa.
        if !r["connectionId"].is_null() {
            continue;
        }
        let Some(p) = r["path"].as_str().map(PathBuf::from).filter(|p| p.is_dir()) else {
            continue;
        };
        if !v.iter().any(|(_, x)| *x == p) {
            let nome = r["displayName"].as_str().filter(|n| !n.trim().is_empty()).map(String::from);
            v.push((
                nome.unwrap_or_else(|| p.file_name().map(|n| n.to_string_lossy().into()).unwrap_or_default()),
                p,
            ));
        }
    }
    v
}

/// O Claude Code guarda as conversas por pasta, com tudo que nao e letra nem numero virando hifen.
fn pasta_das_conversas(base: &Path, projeto: &Path) -> PathBuf {
    let n: String = projeto
        .to_string_lossy()
        .trim_start_matches(r"\\?\")
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect();
    base.join("projects").join(n)
}
fn guardadas(projeto: &Path) -> Vec<(PathBuf, i64)> {
    let mut v: Vec<(PathBuf, i64)> = fs::read_dir(pasta_das_conversas(&contas::casa(Agente::Claude), projeto))
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.path().extension().is_some_and(|x| x == "jsonl"))
        .filter_map(|e| {
            let m = e.metadata().ok()?;
            let q = m.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_secs() as i64;
            (m.len() > 0).then(|| (e.path(), q))
        })
        .collect();
    v.sort_by_key(|(_, q)| -q);
    v
}
fn quando(v: &Value) -> Option<i64> {
    chrono::DateTime::parse_from_rfc3339(v["timestamp"].as_str()?)
        .ok()
        .map(|d| d.timestamp())
}
/// A conversa do Claude Code nas linhas que a tela do Concat conhece. Volta vazia quando a pessoa nunca falou.
fn linhas_de(arquivo: &Path) -> Vec<Value> {
    let Ok(f) = fs::File::open(arquivo) else { return vec![] };
    let mut v = vec![];
    let mut falou = false;
    for l in BufReader::new(f).lines().map_while(Result::ok) {
        let Ok(x) = serde_json::from_str::<Value>(&l) else { continue };
        if x["isSidechain"] == true || x["isMeta"] == true || x["isCompactSummary"] == true {
            continue;
        }
        let q = quando(&x);
        let c = &x["message"]["content"];
        match x["type"].as_str() {
            Some("user") => {
                let t = match c.as_str() {
                    Some(t) => t.to_string(),
                    None => c
                        .as_array()
                        .into_iter()
                        .flatten()
                        .filter_map(|b| b["text"].as_str())
                        .collect::<Vec<_>>()
                        .join("\n"),
                };
                let t = t.trim();
                // Comandos e avisos do proprio Claude Code vem entre marcas, no lugar da fala.
                if !t.is_empty() && !t.starts_with('<') && !t.starts_with("Caveat:") {
                    falou = true;
                    v.push(json!({ "de": "voce", "texto": t, "quando": q }));
                }
            }
            Some("assistant") => {
                for b in c.as_array().into_iter().flatten() {
                    match b["type"].as_str() {
                        Some("text") if b["text"].as_str().is_some_and(|t| !t.trim().is_empty()) => {
                            v.push(json!({ "de": "agente", "texto": b["text"], "quando": q }));
                        }
                        Some("tool_use") => {
                            let alvo = ["file_path", "command", "pattern", "url", "query", "description"]
                                .into_iter()
                                .find_map(|k| b["input"][k].as_str())
                                .unwrap_or("");
                            v.push(json!({ "de": "acao", "nome": b["name"], "id": b["id"], "texto": alvo.chars().take(400).collect::<String>(), "quando": q }));
                        }
                        _ => {}
                    }
                }
            }
            _ => {}
        }
    }
    if falou { v } else { vec![] }
}

#[tauri::command(async)]
pub fn orca_ver(s: State<App>) -> Vec<Achado> {
    let tem: Vec<PathBuf> = s.estado.lock().unwrap().projetos.iter().map(|p| p.pasta.clone()).collect();
    repos()
        .into_iter()
        .map(|(nome, pasta)| Achado {
            conversas: guardadas(&pasta).len(),
            tem: tem.contains(&pasta),
            nome,
            pasta,
        })
        .collect()
}
/// Poe os projetos escolhidos no Concat, com as conversas mais recentes de cada um prontas para continuar.
#[tauri::command(async)]
pub fn trazer(app: AppHandle, s: State<App>, pastas: Vec<PathBuf>, quantas: usize) -> R<usize> {
    let nomes = repos();
    let mut n = 0;
    for pasta in pastas {
        if !pasta.is_dir() {
            continue;
        }
        let nome = nomes.iter().find(|(_, p)| *p == pasta).map(|(n, _)| n.clone());
        let projeto = s.muda(|e| Ok(e.junta_projeto(Projeto::novo(id(), pasta.clone(), None, nome)).id))?;
        n += trazer_conversas(&s, &projeto, &pasta, quantas.min(60))?;
    }
    let _ = app.emit("estado", ());
    Ok(n)
}
#[tauri::command(async)]
pub fn trazer_do_claude(app: AppHandle, s: State<App>, projeto: String) -> R<usize> {
    let pasta = s
        .estado
        .lock()
        .unwrap()
        .projetos
        .iter()
        .find(|p| p.id == projeto && p.maquina.is_none())
        .map(|p| p.pasta.clone())
        .ok_or("Esse projeto nao mora nesta maquina")?;
    let n = trazer_conversas(&s, &projeto, &pasta, 40)?;
    let _ = app.emit("estado", ());
    Ok(n)
}
fn trazer_conversas(s: &App, projeto: &str, pasta: &Path, quantas: usize) -> R<usize> {
    let (ja, orquestra) = {
        let e = s.estado.lock().unwrap();
        (
            e.threads.iter().filter_map(|t| t.sessao.clone()).collect::<Vec<_>>(),
            e.oficios
                .iter()
                .find(|o| o.projeto == projeto && o.orquestra)
                .map(|o| o.id.clone())
                .ok_or("Esse projeto nao existe mais")?,
        )
    };
    let mut novas = vec![];
    for (arq, mexida) in guardadas(pasta).into_iter().take(quantas) {
        let Some(sessao) = arq.file_stem().map(|n| n.to_string_lossy().to_string()) else {
            continue;
        };
        if ja.contains(&sessao) {
            continue;
        }
        let l = linhas_de(&arq);
        let Some(primeira) = l.iter().find(|x| x["de"] == "voce").and_then(|x| x["texto"].as_str()) else {
            continue;
        };
        let t = Thread {
            id: id(),
            projeto: projeto.into(),
            oficio: orquestra.clone(),
            agente: Agente::Claude,
            nome: crate::titulo(primeira),
            batizada: true,
            sessao: Some(sessao),
            conta: Some(Agente::Claude.chave().into()),
            mexida,
            ..Default::default()
        };
        for x in &l {
            anotar(&s.raiz, &t.id, x);
        }
        novas.push(t);
    }
    let n = novas.len();
    // As mais novas ficam por ultimo, como as que nascem aqui.
    novas.reverse();
    s.muda(|e| {
        e.threads.splice(0..0, novas);
        Ok(())
    })?;
    Ok(n)
}

#[cfg(test)]
mod testes {
    use super::*;
    fn pasta(n: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("concat-trazer-{n}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }
    #[test]
    fn le_os_projetos_do_arquivo_e_do_banco() {
        let d = pasta("repos");
        fs::write(d.join("orca-data.json"), r#"{"repos":[{"path":"/x","displayName":"X"}]}"#).unwrap();
        assert_eq!(repos_de(&d).unwrap()[0]["displayName"], "X");
        let c = Connection::open(d.join("profile-state.db")).unwrap();
        c.execute_batch("CREATE TABLE profile_state_documents (domain TEXT, payload TEXT); CREATE TABLE profile_state_document_parts (domain TEXT, ordinal INTEGER, payload TEXT); INSERT INTO profile_state_document_parts VALUES ('repos', 0, '{\"path\":\"/y\"}');").unwrap();
        assert_eq!(repos_de(&d).unwrap()[0]["path"], "/y");
    }
    #[test]
    fn conversa_guardada_vira_linhas() {
        let f = pasta("conversa").join("s.jsonl");
        let l = [
            json!({"type":"user","isMeta":true,"message":{"content":"meta"}}),
            json!({"type":"user","message":{"content":"<command-name>/clear</command-name>"}}),
            json!({"type":"user","timestamp":"2026-01-01T00:00:00Z","message":{"content":"Arruma o frete"}}),
            json!({"type":"assistant","message":{"content":[{"type":"text","text":"Feito."},{"type":"tool_use","name":"Edit","input":{"file_path":"a.ts"}}]}}),
            json!({"type":"user","message":{"content":[{"type":"tool_result","content":"ok"}]}}),
        ];
        fs::write(&f, l.map(|x| x.to_string()).join("\n")).unwrap();
        let v = linhas_de(&f);
        assert_eq!(
            v.iter().map(|x| x["de"].as_str().unwrap()).collect::<Vec<_>>(),
            ["voce", "agente", "acao"]
        );
        assert_eq!(v[0]["quando"], 1_767_225_600);
    }
}
