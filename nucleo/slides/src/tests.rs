use super::*;

fn gesto(d: &mut Deck, faz: Gesto, x: f64, y: f64) {
    d.ponteiro(Ponteiro {
        faz,
        x,
        y,
        folga: 4.0,
        shift: false,
        alt: false,
        ctrl: false,
    })
    .unwrap();
}
#[test]
fn escreve_com_o_teclado_e_volta_do_arquivo() {
    let mut d = Deck::novo("a.pptx").unwrap();
    let e = d.estado().unwrap();
    assert_eq!(e["slides"].as_array().unwrap().len(), 1);
    let c = e["formas"][0]["caixa"].clone();
    let meio = (
        c["x"].as_f64().unwrap() + c["w"].as_f64().unwrap() / 2.0,
        c["y"].as_f64().unwrap() + c["h"].as_f64().unwrap() / 2.0,
    );
    gesto(&mut d, Gesto::Desce, meio.0, meio.1);
    gesto(&mut d, Gesto::Sobe, meio.0, meio.1);
    d.escreve("Mil motivos").unwrap();
    let e = d.estado().unwrap();
    assert!(e["texto"]["cursor"].is_array(), "{}", e["texto"]);
    assert_eq!(e["slides"][0]["titulo"], "Mil motivos");
    assert!(d.sujo());
    let b = d.bytes().unwrap();
    d.salvou();
    assert!(!d.sujo());
    let mut d = Deck::abrir("a.pptx", &b, None).unwrap();
    assert!(!d.sujo());
    assert_eq!(d.estado().unwrap()["slides"][0]["titulo"], "Mil motivos");
}
#[test]
fn arrasta_forma_e_desfaz_de_uma_vez() {
    let mut d = Deck::novo("a.pptx").unwrap();
    d.faz("shape.insert", json!({ "preset": "rect", "rect": [100, 100, 200, 100] }))
        .unwrap();
    gesto(&mut d, Gesto::Desce, 200.0, 150.0);
    gesto(&mut d, Gesto::Arrasta, 250.0, 190.0);
    gesto(&mut d, Gesto::Arrasta, 300.0, 250.0);
    gesto(&mut d, Gesto::Sobe, 300.0, 250.0);
    let x = |d: &mut Deck| {
        let e = d.estado().unwrap();
        let f = e["formas"].as_array().unwrap().last().unwrap().clone();
        f["caixa"]["x"].as_f64().unwrap()
    };
    assert!((x(&mut d) - 200.0).abs() < 8.0);
    d.faz("edit.undo", json!({})).unwrap();
    assert!((x(&mut d) - 100.0).abs() < 0.1);
}
#[test]
fn passos_desfazem_juntos_e_voltam_se_um_falha() {
    let mut d = Deck::novo("a.pptx").unwrap();
    let p = |c: &str, v: Value| (c.to_string(), v);
    d.passos(vec![
        p("slide.new", json!({ "layout": "titleAndContent" })),
        p("shape.insert", json!({ "preset": "ellipse", "rect": [10, 10, 50, 50] })),
        p("shape.fill", json!({ "color": "#ff0000" })),
    ])
    .unwrap();
    assert_eq!(d.estado().unwrap()["cara"]["fundo"]["cor"], "#FF0000");
    assert!(d.passos(vec![p("slide.new", json!({})), p("nada.disso", json!({}))]).is_err());
    assert_eq!(d.estado().unwrap()["slides"].as_array().unwrap().len(), 2);
    d.faz("edit.undo", json!({})).unwrap();
    assert_eq!(d.estado().unwrap()["slides"].as_array().unwrap().len(), 1);
}
#[test]
fn desenha_anima_e_exporta() {
    let mut d = Deck::novo("a.pptx").unwrap();
    d.faz("shape.insert", json!({ "preset": "rect", "rect": [400, 200, 160, 140] }))
        .unwrap();
    d.faz("shape.fill", json!({ "color": "#00ff00" })).unwrap();
    d.faz("animation.set", json!({ "effect": "fade" })).unwrap();
    d.faz("transition.set", json!({ "effect": "push" })).ok();
    let r = d.retrato().unwrap();
    let meio = |(w, h, px): &Quadro| {
        let i = ((h / 2 * w + w / 2) * 4) as usize;
        [px[i], px[i + 1], px[i + 2]]
    };
    let q = r.pinta(0, 1.0, true).unwrap();
    assert_eq!((q.0, q.1), (960, 540));
    assert_eq!(meio(&q), [0, 255, 0]);
    // Antes do clique a forma ainda nao entrou.
    assert_ne!(meio(&r.mostra(0, 0, 0.0, 960).unwrap()), [0, 255, 0]);
    assert_eq!(meio(&r.mostra(0, 1, 10.0, 960).unwrap()), [0, 255, 0]);
    assert_eq!(r.roteiro(0)["passos"].as_array().unwrap().len(), 2);
    assert!(d.em("pdf").unwrap().starts_with(b"%PDF"));
}
#[test]
fn o_modelo_antigo_vira_powerpoint() {
    let t = r##"{"tipo":"concat/slides","w":1280,"h":720,"fundo":"#101020","slides":[{"itens":[{"tipo":"texto","texto":"Oi","x":80,"y":80,"w":600,"h":90,"tamanho":64,"cor":"#ffffff"},{"tipo":"forma","forma":"elipse","x":700,"y":300,"w":200,"h":200,"fundo":"#ff8800"}]},{"itens":[],"notas":"falar devagar"}]}"##;
    let mut d = Deck::abrir("vendas/abril.slides.json", t.as_bytes(), None).unwrap();
    let e = d.estado().unwrap();
    assert_eq!(e["slides"].as_array().unwrap().len(), 2);
    assert_eq!(e["sujo"], false);
    assert_eq!(e["formas"].as_array().unwrap().len(), 2, "{}", e["formas"]);
    assert_eq!(d.nome(), "vendas/abril.pptx");
    assert!(d.bytes().unwrap().starts_with(b"PK"));
}

#[test]
fn quem_monta_por_passos_comeca_sem_slide_e_o_grafico_tem_nome() {
    let mut d = Deck::vazio("a.pptx").unwrap();
    assert_eq!(d.estado().unwrap()["slides"].as_array().unwrap().len(), 0);
    let serie = json!({ "type": "column", "categories": ["jan", "fev"], "series": [{ "name": "Vendas", "values": [1, 2] }] });
    d.passos(vec![
        ("slide.new".into(), json!({ "layout": "titleAndContent", "title": "Oi" })),
        ("insert.chart".into(), serie),
    ])
    .unwrap();
    let e = d.estado().unwrap();
    assert_eq!(e["slides"].as_array().unwrap().len(), 1);
    assert_eq!(e["tema"].as_array().unwrap().len(), 10);
}
