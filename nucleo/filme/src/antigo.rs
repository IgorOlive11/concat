//! Le o projeto de video que o Concat fazia antes deste motor e monta o mesmo filme nele.
use crate::{Filme, R};
use serde_json::{Value as Json, json};
use std::path::Path;

pub fn converte(j: &Json, arquivo: &Path, pasta: &Path) -> R<Filme> {
    let n = |x: &Json, padrao: f64| x.as_f64().unwrap_or(padrao);
    let (w, h) = (n(&j["w"], 1920.0), n(&j["h"], 1080.0));
    let mut f = Filme::novo(arquivo, pasta, w as u32, h as u32, n(&j["fps"], 30.0))?;
    let trilhas = j["trilhas"].as_array().cloned().unwrap_or_default();
    let (mut v, mut a) = (0, 0);
    // La a primeira trilha ficava na frente; aqui a ultima e que fica.
    for t in trilhas.iter().rev() {
        let clipes = t["clipes"].as_array().cloned().unwrap_or_default();
        let so_som = clipes.iter().all(|c| c["item"].is_null());
        let nome = if so_som {
            a += 1;
            format!("A{a}")
        } else {
            v += 1;
            format!("V{v}")
        };
        let faltam = if so_som {
            a > f.seq()?.audio_tracks.len()
        } else {
            v > f.seq()?.video_tracks.len()
        };
        if faltam {
            f.manda(
                "sequence.addTracks",
                json!({ "video": u8::from(!so_som), "audio": u8::from(so_som) }),
            )?;
        }
        for c in &clipes {
            // Um clipe que nao se ache mais nao impede de abrir o resto.
            let _ = clipe(&mut f, c, &nome, so_som, (w, h));
        }
    }
    f.limpo();
    Ok(f)
}
fn clipe(f: &mut Filme, c: &Json, trilha: &str, som: bool, (w, h): (f64, f64)) -> R<()> {
    let i = &c["item"];
    let (de, dura) = (c["de"].as_f64().unwrap_or(0.0), c["dura"].as_f64().unwrap_or(3.0));
    let g = |k: &str| i[k].as_f64().unwrap_or(0.0);
    let meio = [g("x") + g("w") / 2.0, g("y") + g("h") / 2.0];
    let id = match i["tipo"].as_str().unwrap_or("som") {
        "texto" => {
            let tam = i["tamanho"].as_f64().unwrap_or(64.0);
            let r = f.faz(
                "graphics.newText",
                json!({ "text": i["texto"], "box": [g("w"), g("h")], "position": [g("x"), g("y")], "size": tam, "newClip": true, "seconds": dura, "time": { "s": de }, "track": trilha[1..].parse::<usize>().unwrap_or(1) - 1 }),
            )?;
            let alinha = i["alinha"].as_str().unwrap_or("left");
            f.faz(
                "graphics.set",
                json!({ "clip": r["clip"], "props": { "fill_color": i["cor"].as_str().unwrap_or("#ffffff"), "align": alinha } }),
            )?;
            r["clip"].clone()
        }
        "forma" => {
            let r = f.faz(
                "graphics.newShape",
                json!({ "shape": if i["forma"] == "elipse" { "ellipse" } else { "rectangle" }, "position": meio, "size": [g("w"), g("h")], "seconds": dura, "time": { "s": de }, "track": trilha[1..].parse::<usize>().unwrap_or(1) - 1 }),
            )?;
            f.faz(
                "graphics.set",
                json!({ "clip": r["clip"], "props": { "fill_color": i["fundo"].as_str().unwrap_or("#ffffff") } }),
            )?;
            r["clip"].clone()
        }
        _ => {
            let src = c["som"].as_str().or(i["src"].as_str()).unwrap_or("");
            let m = f.traz(&[f.pasta.join(src).to_string_lossy().into_owned()])?;
            let lugar = if som { "A" } else { "V" };
            let r = f.faz(
                "timeline.place",
                json!({ "item": m[0], "track": format!("{lugar}{}", &trilha[1..]), "time": { "s": de }, "sourceIn": { "seconds": c["corta"].as_f64().unwrap_or(0.0) }, "duration": { "seconds": dura } }),
            )?;
            if !som {
                let t = f.acha(r["clips"][0].as_u64().unwrap_or(0)).map(|(_, x)| f.tamanho(x))?;
                let (ex, ey) = (g("w") / f64::from(t.0.max(1)), g("h") / f64::from(t.1.max(1)));
                let e = if i["encaixe"] == "cabe" { ex.min(ey) } else { ex.max(ey) } * i["zoom"].as_f64().unwrap_or(1.0);
                let e = if g("w") <= 0.0 {
                    (w / f64::from(t.0.max(1))).max(h / f64::from(t.1.max(1)))
                } else {
                    e
                };
                f.faz(
                    "effects.setParam",
                    json!({ "clip": r["clips"][0], "effect": "motion", "param": "scale", "value": e * 100.0 }),
                )?;
                if g("w") > 0.0 {
                    f.faz(
                        "effects.setParam",
                        json!({ "clip": r["clips"][0], "effect": "motion", "param": "position", "value": meio }),
                    )?;
                }
            }
            if let Some(v) = c["volume"].as_f64()
                && let Some(x) = r["clips"].as_array().and_then(|x| x.last())
            {
                let db = if v <= 0.0 { -96.0 } else { 20.0 * (v / 100.0).log10() };
                let _ = f.faz(
                    "effects.setParam",
                    json!({ "clip": x, "effect": "volume", "param": "level", "value": db }),
                );
            }
            r["clips"][0].clone()
        }
    };
    if !som {
        if g("giro") != 0.0 {
            f.faz(
                "effects.setParam",
                json!({ "clip": id, "effect": "motion", "param": "rotation", "value": g("giro") }),
            )?;
        }
        if let Some(o) = i["opacidade"].as_f64().filter(|o| *o < 100.0) {
            f.faz(
                "effects.setParam",
                json!({ "clip": id, "effect": "opacity", "param": "opacity", "value": o }),
            )?;
        }
    }
    Ok(())
}
