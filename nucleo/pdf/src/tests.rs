use super::*;

#[test]
fn escreve_comenta_desfaz_e_volta_do_arquivo() {
    let mut d = Pdf::novo("a.pdf").unwrap();
    assert!(!d.sujo());
    d.faz(
        "page_add_text",
        json!({ "page": 1, "text": "Contrato de show", "at": [80, 80], "size": 20 }),
    )
    .unwrap();
    d.faz("comment_add", json!({ "page": 1, "type": "rectangle", "rect": [60, 60, 300, 120] }))
        .unwrap();
    let e = d.estado().unwrap();
    assert_eq!(e["desfaz"], true, "{e}");
    let (w, h, px) = d.retrato().pinta(0, 1.0).unwrap();
    assert_eq!((w, h), (595, 842));
    assert!(px.chunks(4).any(|p| p[0] < 100 && p[1] < 100), "a letra aparece");
    let b = d.bytes().unwrap();
    d.salvou();
    assert!(!d.sujo());
    let mut v = Pdf::abrir("a.pdf", &b, None).unwrap();
    let t = v.pergunta("text_extract", json!({})).unwrap().to_string();
    assert!(t.contains("Contrato de show"), "{t}");
    assert!(
        v.faz("doc_save", json!({ "path": "/tmp/fora.pdf" })).is_err(),
        "gravar e so pelo Concat"
    );
    assert!(v.pergunta("page_delete", json!({ "pages": [1] })).is_err());
}
#[test]
fn paginas_mudam_e_voltam() {
    let mut d = Pdf::novo("a.pdf").unwrap();
    d.faz("page_insert_blank", json!({ "at": 2 })).unwrap();
    let n = |d: &mut Pdf| d.estado().unwrap()["paginas"].to_string();
    let dois = n(&mut d);
    let r = d.passos(vec![
        ("page_delete".into(), json!({ "pages": [2] })),
        ("page_delete".into(), json!({ "pages": [9] })),
    ]);
    assert!(r.is_err());
    assert_eq!(n(&mut d), dois);
}
