//! A copia vai, o agente trabalha la, a pessoa mexe aqui, e a volta soma os dois lados.
#![cfg(unix)]
use concat_projeto::{
    Lugar,
    copia::{Copia, Origem, apelido},
    git,
};
use std::{fs, path::Path, process::Command, sync::Once};

fn git_(d: &Path, a: &[&str]) -> String {
    let o = Command::new("git").args(a).current_dir(d).output().unwrap();
    assert!(o.status.success(), "{a:?}: {}", String::from_utf8_lossy(&o.stderr));
    String::from_utf8_lossy(&o.stdout).trim().into()
}
fn pasta(n: &str) -> std::path::PathBuf {
    let d = std::env::temp_dir().join(format!("concat-copia-{n}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&d);
    fs::create_dir_all(&d).unwrap();
    d
}
fn escreve(d: &Path, n: &str, t: &str) {
    if let Some(p) = d.join(n).parent() {
        fs::create_dir_all(p).unwrap();
    }
    fs::write(d.join(n), t).unwrap();
}
fn le(d: &Path, n: &str) -> String {
    fs::read_to_string(d.join(n)).unwrap_or_else(|_| "NADA".into())
}
const TEXTO: &str = "1\n2\n3\n4\n5\n6\n7\n8\n9\n";
fn projeto(n: &str) -> std::path::PathBuf {
    let d = pasta(n);
    git_(&d, &["init", "-q", "-b", "main"]);
    git_(&d, &["config", "user.name", "Pessoa"]);
    git_(&d, &["config", "user.email", "pessoa@exemplo.com"]);
    escreve(&d, "a.txt", TEXTO);
    escreve(&d, "vai embora.txt", "x\n");
    escreve(&d, ".gitignore", ".env\nnode_modules/\n");
    git_(&d, &["add", "-A"]);
    git_(&d, &["commit", "-q", "-m", "um"]);
    // Trabalho pela metade: um arquivo mudado, um novo, um escolhido.
    escreve(&d, "a.txt", &TEXTO.replace('5', "cinco"));
    escreve(&d, "novo/ção.txt", "novo\n");
    escreve(&d, "escolhido.txt", "e\n");
    git_(&d, &["add", "escolhido.txt"]);
    escreve(&d, ".env", "SEGREDO=1\n");
    escreve(&d, "node_modules/x/i.js", "lixo\n");
    d
}
/// Uma VPS de mentira: o ssh roda o comando aqui mesmo, com outra casa.
fn vps() -> &'static str {
    static UMA: Once = Once::new();
    UMA.call_once(|| {
        use std::os::unix::fs::PermissionsExt;
        let casa = pasta("vps");
        let f = casa.join("ssh");
        fs::write(
            &f,
            format!("#!/bin/sh\nfor c; do :; done\ncd {0}; HOME={0} exec sh -c \"$c\"\n", casa.display()),
        )
        .unwrap();
        fs::set_permissions(&f, fs::Permissions::from_mode(0o755)).unwrap();
        unsafe { std::env::set_var("CONCAT_SSH", &f) };
    });
    "eu@vps"
}
fn origem(d: &Path) -> Origem {
    Origem::nova(d, &d.with_extension("sombra")).unwrap()
}

/// O mesmo roteiro vale para a copia ao lado e para a VPS.
fn roteiro(n: &str, faz: impl Fn(&Origem) -> Copia) {
    let d = projeto(n);
    let antes = git_(&d, &["status", "--porcelain"]);
    let o = origem(&d);
    let c = faz(&o);
    assert_eq!(git_(&d, &["status", "--porcelain"]), antes, "a ida nao mexe em nada daqui");
    let la = Path::new(&c.pasta);
    assert!(le(la, "a.txt").contains("cinco"));
    assert_eq!(le(la, "novo/ção.txt"), "novo\n");
    assert_eq!(le(la, "node_modules/x/i.js"), "NADA");
    let s = git::situacao(&Lugar::local(la)).unwrap();
    assert_eq!(s.mudancas.len(), 3, "o que nao foi salvo continua por salvar: {:?}", s.mudancas);

    // La: um commit, um arquivo novo sem salvar, um apagado. Aqui: outra linha do mesmo arquivo e um arquivo novo.
    escreve(la, "a.txt", &le(la, "a.txt").replace('9', "nove"));
    git_(la, &["add", "a.txt"]);
    git_(la, &["commit", "-q", "-m", "do agente"]);
    escreve(la, "feito.txt", "f\n");
    fs::remove_file(la.join("vai embora.txt")).unwrap();
    escreve(&d, "a.txt", &le(&d, "a.txt").replace('1', "um"));
    escreve(&d, "daqui.txt", "d\n");
    let v = o.traz("t1", &c).unwrap();
    assert_eq!((v.commits, v.conflitos.len(), v.ramo.clone()), (1, 0, None), "{v:?}");
    assert_eq!(le(&d, "a.txt"), "um\n2\n3\n4\ncinco\n6\n7\n8\nnove\n");
    assert_eq!((le(&d, "feito.txt"), le(&d, "daqui.txt")), ("f\n".into(), "d\n".into()));
    assert_eq!(le(&d, "vai embora.txt"), "NADA");
    assert_eq!(le(&d, ".env"), "SEGREDO=1\n");
    assert_eq!(git_(&d, &["log", "-1", "--format=%s"]), "do agente");
    assert_eq!(git_(&d, &["branch", "--show-current"]), "main");
    o.larga("t1", &c).unwrap();
    assert!(!la.exists());
    assert_eq!(git_(&d, &["for-each-ref", "refs/concat/t1/foto"]), "");
}
#[test]
fn ao_lado() {
    let onde = pasta("aolado-copias");
    roteiro("aolado", |o| {
        let c = o.separa("t1", "Arruma o frete grátis!", &onde).unwrap();
        assert_eq!((c.ramo.as_str(), c.do_ramo.as_str()), ("arruma-o-frete-gratis", "main"));
        assert_eq!(
            le(Path::new(&c.pasta), ".env"),
            "SEGREDO=1\n",
            "neste computador a configuracao vai junto"
        );
        c
    });
}
#[test]
fn na_vps() {
    let m = vps();
    roteiro("navps", |o| {
        assert_eq!(o.ignorados(), [".env"]);
        let c = o.leva("p1", "t1", m, &[]).unwrap();
        assert_eq!(le(Path::new(&c.pasta), ".env"), "NADA", "segredo so vai se a pessoa mandar");
        assert_eq!(c.ramo, "main");
        c
    });
}
#[test]
fn briga_vira_conflito_e_nada_se_perde() {
    let m = vps();
    let d = projeto("briga");
    let o = origem(&d);
    let c = o.leva("p2", "t2", m, &[".env".into()]).unwrap();
    let la = Path::new(&c.pasta);
    assert_eq!(le(la, ".env"), "SEGREDO=1\n");
    escreve(la, "a.txt", &le(la, "a.txt").replace("cinco", "do agente"));
    git_(la, &["commit", "-qam", "do agente"]);
    // A pessoa salvou outra versao aqui e mudou a mesma linha.
    git_(&d, &["commit", "-qam", "da pessoa"]);
    escreve(&d, "a.txt", &le(&d, "a.txt").replace("cinco", "da pessoa"));
    let v = o.traz("t2", &c).unwrap();
    assert_eq!(v.conflitos, ["a.txt"]);
    assert_eq!(
        v.ramo.as_deref(),
        Some("copia/t2"),
        "o commit de la fica num ramo, sem atropelar o daqui"
    );
    let t = le(&d, "a.txt");
    assert!(t.contains("da pessoa") && t.contains("do agente") && t.contains("<<<<<<<"));
    let l = Lugar::local(&d);
    assert_eq!(
        git::situacao(&l)
            .unwrap()
            .mudancas
            .iter()
            .find(|x| x.caminho == "a.txt")
            .unwrap()
            .tipo,
        'U'
    );
    let [_, meu, dele] = git::conflito(&l, "a.txt").unwrap();
    assert!(meu.unwrap().contains("da pessoa") && dele.unwrap().contains("do agente"));
    assert_eq!(git_(&d, &["log", "-1", "--format=%s"]), "da pessoa");
}
#[test]
fn pasta_sem_git_tambem_vai() {
    let m = vps();
    let d = pasta("semgit");
    escreve(&d, "ideia.md", "oi\n");
    let o = origem(&d);
    let c = o.leva("p3", "t3", m, &[]).unwrap();
    assert!(!d.join(".git").exists());
    let la = Path::new(&c.pasta);
    assert_eq!(le(la, "ideia.md"), "oi\n");
    escreve(la, "ideia.md", "oi, tudo bem\n");
    let v = o.traz("t3", &c).unwrap();
    assert_eq!((v.arquivos, v.ramo), (vec!["ideia.md".to_string()], None));
    assert_eq!(le(&d, "ideia.md"), "oi, tudo bem\n");
    assert!(o.separa("t3", "x", &d).is_err());
}
#[test]
fn clone_raso_tambem_vai() {
    let m = vps();
    let cheio = projeto("cheio");
    git_(&cheio, &["commit", "-qam", "dois"]);
    let d = pasta("raso").join("p");
    git_(
        &cheio,
        &[
            "clone",
            "-q",
            "--depth",
            "1",
            &format!("file://{}", cheio.display()),
            d.to_str().unwrap(),
        ],
    );
    let o = origem(&d);
    let c = o.leva("p4", "t4", m, &[]).unwrap();
    escreve(Path::new(&c.pasta), "la.txt", "l\n");
    assert_eq!(o.traz("t4", &c).unwrap().arquivos, ["la.txt"]);
}
#[test]
fn nomes() {
    assert_eq!(apelido("  Põe o botão de Sair!! "), "poe-o-botao-de-sair");
    assert_eq!(apelido("???"), "copia");
    let d = projeto("nomes");
    assert!(origem(&d).leva("../x", "t", "eu@vps", &[]).is_err());
    assert!(origem(&d).leva("p", "t", "-oProxyCommand=x", &[]).is_err());
}
