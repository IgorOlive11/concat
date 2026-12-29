use concat_projeto::{Lugar, arquivos as a, git};
use std::{fs, process::Command};
fn novo(n: &str) -> (std::path::PathBuf, Lugar) {
    let d = std::env::temp_dir().join(format!("concat-git-{n}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&d);
    fs::create_dir_all(&d).unwrap();
    let l = Lugar::local(&d);
    assert!(!git::situacao(&l).unwrap().tem);
    git::comecar(&l).unwrap();
    git::sou(&l, "Pessoa", "pessoa@exemplo.com").unwrap();
    config(&d, "core.autocrlf", "false");
    (d, l)
}
fn config(d: &std::path::Path, k: &str, v: &str) {
    assert!(
        Command::new("git")
            .args(["config", k, v])
            .current_dir(d)
            .status()
            .unwrap()
            .success()
    );
}
fn s(v: &[&str]) -> Vec<String> {
    v.iter().map(|x| x.to_string()).collect()
}

#[test]
fn escolhe_salva_e_volta() {
    let (d, l) = novo("ciclo");
    a::escrever(&l, "um com espaço.txt", "a\nb\nc\n", None).unwrap();
    a::escrever(&l, "dois.txt", "x\n", None).unwrap();
    git::escolher(&l, &s(&["um com espaço.txt"])).unwrap();
    let st = git::situacao(&l).unwrap();
    assert_eq!(st.branch, "main");
    assert_eq!(
        st.mudancas
            .iter()
            .map(|m| (m.caminho.as_str(), m.tipo, m.escolhido))
            .collect::<Vec<_>>(),
        [("um com espaço.txt", 'A', true), ("dois.txt", '?', false)]
    );
    git::soltar(&l, &s(&["um com espaço.txt"])).unwrap();
    assert!(git::situacao(&l).unwrap().mudancas.iter().all(|m| !m.escolhido));
    assert!(git::salvar(&l, " ", false).is_err());
    git::escolher(&l, &s(&["."])).unwrap();
    git::salvar(&l, "Primeira\n\ncorpo", false).unwrap();
    a::escrever(&l, "um com espaço.txt", "a\nB\nc\n", None).unwrap();
    let x = git::lados(&l, "um com espaço.txt", None, "mudou").unwrap();
    assert_eq!((x.antes.as_deref(), x.depois.as_deref()), (Some("a\nb\nc\n"), Some("a\nB\nc\n")));
    git::escolher(&l, &s(&["."])).unwrap();
    git::salvar(&l, "Segunda", false).unwrap();
    let h = git::historico(&l, 10, 0, None, true).unwrap();
    assert_eq!((h[0].titulo.as_str(), h[1].corpo.as_str(), h.len()), ("Segunda", "corpo", 2));
    assert_eq!(git::arquivos_da(&l, &h[1].id).unwrap().len(), 2);
    git::voltar(&l, &h[1].id, None).unwrap();
    assert_eq!(fs::read_to_string(d.join("um com espaço.txt")).unwrap(), "a\nb\nc\n");
    assert_eq!(git::historico(&l, 10, 0, None, false).unwrap().len(), 3);
    git::desfazer_ultima(&l).unwrap();
    assert_eq!(git::historico(&l, 10, 0, None, false).unwrap().len(), 2);
    assert_eq!(git::autoria(&l, "dois.txt").unwrap()[0].autor, "Pessoa");
}
#[test]
fn trecho_entra_sozinho() {
    let (_, l) = novo("trecho");
    let base: String = (1..=30).map(|n| format!("l{n}\n")).collect();
    a::escrever(&l, "a.txt", &base, None).unwrap();
    git::escolher(&l, &s(&["."])).unwrap();
    git::salvar(&l, "base", false).unwrap();
    a::escrever(&l, "a.txt", &base.replace("l2\n", "DOIS\n").replace("l25\n", "VINTE\n"), None).unwrap();
    git::trecho(&l, "--- a/a.txt\n+++ b/a.txt\n@@ -2 +2 @@\n-l2\n+DOIS\n", true, false).unwrap();
    let x = git::lados(&l, "a.txt", None, "escolhido").unwrap().depois.unwrap();
    assert!(x.contains("DOIS") && !x.contains("VINTE"));
    git::descartar(&l, &s(&["a.txt"])).unwrap();
    let x = a::ler(&l, "a.txt").unwrap().texto.unwrap();
    assert!(x.contains("DOIS") && !x.contains("VINTE"));
}
/// No Windows o Git costuma guardar LF e deixar CRLF na pasta. Escolher e descartar um trecho tem que funcionar igual.
#[test]
fn trecho_com_quebra_de_linha_do_windows() {
    let (d, l) = novo("crlf");
    config(&d, "core.autocrlf", "true");
    a::escrever(&l, "a.txt", "l1\r\nl2\r\nl3\r\n", None).unwrap();
    git::escolher(&l, &s(&["."])).unwrap();
    git::salvar(&l, "base", false).unwrap();
    a::escrever(&l, "a.txt", "l1\r\nDOIS\r\nTRES\r\n", None).unwrap();
    git::trecho(&l, "--- a/a.txt\n+++ b/a.txt\n@@ -2 +2 @@\n-l2\n+DOIS\n", true, false).unwrap();
    assert_eq!(
        git::lados(&l, "a.txt", None, "escolhido").unwrap().depois.as_deref(),
        Some("l1\nDOIS\nl3\n")
    );
    git::trecho(&l, "--- a/a.txt\n+++ b/a.txt\n@@ -3 +3 @@\n-l3\n+TRES\n", false, true).unwrap();
    assert_eq!(fs::read_to_string(d.join("a.txt")).unwrap(), "l1\r\nDOIS\r\nl3\r\n");
}
#[test]
fn conflito_aparece_e_se_resolve() {
    let (_, l) = novo("conflito");
    let poe = |t: &str, m: &str| {
        a::escrever(&l, "a.txt", t, None).unwrap();
        git::escolher(&l, &s(&["."])).unwrap();
        git::salvar(&l, m, false).unwrap();
    };
    poe("base\n", "base");
    git::ir(&l, "outra", true, None).unwrap();
    poe("deles\n", "deles");
    git::ir(&l, "main", false, None).unwrap();
    poe("meu\n", "meu");
    assert!(git::juntar(&l, "outra").is_err());
    let st = git::situacao(&l).unwrap();
    assert_eq!((st.no_meio.as_deref(), st.mudancas[0].tipo), (Some("merge"), 'U'));
    assert_eq!(
        git::conflito(&l, "a.txt").unwrap().map(|x| x.unwrap()),
        ["base\n", "meu\n", "deles\n"]
    );
    assert!(git::terminar(&l, false).is_err());
    a::escrever(&l, "a.txt", "os dois\n", None).unwrap();
    git::escolher(&l, &s(&["a.txt"])).unwrap();
    git::terminar(&l, false).unwrap();
    assert_eq!(git::situacao(&l).unwrap().no_meio, None);
    assert!(git::ir(&l, "--force", false, None).is_err());
}
#[test]
fn envia_puxa_e_avisa_quando_ficou_para_tras() {
    let (d, l) = novo("envio");
    let r = d.with_extension("remoto");
    let _ = fs::remove_dir_all(&r);
    assert!(
        Command::new("git")
            .args(["init", "-q", "--bare", "-b", "main"])
            .arg(&r)
            .status()
            .unwrap()
            .success()
    );
    a::escrever(&l, "a.txt", "1\n", None).unwrap();
    git::escolher(&l, &s(&["."])).unwrap();
    git::salvar(&l, "um", false).unwrap();
    assert!(git::enviar(&l).is_err());
    l.roda("git", &["remote", "add", "origin", r.to_str().unwrap()], b"").unwrap();
    git::sincronizar(&l).unwrap();
    let d2 = d.with_extension("dois");
    let _ = fs::remove_dir_all(&d2);
    assert!(
        Command::new("git")
            .args(["clone", "-q"])
            .arg(&r)
            .arg(&d2)
            .status()
            .unwrap()
            .success()
    );
    let l2 = Lugar::local(&d2);
    git::sou(&l2, "Outra", "outra@exemplo.com").unwrap();
    a::escrever(&l2, "b.txt", "2\n", None).unwrap();
    git::escolher(&l2, &s(&["."])).unwrap();
    git::salvar(&l2, "dois", false).unwrap();
    git::enviar(&l2).unwrap();
    a::escrever(&l, "a.txt", "3\n", None).unwrap();
    git::escolher(&l, &s(&["."])).unwrap();
    git::salvar(&l, "tres", false).unwrap();
    assert!(git::enviar(&l).unwrap_err().contains("nao puxou"));
    git::buscar(&l).unwrap();
    let st = git::situacao(&l).unwrap();
    assert_eq!((st.na_frente, st.atras), (1, 1));
    git::sincronizar(&l).unwrap();
    assert!(d.join("b.txt").exists());
    assert_eq!(git::situacao(&l).unwrap().na_frente, 0);
    a::escrever(&l, "novo.txt", "", None).unwrap();
    git::guardar(&l, "depois").unwrap();
    assert_eq!(git::guardados(&l).unwrap(), ["depois"]);
    git::recuperar(&l, 0).unwrap();
    assert!(d.join("novo.txt").exists());
}

#[test]
fn envia_para_o_remoto_escolhido_e_esconde_a_senha() {
    let (d, l) = novo("remotos");
    for n in ["origin", "casa"] {
        let r = d.with_extension(n);
        let _ = fs::remove_dir_all(&r);
        assert!(
            Command::new("git")
                .args(["init", "-q", "--bare"])
                .arg(&r)
                .status()
                .unwrap()
                .success()
        );
        l.roda("git", &["remote", "add", n, r.to_str().unwrap()], b"").unwrap();
    }
    l.roda("git", &["remote", "add", "zweb", "https://eu:segredo@exemplo.com/a/b.git"], b"")
        .unwrap();
    a::escrever(&l, "a.txt", "1\n", None).unwrap();
    git::escolher(&l, &s(&["."])).unwrap();
    git::salvar(&l, "um", false).unwrap();
    let st = git::situacao(&l).unwrap();
    assert_eq!(st.remoto.as_deref(), Some("origin"));
    assert!(
        st.remotos.iter().any(|r| r.url == "https://exemplo.com/a/b.git"),
        "{:?}",
        st.remotos
    );
    git::enviar_para(&l, "casa").unwrap();
    git::enviar(&l).unwrap();
    let st = git::situacao(&l).unwrap();
    assert_eq!(st.remota.unwrap().split('/').next(), Some("casa"));
    assert!(git::enviar_para(&l, "nenhum").is_err());
    // Branch que nasceu acompanhando outra ganha o lugar dela, sem escrever na de origem.
    let base = st.branch;
    l.roda("git", &["checkout", "-q", "-b", "nova", "--track", &format!("casa/{base}")], b"")
        .unwrap();
    a::escrever(&l, "b.txt", "2\n", None).unwrap();
    git::escolher(&l, &s(&["."])).unwrap();
    git::salvar(&l, "dois", false).unwrap();
    git::enviar(&l).unwrap();
    assert_eq!(git::situacao(&l).unwrap().remota.as_deref(), Some("casa/nova"));
}
