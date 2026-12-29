use super::*;

fn abre(t: &str) -> Planilha {
    Planilha::abrir("a.csv", t.as_bytes()).unwrap()
}
fn csv(p: &mut Planilha) -> String {
    String::from_utf8(p.bytes("a.csv").unwrap()).unwrap()
}
fn ve(p: &Planilha) -> Vec<Vec<String>> {
    p.textos(Faixa {
        l0: 0,
        c0: 0,
        l1: 99,
        c1: 25,
    })
}
const TUDO: Janela = Janela {
    x: 0.0,
    y: 0.0,
    w: 2000.0,
    h: 900.0,
    tem: 0,
};

#[test]
fn csv_volta_igual_menos_onde_mexeu() {
    let t = "codigo;valor;data;obs\r\n007;1.234,50;28/12/2026;\"a;b\"\r\n1.50;1,5;2026-12-28;\r\n";
    let mut p = abre(t);
    assert!(!p.sujo());
    assert_eq!(csv(&mut p), t);
    p.escreve(1, 1, "2,5").unwrap();
    assert!(p.sujo());
    assert_eq!(csv(&mut p), t.replace("1.234,50", "2,50"));
    // A linha que mudou de lugar tambem volta com as mesmas letras.
    p.faz("home.insertRows", json!({ "rows": "2:2" }), None).unwrap();
    assert!(
        csv(&mut p).contains("007;2,50;28/12/2026;\"a;b\"\r\n1.50;1,5;2026-12-28"),
        "{}",
        csv(&mut p)
    );
}
#[test]
fn csv_com_virgula_e_formula() {
    let t = "item,qtd,total\nCaixa,3,=B2*2\nFita,1.5,=B3*2\n";
    let mut p = abre(t);
    assert_eq!(csv(&mut p), t);
    assert_eq!(ve(&p)[2], ["Fita", "1,5", "3"]);
    p.escreve(3, 2, "=SOMA(C2:C3)").unwrap();
    assert_eq!(ve(&p)[3][2], "9");
    assert!(csv(&mut p).ends_with(",,=SOMA(C2:C3)\n"));
}
#[test]
fn digita_em_portugues() {
    let mut p = abre("a\n");
    for (t, sai, edita) in [
        ("1.234,5", "1.234,50", "1234,5"),
        ("28/12/2026", "28/12/2026", "28/12/2026"),
        ("10%", "10%", "10%"),
        ("=SE(1>0;\"sim\";\"não\")", "sim", "=SE(1>0;\"sim\";\"não\")"),
        ("=PROCV(9;A1:B2;2;FALSO)", "#N/D", "=PROCV(9;A1:B2;2;FALSO)"),
        ("verdadeiro", "VERDADEIRO", "VERDADEIRO"),
        ("Olá", "Olá", "Olá"),
    ] {
        p.faz("edit.clearAll", json!({ "range": "B2" }), None).unwrap();
        p.escreve(1, 1, t).unwrap();
        assert_eq!(ve(&p)[1][1], sai, "{t}");
        assert_eq!(p.celula(1, 1)["texto"], edita, "{t}");
    }
    p.escreve(1, 1, "=HOJE()").unwrap();
    assert_eq!(ve(&p)[1][1].len(), 10);
    assert!(p.escreve(1, 1, "=SOMA(").is_ok() || p.escreve(1, 1, "=SOMA((").is_err());
}
#[test]
fn excel_guarda_formato_grafico_e_folhas() {
    let mut p = abre("mes;valor\njan;10\nfev;30\nmar;20\n");
    p.faz("home.bold", json!({ "range": "A1:B1" }), None).unwrap();
    p.faz("home.fillColor", json!({ "range": "A1:B1", "color": "#FFCC00" }), None)
        .unwrap();
    p.faz("insert.chart", json!({ "range": "A1:B4", "type": "column" }), None).unwrap();
    p.faz("home.mergeCenter", json!({ "range": "D1:E2" }), None).unwrap();
    p.faz("view.freezeTopRow", json!({}), None).unwrap();
    p.faz("home.insertSheet", json!({ "name": "Resumo" }), None).unwrap();
    p.escreve(0, 0, "=SOMA(a!B2:B4)").unwrap();
    let b = p.bytes("x.xlsx").unwrap();
    let mut q = Planilha::abrir("x.xlsx", &b).unwrap();
    assert!(!q.sujo());
    let e = q.estado();
    assert_eq!(e["folhas"].as_array().unwrap().len(), 2);
    assert_eq!(ve(&q)[0][0], "60");
    q.faz("sheet.activate", json!({ "sheet": 0 }), None).unwrap();
    let v = q.ver(TUDO);
    assert_eq!(v["preso"]["l"], 1);
    assert_eq!(v["juntas"].as_array().unwrap().len(), 1);
    assert!(v["objetos"][0]["svg"].as_str().unwrap().contains("<rect"));
    let c = v["celulas"].as_array().unwrap().iter().find(|c| c[2] == "mes").unwrap();
    let e = &v["estilos"][c[3].as_u64().unwrap() as usize];
    assert_eq!((e["f"].as_str(), e["n"].as_bool()), (Some("#ffcc00"), Some(true)));
    // Desfazer passa por qualquer comando.
    q.faz("data.sortDescending", json!({ "range": "A2:B4", "column": "B" }), None)
        .unwrap();
    assert_eq!(ve(&q)[1][0], "fev");
    q.faz("edit.undo", json!({}), None).unwrap();
    assert_eq!(ve(&q)[1][0], "jan");
    assert!(!q.bytes("x.pdf").unwrap().is_empty());
}
#[test]
fn comando_nao_toca_em_disco() {
    let mut p = abre("a\n");
    for (c, x) in [
        ("file.saveAs", json!({ "path": "/tmp/x.xlsx" })),
        ("insert.picture", json!({ "path": "/etc/passwd" })),
        ("data.getData", json!({ "path": "/etc/passwd" })),
        ("automate.newScript", json!({ "name": "x", "commands": [] })),
        ("nao.existe", json!({})),
    ] {
        assert!(p.faz(c, x, None).is_err(), "{c}");
    }
    assert!(Planilha::comandos("sort").len() > 2);
    assert!(
        Planilha::comandos("")
            .iter()
            .all(|c| !c["comando"].as_str().unwrap().starts_with("file."))
    );
}
#[test]
fn lista_de_opcoes_e_validacao() {
    let mut p = abre("a\n");
    p.faz(
        "data.validation",
        json!({ "range": "B1", "type": "list", "formula1": "Sim,Não" }),
        None,
    )
    .unwrap();
    assert_eq!(p.celula(0, 1)["opcoes"], json!(["Sim", "Não"]));
    assert!(p.escreve(0, 1, "Talvez").is_err());
    p.escreve(0, 1, "Sim").unwrap();
}
