use crate::{Foto, letras::Tecla};
use serde_json::{Value, json};

fn faz(f: &mut Foto, c: &str, p: Value) -> Value {
    f.passos(vec![(c.into(), p)]).unwrap_or_else(|e| panic!("{c}: {e}")).remove(0)
}
fn cor(f: &Foto, x: i32, y: i32) -> [u8; 4] {
    let (_, _, px) = f.retrato().unwrap().pinta([x, y, 1, 1], 1).unwrap();
    px.try_into().unwrap()
}
#[test]
fn camadas_vao_e_voltam_no_psd() {
    let mut f = Foto::novo("arte/post.png", 200, 120).unwrap();
    assert_eq!(f.nome(), "arte/post.psd");
    assert!(!f.sujo());
    faz(
        &mut f,
        "shape.create",
        json!({ "kind": "rect", "rect": [20, 20, 60, 40], "fill": "#FF0000" }),
    );
    faz(&mut f, "layer.newAdjustmentLayer.invert", json!({}));
    assert!(f.sujo());
    assert_eq!(cor(&f, 40, 40), [0, 255, 255, 255]);
    let b = f.bytes().unwrap();
    f.salvou();
    assert!(!f.sujo());
    let mut g = Foto::abrir("arte/post.psd", &b, None).unwrap();
    assert_eq!(g.estado().unwrap()["camadas"].as_array().unwrap().len(), 3);
    assert_eq!(cor(&g, 40, 40), [0, 255, 255, 255]);
    let png = g.em("a.png", None).unwrap();
    let mut h = Foto::abrir("foto.png", &png, None).unwrap();
    assert_eq!((h.estado().unwrap()["w"].clone(), h.nome()), (json!(200), "foto.psd"));
    assert!(
        g.retrato()
            .unwrap()
            .mini(Some(g.estado().unwrap()["ativa"].as_u64().unwrap()), 48)
            .is_some()
    );
}
#[test]
fn arrastar_deixa_um_desfazer_so() {
    let mut f = Foto::novo("a.psd", 200, 120).unwrap();
    faz(
        &mut f,
        "shape.create",
        json!({ "kind": "rect", "rect": [20, 20, 60, 40], "fill": "#FF0000" }),
    );
    for d in [5, 20, 60] {
        f.previa(vec![("layer.translate".into(), json!({ "dx": d, "dy": 0 }))]).unwrap();
    }
    f.firma();
    assert_eq!((cor(&f, 30, 30), cor(&f, 90, 30)), ([255; 4], [255, 0, 0, 255]));
    faz(&mut f, "edit.undo", json!({}));
    assert_eq!(cor(&f, 30, 30), [255, 0, 0, 255]);
    faz(&mut f, "edit.redo", json!({}));
    assert_eq!(cor(&f, 90, 30), [255, 0, 0, 255]);
    // Largar no meio volta para onde estava.
    f.previa(vec![("layer.translate".into(), json!({ "dx": 50, "dy": 0 }))]).unwrap();
    f.larga_previa();
    assert_eq!(cor(&f, 90, 30), [255, 0, 0, 255]);
    // Varios passos: um desfazer; e se um falha, nada fica.
    f.passos(vec![
        ("layer.new.layer".into(), json!({})),
        ("edit.fill".into(), json!({ "color": "#00FF00" })),
    ])
    .unwrap();
    assert_eq!(cor(&f, 1, 1), [0, 255, 0, 255]);
    faz(&mut f, "edit.undo", json!({}));
    assert_eq!(
        (cor(&f, 1, 1), f.estado().unwrap()["camadas"].as_array().unwrap().len()),
        ([255; 4], 2)
    );
    assert!(
        f.passos(vec![("layer.new.layer".into(), json!({})), ("nao.existe".into(), json!({}))])
            .is_err()
    );
    assert_eq!(f.estado().unwrap()["camadas"].as_array().unwrap().len(), 2);
}
#[test]
fn escreve_em_cima_da_imagem() {
    let mut f = Foto::novo("a.psd", 400, 200).unwrap();
    let id = faz(
        &mut f,
        "type.create",
        json!({ "x": 40, "y": 100, "text": "Oi", "size": 40, "color": "#000000" }),
    )["layer"]
        .as_u64()
        .unwrap();
    f.escrever(id, None).unwrap();
    f.digita("Bom").unwrap();
    f.digita(" ").unwrap();
    f.digita("dia").unwrap();
    f.tecla(&Tecla {
        tecla: "Backspace".into(),
        shift: false,
        ctrl: false,
    })
    .unwrap();
    f.tecla(&Tecla {
        tecla: "ArrowLeft".into(),
        shift: true,
        ctrl: true,
    })
    .unwrap();
    let e = f.estado().unwrap();
    assert_eq!(
        (e["letra"]["tamanho"].clone(), e["letra"]["cor"].clone()),
        (json!(40.0), json!("#000000"))
    );
    assert_eq!(f.pergunta("type.info", json!({ "layer": id })).unwrap()["text"], "Bom di");
    assert_eq!(
        (
            e["escreve"]["de"].clone(),
            e["escreve"]["ate"].clone(),
            e["escreve"]["areas"].as_array().unwrap().len()
        ),
        (json!(6), json!(4), 1)
    );
    assert_eq!(faz(&mut f, "edit.copy", json!({}))["text"], "di");
    f.tecla(&Tecla {
        tecla: "Escape".into(),
        shift: false,
        ctrl: false,
    })
    .unwrap();
    assert!(f.estado().unwrap()["escreve"].is_null());
}
#[test]
fn area_escolhida_tem_borda_e_recorta() {
    let mut f = Foto::novo("a.psd", 100, 100).unwrap();
    faz(&mut f, "select.rect", json!({ "x": 10, "y": 20, "width": 30, "height": 40 }));
    let e = f.estado().unwrap();
    assert_eq!(e["selecao"]["caixa"], json!([10, 20, 30, 40]));
    assert_eq!(e["selecao"]["risco"], "M10 20H40M10 60H40M10 20V60M40 20V60");
    faz(&mut f, "image.crop", json!({ "x": 10, "y": 20, "width": 30, "height": 40 }));
    assert_eq!(f.estado().unwrap()["h"], 40);
}
#[test]
fn abre_a_imagem_de_antes() {
    let j = json!({ "tipo": "concat/imagem", "w": 300, "h": 200, "fundo": "#102030", "itens": [
        { "tipo": "forma", "nome": "Caixa", "x": 10, "y": 10, "w": 50, "h": 50, "fundo": "#00FF00" },
        { "tipo": "texto", "x": 80, "y": 20, "w": 200, "h": 60, "texto": "Hoje", "tamanho": 30, "cor": "#FFFFFF" },
    ] });
    let mut f = Foto::abrir("arte/capa.imagem.json", j.to_string().as_bytes(), None).unwrap();
    let e = f.estado().unwrap();
    assert_eq!(
        (
            f.nome(),
            e["camadas"].as_array().unwrap().len(),
            e["sujo"].clone(),
            e["desfaz"].clone()
        ),
        ("arte/capa.psd", 3, json!(false), json!(false))
    );
    assert_eq!((cor(&f, 5, 5), cor(&f, 30, 30)), ([16, 32, 48, 255], [0, 255, 0, 255]));
}
