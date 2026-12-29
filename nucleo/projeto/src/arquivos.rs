//! Ler, escrever e procurar. Todo caminho e relativo a pasta do projeto e nunca sai dela.
use crate::{
    Lugar, R,
    lugar::{aspas, remoto},
};
use serde::Serialize;
use std::{
    fs,
    path::{Component, Path, PathBuf},
    time::UNIX_EPOCH,
};

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Entrada {
    pub nome: String,
    pub caminho: String,
    pub pasta: bool,
}
/// `texto` vazio quando o arquivo nao e texto. `versao` muda quando o arquivo muda no disco.
#[derive(Clone, Debug, Serialize)]
pub struct Arquivo {
    pub texto: Option<String>,
    pub versao: String,
    pub tamanho: u64,
}
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Achado {
    pub caminho: String,
    pub linha: usize,
    pub coluna: usize,
    pub texto: String,
}

const GRANDE: u64 = 12 << 20;
const ESCONDE: [&str; 4] = [".git", "node_modules", "target", ".DS_Store"];

/// Recusa caminho absoluto e `..`.
pub fn limpa(c: &str) -> R<String> {
    let c = c.replace('\\', "/");
    let p = Path::new(&c);
    if c.contains('\0') || c.contains(':') || p.components().any(|x| !matches!(x, Component::Normal(_) | Component::CurDir)) {
        return Err("Esse caminho sai da pasta do projeto".into());
    }
    Ok(p.components()
        .filter_map(|x| {
            if let Component::Normal(n) = x {
                Some(n.to_string_lossy())
            } else {
                None
            }
        })
        .collect::<Vec<_>>()
        .join("/"))
}
/// O caminho de verdade na maquina. Atalho que aponta para fora do projeto tambem e recusado.
pub fn dentro(raiz: &Path, c: &str) -> R<PathBuf> {
    let p = raiz.join(limpa(c)?);
    let base = raiz.canonicalize().map_err(|_| "A pasta do projeto nao existe mais")?;
    let mut existe = p.as_path();
    while !existe.exists() {
        existe = existe.parent().ok_or("Esse caminho nao existe")?;
    }
    if !existe.canonicalize().map_err(|e| e.to_string())?.starts_with(&base) {
        return Err("Esse caminho sai da pasta do projeto".into());
    }
    Ok(p)
}
fn versao(m: &fs::Metadata) -> String {
    format!(
        "{}-{}",
        m.modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map_or(0, |d| d.as_nanos()),
        m.len()
    )
}
fn junta(d: &str, n: &str) -> String {
    if d.is_empty() { n.into() } else { format!("{d}/{n}") }
}
fn ordena(mut v: Vec<Entrada>) -> Vec<Entrada> {
    v.sort_by(|a, b| {
        b.pasta
            .cmp(&a.pasta)
            .then_with(|| a.nome.to_lowercase().cmp(&b.nome.to_lowercase()))
    });
    v
}
fn sh(l: &Lugar, corpo: &str, dados: &[u8]) -> R<crate::Saida> {
    let Lugar::Ssh { maquina, pasta } = l else {
        return Err("So na VPS".into());
    };
    remoto(maquina, &format!("cd {} && {{ {corpo}\n}}", aspas(pasta)), dados)
}
/// `./` na frente: nome que comeca com hifen nao vira opcao.
fn alvo(c: &str) -> String {
    aspas(&format!("./{c}"))
}

pub fn listar(l: &Lugar, dir: &str) -> R<Vec<Entrada>> {
    let d = limpa(dir)?;
    let v: Vec<Entrada> = match l {
        Lugar::Local { pasta } => fs::read_dir(dentro(pasta, &d)?)
            .map_err(|e| e.to_string())?
            .flatten()
            .map(|e| {
                let nome = e.file_name().to_string_lossy().into_owned();
                Entrada {
                    caminho: junta(&d, &nome),
                    pasta: e.path().is_dir(),
                    nome,
                }
            })
            .collect(),
        Lugar::Ssh { .. } => sh(l, &format!("cd {} && ls -1ApL", alvo(&d)), b"")?
            .texto()
            .lines()
            .map(|n| {
                let nome = n.trim_end_matches('/').to_string();
                Entrada {
                    caminho: junta(&d, &nome),
                    pasta: n.ends_with('/'),
                    nome,
                }
            })
            .collect(),
    };
    Ok(ordena(
        v.into_iter()
            .filter(|e: &Entrada| !ESCONDE.contains(&e.nome.as_str()) || e.nome == "target" && !e.pasta)
            .collect(),
    ))
}

/// Todos os arquivos que o Git nao ignora, para abrir pelo nome.
pub fn todos(l: &Lugar) -> R<Vec<String>> {
    const MAX: usize = 20_000;
    let mut v: Vec<String> = match l {
        Lugar::Local { pasta } => ignore::WalkBuilder::new(pasta).hidden(false).require_git(false).filter_entry(|e| !ESCONDE.contains(&e.file_name().to_string_lossy().as_ref())).build().flatten()
            .filter(|e| e.file_type().is_some_and(|t| t.is_file())).filter_map(|e| e.path().strip_prefix(pasta).ok().map(|p| p.to_string_lossy().replace('\\', "/"))).take(MAX).collect(),
        Lugar::Ssh { .. } => sh(l, &format!("(git ls-files -co --exclude-standard 2>/dev/null || find . -type f -not -path '*/.git/*' -not -path '*/node_modules/*' -not -path '*/target/*') | head -{MAX}"), b"")?.texto().lines().map(|x| x.trim_start_matches("./").into()).collect(),
    };
    v.sort();
    Ok(v)
}

fn monta(b: Vec<u8>, versao: String, tamanho: u64) -> Arquivo {
    let binario = b.iter().take(8000).any(|x| *x == 0);
    Arquivo {
        texto: if binario { None } else { String::from_utf8(b).ok() },
        versao,
        tamanho,
    }
}
pub fn ler(l: &Lugar, c: &str) -> R<Arquivo> {
    match l {
        Lugar::Local { pasta } => {
            let p = dentro(pasta, c)?;
            let m = fs::metadata(&p).map_err(|_| format!("Nao achei {c}"))?;
            if m.len() > GRANDE {
                return Ok(Arquivo {
                    texto: None,
                    versao: versao(&m),
                    tamanho: m.len(),
                });
            }
            Ok(monta(fs::read(p).map_err(|e| e.to_string())?, versao(&m), m.len()))
        }
        Lugar::Ssh { .. } => {
            let b = bytes(l, c)?;
            let n = b.len() as u64;
            Ok(monta(b, versao_remota(l, c)?, n))
        }
    }
}
fn versao_remota(l: &Lugar, c: &str) -> R<String> {
    Ok(sh(l, &format!("cksum < {}", alvo(&limpa(c)?)), b"")?
        .certa()?
        .trim()
        .replace(' ', "-"))
}
pub fn bytes(l: &Lugar, c: &str) -> R<Vec<u8>> {
    match l {
        Lugar::Local { pasta } => fs::read(dentro(pasta, c)?).map_err(|_| format!("Nao achei {c}")),
        Lugar::Ssh { .. } => {
            let s = sh(l, &format!("cat {}", alvo(&limpa(c)?)), b"")?;
            if s.codigo != 0 {
                return Err(format!("Nao achei {c}"));
            }
            Ok(s.saida)
        }
    }
}

pub fn existe(l: &Lugar, c: &str) -> bool {
    pedaco(l, c, 0, 1).is_ok()
}
/// Um pedaco do arquivo e o tamanho dele inteiro. Video e som tocam sem carregar tudo na memoria.
pub fn pedaco(l: &Lugar, c: &str, de: u64, quanto: u64) -> R<(Vec<u8>, u64)> {
    match l {
        Lugar::Local { pasta } => {
            use std::io::{Read, Seek, SeekFrom};
            let mut f = fs::File::open(dentro(pasta, c)?).map_err(|_| format!("Nao achei {c}"))?;
            let total = f.metadata().map_err(|e| e.to_string())?.len();
            f.seek(SeekFrom::Start(de)).map_err(|e| e.to_string())?;
            let mut b = vec![];
            f.take(quanto).read_to_end(&mut b).map_err(|e| e.to_string())?;
            Ok((b, total))
        }
        Lugar::Ssh { .. } => {
            let a = alvo(&limpa(c)?);
            let total = sh(l, &format!("wc -c < {a}"), b"")?;
            if total.codigo != 0 {
                return Err(format!("Nao achei {c}"));
            }
            let total = total.certa()?.trim().parse().unwrap_or(0);
            Ok((sh(l, &format!("tail -c +{} {a} | head -c {quanto}", de + 1), b"")?.saida, total))
        }
    }
}

/// Grava. Com `antes`, so grava se ninguem mexeu no arquivo desde que ele foi lido; devolve a versao nova.
pub fn escrever(l: &Lugar, c: &str, texto: &str, antes: Option<&str>) -> R<String> {
    gravar(l, c, texto.as_bytes(), antes)
}
pub const MUDOU: &str = "O arquivo mudou no disco";
pub fn gravar(l: &Lugar, c: &str, dados: &[u8], antes: Option<&str>) -> R<String> {
    match l {
        Lugar::Local { pasta } => {
            let p = dentro(pasta, c)?;
            if let (Some(v), Ok(m)) = (antes, fs::metadata(&p)) {
                if versao(&m) != v {
                    return Err(MUDOU.into());
                }
            }
            if let Some(d) = p.parent() {
                fs::create_dir_all(d).map_err(|e| e.to_string())?;
            }
            fs::write(&p, dados).map_err(|e| e.to_string())?;
            Ok(versao(&fs::metadata(&p).map_err(|e| e.to_string())?))
        }
        Lugar::Ssh { .. } => {
            let c = limpa(c)?;
            if let Some(v) = antes {
                if versao_remota(l, &c).is_ok_and(|x| x != v) {
                    return Err(MUDOU.into());
                }
            }
            sh(l, &format!("mkdir -p \"$(dirname {0})\" && cat > {0}", alvo(&c)), dados)?.certa()?;
            versao_remota(l, &c)
        }
    }
}
pub fn criar(l: &Lugar, c: &str, pasta_nova: bool) -> R<()> {
    let c = limpa(c)?;
    if c.is_empty() {
        return Err("Escreva um nome".into());
    }
    match l {
        Lugar::Local { pasta } => {
            let p = dentro(pasta, &c)?;
            if p.exists() {
                return Err("Ja existe algo com esse nome".into());
            }
            if pasta_nova {
                fs::create_dir_all(p)
            } else {
                if let Some(d) = p.parent() {
                    fs::create_dir_all(d).map_err(|e| e.to_string())?;
                }
                fs::write(p, "")
            }
            .map_err(|e| e.to_string())
        }
        Lugar::Ssh { .. } => sh(
            l,
            &format!(
                "if [ -e {0} ]; then echo 'Ja existe algo com esse nome' >&2; exit 1; fi; {1}",
                alvo(&c),
                if pasta_nova {
                    format!("mkdir -p {}", alvo(&c))
                } else {
                    format!("mkdir -p \"$(dirname {0})\" && : > {0}", alvo(&c))
                }
            ),
            b"",
        )?
        .certa()
        .map(|_| ()),
    }
}
pub fn renomear(l: &Lugar, de: &str, para: &str) -> R<()> {
    let (de, para) = (limpa(de)?, limpa(para)?);
    if de.is_empty() || para.is_empty() {
        return Err("Escreva um nome".into());
    }
    match l {
        // No Windows, mudar so a caixa das letras cai no mesmo arquivo: isso nao e conflito.
        Lugar::Local { pasta } => {
            let (a, b) = (dentro(pasta, &de)?, dentro(pasta, &para)?);
            if b.exists() && de.to_lowercase() != para.to_lowercase() {
                return Err("Ja existe algo com esse nome".into());
            }
            if let Some(d) = b.parent() {
                fs::create_dir_all(d).map_err(|e| e.to_string())?;
            }
            fs::rename(a, b).map_err(|e| e.to_string())
        }
        Lugar::Ssh { .. } => sh(
            l,
            &format!(
                "if [ -e {1} ]; then echo 'Ja existe algo com esse nome' >&2; exit 1; fi; mkdir -p \"$(dirname {1})\" && mv {0} {1}",
                alvo(&de),
                alvo(&para)
            ),
            b"",
        )?
        .certa()
        .map(|_| ()),
    }
}
/// Vai para a lixeira. Na VPS, para `~/.local/share/Trash/files`, que da para desfazer do mesmo jeito.
pub fn apagar(l: &Lugar, c: &str) -> R<()> {
    let c = limpa(c)?;
    if c.is_empty() {
        return Err("A pasta do projeto nao se apaga por aqui".into());
    }
    match l {
        Lugar::Local { pasta } => trash::delete(dentro(pasta, &c)?).map_err(|e| format!("Nao consegui mandar para a lixeira: {e}")),
        Lugar::Ssh { .. } => sh(
            l,
            &format!(
                "t=\"$HOME/.local/share/Trash/files\"; mkdir -p \"$t\" && mv {0} \"$t/$(basename {0}).$(date +%s)\"",
                alvo(&c)
            ),
            b"",
        )?
        .certa()
        .map(|_| ()),
    }
}

/// Procura no conteudo. `so` limita por pedaco do caminho, como `src/` ou `.ts`.
pub fn buscar(l: &Lugar, o_que: &str, expressao: bool, caixa: bool, so: &str) -> R<Vec<Achado>> {
    const MAX: usize = 2000;
    if o_que.is_empty() {
        return Ok(vec![]);
    }
    let re = regex::RegexBuilder::new(&if expressao { o_que.into() } else { regex::escape(o_que) })
        .case_insensitive(!caixa)
        .build()
        .map_err(|_| "Essa expressao nao fecha")?;
    let acha = |c: &str, n: usize, t: &str| {
        re.find(t).map(|m| Achado {
            caminho: c.into(),
            linha: n,
            coluna: t[..m.start()].chars().count() + 1,
            texto: t.chars().take(300).collect(),
        })
    };
    let mut v = vec![];
    match l {
        Lugar::Local { pasta } => {
            for c in todos(l)?.iter().filter(|c| c.contains(so)) {
                let p = pasta.join(c);
                if fs::metadata(&p).is_ok_and(|m| m.len() > GRANDE / 6) {
                    continue;
                }
                let Ok(b) = fs::read(&p) else { continue };
                if b.iter().take(8000).any(|x| *x == 0) {
                    continue;
                }
                v.extend(
                    String::from_utf8_lossy(&b)
                        .lines()
                        .enumerate()
                        .filter_map(|(i, t)| acha(c, i + 1, t)),
                );
                if v.len() >= MAX {
                    v.truncate(MAX);
                    break;
                }
            }
        }
        Lugar::Ssh { .. } => {
            let op = format!("-nIr{}{}", if caixa { "" } else { "i" }, if expressao { "E" } else { "F" });
            let s = sh(
                l,
                &format!(
                    "grep {op} --exclude-dir=.git --exclude-dir=node_modules --exclude-dir=target -e {} . | head -{MAX}",
                    aspas(o_que)
                ),
                b"",
            )?
            .texto();
            v.extend(s.lines().filter_map(|x| {
                let mut p = x.splitn(3, ':');
                let (c, n, t) = (p.next()?.trim_start_matches("./"), p.next()?.parse().ok()?, p.next()?);
                if c.contains(so) { acha(c, n, t) } else { None }
            }));
        }
    }
    Ok(v)
}

#[cfg(test)]
mod testes {
    use super::*;
    fn novo(n: &str) -> (PathBuf, Lugar) {
        let d = std::env::temp_dir().join(format!("concat-arq-{n}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        (d.clone(), Lugar::local(d))
    }
    #[test]
    fn ninguem_sai_da_pasta() {
        let (d, l) = novo("fora");
        for c in ["../x", "/etc/passwd", "a/../../x", "C:/x", "..\\x"] {
            assert!(ler(&l, c).is_err(), "{c}");
            assert!(escrever(&l, c, "", None).is_err(), "{c}");
        }
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink("/etc", d.join("fuga")).unwrap();
            assert!(ler(&l, "fuga/passwd").is_err());
        }
        let _ = d;
    }
    #[test]
    fn nao_grava_por_cima_de_quem_mexeu() {
        let (d, l) = novo("versao");
        let v = escrever(&l, "a.txt", "um", None).unwrap();
        fs::write(d.join("a.txt"), "outro texto").unwrap();
        assert_eq!(escrever(&l, "a.txt", "dois", Some(&v)).unwrap_err(), MUDOU);
        assert_eq!(fs::read_to_string(d.join("a.txt")).unwrap(), "outro texto");
    }
    #[test]
    fn busca_respeita_o_que_o_git_ignora() {
        let (d, l) = novo("busca");
        for (c, t) in [
            ("src/a.ts", "const Frete = 1\n// frete"),
            ("lixo/b.ts", "frete"),
            (".gitignore", "lixo/"),
        ] {
            escrever(&l, c, t, None).unwrap();
        }
        fs::write(d.join("img.png"), [0u8, 1, 2]).unwrap();
        let v = buscar(&l, "frete", false, false, "").unwrap();
        assert_eq!(
            v.iter().map(|a| (a.caminho.as_str(), a.linha, a.coluna)).collect::<Vec<_>>(),
            [("src/a.ts", 1, 7), ("src/a.ts", 2, 4)]
        );
        assert_eq!(buscar(&l, "Fr.te", true, true, "").unwrap().len(), 1);
        assert!(buscar(&l, "(", true, true, "").is_err());
        assert!(ler(&l, "img.png").unwrap().texto.is_none());
    }
    #[test]
    fn criar_e_renomear_nao_apagam_nada() {
        let (_d, l) = novo("criar");
        criar(&l, "a/b.txt", false).unwrap();
        assert!(criar(&l, "a/b.txt", false).is_err());
        criar(&l, "c.txt", false).unwrap();
        assert!(renomear(&l, "c.txt", "a/b.txt").is_err());
        renomear(&l, "c.txt", "d/e.txt").unwrap();
        assert_eq!(listar(&l, "d").unwrap()[0].nome, "e.txt");
        assert!(apagar(&l, "").is_err());
    }
}
