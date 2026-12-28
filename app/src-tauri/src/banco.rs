//! Consulta a bancos SQLite e PostgreSQL. A senha mora no cofre do sistema, nunca no arquivo do Concat.
use crate::{App, R, projeto::lugar};
use concat_projeto::Lugar;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::time::Instant;
use tauri::State;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Banco {
    pub id: String,
    pub nome: String,
    /** `sqlite` ou `postgres` */
    pub tipo: String,
    /** caminho no projeto, ou `pessoa@maquina:porta/base` */
    pub onde: String,
    #[serde(default)]
    pub escreve: bool,
}
const LINHAS: usize = 2000;
fn cofre(id: &str) -> R<keyring::Entry> {
    keyring::Entry::new("Concat banco", id).map_err(|e| e.to_string())
}

/// Comando que so le. Vale para o aviso na tela; quem segura de verdade e a transacao somente leitura.
pub fn so_le(sql: &str) -> bool {
    let s = sql.trim_start().to_lowercase();
    ["select", "with", "explain", "show", "pragma", "values", "table"]
        .iter()
        .any(|k| s.starts_with(k))
}

fn sqlite(l: &Lugar, onde: &str, sql: &str, escreve: bool) -> R<Value> {
    let Lugar::Local { pasta } = l else {
        return Err("SQLite na VPS ainda nao abre por aqui. Use o terminal.".into());
    };
    let c = rusqlite::Connection::open_with_flags(
        concat_projeto::arquivos::dentro(pasta, onde)?,
        if escreve {
            rusqlite::OpenFlags::SQLITE_OPEN_READ_WRITE
        } else {
            rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY
        },
    )
    .map_err(|e| e.to_string())?;
    let mut s = c.prepare(sql).map_err(|e| e.to_string())?;
    let colunas: Vec<String> = s.column_names().into_iter().map(String::from).collect();
    if colunas.is_empty() {
        let n = s.execute([]).map_err(|e| e.to_string())?;
        return Ok(json!({ "colunas": [], "linhas": [], "mudou": n }));
    }
    let (mut linhas, mut r) = (vec![], s.query([]).map_err(|e| e.to_string())?);
    while let Some(x) = r.next().map_err(|e| e.to_string())? {
        if linhas.len() == LINHAS {
            return Ok(json!({ "colunas": colunas, "linhas": linhas, "cortou": true }));
        }
        linhas.push(
            (0..colunas.len())
                .map(|i| match x.get_ref(i) {
                    Ok(rusqlite::types::ValueRef::Integer(n)) => json!(n),
                    Ok(rusqlite::types::ValueRef::Real(n)) => json!(n),
                    Ok(rusqlite::types::ValueRef::Text(t)) => json!(String::from_utf8_lossy(t)),
                    Ok(rusqlite::types::ValueRef::Blob(b)) => json!(format!("{} bytes", b.len())),
                    _ => Value::Null,
                })
                .collect::<Vec<_>>(),
        );
    }
    Ok(json!({ "colunas": colunas, "linhas": linhas }))
}
fn postgres_abre(b: &Banco) -> R<postgres::Client> {
    let mut c: postgres::Config = format!(
        "postgres://{}",
        b.onde.trim_start_matches("postgresql://").trim_start_matches("postgres://")
    )
    .parse()
    .map_err(|_| "O endereco e assim: pessoa@maquina:5432/base")?;
    if let Ok(s) = cofre(&b.id)?.get_password() {
        c.password(s);
    }
    c.connect_timeout(std::time::Duration::from_secs(10)).application_name("Concat");
    let tls = postgres_native_tls::MakeTlsConnector::new(native_tls::TlsConnector::new().map_err(|e| e.to_string())?);
    c.connect(tls).map_err(erro_pg)
}
fn erro_pg(e: postgres::Error) -> String {
    match e.as_db_error() {
        Some(d) => d.hint().map_or_else(|| d.message().into(), |h| format!("{}. {h}", d.message())),
        None => format!(
            "Nao consegui conectar: {}",
            std::error::Error::source(&e).map_or_else(|| e.to_string(), |s| s.to_string())
        ),
    }
}
fn postgres(b: &Banco, sql: &str) -> R<Value> {
    let mut c = postgres_abre(b)?;
    if !b.escreve {
        c.batch_execute("SET default_transaction_read_only = on; SET statement_timeout = '60s'")
            .map_err(erro_pg)?;
    }
    // O protocolo simples devolve tudo em texto: serve para qualquer tipo de coluna.
    let (mut colunas, mut linhas, mut mudou, mut cortou) = (vec![], vec![], None, false);
    for m in c.simple_query(sql).map_err(erro_pg)? {
        match m {
            postgres::SimpleQueryMessage::RowDescription(d) => {
                colunas = d.iter().map(|c| c.name().to_string()).collect();
                linhas.clear();
            }
            postgres::SimpleQueryMessage::Row(r) => {
                if linhas.len() < LINHAS {
                    linhas.push((0..r.len()).map(|i| r.get(i).map_or(Value::Null, |t| json!(t))).collect::<Vec<_>>());
                } else {
                    cortou = true;
                }
            }
            postgres::SimpleQueryMessage::CommandComplete(n) => mudou = Some(n),
            _ => {}
        }
    }
    Ok(json!({ "colunas": colunas, "linhas": linhas, "cortou": cortou, "mudou": mudou }))
}
fn roda(l: &Lugar, b: &Banco, sql: &str) -> R<Value> {
    let t = Instant::now();
    let mut r = if b.tipo == "sqlite" {
        sqlite(l, &b.onde, sql, b.escreve)
    } else {
        postgres(b, sql)
    }?;
    r["ms"] = json!(t.elapsed().as_millis() as u64);
    Ok(r)
}

#[tauri::command(async)]
pub fn banco_consultar(s: State<App>, projeto: String, banco: Banco, sql: String) -> R<Value> {
    if !banco.escreve && (!so_le(&sql) || sql.trim().trim_end_matches(';').contains(';')) {
        return Err("Este banco esta so para leitura, uma consulta por vez".into());
    }
    roda(&lugar(&s, &projeto)?, &banco, &sql)
}
#[tauri::command(async)]
pub fn banco_tabelas(s: State<App>, projeto: String, banco: Banco) -> R<Value> {
    let sql = if banco.tipo == "sqlite" {
        "SELECT m.name, p.name, p.type FROM sqlite_master m JOIN pragma_table_info(m.name) p WHERE m.type IN ('table','view') AND m.name NOT LIKE 'sqlite_%' ORDER BY m.name, p.cid"
    } else {
        "SELECT CASE WHEN table_schema = 'public' THEN table_name ELSE table_schema || '.' || table_name END, column_name, data_type FROM information_schema.columns WHERE table_schema NOT IN ('pg_catalog','information_schema') ORDER BY 1, ordinal_position"
    };
    roda(&lugar(&s, &projeto)?, &banco, sql)
}
#[tauri::command(async)]
pub fn banco_senha(id: String, senha: Option<String>) -> R<()> {
    let c = cofre(&id)?;
    match senha {
        Some(s) if !s.is_empty() => c.set_password(&s).map_err(|e| e.to_string()),
        _ => {
            let _ = c.delete_credential();
            Ok(())
        }
    }
}

#[cfg(test)]
mod testes {
    use super::*;
    #[test]
    fn sqlite_so_le_quando_pedido() {
        let d = std::env::temp_dir().join(format!("concat-banco-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        let _ = std::fs::remove_file(d.join("a.db"));
        rusqlite::Connection::open(d.join("a.db"))
            .unwrap()
            .execute_batch(
                "create table pedidos(id integer, valor real, nome text); insert into pedidos values (1, 2.5, 'a'), (2, null, 'b');",
            )
            .unwrap();
        let l = Lugar::local(&d);
        let r = sqlite(&l, "a.db", "select * from pedidos", false).unwrap();
        assert_eq!(r["linhas"], json!([[1, 2.5, "a"], [2, null, "b"]]));
        assert!(sqlite(&l, "a.db", "delete from pedidos", false).is_err());
        assert_eq!(sqlite(&l, "a.db", "delete from pedidos where id = 1", true).unwrap()["mudou"], 1);
        assert!(sqlite(&l, "../a.db", "select 1", false).is_err());
    }
    #[test]
    fn sabe_o_que_so_le() {
        assert!(so_le("  SELECT 1"));
        assert!(!so_le("drop table x"));
    }
}
