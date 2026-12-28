//! GitHub pelo `gh` da pessoa. O Concat nunca ve o token.
use crate::{Lugar, R};
use serde_json::Value;

fn gh(l: &Lugar, a: &[&str], dados: &str) -> R<String> {
    let s = l.roda("gh", a, dados.as_bytes())?;
    if s.codigo != 0 && (s.erro.contains("gh auth login") || s.erro.contains("not logged into")) {
        return Err(ENTRAR.into());
    }
    if s.codigo == 127 {
        return Err("Instale o GitHub CLI (gh)".into());
    }
    s.certa()
}
pub const ENTRAR: &str = "Entre no GitHub para continuar";
fn json(l: &Lugar, a: &[&str]) -> R<Value> {
    serde_json::from_str(&gh(l, a, "")?).map_err(|_| "O GitHub respondeu algo que nao entendi".into())
}
const LISTA: &str = "number,title,headRefName,baseRefName,author,updatedAt,isDraft,reviewDecision,mergeable,statusCheckRollup,labels";

/// Quem esta conectado.
pub fn conta(l: &Lugar) -> R<String> {
    Ok(gh(l, &["api", "user", "--jq", ".login"], "")?.trim().into())
}
pub fn pedidos(l: &Lugar, estado: &str) -> R<Value> {
    json(
        l,
        &[
            "pr",
            "list",
            "--limit",
            "50",
            "--state",
            match estado {
                "merged" => "merged",
                "closed" => "closed",
                _ => "open",
            },
            "--json",
            LISTA,
        ],
    )
}
pub fn pedido(l: &Lugar, n: u64) -> R<Value> {
    json(
        l,
        &[
            "pr",
            "view",
            &n.to_string(),
            "--json",
            &format!("{LISTA},body,url,state,files,comments,reviews,commits,additions,deletions,mergeStateStatus,autoMergeRequest"),
        ],
    )
}
/// O pedido da branch atual, se houver.
pub fn da_branch(l: &Lugar, branch: &str) -> R<Option<Value>> {
    Ok(json(
        l,
        &[
            "pr",
            "list",
            "--head",
            branch,
            "--state",
            "open",
            "--limit",
            "1",
            "--json",
            &format!("{LISTA},url"),
        ],
    )?
    .as_array()
    .and_then(|v| v.first().cloned()))
}
pub fn diferenca(l: &Lugar, n: u64) -> R<String> {
    gh(l, &["pr", "diff", &n.to_string(), "--color", "never"], "")
}
/// Comentarios presos a uma linha, que o `gh pr view` nao traz.
pub fn comentarios_de_linha(l: &Lugar, n: u64) -> R<Value> {
    json(l, &["api", &format!("repos/{{owner}}/{{repo}}/pulls/{n}/comments?per_page=100")])
}
pub fn criar(l: &Lugar, titulo: &str, corpo: &str, base: &str, rascunho: bool) -> R<String> {
    if titulo.trim().is_empty() {
        return Err("Escreva um titulo".into());
    }
    let (t, b) = (format!("--title={}", titulo.trim()), format!("--base={base}"));
    let mut a = vec!["pr", "create", &t, "--body-file=-"];
    if !base.is_empty() {
        a.push(&b);
    }
    if rascunho {
        a.push("--draft");
    }
    Ok(gh(l, &a, corpo)?.trim().into())
}
pub fn comentar(l: &Lugar, n: u64, texto: &str) -> R<()> {
    gh(l, &["pr", "comment", &n.to_string(), "--body-file=-"], texto).map(|_| ())
}
pub fn revisar(l: &Lugar, n: u64, como: &str, texto: &str) -> R<()> {
    gh(
        l,
        &[
            "pr",
            "review",
            &n.to_string(),
            match como {
                "aprovar" => "--approve",
                "pedir" => "--request-changes",
                _ => "--comment",
            },
            "--body-file=-",
        ],
        texto,
    )
    .map(|_| ())
}
pub fn comentar_linha(l: &Lugar, n: u64, arquivo: &str, linha: u64, texto: &str) -> R<()> {
    let v = gh(
        l,
        &["pr", "view", &n.to_string(), "--json", "headRefOid", "--jq", ".headRefOid"],
        "",
    )?;
    let c = serde_json::json!({ "body": texto, "commit_id": v.trim(), "path": arquivo, "line": linha, "side": "RIGHT" }).to_string();
    gh(
        l,
        &["api", &format!("repos/{{owner}}/{{repo}}/pulls/{n}/comments"), "--input", "-"],
        &c,
    )
    .map(|_| ())
}
/// `quando_passar`: o GitHub junta sozinho assim que as conferencias passarem.
pub fn juntar(l: &Lugar, n: u64, jeito: &str, quando_passar: bool) -> R<()> {
    let n = n.to_string();
    let mut a = vec![
        "pr",
        "merge",
        &n,
        match jeito {
            "merge" => "--merge",
            "rebase" => "--rebase",
            _ => "--squash",
        },
    ];
    if quando_passar {
        a.push("--auto");
    }
    gh(l, &a, "").map(|_| ())
}
pub fn abrir_aqui(l: &Lugar, n: u64) -> R<()> {
    gh(l, &["pr", "checkout", &n.to_string()], "").map(|_| ())
}
pub fn fechar(l: &Lugar, n: u64) -> R<()> {
    gh(l, &["pr", "close", &n.to_string()], "").map(|_| ())
}
pub fn questoes(l: &Lugar) -> R<Value> {
    json(
        l,
        &[
            "issue",
            "list",
            "--limit",
            "50",
            "--json",
            "number,title,author,updatedAt,labels,body,comments,url",
        ],
    )
}
pub fn responder_questao(l: &Lugar, n: u64, texto: &str, fechar: bool) -> R<()> {
    gh(l, &["issue", "comment", &n.to_string(), "--body-file=-"], texto)?;
    if fechar {
        gh(l, &["issue", "close", &n.to_string()], "")?;
    }
    Ok(())
}
pub fn execucoes(l: &Lugar) -> R<Value> {
    json(
        l,
        &[
            "run",
            "list",
            "--limit",
            "20",
            "--json",
            "databaseId,name,displayTitle,status,conclusion,headBranch,createdAt,url,event",
        ],
    )
}
pub fn registro(l: &Lugar, id: u64) -> R<String> {
    let t = gh(l, &["run", "view", &id.to_string(), "--log-failed"], "")?;
    Ok(t.chars().rev().take(60_000).collect::<Vec<_>>().into_iter().rev().collect())
}
pub fn publicar_repo(l: &Lugar, nome: &str, privado: bool) -> R<String> {
    let n = nome.trim();
    if n.is_empty() || !n.chars().all(|c| c.is_ascii_alphanumeric() || "._-/".contains(c)) || n.starts_with('-') {
        return Err("Use letras, numeros, ponto e hifen no nome".into());
    }
    Ok(gh(
        l,
        &[
            "repo",
            "create",
            n,
            if privado { "--private" } else { "--public" },
            "--source=.",
            "--remote=origin",
            "--push",
        ],
        "",
    )?
    .trim()
    .into())
}
