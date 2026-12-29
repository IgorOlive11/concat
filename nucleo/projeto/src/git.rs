//! Git da pessoa, pelo programa oficial: a mesma configuracao, chave e assinatura do terminal dela.
use crate::{Lugar, R, arquivos::limpa};
use serde::Serialize;

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Mudanca {
    pub caminho: String,
    /// Nome antigo, quando o arquivo mudou de nome.
    pub de: Option<String>,
    /// `M` mudou, `A` novo, `D` apagado, `R` renomeado, `U` em conflito, `?` fora do Git.
    pub tipo: char,
    /// Ja escolhido para a proxima versao.
    pub escolhido: bool,
}
#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Situacao {
    pub tem: bool,
    pub branch: String,
    pub solta: bool,
    pub remota: Option<String>,
    pub na_frente: u32,
    pub atras: u32,
    pub mudancas: Vec<Mudanca>,
    /// `merge`, `rebase`, `cherry-pick` ou `revert` pela metade.
    pub no_meio: Option<String>,
    /// Para onde esta branch vai quando a pessoa envia, e o endereco de la, sem usuario nem senha.
    pub remoto: Option<String>,
    pub origem: Option<String>,
    pub remotos: Vec<Remoto>,
}
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Remoto {
    pub nome: String,
    pub url: String,
}
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Versao {
    pub id: String,
    pub pais: Vec<String>,
    pub autor: String,
    pub quando: i64,
    pub titulo: String,
    pub corpo: String,
    pub marcas: Vec<String>,
}
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Ramo {
    pub nome: String,
    pub atual: bool,
    pub remoto: bool,
    pub quando: i64,
    pub titulo: String,
}
#[derive(Clone, Debug, Serialize)]
pub struct Lados {
    pub antes: Option<String>,
    pub depois: Option<String>,
}

fn git(l: &Lugar, a: &[&str]) -> R<String> {
    // Sem isto, ate o `status` cria e apaga uma trava em `.git`, e quem vigia a pasta acha que o projeto mudou.
    let a: Vec<&str> = std::iter::once("--no-optional-locks").chain(a.iter().copied()).collect();
    l.roda("git", &a, b"")?.certa()
}
fn um(l: &Lugar, a: &[&str]) -> Option<String> {
    git(l, a).ok().map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
}
/// Nome de branch, marca ou versao que nao pode virar opcao.
fn nome(n: &str) -> R<&str> {
    let n = n.trim();
    if n.is_empty() || n.starts_with('-') || n.contains(|c: char| c.is_whitespace() || c.is_control()) || n.contains("..") {
        Err("Esse nome nao serve".into())
    } else {
        Ok(n)
    }
}
/// Caminhos vao ao pe da letra: um arquivo chamado `*.ts` e so ele.
fn com<'a>(base: &[&'a str], c: &'a [String]) -> Vec<&'a str> {
    std::iter::once("--literal-pathspecs")
        .chain(base.iter().copied())
        .chain(std::iter::once("--"))
        .chain(c.iter().map(String::as_str))
        .collect()
}
fn limpos(c: &[String]) -> R<Vec<String>> {
    c.iter()
        .map(|c| limpa(c).map(|c| if c.is_empty() { ".".into() } else { c }))
        .collect()
}

pub fn situacao(l: &Lugar) -> R<Situacao> {
    let s = l.roda(
        "git",
        &[
            "--no-optional-locks",
            "status",
            "--porcelain=v2",
            "--branch",
            "--untracked-files=all",
            "-z",
        ],
        b"",
    )?;
    if s.codigo != 0 {
        return if s.erro.contains("not a git repository") {
            Ok(Situacao::default())
        } else {
            s.certa().map(|_| Situacao::default())
        };
    }
    let mut r = le_situacao(&s.texto());
    r.remotos = remotos(l);
    let quer = [
        um(l, &["config", &format!("branch.{}.pushRemote", r.branch)]),
        um(l, &["config", "remote.pushDefault"]),
        um(l, &["config", &format!("branch.{}.remote", r.branch)]),
        Some("origin".into()),
        r.remotos.first().map(|x| x.nome.clone()),
    ];
    if let Some(x) = quer.into_iter().flatten().find_map(|q| r.remotos.iter().find(|x| x.nome == q)) {
        r.remoto = Some(x.nome.clone());
        r.origem = Some(x.url.clone());
    }
    if let Some(d) = um(l, &["rev-parse", "--git-path", "."]) {
        let d = d.trim_end_matches("/.").trim_end_matches('.').trim_end_matches('/').to_string();
        let d = if d.is_empty() { ".git".into() } else { d };
        let ha = |n: &str| match l {
            Lugar::Local { pasta } => pasta.join(&d).join(n).exists(),
            Lugar::Ssh { .. } => l.roda("test", &["-e", &format!("{d}/{n}")], b"").is_ok_and(|s| s.codigo == 0),
        };
        r.no_meio = [
            ("MERGE_HEAD", "merge"),
            ("rebase-merge", "rebase"),
            ("rebase-apply", "rebase"),
            ("CHERRY_PICK_HEAD", "cherry-pick"),
            ("REVERT_HEAD", "revert"),
        ]
        .into_iter()
        .find(|(f, _)| ha(f))
        .map(|(_, n)| n.into());
    }
    Ok(r)
}
fn remotos(l: &Lugar) -> Vec<Remoto> {
    let mut v: Vec<Remoto> = vec![];
    for x in um(l, &["remote", "-v"]).unwrap_or_default().lines() {
        let Some((nome, r)) = x.split_once('\t') else { continue };
        let url = r.trim_end_matches(" (fetch)").trim_end_matches(" (push)");
        if !v.iter().any(|x| x.nome == nome) {
            v.push(Remoto {
                nome: nome.into(),
                url: sem_senha(url),
            });
        }
    }
    v
}
/// Endereco com usuario ou token dentro nunca chega a tela.
fn sem_senha(u: &str) -> String {
    match u.split_once("://") {
        Some((p, r)) if p.starts_with("http") => {
            let (casa, resto) = r.split_once('/').unwrap_or((r, ""));
            format!("{p}://{}/{resto}", casa.rsplit('@').next().unwrap_or(casa))
        }
        _ => u.into(),
    }
}
/// Escolhe para onde o projeto envia. Fica na configuracao do proprio Git.
pub fn enviar_para(l: &Lugar, n: &str) -> R<()> {
    if !remotos(l).iter().any(|r| r.nome == n) {
        return Err("Esse endereco nao existe mais".into());
    }
    git(l, &["config", "remote.pushDefault", nome(n)?]).map(|_| ())
}
fn le_situacao(t: &str) -> Situacao {
    let mut r = Situacao {
        tem: true,
        ..Default::default()
    };
    let mut p = t.split('\0');
    while let Some(x) = p.next() {
        if let Some(b) = x.strip_prefix("# branch.head ") {
            r.solta = b == "(detached)";
            r.branch = b.into();
        } else if let Some(b) = x.strip_prefix("# branch.upstream ") {
            r.remota = Some(b.into());
        } else if let Some(b) = x.strip_prefix("# branch.ab ") {
            let mut n = b.split(' ').map(|n| n[1..].parse().unwrap_or(0));
            r.na_frente = n.next().unwrap_or(0);
            r.atras = n.next().unwrap_or(0);
        } else if let Some(c) = x.strip_prefix("? ") {
            r.mudancas.push(Mudanca {
                caminho: c.into(),
                de: None,
                tipo: '?',
                escolhido: false,
            });
        } else if let Some(c) = x.strip_prefix("u ") {
            if let Some(c) = c.splitn(10, ' ').nth(9) {
                r.mudancas.push(Mudanca {
                    caminho: c.into(),
                    de: None,
                    tipo: 'U',
                    escolhido: false,
                });
            }
        } else if x.starts_with("1 ") || x.starts_with("2 ") {
            let renomeou = x.starts_with('2');
            let xy: Vec<char> = x[2..].chars().take(2).collect();
            let Some(c) = x.splitn(if renomeou { 10 } else { 9 }, ' ').last() else {
                continue;
            };
            let de = if renomeou { p.next().map(String::from) } else { None };
            for (i, t) in xy.into_iter().enumerate() {
                if t != '.' {
                    r.mudancas.push(Mudanca {
                        caminho: c.into(),
                        de: if t == 'R' { de.clone() } else { None },
                        tipo: t,
                        escolhido: i == 0,
                    });
                }
            }
        }
    }
    r
}

pub fn comecar(l: &Lugar) -> R<()> {
    git(l, &["init", "-b", "main"]).map(|_| ())
}
pub fn escolher(l: &Lugar, c: &[String]) -> R<()> {
    let c = limpos(c)?;
    git(l, &com(&["add", "-A"], &c)).map(|_| ())
}
pub fn soltar(l: &Lugar, c: &[String]) -> R<()> {
    let c = limpos(c)?;
    // Sem nenhuma versao ainda, nao ha HEAD para voltar.
    if um(l, &["rev-parse", "--verify", "-q", "HEAD"]).is_none() {
        return git(l, &com(&["rm", "--cached", "-r", "-q", "-f"], &c)).map(|_| ());
    }
    git(l, &com(&["restore", "--staged"], &c)).map(|_| ())
}
/// Joga fora o que mudou. Arquivo novo vai para a lixeira.
pub fn descartar(l: &Lugar, c: &[String]) -> R<()> {
    let c = limpos(c)?;
    let s = situacao(l)?;
    let (novos, velhos): (Vec<_>, Vec<_>) = c
        .into_iter()
        .partition(|c| s.mudancas.iter().any(|m| m.tipo == '?' && m.caminho == *c));
    for n in novos {
        crate::arquivos::apagar(l, &n)?;
    }
    if velhos.is_empty() {
        Ok(())
    } else {
        git(l, &com(&["restore", "--worktree"], &velhos)).map(|_| ())
    }
}
/// Aplica um pedaco de diferenca: na escolha (`indice`) ou no arquivo, para frente ou ao contrario.
pub fn trecho(l: &Lugar, remendo: &str, indice: bool, ao_contrario: bool) -> R<()> {
    let mut a = vec!["apply", "--unidiff-zero", "--whitespace=nowarn"];
    if indice {
        a.push("--cached");
    }
    if ao_contrario {
        a.push("-R");
    }
    a.push("-");
    l.roda("git", &a, remendo.as_bytes())?.certa().map(|_| ())
}
pub fn salvar(l: &Lugar, mensagem: &str, emendar: bool) -> R<()> {
    let m = mensagem.trim();
    if m.is_empty() && !emendar {
        return Err("Escreva o que mudou".into());
    }
    let mut a = vec!["commit", "-F", "-"];
    if emendar {
        a.push("--amend");
        if m.is_empty() {
            a = vec!["commit", "--amend", "--no-edit"];
        }
    }
    let s = l.roda("git", &a, m.as_bytes())?;
    if s.codigo != 0 && s.erro.contains("Please tell me who you are") {
        return Err("Diga ao Git o seu nome e e-mail antes de salvar".into());
    }
    s.certa().map(|_| ())
}
pub fn quem(l: &Lugar) -> (Option<String>, Option<String>) {
    (um(l, &["config", "user.name"]), um(l, &["config", "user.email"]))
}
pub fn sou(l: &Lugar, n: &str, e: &str) -> R<()> {
    if n.trim().is_empty() || !e.contains('@') {
        return Err("Escreva nome e e-mail".into());
    }
    git(l, &["config", "user.name", n.trim()])?;
    git(l, &["config", "user.email", e.trim()]).map(|_| ())
}
/// Desfaz a ultima versao sem perder o que ela mudou.
pub fn desfazer_ultima(l: &Lugar) -> R<()> {
    git(l, &["reset", "--soft", "HEAD~1"]).map(|_| ())
}

/// O arquivo dos dois lados. `lado`: `mudou` (escolha contra disco), `escolhido` (HEAD contra escolha), ou o id de uma versao.
pub fn lados(l: &Lugar, c: &str, de: Option<&str>, lado: &str) -> R<Lados> {
    let c = limpa(c)?;
    let velho = de.map(limpa).transpose()?.unwrap_or_else(|| c.clone());
    let ve = |r: &str, c: &str| {
        l.roda("git", &["show", &format!("{r}:./{c}")], b"")
            .ok()
            .filter(|s| s.codigo == 0)
            .and_then(|s| String::from_utf8(s.saida).ok())
    };
    Ok(match lado {
        "mudou" => Lados {
            antes: ve("", &c).or_else(|| ve("HEAD", &velho)),
            depois: crate::arquivos::ler(l, &c).ok().and_then(|a| a.texto),
        },
        "escolhido" => Lados {
            antes: ve("HEAD", &velho),
            depois: ve("", &c),
        },
        v => {
            let v = nome(v)?;
            Lados {
                antes: ve(&format!("{v}~1"), &velho),
                depois: ve(v, &c),
            }
        }
    })
}
/// Os tres lados de um conflito: base, o meu e o que esta chegando.
pub fn conflito(l: &Lugar, c: &str) -> R<[Option<String>; 3]> {
    let c = limpa(c)?;
    Ok([1, 2, 3].map(|n| {
        l.roda("git", &["show", &format!(":{n}:./{c}")], b"")
            .ok()
            .filter(|s| s.codigo == 0)
            .map(|s| s.texto())
    }))
}
pub fn terminar(l: &Lugar, desistir: bool) -> R<()> {
    let q = situacao(l)?.no_meio.ok_or("Nao ha nada pela metade")?;
    if desistir {
        return git(l, &[&q, "--abort"]).map(|_| ());
    }
    if situacao(l)?.mudancas.iter().any(|m| m.tipo == 'U') {
        return Err("Ainda ha arquivo em conflito".into());
    }
    if q == "merge" {
        git(l, &["commit", "--no-edit"])
    } else {
        git(l, &["-c", "core.editor=true", &q, "--continue"])
    }
    .map(|_| ())
}

const FORMA: &str = "--format=%H%x1f%P%x1f%an%x1f%at%x1f%s%x1f%b%x1f%D%x1e";
pub fn historico(l: &Lugar, quantas: u32, pula: u32, arquivo: Option<&str>, tudo: bool) -> R<Vec<Versao>> {
    let (n, k) = (format!("-{}", quantas.min(500)), format!("--skip={pula}"));
    let c = arquivo.map(limpa).transpose()?;
    let mut a = vec!["log", &n, &k, FORMA];
    if tudo {
        a.extend(["--branches", "--remotes", "--tags", "HEAD", "--date-order"]);
    }
    if let Some(c) = &c {
        a.extend(["--follow", "--", c]);
    }
    let s = l.roda("git", &a, b"")?;
    if s.codigo != 0 && (s.erro.contains("does not have any commits") || s.erro.contains("ambiguous argument 'HEAD'")) {
        return Ok(vec![]);
    }
    Ok(s.certa()?
        .split('\x1e')
        .filter_map(|v| {
            let p: Vec<&str> = v.trim_start_matches('\n').split('\x1f').collect();
            (p.len() == 7).then(|| Versao {
                id: p[0].into(),
                pais: p[1].split_whitespace().map(String::from).collect(),
                autor: p[2].into(),
                quando: p[3].parse().unwrap_or(0),
                titulo: p[4].into(),
                corpo: p[5].trim().into(),
                marcas: p[6].split(", ").filter(|m| !m.is_empty()).map(String::from).collect(),
            })
        })
        .collect())
}
/// O que uma versao mudou.
pub fn arquivos_da(l: &Lugar, v: &str) -> R<Vec<Mudanca>> {
    let t = git(
        l,
        &[
            "diff-tree",
            "--no-commit-id",
            "-r",
            "-M",
            "--root",
            "-m",
            "--first-parent",
            "--name-status",
            "-z",
            nome(v)?,
        ],
    )?;
    let mut p = t.split('\0').filter(|x| !x.is_empty());
    let mut r = vec![];
    while let (Some(t), Some(a)) = (p.next(), p.next()) {
        let tipo = t.chars().next().unwrap_or('M');
        let (de, c) = if matches!(tipo, 'R' | 'C') {
            (Some(a.to_string()), p.next().unwrap_or(a))
        } else {
            (None, a)
        };
        r.push(Mudanca {
            caminho: c.into(),
            de,
            tipo,
            escolhido: true,
        });
    }
    Ok(r)
}
/// Volta um arquivo, ou o projeto todo, para como estava. O projeto volta com uma versao nova: nada do historico some.
pub fn voltar(l: &Lugar, v: &str, arquivo: Option<&str>) -> R<()> {
    let v = nome(v)?;
    if let Some(c) = arquivo {
        let c = limpa(c)?;
        return git(l, &["--literal-pathspecs", "restore", "--source", v, "--worktree", "--", &c]).map(|_| ());
    }
    if !situacao(l)?.mudancas.is_empty() {
        return Err("Salve ou descarte o que mudou antes de voltar".into());
    }
    git(l, &["read-tree", "--reset", "-u", v])?;
    let t = um(l, &["log", "-1", "--format=%s", v]).unwrap_or_default();
    salvar(l, &format!("Volta para {}: {t}", &v[..v.len().min(7)]), false)
}
pub fn reverter(l: &Lugar, v: &str) -> R<()> {
    git(l, &["revert", "--no-edit", nome(v)?]).map(|_| ())
}
pub fn trazer(l: &Lugar, v: &str) -> R<()> {
    git(l, &["cherry-pick", nome(v)?]).map(|_| ())
}

pub fn ramos(l: &Lugar) -> R<Vec<Ramo>> {
    Ok(git(
        l,
        &[
            "for-each-ref",
            "--sort=-committerdate",
            "--format=%(HEAD)%1f%(refname)%1f%(committerdate:unix)%1f%(subject)",
            "refs/heads",
            "refs/remotes",
        ],
    )?
    .lines()
    .filter_map(|x| {
        let p: Vec<&str> = x.split('\x1f').collect();
        let r = p.get(1)?;
        let (remoto, n) = r
            .strip_prefix("refs/remotes/")
            .map(|n| (true, n))
            .or_else(|| r.strip_prefix("refs/heads/").map(|n| (false, n)))?;
        (!n.ends_with("/HEAD")).then(|| Ramo {
            nome: n.into(),
            atual: p[0] == "*",
            remoto,
            quando: p.get(2).and_then(|n| n.parse().ok()).unwrap_or(0),
            titulo: p.get(3).unwrap_or(&"").to_string(),
        })
    })
    .collect())
}
pub fn ir(l: &Lugar, n: &str, novo: bool, de: Option<&str>) -> R<()> {
    let n = nome(n)?;
    if novo {
        let mut a = vec!["switch", "-c", n];
        if let Some(d) = de {
            a.push(nome(d)?);
        }
        return git(l, &a).map(|_| ());
    }
    // Branch que so existe no GitHub: cria a local ligada a ela.
    if ramos(l)?.iter().any(|r| r.remoto && r.nome == n) {
        let curto = n.split_once('/').map_or(n, |(_, c)| c);
        if um(l, &["rev-parse", "--verify", "-q", &format!("refs/heads/{curto}")]).is_none() {
            return git(l, &["switch", "--track", n]).map(|_| ());
        }
        return git(l, &["switch", curto]).map(|_| ());
    }
    git(l, &["switch", n]).map(|_| ())
}
pub fn juntar(l: &Lugar, n: &str) -> R<()> {
    git(l, &["merge", "--no-edit", nome(n)?]).map(|_| ())
}
pub fn tirar_ramo(l: &Lugar, n: &str, forcar: bool) -> R<()> {
    git(l, &["branch", if forcar { "-D" } else { "-d" }, nome(n)?])
        .map_err(|e| {
            if e.contains("not fully merged") {
                "Essa branch tem versoes que nao entraram em nenhuma outra".into()
            } else {
                e
            }
        })
        .map(|_| ())
}
pub fn renomear_ramo(l: &Lugar, n: &str) -> R<()> {
    git(l, &["branch", "-m", nome(n)?]).map(|_| ())
}

pub fn buscar(l: &Lugar) -> R<()> {
    git(l, &["fetch", "--prune", "--all"]).map(|_| ())
}
pub fn puxar(l: &Lugar) -> R<()> {
    git(l, &["pull", "--no-rebase", "--no-edit", "--autostash"]).map(|_| ())
}
pub fn enviar(l: &Lugar) -> R<()> {
    let s = situacao(l)?;
    let Some(para) = &s.remoto else {
        return Err("Este projeto ainda nao tem para onde enviar".into());
    };
    if s.solta {
        return Err("Entre numa branch antes de enviar".into());
    }
    let b = nome(&s.branch)?;
    // Branch nova que nasceu de outra acompanha a outra: ela ganha o lugar dela, nunca escreve na de origem.
    let mut a = vec!["push"];
    let dela = s.remota.as_deref().and_then(|r| r.split_once('/')).is_some_and(|(_, x)| x == b);
    if !dela {
        a.push("-u");
    }
    a.extend([para.as_str(), b]);
    let r = l.roda("git", &a, b"")?;
    if r.codigo == 0 {
        return Ok(());
    }
    if r.erro.contains("fetch first") || r.erro.contains("non-fast-forward") {
        return Err(format!("O {para} tem versoes que voce ainda nao puxou"));
    }
    // Regra do repositorio (branch protegida, por exemplo): o GitHub explica nas linhas "remote:".
    let regra: Vec<&str> = r
        .erro
        .lines()
        .filter_map(|x| x.strip_prefix("remote: "))
        .map(|x| x.trim().trim_start_matches("error: ").trim_start_matches("- "))
        .filter(|x| !x.is_empty())
        .take(3)
        .collect();
    if regra.is_empty() {
        r.certa().map(|_| ())
    } else {
        Err(regra.join(" "))
    }
}
/// Puxa, e so envia se puxar deu certo.
pub fn sincronizar(l: &Lugar) -> R<()> {
    if situacao(l)?.remota.is_some() {
        puxar(l)?;
    }
    enviar(l)
}

pub fn guardar(l: &Lugar, m: &str) -> R<()> {
    let m = m.trim();
    git(
        l,
        &["stash", "push", "-u", "-m", if m.is_empty() { "Guardado no Concat" } else { m }],
    )
    .map(|_| ())
}
pub fn guardados(l: &Lugar) -> R<Vec<String>> {
    Ok(git(l, &["stash", "list", "--format=%gs"])?
        .lines()
        .map(|l| l.split_once(": ").map_or(l, |(_, m)| m).into())
        .collect())
}
pub fn recuperar(l: &Lugar, n: usize) -> R<()> {
    git(l, &["stash", "pop", &format!("stash@{{{n}}}")]).map(|_| ())
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Autoria {
    pub linha: usize,
    pub id: String,
    pub autor: String,
    pub quando: i64,
    pub titulo: String,
}
/// Quem escreveu cada linha, para mostrar ao lado do cursor.
pub fn autoria(l: &Lugar, c: &str) -> R<Vec<Autoria>> {
    let t = git(l, &["--literal-pathspecs", "blame", "--line-porcelain", "--", &limpa(c)?])?;
    let mut v = vec![];
    let mut a = Autoria {
        linha: 0,
        id: String::new(),
        autor: String::new(),
        quando: 0,
        titulo: String::new(),
    };
    for x in t.lines() {
        if x.starts_with('\t') {
            v.push(a.clone());
        } else if let Some(n) = x.strip_prefix("author ") {
            a.autor = n.into();
        } else if let Some(n) = x.strip_prefix("author-time ") {
            a.quando = n.parse().unwrap_or(0);
        } else if let Some(n) = x.strip_prefix("summary ") {
            a.titulo = n.into();
        } else {
            let p: Vec<&str> = x.split(' ').collect();
            if p.len() >= 3 && p[0].len() == 40 && p[0].bytes().all(|b| b.is_ascii_hexdigit()) {
                a.id = p[0].into();
                a.linha = p[2].parse().unwrap_or(0);
            }
        }
    }
    Ok(v)
}
