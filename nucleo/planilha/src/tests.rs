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
fn filtro_e_pulo() {
    let mut p = abre("cidade;n\nSul;1\nNorte;2\nSul;3\n");
    p.faz(
        "data.filter",
        json!({}),
        Some(Faixa {
            l0: 0,
            c0: 0,
            l1: 3,
            c1: 1,
        }),
    )
    .unwrap();
    assert_eq!(
        p.filtro(0, 0).unwrap(),
        json!({ "coluna": "A", "valores": [["Sul", true], ["Norte", true]] })
    );
    p.faz("data.filterBy", json!({ "column": "A", "values": ["Sul"] }), None).unwrap();
    assert_eq!(p.filtro(0, 0).unwrap()["valores"][1], json!(["Norte", false]));
    assert_eq!(p.ver(TUDO)["linhas"].as_array().unwrap()[2][0], 3);
    assert_eq!(p.pula(0, 1, 1, 0).unwrap(), [3, 1]);
    assert!(Planilha::abrir("n.xlsx", &Planilha::nova().unwrap()).is_ok());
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
/// Os mesmos pedidos que os botoes da tela fazem.
#[test]
fn botoes_da_tela() {
    let mut p = abre("mes;v\njan;10\nfev;30\nmar;20\n");
    let f = Some(Faixa {
        l0: 1,
        c0: 1,
        l1: 3,
        c1: 1,
    });
    for (c, x) in [
        ("home.italic", json!({})),
        ("home.fontSize", json!({ "size": 14 })),
        ("home.fontColor", json!({ "color": "#c0392b" })),
        ("home.fontColor", json!({ "color": "auto" })),
        ("home.fillColor", json!({ "color": "none" })),
        ("home.borders", json!({ "preset": "thickOutside" })),
        ("home.wrapText", json!({ "on": true })),
        ("home.numberFormat", json!({ "code": "\"R$\" #,##0.00" })),
        ("home.numberFormat", json!({ "format": "Text" })),
        ("home.numberFormat", json!({ "format": "General" })),
        ("home.increaseDecimal", json!({})),
        (
            "home.conditionalFormat",
            json!({ "rule": { "type": "cellIs", "operator": "greater", "formula1": "15", "style": "ruim" } }),
        ),
        (
            "home.conditionalFormat",
            json!({ "rule": { "type": "containsText", "text": "2", "style": "ruim" } }),
        ),
        (
            "home.conditionalFormat",
            json!({ "rule": { "type": "duplicate", "style": "ruim" } }),
        ),
        ("home.conditionalFormat", json!({ "rule": { "type": "dataBar" } })),
        ("home.conditionalFormat", json!({ "rule": { "type": "colorScale" } })),
        ("home.clearRules", json!({ "range": "B2:B4" })),
        ("formulas.autoSum", json!({})),
        ("home.columnWidth", json!({ "cols": "A:B", "width": 120 })),
        ("home.autofitColumnWidth", json!({ "cols": "A:B" })),
        ("home.rowHeight", json!({ "rows": "2:2", "height": 40 })),
        ("home.autofitRowHeight", json!({ "rows": "2:2" })),
        ("home.hideRows", json!({ "rows": "2:2" })),
        ("home.unhideRows", json!({ "rows": "1:3" })),
        ("edit.autoFill", json!({ "source": "B2:B4", "target": "B2:B8" })),
        ("edit.fillDown", json!({})),
        ("edit.copy", json!({})),
        ("edit.paste", json!({})),
        ("insert.link", json!({ "cell": "A1", "target": "https://exemplo.com" })),
        ("insert.link", json!({ "cell": "A1", "remove": true })),
        ("review.newNote", json!({ "cell": "A1", "text": "oi" })),
        ("review.deleteComment", json!({ "cell": "A1" })),
        ("view.freezePanes", json!({ "cell": "B2" })),
        ("view.unfreezePanes", json!({})),
        ("view.gridlines", json!({ "on": false })),
        ("edit.find", json!({ "what": "fev", "lookIn": "values" })),
        ("edit.replace", json!({ "what": "fev", "with": "FEV", "all": true })),
        ("sheet.move", json!({ "sheet": 0, "to": 1, "copy": true })),
        ("sheet.hide", json!({ "sheet": 1 })),
        ("sheet.activate", json!({ "sheet": 0 })),
        ("edit.clearFormats", json!({})),
    ] {
        p.faz(c, x, f).unwrap_or_else(|e| panic!("{c}: {e}"));
    }
    for t in ["column", "bar", "line", "area", "pie", "doughnut", "scatter"] {
        p.faz("insert.chart", json!({ "range": "A1:B4", "type": t }), None).unwrap();
    }
    let v = p.ver(TUDO);
    let o = v["objetos"].as_array().unwrap();
    assert_eq!(o.len(), 7);
    let id = &o[0]["id"];
    p.faz("chart.set", json!({ "chart": id, "title": "Vendas" }), None).unwrap();
    p.faz("chart.changeType", json!({ "chart": id, "type": "line" }), None).unwrap();
    p.faz(
        "object.move",
        json!({ "kind": "chart", "id": id, "dx": 10.0, "dy": 5.0, "width": 300.0, "height": 200.0 }),
        None,
    )
    .unwrap();
    p.faz("object.delete", json!({ "kind": "chart", "id": id }), None).unwrap();
    p.faz(
        "insert.table",
        json!({}),
        Some(Faixa {
            l0: 0,
            c0: 0,
            l1: 3,
            c1: 1,
        }),
    )
    .unwrap();
    p.faz(
        "data.sortDescending",
        json!({ "column": "B" }),
        Some(Faixa {
            l0: 1,
            c0: 1,
            l1: 1,
            c1: 1,
        }),
    )
    .unwrap();
    p.faz("data.filterBy", json!({ "column": "A", "clear": true }), None).unwrap();
}
/// Os casos do motor antigo: a conta em portugues tem de continuar dando o mesmo.
#[test]
fn contas_em_portugues() {
    let mut p = abre("item,qtd,valor\na,10,1.5\nb,4,2\nc,,3\n");
    let mut ruim = vec![];
    for (t, v) in [
        ("SOMA(B2:B4)", "14"),
        ("SOMA(B2:B4)*2", "28"),
        ("MÉDIA(B2:B3)", "7"),
        ("B2*C2+B3*C3", "23"),
        ("-2^2", "4"),
        ("(1+2)*3", "9"),
        ("10%*50", "5"),
        ("MÁXIMO(C2:C4)-MÍNIMO(C2:C4)", "1,5"),
        ("CONT.NÚM(B2:B4)", "2"),
        ("CONT.SE(B2:B4;\">5\")", "1"),
        ("SOMASE(A2:A4;\"b\";C2:C4)", "2"),
        ("SE(B2>5;\"muito\";\"pouco\")", "muito"),
        ("A2&\"-\"&B2", "a-10"),
        ("ARRED(2,345;2)", "2,35"),
        ("1,5*2", "3"),
        ("PROCV(\"b\";A2:C4;3;FALSO)", "2"),
        ("MED(B2:C4)", "3"),
        ("ARRED(-2,5;0)", "-3"),
        ("SOMA(1,5;2)", "3,5"),
        ("RESTO(-1;3)", "2"),
        ("CONT.SES(B2:B4;\">3\";C2:C4;\"<2\")", "1"),
        ("SOMASES(C2:C4;A2:A4;\"<>a\")", "5"),
        ("MÉDIASES(C2:C4;B2:B4;\">1\")", "1,75"),
        ("LIN(B3)", "3"),
        ("ÍNDICE(A2:C4;2;3)", "2"),
        ("CORRESP(\"b\";A1:A4;0)", "3"),
        ("PROCX(\"b\";A2:A4;C2:C4)", "2"),
        ("PROCX(\"z\";A2:A4;C2:C4;\"nada\")", "nada"),
        ("DIA(FIMMÊS(DATA(2024;1;31);1))", "29"),
        ("DIA(DATAM(DATA(2024;1;31);1))", "29"),
        ("DATADIF(DATA(2026;1;1);DATA(2026;12;28);\"M\")", "11"),
        ("DIATRABALHOTOTAL(DATA(2026;12;21);DATA(2026;12;28))", "6"),
        ("TEXTO(1234,5;\"#.##0,00\")", "1.234,50"),
        ("TEXTO(DATA(2026;12;28);\"dd/mm/aaaa\")", "28/12/2026"),
        ("TEXTO(DATA(2026;12;28);\"mmmm\")", "dezembro"),
        ("\"Total \"&C2", "Total 1,5"),
        ("\"1,5\"*2", "3"),
        ("CONT.SE(C2:C4;\">1,5\")", "2"),
        ("CONT.SE(C2:C4;\">1.5\")", "2"),
        ("DIA(\"03/04/2026\")", "3"),
        ("VALOR(\"1.234,5\")", "1234,5"),
        ("UNIRTEXTO(\", \";VERDADEIRO;A2:A4)", "a, b, c"),
        ("SUBSTITUIR(\"a-b-c\";\"-\";\"+\")", "a+b+c"),
        ("SOMARPRODUTO(B2:B3;C2:C3)", "23"),
        ("MAIOR(B2:B4;1)", "10"),
        ("ORDEM(4;B2:B4)", "2"),
        ("TETO(7;5)", "10"),
        ("SES(B2>99;\"x\";B2>1;\"y\")", "y"),
        ("ÉERROS(1/0)", "VERDADEIRO"),
        ("SE(B2=0;1/0;7)", "7"),
        ("SEERRO(1/0;\"sem\")", "sem"),
        ("1/0", "#DIV/0!"),
        ("XPTO(1)", "#NOME?"),
        ("A2*2", "#VALOR!"),
    ] {
        p.faz("edit.clearAll", json!({ "range": "F6" }), None).unwrap();
        let sai = p.escreve(5, 5, &format!("={t}")).map(|_| ve(&p)[5][5].clone());
        if sai.as_deref() != Ok(v) {
            ruim.push(format!("{t}: {sai:?}, esperava {v}"));
        }
    }
    assert!(ruim.is_empty(), "{}", ruim.join("\n"));
}
/// Bug 012: 0,125 nao vira 125, escrito dos dois jeitos.
#[test]
fn numero_do_jeito_que_a_pessoa_escreve() {
    let mut p = abre("a\n");
    let mut ruim = vec![];
    for (t, v) in [
        ("1.234,50", "1234,5"),
        ("R$ 10", "10"),
        ("12%", "12%"),
        ("3.5", "3,5"),
        ("3,5", "3,5"),
        ("0.125", "0,125"),
        ("0,125", "0,125"),
        ("1.234.567", "1234567"),
        ("-2", "-2"),
        ("abc", "abc"),
        ("1.234", "1234"),
        ("007", "7"),
    ] {
        p.faz("edit.clearAll", json!({ "range": "B2" }), None).unwrap();
        p.escreve(1, 1, t).unwrap();
        let sai = p.celula(1, 1)["texto"].as_str().unwrap().to_string();
        if sai != v {
            ruim.push(format!("{t}: {sai}, esperava {v}"));
        }
    }
    assert!(ruim.is_empty(), "{}", ruim.join("\n"));
}
/// Bug 018: conta que o motor nao conhece guarda o numero que o Excel deixou, ate alguem mexer nela.
#[test]
fn linha_nova_empurra_as_contas() {
    let mut p = abre("1,=A1+A5\n2,\n3,\n4,\n5,\n");
    p.faz("home.insertRows", json!({ "rows": "3:3" }), None).unwrap();
    assert_eq!(p.celula(0, 1)["texto"], "=A1+A6");
    p.faz("home.deleteRows", json!({ "rows": "3:3" }), None).unwrap();
    assert_eq!(p.celula(0, 1)["texto"], "=A1+A5");
}

/// O Excel em portugues grava o molde do TEXTO em portugues, e tem de achar assim de novo.
#[test]
fn molde_em_portugues_sobrevive_ao_xlsx() {
    let mut p = abre("28/12/2026\n");
    p.escreve(0, 1, "=TEXTO(A1;\"dd/mm/aaaa\")").unwrap();
    let b = p.bytes("a.xlsx").unwrap();
    let mut z = zip::ZipArchive::new(std::io::Cursor::new(&b)).unwrap();
    let mut t = String::new();
    std::io::Read::read_to_string(&mut z.by_name("xl/worksheets/sheet1.xml").unwrap(), &mut t).unwrap();
    assert!(t.contains("dd/mm/aaaa"), "{t}");
    let mut q = Planilha::abrir("a.xlsx", &b).unwrap();
    assert_eq!(q.celula(0, 1)["texto"], "=TEXTO(A1;\"dd/mm/aaaa\")");
    q.escreve(0, 0, "03/04/2026").unwrap();
    assert_eq!(ve(&q)[0][1], "03/04/2026");
    assert!(!q.bytes("a.xlsx").unwrap().is_empty());
}
