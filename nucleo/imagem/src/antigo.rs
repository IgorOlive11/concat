//! Le a imagem que o Concat fazia antes deste motor e monta a mesma em camadas de verdade.
use crate::{Foto, R};
use serde_json::{Value, json};
use std::path::Path;

pub fn converte(nome: &str, b: &[u8], raiz: Option<&Path>) -> R<Foto> {
    let t = String::from_utf8_lossy(b);
    let j: Value = if t.trim().is_empty() {
        json!({})
    } else {
        serde_json::from_str(&t).map_err(|_| "Esse arquivo não é uma imagem do Concat")?
    };
    let n = |k: &str| j[k].as_f64().unwrap_or(1080.0).clamp(1.0, 30000.0) as u32;
    let base = &nome[..nome.len() - ".imagem.json".len()];
    let mut f = Foto::novo(&format!("{base}.psd"), n("w"), n("h"))?;
    if let Some(c) = cor(&j["fundo"]) {
        let _ = f.varios(vec![("edit.fill".into(), json!({ "contents": "color", "color": c }))]);
    }
    for i in j["itens"].as_array().into_iter().flatten() {
        // Um item que nao se ache mais nao impede de abrir o resto.
        let _ = poe(&mut f, i, raiz);
    }
    let _ = f.varios(vec![("select.deselect".into(), json!({}))]);
    let _ = f.varios(vec![("edit.purge.histories".into(), json!({}))]);
    f.grupos.clear();
    f.salva = f.marca();
    Ok(f)
}
fn cor(v: &Value) -> Option<String> {
    v.as_str().filter(|c| c.len() == 7 && c.starts_with('#')).map(String::from)
}
fn poe(f: &mut Foto, i: &Value, raiz: Option<&Path>) -> R<()> {
    let g = |c: &str| i[c].as_f64().unwrap_or(0.0);
    let (x, y, w, h) = (g("x"), g("y"), g("w").max(1.0), g("h").max(1.0));
    let mut faz = |c: &str, p: Value| f.varios(vec![(c.into(), p)]).map(|mut v| v.pop().unwrap_or_default());
    match i["tipo"].as_str().unwrap_or_default() {
        "texto" => {
            let alinha = i["alinha"].as_str().unwrap_or("left");
            let (tam, linha) = (i["tamanho"].as_f64().unwrap_or(32.0), i["entrelinha"].as_f64().unwrap_or(1.2));
            let sobra = h - i["texto"].as_str().unwrap_or_default().lines().count().max(1) as f64 * tam * linha;
            let y = match i["vertical"].as_str() {
                Some("meio") => y + sobra.max(0.0) / 2.0,
                Some("fim") => y + sobra.max(0.0),
                _ => y,
            };
            let fonte = i["fonte"].as_str().unwrap_or("Archivo").replace(" Variable", "");
            faz(
                "type.create",
                json!({
                    "x": x, "y": y, "box": [x, y, w, h], "text": i["texto"].as_str().unwrap_or_default(), "align": alinha, "font": fonte,
                    "size": tam, "weight": i["peso"].as_u64().unwrap_or(400),
                    "italic": i["italico"] == true, "color": cor(&i["cor"]).unwrap_or("#000000".into()),
                }),
            )?;
            if let Some(id) = f.s.active().and_then(|d| d.active_layer) {
                let _ = f.varios(vec![("type.setStyle".into(), json!({ "layer": id.0, "leading": tam * linha }))]);
            }
        }
        "forma" => {
            let borda = i["bordaL"]
                .as_f64()
                .filter(|l| *l > 0.0)
                .zip(cor(&i["borda"]))
                .map(|(l, c)| json!({ "width": l, "color": c }));
            let raio = g("raio");
            let mut p = match i["forma"].as_str() {
                Some("elipse") => json!({ "kind": "ellipse", "rect": [x, y, w, h] }),
                Some("linha") => json!({ "kind": "line", "from": [x, y + h / 2.0], "to": [x + w, y + h / 2.0], "weight": h.max(1.0) }),
                _ if raio > 0.0 => json!({ "kind": "roundedRect", "rect": [x, y, w, h], "radii": raio }),
                _ => json!({ "kind": "rect", "rect": [x, y, w, h] }),
            };
            p["fill"] = cor(&i["fundo"]).map_or(Value::Null, |c| json!(c));
            p["stroke"] = borda.unwrap_or(Value::Null);
            faz("shape.create", p)?;
        }
        "imagem" => {
            let c = raiz.ok_or("Sem pasta")?.join(i["src"].as_str().unwrap_or_default());
            faz("insert.picture", json!({ "path": c.to_string_lossy() }))?;
            let de = f
                .doc()?
                .layer(f.s.active().and_then(|d| d.active_layer).ok_or("Sem camada")?)
                .and_then(|l| l.surface())
                .map(|s| s.content_bounds());
            let Some(b) = de else { return Ok(()) };
            let (bw, bh) = (f64::from(b.width()), f64::from(b.height()));
            let cobre = i["encaixe"].as_str() != Some("cabe");
            let k = if cobre { (w / bw).max(h / bh) } else { (w / bw).min(h / bh) } * i["zoom"].as_f64().unwrap_or(1.0).max(1.0);
            let (nw, nh) = (bw * k, bh * k);
            let foco = |c: &str| i[c].as_f64().unwrap_or(0.5);
            let (nx, ny) = (x + (w - nw) * foco("focoX"), y + (h - nh) * foco("focoY"));
            let quad = json!([[nx, ny], [nx + nw, ny], [nx + nw, ny + nh], [nx, ny + nh]]);
            f.varios(vec![(
                "edit.transform".into(),
                json!({ "rect": [b.x0, b.y0, b.x1, b.y1], "quad": quad }),
            )])?;
            if cobre && (nw > w + 1.0 || nh > h + 1.0) {
                f.varios(vec![
                    (
                        "select.rect".into(),
                        json!({ "x": x as i32, "y": y as i32, "width": w as u32, "height": h as u32 }),
                    ),
                    ("layer.layerMask.revealSelection".into(), json!({})),
                ])?;
            }
        }
        _ => return Ok(()),
    }
    let mut p = json!({});
    if let Some(o) = i["opacidade"].as_f64() {
        p["opacity"] = json!(o.clamp(0.0, 1.0));
    }
    if let Some(nome) = i["nome"].as_str() {
        p["name"] = json!(nome);
    }
    if i["oculto"] == true {
        p["visible"] = json!(false);
    }
    let _ = f.varios(vec![("layer.setProps".into(), p)]);
    if g("giro") != 0.0 {
        let _ = f.varios(vec![("edit.transform".into(), json!({ "rotate": g("giro") }))]);
    }
    if i["sombra"] == true {
        let _ = f.varios(vec![(
            "layer.layerStyle.dropShadow".into(),
            json!({ "distance": 8, "size": 24, "opacity": 45 }),
        )]);
    }
    Ok(())
}
