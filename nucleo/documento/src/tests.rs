use super::*;

fn t(k: &str, ctrl: bool, shift: bool) -> Tecla {
    Tecla {
        tecla: k.into(),
        shift,
        alt: false,
        ctrl,
    }
}
#[test]
fn escreve_formata_e_volta_do_arquivo() {
    let mut d = Texto::novo("contrato.docx").unwrap();
    assert!(!d.sujo());
    d.escreve("Ata da reunião").unwrap();
    d.tecla(&t("Enter", false, false)).unwrap();
    d.escreve("Decidimos pintar a sala.").unwrap();
    // Escolhe a ultima palavra pelo teclado e poe em negrito.
    assert!(d.tecla(&t("ArrowLeft", true, true)).unwrap());
    assert!(d.tecla(&t("b", true, false)).unwrap());
    let e = d.estado().unwrap();
    assert_eq!(e["formato"]["bold"], true, "{e}");
    assert_eq!(e["trecho"], true);
    assert!(!e["areas"].as_array().unwrap().is_empty());
    let b = d.bytes().unwrap();
    d.salvou();
    let mut v = Texto::abrir("contrato.docx", &b).unwrap();
    let e = v.estado().unwrap();
    assert_eq!(e["sujo"], false);
    assert_eq!(e["paginas"][0][0], 595.3, "folha A4");
    assert_eq!(e["palavras"], 7);
}
#[test]
fn clica_arrasta_e_desenha() {
    let mut d = Texto::novo("a.docx").unwrap();
    d.escreve("uma linha de texto para escolher").unwrap();
    let c = d.estado().unwrap()["cursor"].clone();
    let (x, y) = (c["x"].as_f64().unwrap() as f32, c["y"].as_f64().unwrap() as f32 + 5.0);
    let p = |faz, x| Ponteiro {
        faz,
        pagina: 0,
        x,
        y,
        shift: false,
    };
    d.ponteiro(p(Gesto::Desce, 10.0)).unwrap();
    d.ponteiro(p(Gesto::Arrasta, x + 50.0)).unwrap();
    d.ponteiro(p(Gesto::Sobe, x + 50.0)).unwrap();
    assert_eq!(d.estado().unwrap()["trecho"], true);
    d.escreve("trocado").unwrap();
    assert_eq!(d.estado().unwrap()["palavras"], 1);
    let (w, h, px) = d.retrato().pinta(0, 1.0).unwrap();
    assert_eq!(px.len(), (w * h * 4) as usize);
    assert!(px.chunks(4).any(|p| p[0] < 90), "tem letra na folha");
}
#[test]
fn passos_desfazem_juntos_e_voltam_se_um_falha() {
    let mut d = Texto::novo("a.docx").unwrap();
    let p = |c: &str, v: Value| (c.to_string(), v);
    d.passos(vec![
        p("text.insert", json!({ "text": "Título" })),
        p("para.style", json!({ "style": "Heading 1" })),
        p("text.newParagraph", json!({})),
        p("insert.table", json!({ "rows": 2, "cols": 3 })),
    ])
    .unwrap();
    let e = d.estado().unwrap();
    assert_eq!(e["titulos"][0]["texto"], "Título");
    assert_eq!(e["tabela"], true);
    assert!(
        d.passos(vec![p("text.insert", json!({ "text": "x" })), p("nada.disso", json!({}))])
            .is_err()
    );
    assert_eq!(d.estado().unwrap()["palavras"], 1);
    d.faz("edit.undo", json!({})).unwrap();
    assert_eq!(d.estado().unwrap()["palavras"], 0);
    assert!(d.em("a.pdf").unwrap().starts_with(b"%PDF"));
}
