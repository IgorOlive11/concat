//! Uma copia do projeto so para uma conversa: ao lado, neste computador, ou numa VPS, onde o agente segue com o PC desligado.
//! Tudo vai pelo Git. A "foto" e um commit solto com a pasta inteira como estava, contando o que nao foi salvo;
//! nenhum ramo, indice ou arquivo da pessoa muda na ida, e na volta o que ela fez nesse meio tempo e somado.
use crate::{
    Lugar, R,
    lugar::{achar, aspas, remoto, sem_janela, ssh},
    motivo,
};
use serde::{Deserialize, Serialize};
use std::{
    io::{Read, Write},
    path::{Path, PathBuf},
    process::{Command, Stdio},
};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Copia {
    /// Vazio: a copia fica neste computador.
    #[serde(default)]
    pub maquina: Option<String>,
    pub pasta: String,
    /// O ramo de la e o ramo de onde ela saiu.
    pub ramo: String,
    pub do_ramo: String,
    /// O ultimo commit da pessoa e a foto da pasta na hora da ida.
    pub base: String,
    pub foto: String,
}
impl Copia {
    pub fn lugar(&self) -> Lugar {
        match &self.maquina {
            Some(m) => Lugar::Ssh {
                maquina: m.clone(),
                pasta: self.pasta.clone(),
            },
            None => Lugar::local(&self.pasta),
        }
    }
}
/// O que chegou na volta.
#[derive(Clone, Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Volta {
    pub arquivos: Vec<String>,
    /// Mudados dos dois lados na mesma linha: a pessoa escolhe em Versoes.
    pub conflitos: Vec<String>,
    /// Commits feitos na copia.
    pub commits: usize,
    /// Preenchido quando os commits nao cabem no ramo da pessoa e ficaram num ramo a parte.
    pub ramo: Option<String>,
}

/// De onde a pasta sai. Pasta sem Git ganha um repositorio escondido, fora dela.
pub struct Origem {
    pub pasta: PathBuf,
    pub sombra: Option<PathBuf>,
}
const QUEM: [(&str, &str); 4] = [
    ("GIT_AUTHOR_NAME", "Concat"),
    ("GIT_AUTHOR_EMAIL", "concat@localhost"),
    ("GIT_COMMITTER_NAME", "Concat"),
    ("GIT_COMMITTER_EMAIL", "concat@localhost"),
];
/// Acima disso, fora do Git, a pasta nao e codigo: e melhor perguntar antes de mandar pela rede.
const GRANDE: u64 = 300 << 20;

fn nome_serve(n: &str) -> R<&str> {
    if !n.is_empty() && n.len() < 80 && n.chars().all(|c| c.is_ascii_alphanumeric() || "-_".contains(c)) {
        Ok(n)
    } else {
        Err("Esse nome nao serve".into())
    }
}
/// Um texto livre vira pedaco de nome de pasta e de ramo.
pub fn apelido(t: &str) -> String {
    let mut s = String::new();
    for c in t.to_lowercase().chars() {
        let c = match c {
            'á' | 'à' | 'â' | 'ã' | 'ä' => 'a',
            'é' | 'ê' | 'è' => 'e',
            'í' => 'i',
            'ó' | 'ô' | 'õ' | 'ö' => 'o',
            'ú' | 'ü' => 'u',
            'ç' => 'c',
            c if c.is_ascii_alphanumeric() => c,
            _ => '-',
        };
        if c != '-' || !(s.is_empty() || s.ends_with('-')) {
            s.push(c);
        }
        if s.len() >= 40 {
            break;
        }
    }
    let s = s.trim_matches('-').to_string();
    if s.is_empty() { "copia".into() } else { s }
}

impl Origem {
    /// `sombra`: onde guardar o repositorio escondido, se a pasta nao tiver Git.
    pub fn nova(pasta: &Path, sombra: &Path) -> R<Self> {
        let so = Origem {
            pasta: pasta.into(),
            sombra: None,
        };
        match so.git(&["rev-parse", "--show-toplevel"], &[]) {
            Ok(t) => {
                let raiz = PathBuf::from(t.trim());
                let (a, b) = (raiz.canonicalize().unwrap_or(raiz), pasta.canonicalize().unwrap_or(pasta.into()));
                if a != b {
                    return Err("Esta pasta fica dentro de um projeto Git maior. Abra a pasta de cima para levar uma copia.".into());
                }
                Ok(so)
            }
            Err(e) if e.contains("not a git repository") => {
                let o = Origem {
                    pasta: pasta.into(),
                    sombra: Some(sombra.into()),
                };
                if !sombra.join("HEAD").exists() {
                    std::fs::create_dir_all(sombra).map_err(|e| e.to_string())?;
                    o.git(&["init", "-q"], &[])?;
                }
                Ok(o)
            }
            Err(e) => Err(e),
        }
    }
    fn comando(&self, args: &[&str], mais: &[(&str, String)]) -> Command {
        let mut c = Command::new(achar("git").unwrap_or_else(|| "git".into()));
        sem_janela(&mut c);
        c.current_dir(&self.pasta)
            .env("GIT_TERMINAL_PROMPT", "0")
            .env("LC_ALL", "C.UTF-8")
            .envs(QUEM)
            .args(["-c", "core.quotepath=off", "-c", "core.safecrlf=false"]);
        if let Some(s) = &self.sombra {
            c.env("GIT_DIR", s).env("GIT_WORK_TREE", &self.pasta);
        }
        c.envs(mais.iter().map(|(a, b)| (*a, b.as_str()))).args(args);
        c
    }
    fn saida(&self, args: &[&str], mais: &[(&str, String)]) -> R<(i32, String, String)> {
        let o = self.comando(args, mais).stdin(Stdio::null()).output().map_err(|e| {
            if e.kind() == std::io::ErrorKind::NotFound {
                "Instale o Git neste computador".to_string()
            } else {
                e.to_string()
            }
        })?;
        Ok((
            o.status.code().unwrap_or(1),
            String::from_utf8_lossy(&o.stdout).into(),
            String::from_utf8_lossy(&o.stderr).into(),
        ))
    }
    fn git(&self, args: &[&str], mais: &[(&str, String)]) -> R<String> {
        let (c, s, e) = self.saida(args, mais)?;
        if c == 0 {
            Ok(s.trim_end().to_string())
        } else if e.contains("not a git repository") {
            Err("not a git repository".into())
        } else {
            // O `push` diz o motivo no meio, entre parenteses, e termina com uma frase que nao ajuda.
            let porque = e
                .lines()
                .find_map(|l| l.trim().strip_prefix("! ")?.rsplit_once('(').map(|x| x.1.trim_end_matches(')')));
            Err(motivo(porque.unwrap_or(if e.trim().is_empty() { &s } else { &e }), "O Git falhou"))
        }
    }
    fn dir(&self) -> R<PathBuf> {
        Ok(match &self.sombra {
            Some(s) => s.clone(),
            None => self.pasta.join(self.git(&["rev-parse", "--git-dir"], &[])?),
        })
    }
    pub fn cabeca(&self) -> Option<String> {
        self.git(&["rev-parse", "-q", "--verify", "HEAD^{commit}"], &[])
            .ok()
            .filter(|s| !s.is_empty())
    }
    pub fn ramo(&self) -> String {
        self.git(&["symbolic-ref", "-q", "--short", "HEAD"], &[]).unwrap_or_default()
    }
    /// Um commit com a pasta inteira como esta agora. Usa um indice proprio: o da pessoa nao muda.
    pub fn foto(&self) -> R<String> {
        let d = self.dir()?;
        let indice = d.join(format!("concat-indice-{}", std::process::id()));
        let _ = std::fs::copy(d.join("index"), &indice);
        let i = [("GIT_INDEX_FILE", indice.to_string_lossy().to_string())];
        let r = (|| {
            self.confere_tamanho(&i)?;
            self.git(&["add", "-A"], &i)?;
            let t = self.git(&["write-tree"], &i)?;
            match self.cabeca() {
                Some(h) => self.git(&["commit-tree", &t, "-p", &h, "-m", "Concat: a pasta como estava"], &[]),
                None => self.git(&["commit-tree", &t, "-m", "Concat: a pasta como estava"], &[]),
            }
        })();
        let _ = std::fs::remove_file(&indice);
        r
    }
    fn confere_tamanho(&self, i: &[(&str, String)]) -> R<()> {
        let fora = self.git(&["ls-files", "-o", "--exclude-standard", "-z"], i)?;
        let mut soma = 0;
        for f in fora.split('\0').filter(|f| !f.is_empty()) {
            soma += std::fs::metadata(self.pasta.join(f)).map(|m| m.len()).unwrap_or(0);
            if soma > GRANDE {
                return Err("Ha mais de 300 MB de arquivos fora do Git nesta pasta. Ponha no .gitignore o que nao precisa ir.".into());
            }
        }
        Ok(())
    }
    /// Arquivos de configuracao que o Git ignora e que a copia pode precisar. So os nomes.
    pub fn ignorados(&self) -> Vec<String> {
        self.git(&["ls-files", "-o", "-i", "--exclude-standard", "--directory", "-z"], &[])
            .unwrap_or_default()
            .split('\0')
            .filter(|f| {
                let n = f.rsplit('/').next().unwrap_or("");
                n.starts_with(".env") || n.ends_with(".local") || n == ".npmrc" || n == "local.settings.json"
            })
            .take(40)
            .map(String::from)
            .collect()
    }
    /// Endereco que o Git usa para falar com a VPS e o programa que abre a conexao.
    fn endereco(maquina: &str, caminho: &str) -> R<(String, [(&'static str, String); 2])> {
        // `ssh` confere o nome da maquina antes de qualquer coisa.
        let c = ssh(maquina)?;
        let programa = achar(&c.get_program().to_string_lossy())
            .unwrap_or_else(|| PathBuf::from(c.get_program()))
            .to_string_lossy()
            .replace('\\', "/");
        let opcoes = "-o BatchMode=yes -o ConnectTimeout=12 -o ServerAliveInterval=15 -o ServerAliveCountMax=3";
        Ok((
            format!("ssh://{maquina}/~/{caminho}"),
            [
                ("GIT_SSH_COMMAND", format!("{} {opcoes}", aspas(&programa))),
                ("GIT_SSH_VARIANT", "ssh".into()),
            ],
        ))
    }

    /// Faz a copia na VPS e devolve onde ela ficou.
    pub fn leva(&self, projeto: &str, conversa: &str, maquina: &str, junto: &[String]) -> R<Copia> {
        let (projeto, conversa) = (nome_serve(projeto)?, nome_serve(conversa)?);
        let foto = self.foto()?;
        let base = self.cabeca().unwrap_or_else(|| foto.clone());
        let do_ramo = self.ramo();
        let ramo = if do_ramo.is_empty() { "copia".to_string() } else { do_ramo.clone() };
        let repo = format!(".concat/repos/{projeto}.git");
        remoto(
            maquina,
            &format!("command -v git >/dev/null || {{ echo 'Falta o Git na VPS' >&2; exit 1; }}; mkdir -p \"$HOME/.concat/repos\" \"$HOME/.concat/copias\" && chmod 700 \"$HOME/.concat\" && {{ [ -f \"$HOME/{repo}/HEAD\" ] || git init -q --bare \"$HOME/{repo}\"; }} && git -C \"$HOME/{repo}\" config receive.shallowUpdate true"),
            b"",
        )?
        .certa()?;
        let (url, amb) = Self::endereco(maquina, &repo)?;
        // Um clone raso so consegue mandar uma referencia por vez.
        let refs = [
            format!("{base}:refs/concat/{conversa}/base"),
            format!("{foto}:refs/concat/{conversa}/foto"),
        ];
        let raso = self
            .git(&["rev-parse", "--is-shallow-repository"], &[])
            .is_ok_and(|r| r.trim() == "true");
        for v in refs.chunks(if raso { 1 } else { 2 }) {
            let mut a = vec!["push", "--no-verify", "-q", "-f", &url];
            a.extend(v.iter().map(String::as_str));
            self.git(&a, &amb.each_ref().map(|(a, b)| (*a, b.clone())))?;
        }
        let origem = self.git(&["remote", "get-url", "origin"], &[]).unwrap_or_default();
        // Endereco com usuario e senha dentro nao viaja.
        let origem = if origem.contains("://") && origem.contains('@') && !origem.starts_with("ssh://") {
            String::new()
        } else {
            origem
        };
        let pasta = remoto(
            maquina,
            &format!(
                "set -e; r=\"$HOME/{repo}\"; d=\"$HOME/.concat/copias/{conversa}\"; rm -rf \"$d\"
git init -q \"$d\"; echo \"$r/objects\" > \"$d/.git/objects/info/alternates\"; [ -f \"$r/shallow\" ] && cp \"$r/shallow\" \"$d/.git/shallow\"
cd \"$d\"
[ -z {o} ] || git remote add origin {o}
git config user.name >/dev/null || git config user.name {n}; git config user.email >/dev/null || git config user.email {e}
git update-ref refs/heads/{ra} {base}; git symbolic-ref HEAD refs/heads/{ra}
git read-tree --reset -u {foto}; git read-tree {base}; git update-index -q --refresh >/dev/null 2>&1 || true
pwd",
                o = aspas(&origem),
                n = aspas(&self.git(&["config", "user.name"], &[]).unwrap_or_else(|_| "Concat".into())),
                e = aspas(&self.git(&["config", "user.email"], &[]).unwrap_or_else(|_| "concat@localhost".into())),
                ra = aspas(&ramo),
            ),
            b"",
        )?
        .certa()?
        .trim()
        .to_string();
        let c = Copia {
            maquina: Some(maquina.into()),
            pasta,
            ramo,
            do_ramo,
            base,
            foto,
        };
        for a in junto {
            let a = crate::arquivos::limpa(a)?;
            let b = std::fs::read(self.pasta.join(&a)).map_err(|_| format!("Nao consegui ler {a}"))?;
            envia(maquina, &format!("{}/{a}", c.pasta), &b)?;
        }
        Ok(c)
    }

    /// Faz a copia ao lado, num ramo novo, como uma pasta de trabalho do Git.
    pub fn separa(&self, conversa: &str, titulo: &str, onde: &Path) -> R<Copia> {
        nome_serve(conversa)?;
        if self.sombra.is_some() {
            return Err("Uma copia separada precisa de um projeto com Git. Comece em Versoes.".into());
        }
        let base = self.cabeca().ok_or("Salve a primeira versao do projeto antes de separar uma copia")?;
        let foto = self.foto()?;
        let nome = apelido(titulo);
        let existe = |r: &str| self.git(&["show-ref", "--verify", "-q", &format!("refs/heads/{r}")], &[]).is_ok();
        let (mut ramo, mut n) = (nome.clone(), 2);
        while existe(&ramo) || onde.join(&ramo).exists() {
            ramo = format!("{nome}-{n}");
            n += 1;
        }
        let pasta = onde.join(&ramo);
        std::fs::create_dir_all(onde).map_err(|e| e.to_string())?;
        let p = pasta.to_string_lossy().to_string();
        self.git(&["worktree", "add", "-q", "-b", &ramo, &p, &base], &[])?;
        let la = Origem {
            pasta: pasta.clone(),
            sombra: None,
        };
        la.git(&["read-tree", "--reset", "-u", &foto], &[])?;
        la.git(&["read-tree", &base], &[])?;
        for a in self.ignorados().iter().filter(|a| !a.ends_with('/')) {
            let alvo = pasta.join(a);
            if let Some(d) = alvo.parent() {
                let _ = std::fs::create_dir_all(d);
            }
            let _ = std::fs::copy(self.pasta.join(a), alvo);
        }
        // Segura a foto: sem um nome, a faxina do Git poderia levar embora.
        self.git(&["update-ref", &format!("refs/concat/{conversa}/foto"), &foto], &[])?;
        Ok(Copia {
            maquina: None,
            pasta: p,
            ramo,
            do_ramo: self.ramo(),
            base,
            foto,
        })
    }

    /// Traz o que mudou na copia. O que a pessoa mudou aqui desde a ida fica, somado.
    pub fn traz(&self, conversa: &str, c: &Copia) -> R<Volta> {
        let conversa = nome_serve(conversa)?;
        let (fim, cabeca) = match &c.maquina {
            None => {
                let la = Origem {
                    pasta: PathBuf::from(&c.pasta),
                    sombra: None,
                };
                (la.foto()?, la.cabeca().ok_or("A copia perdeu a historia dela")?)
            }
            Some(m) => {
                let t = remoto(
                    m,
                    &format!(
                        "set -e; cd {}; i=$(git rev-parse --git-dir)/concat-indice; cp \"$(git rev-parse --git-dir)/index\" \"$i\" 2>/dev/null || true
export GIT_INDEX_FILE=\"$i\" GIT_AUTHOR_NAME=Concat GIT_AUTHOR_EMAIL=concat@localhost GIT_COMMITTER_NAME=Concat GIT_COMMITTER_EMAIL=concat@localhost
git add -A; t=$(git write-tree); h=$(git rev-parse HEAD); f=$(git commit-tree \"$t\" -p \"$h\" -m 'Concat: a copia na volta')
rm -f \"$i\"; unset GIT_INDEX_FILE; git update-ref refs/concat/fim \"$f\"; git update-ref refs/concat/cabeca \"$h\"; echo \"$f $h\"",
                        aspas(&c.pasta)
                    ),
                    b"",
                )?
                .certa()?;
                let (f, h) = t.trim().split_once(' ').ok_or("A VPS respondeu algo estranho")?;
                let (url, amb) = Self::endereco(m, &format!(".concat/copias/{conversa}"))?;
                self.git(
                    &[
                        "fetch",
                        "-q",
                        "--no-tags",
                        "--no-write-fetch-head",
                        &url,
                        &format!("+refs/concat/fim:refs/concat/{conversa}/fim"),
                        &format!("+refs/concat/cabeca:refs/concat/{conversa}/cabeca"),
                    ],
                    &amb.each_ref().map(|(a, b)| (*a, b.clone())),
                )?;
                (f.to_string(), h.to_string())
            }
        };
        let agora = self.foto()?;
        // Desfazer: a pasta como estava antes da volta fica guardada com nome.
        let _ = self.git(&["update-ref", &format!("refs/concat/{conversa}/antes"), &agora], &[]);
        let arvore = |x: &str| self.git(&["rev-parse", &format!("{x}^{{tree}}")], &[]);
        let mut v = Volta::default();
        let mut briga = String::new();
        let junto = if arvore(&agora)? == arvore(&c.foto)? {
            arvore(&fim)?
        } else {
            let (cod, s, e) = self.saida(
                &[
                    "merge-tree",
                    "--write-tree",
                    "--no-messages",
                    "-z",
                    &format!("--merge-base={}", c.foto),
                    &agora,
                    &fim,
                ],
                &[],
            )?;
            if cod > 1 {
                return Err(if e.contains("usage") || e.contains("unknown option") {
                    "O Git deste computador e antigo demais para somar os dois lados. Atualize o Git.".into()
                } else {
                    motivo(&e, "Nao consegui somar os dois lados")
                });
            }
            let (a, r) = s.split_once('\0').unwrap_or((&s, ""));
            briga = r.into();
            a.trim().to_string()
        };
        v.arquivos = self
            .git(&["diff-tree", "-r", "--name-only", "-z", &arvore(&agora)?, &junto], &[])?
            .split('\0')
            .filter(|x| !x.is_empty())
            .map(String::from)
            .collect();
        // Escreve so o que mudou. Se um arquivo mudou neste instante, o Git recusa e nada e perdido.
        let d = self.dir()?;
        let indice = d.join(format!("concat-volta-{}", std::process::id()));
        let i = [("GIT_INDEX_FILE", indice.to_string_lossy().to_string())];
        let r = (|| {
            self.git(&["read-tree", &agora], &i)?;
            let _ = self.git(&["update-index", "-q", "--refresh"], &i);
            self.git(&["read-tree", "-m", "-u", &agora, &junto], &i)
        })();
        let _ = std::fs::remove_file(&indice);
        r?;

        let novos = format!("{}..{cabeca}", c.base);
        v.commits = self
            .git(&["rev-list", "--count", &novos], &[])
            .ok()
            .and_then(|n| n.parse().ok())
            .unwrap_or(0);
        if v.commits > 0 && self.sombra.is_none() {
            let segue = self.cabeca().as_deref() == Some(&c.base)
                && self.ramo() == c.do_ramo
                && !c.do_ramo.is_empty()
                && self.git(&["merge-base", "--is-ancestor", &c.base, &cabeca], &[]).is_ok();
            if segue {
                self.git(&["update-ref", "-m", "Concat: voltou da copia", "HEAD", &cabeca, &c.base], &[])?;
                self.git(&["read-tree", &cabeca], &[])?;
                let _ = self.git(&["update-index", "-q", "--refresh"], &[]);
            } else {
                let r = format!("copia/{}", if c.maquina.is_some() { conversa } else { &c.ramo });
                self.git(&["branch", "-f", &r, &cabeca], &[])?;
                v.ramo = Some(r);
            }
        }
        // Conflito vira conflito de verdade no indice: a tela de Versoes ja sabe resolver.
        let linhas: Vec<&str> = briga.split('\0').filter(|l| l.contains('\t')).collect();
        if !linhas.is_empty() {
            let mut entra = String::new();
            for l in &linhas {
                let (_, nome) = l.split_once('\t').unwrap_or_default();
                if !v.conflitos.iter().any(|x| x == nome) {
                    v.conflitos.push(nome.into());
                    entra.push_str(&format!("0 {} 0\t{nome}\0", "0".repeat(c.base.len())));
                }
            }
            for l in &linhas {
                entra.push_str(l);
                entra.push('\0');
            }
            let mut f = self
                .comando(&["update-index", "-z", "--index-info"], &[])
                .stdin(Stdio::piped())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .spawn()
                .map_err(|e| e.to_string())?;
            if let Some(mut e) = f.stdin.take() {
                e.write_all(entra.as_bytes()).map_err(|e| e.to_string())?;
            }
            let _ = f.wait();
        }
        Ok(v)
    }

    /// Joga a copia fora. O que voltou continua aqui.
    pub fn larga(&self, conversa: &str, c: &Copia) -> R<()> {
        let conversa = nome_serve(conversa)?;
        match &c.maquina {
            Some(m) => {
                remoto(m, &format!("rm -rf \"$HOME/.concat/copias/{conversa}\""), b"")?.certa()?;
            }
            None => {
                let _ = self.git(&["worktree", "remove", "--force", &c.pasta], &[]);
                let _ = std::fs::remove_dir_all(&c.pasta);
                let _ = self.git(&["worktree", "prune"], &[]);
                // O ramo so sai se nada dele se perde.
                let _ = self.git(&["branch", "-d", &c.ramo], &[]);
            }
        }
        for r in ["foto", "fim", "cabeca"] {
            let _ = self.git(&["update-ref", "-d", &format!("refs/concat/{conversa}/{r}")], &[]);
        }
        Ok(())
    }
}

/// Manda um arquivo inteiro para a VPS, sem passar pela linha dividida com os outros pedidos.
pub fn envia(maquina: &str, caminho: &str, dados: &[u8]) -> R<()> {
    // `~/` no comeco e a casa de la.
    let alvo = match caminho.strip_prefix("~/") {
        Some(r) => format!("\"$HOME\"/{}", aspas(r)),
        None => aspas(caminho),
    };
    let mut f = ssh(maquina)?
        .arg(format!("umask 077; f={alvo}; mkdir -p \"$(dirname \"$f\")\" && cat > \"$f\""))
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Nao consegui abrir o ssh: {e}"))?;
    let mandou = f.stdin.take().ok_or("sem entrada")?.write_all(dados);
    let o = f.wait_with_output().map_err(|e| e.to_string())?;
    if o.status.success() && mandou.is_ok() {
        Ok(())
    } else {
        Err(motivo(&String::from_utf8_lossy(&o.stderr), "O envio para a VPS falhou"))
    }
}
/// Traz um arquivo da VPS.
pub fn recebe(maquina: &str, caminho: &str) -> R<Vec<u8>> {
    let mut f = ssh(maquina)?
        .arg(format!("cat {}", aspas(caminho)))
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Nao consegui abrir o ssh: {e}"))?;
    let mut v = vec![];
    f.stdout
        .take()
        .ok_or("sem saida")?
        .read_to_end(&mut v)
        .map_err(|e| e.to_string())?;
    let o = f.wait_with_output().map_err(|e| e.to_string())?;
    if o.status.success() {
        Ok(v)
    } else {
        Err(motivo(&String::from_utf8_lossy(&o.stderr), "Nao consegui trazer o arquivo da VPS"))
    }
}
