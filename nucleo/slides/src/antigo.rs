//! Le a apresentacao que o Concat fazia antes deste motor e monta a mesma em PowerPoint. O arquivo antigo fica onde esta.
use crate::{Deck, R};
use deckcraft_engine::Session;
use serde_json::{Value, json};
use std::path::Path;

pub fn destino(nome: &str) -> String {
    let fim = [".slides.json", ".json"]
        .iter()
        .find(|f| nome.to_lowercase().ends_with(*f))
        .map_or(0, |f| f.len());
    format!("{}.pptx", &nome[..nome.len() - fim])
}
pub fn converte(nome: &str, b: &[u8], raiz: Option<&Path>) -> R<Deck> {
    let t = String::from_utf8_lossy(b);
    let j: Value = if t.trim().is_empty() {
        json!({})
    } else {
        serde_json::from_str(&t).map_err(|_| "Esse arquivo não é uma apresentação do Concat")?
    };
    let n = |x: &Value, p: f64| x.as_f64().unwrap_or(p);
    // Antes a pagina era em pixels; aqui e em pontos, com 960 de largura.
    let k = 960.0 / n(&j["w"], 1280.0).max(1.0);
    let mut d = Deck::com(Session::new(), nome);
    let alto = n(&j["h"], 720.0) * k;
    d.s.execute("file.new", &json!({ "blank": true, "size": [960.0, alto] }))
        .map_err(crate::erro)?;
    let slides = j["slides"].as_array().cloned().unwrap_or_default();
    for (i, s) in slides.iter().enumerate() {
        if i >= d.s.doc().map_err(crate::erro)?.doc.slides.len() {
            d.s.execute("slide.new", &json!({ "layout": "blank" })).map_err(crate::erro)?;
        }
        if let Some(c) = s["fundo"].as_str().or(j["fundo"].as_str()) {
            let _ = d.faz("design.background", json!({ "color": c }));
        }
        for item in s["itens"].as_array().into_iter().flatten() {
            // Um item que nao se ache mais nao impede de abrir o resto.
            let _ = poe(&mut d, item, k, raiz);
        }
        if let Some(t) = s["notas"].as_str() {
            let _ = d.faz("slide.notes", json!({ "text": t }));
        }
    }
    if !slides.is_empty() {
        let _ = d.faz("slide.first", json!({}));
    }
    let _ = d.faz("edit.deselect", json!({}));
    if let Ok(st) = d.s.doc_mut() {
        st.history.undo.clear();
        st.saved_doc = st.doc.clone();
    }
    Ok(d)
}
fn poe(d: &mut Deck, i: &Value, k: f64, raiz: Option<&Path>) -> R<()> {
    let g = |c: &str| i[c].as_f64().unwrap_or(0.0) * k;
    let r = json!([g("x"), g("y"), g("w").max(1.0), g("h").max(1.0)]);
    let cor = |c: &str| i[c].as_str().filter(|c| c.len() == 7 && c.starts_with('#')).map(String::from);
    let v = match i["tipo"].as_str().unwrap_or_default() {
        "texto" => {
            let t = i["texto"].as_str().unwrap_or_default();
            let v = d.faz("insert.textBox", json!({ "rect": r, "text": t }))?;
            d.faz("text.exit", json!({})).ok();
            d.faz(
                "format.size",
                json!({ "size": (i["tamanho"].as_f64().unwrap_or(32.0) * k).round() }),
            )?;
            if let Some(c) = cor("cor") {
                d.faz("format.color", json!({ "color": c }))?;
            }
            if i["peso"].as_f64().unwrap_or(400.0) >= 600.0 {
                d.faz("format.bold", json!({ "on": true }))?;
            }
            if let Some(a) = i["alinha"].as_str() {
                d.faz("format.align", json!({ "align": a }))?;
            }
            if let Some(f) = i["fonte"].as_str() {
                d.faz("format.font", json!({ "family": f.replace(" Variable", "") }))?;
            }
            v
        }
        "imagem" => {
            let src = i["src"].as_str().ok_or("sem imagem")?;
            let foto = raiz.map(|r| r.join(src)).filter(|p| p.is_file()).ok_or("sumiu")?;
            d.faz("insert.picture", json!({ "path": foto.to_string_lossy(), "rect": r }))?
        }
        "forma" => {
            let p = if i["forma"] == "elipse" {
                "ellipse"
            } else if i["raio"].as_f64().unwrap_or(0.0) > 0.0 {
                "roundRect"
            } else {
                "rect"
            };
            let v = d.faz("shape.insert", json!({ "preset": p, "rect": r }))?;
            d.faz(
                "shape.fill",
                cor("fundo").map_or(json!({ "none": true }), |c| json!({ "color": c })),
            )?;
            d.faz(
                "shape.line",
                cor("borda").map_or(json!({ "none": true }), |c| json!({ "color": c, "width": g("bordaL").max(0.5) })),
            )?;
            v
        }
        _ => return Ok(()),
    };
    if let (Some(g), Some(id)) = (i["giro"].as_f64().filter(|g| *g != 0.0), v["id"].as_u64()) {
        d.faz("shape.rotate", json!({ "deg": g, "ids": [id] }))?;
    }
    Ok(())
}
