//! O que a tela mostra em volta da imagem: camadas, area escolhida, historico e os controles da camada ativa.
use crate::{Foto, R};
use photocraft_doc::{
    Effect, Fill, FxPaint, LayerContent, StrokePosition, TextLayer,
    text::{Caps, TextAlign},
    vector::LiveShape,
};
use photocraft_engine::{commands::adjustment_kind, inspect};
use serde_json::{Value, json};

fn cor(c: [f32; 3]) -> String {
    let [r, g, b] = c.map(|v| (v.clamp(0.0, 1.0) * 255.0).round() as u8);
    format!("#{r:02X}{g:02X}{b:02X}")
}
fn pinta(p: &FxPaint) -> Value {
    match p {
        FxPaint::Color(c) => json!({ "color": cor(c.to_rgb()) }),
        FxPaint::Gradient(g) => json!({
            "from": g.stops.first().map(|s| cor(s.1.to_rgb())), "to": g.stops.last().map(|s| cor(s.1.to_rgb())), "angle": g.angle,
        }),
        FxPaint::Pattern { .. } => json!({}),
    }
}
/// Um efeito com os mesmos nomes que o comando dele recebe.
fn efeito(e: &Effect) -> Value {
    let pc = |v: f32| (v * 1000.0).round() / 10.0;
    let (tipo, mut p) = match e {
        Effect::DropShadow(s) => (
            "dropShadow",
            json!({ "color": cor(s.color.to_rgb()), "opacity": pc(s.common.opacity), "angle": s.angle, "distance": s.distance, "spread": s.spread, "size": s.size }),
        ),
        Effect::InnerShadow(s) => (
            "innerShadow",
            json!({ "color": cor(s.color.to_rgb()), "opacity": pc(s.common.opacity), "angle": s.angle, "distance": s.distance, "choke": s.spread, "size": s.size }),
        ),
        Effect::OuterGlow(g) => (
            "outerGlow",
            json!({ "opacity": pc(g.common.opacity), "spread": g.spread, "size": g.size }),
        ),
        Effect::InnerGlow(g) => (
            "innerGlow",
            json!({ "opacity": pc(g.common.opacity), "choke": g.spread, "size": g.size }),
        ),
        Effect::Stroke(s) => {
            let onde = match s.position {
                StrokePosition::Outside => "outside",
                StrokePosition::Inside => "inside",
                StrokePosition::Center => "center",
            };
            (
                "stroke",
                json!({ "opacity": pc(s.common.opacity), "size": s.size, "position": onde }),
            )
        }
        Effect::ColorOverlay { common, color } => (
            "colorOverlay",
            json!({ "color": cor(color.to_rgb()), "opacity": pc(common.opacity) }),
        ),
        Effect::GradientOverlay { common, gradient, .. } => {
            let mut p = pinta(&FxPaint::Gradient(gradient.clone()));
            p["opacity"] = json!(pc(common.opacity));
            ("gradientOverlay", p)
        }
        Effect::PatternOverlay { common, .. } => ("patternOverlay", json!({ "opacity": pc(common.opacity) })),
        Effect::Satin(s) => (
            "satin",
            json!({ "color": cor(s.color.to_rgb()), "opacity": pc(s.common.opacity), "angle": s.angle, "distance": s.distance, "size": s.size }),
        ),
        Effect::BevelEmboss(b) => (
            "bevelEmboss",
            json!({ "depth": b.depth, "size": b.size, "soften": b.soften, "angle": b.angle }),
        ),
    };
    let tinta = match e {
        Effect::OuterGlow(g) | Effect::InnerGlow(g) => pinta(&g.paint),
        Effect::Stroke(s) => pinta(&s.paint),
        _ => json!({}),
    };
    for (k, v) in tinta.as_object().into_iter().flatten() {
        p[k] = v.clone();
    }
    p["enabled"] = json!(e.enabled());
    json!({ "tipo": tipo, "valores": p })
}

fn tinta(f: &Fill) -> Option<String> {
    match f {
        Fill::Solid(c) => Some(cor(c.to_rgb())),
        _ => None,
    }
}
fn tipo_da_forma(f: &LiveShape) -> &'static str {
    match f {
        LiveShape::Rect { .. } => "rect",
        LiveShape::Ellipse { .. } => "ellipse",
        LiveShape::Triangle { .. } => "triangle",
        LiveShape::Polygon { .. } => "polygon",
        _ => "line",
    }
}
fn raio(f: &LiveShape) -> Option<f64> {
    match f {
        LiveShape::Rect { radii, .. } => Some(radii[0]),
        LiveShape::Triangle { corner_radius, .. } | LiveShape::Polygon { corner_radius, .. } => Some(*corner_radius),
        _ => None,
    }
}
/// A letra do trecho escolhido, ou a do comeco do texto.
fn letra(t: &TextLayer, trecho: Option<(usize, usize)>) -> Option<Value> {
    let em = trecho.map_or(0, |(a, b)| if a == b { a.saturating_sub(1) } else { a });
    let byte = t.text.char_indices().nth(em).map_or(t.text.len(), |x| x.0);
    let mut fim = 0;
    let runs = t.char_runs();
    let r = (runs.iter())
        .find(|r| {
            fim += r.len;
            byte < fim
        })
        .or(runs.last())?;
    let e = &r.style;
    let mut fim = 0;
    let pars = t.paragraph_runs();
    let p = (pars.iter())
        .find(|r| {
            fim += r.len;
            byte < fim
        })
        .or(pars.last());
    let alinha = p.map_or("left", |p| match p.style.align {
        TextAlign::Left => "left",
        TextAlign::Center => "center",
        TextAlign::Right => "right",
        _ => "justify",
    });
    Some(json!({
        "fonte": e.font_family, "tamanho": (e.size_pt * 100.0).round() / 100.0, "peso": e.weight, "italico": e.italic, "sublinhado": e.underline,
        "maiusculas": matches!(e.caps, Caps::AllCaps), "cor": cor(e.color.to_rgb()), "espaco": e.tracking, "entrelinha": e.leading_pt, "alinha": alinha,
    }))
}

impl Foto {
    pub fn estado(&mut self) -> R<Value> {
        let escreve = self.marcas_do_texto();
        let d = self.s.active().ok_or("Essa imagem fechou")?;
        let mut v = inspect::document(d);
        let ativa = d.active_layer;
        let camada = ativa.and_then(|id| d.doc.layer(id));
        let efeitos: Vec<Value> = camada.map(|l| l.effects.items.iter().map(efeito).collect()).unwrap_or_default();
        let ajuste = camada.and_then(|l| match &l.content {
            LayerContent::Adjustment(a) => Some(adjustment_kind(a)),
            _ => None,
        });
        let trecho = self.escreve.as_ref().map(|e| (e.de.min(e.ate), e.de.max(e.ate)));
        let letra = camada.and_then(|l| {
            if let LayerContent::Text(t) = &l.content {
                letra(t, trecho)
            } else {
                None
            }
        });
        let forma = camada.and_then(|l| match &l.content {
            LayerContent::Shape(f) => Some(json!({
                "tipo": f.live.as_ref().map(tipo_da_forma), "cor": f.fill.as_ref().and_then(tinta), "raio": f.live.as_ref().and_then(raio),
                "borda": f.stroke.as_ref().map(|b| json!({ "width": b.width, "color": tinta(&b.paint) })),
            })),
            LayerContent::Fill(f) => Some(json!({ "tipo": "preenche", "cor": tinta(f), "raio": null, "borda": null })),
            _ => None,
        });
        let contorno = d.doc.selection.as_ref().map(|s| {
            let r = s.content_bounds();
            json!({ "caixa": [r.x0, r.y0, r.width(), r.height()], "risco": contorno(s) })
        });
        let ferramentas = json!({
            "frente": cor([self.s.tools.foreground[0], self.s.tools.foreground[1], self.s.tools.foreground[2]]),
            "fundo": cor([self.s.tools.background[0], self.s.tools.background[1], self.s.tools.background[2]]),
        });
        let historico: Vec<Value> = v["historySelection"]["rows"]
            .as_array()
            .map(|h| h.iter().map(|x| json!({ "nome": x["label"], "agora": x["current"] })).collect())
            .unwrap_or_default();
        let (desfaz, refaz) = (d.history.can_undo(), d.history.can_redo());
        let (w, h, dpi) = (d.doc.size.width, d.doc.size.height, d.doc.resolution_dpi);
        Ok(json!({
            "versao": self.versao,
            "sujo": self.sujo(),
            "desfaz": desfaz,
            "refaz": refaz,
            "w": w,
            "h": h,
            "dpi": dpi,
            "camadas": v["layers"].take(),
            "ativa": ativa.map(|l| l.0),
            "escolhidas": v["selectedLayers"].take(),
            "ajuste": ajuste,
            "efeitos": efeitos,
            "letra": letra,
            "forma": forma,
            "selecao": contorno,
            "cores": ferramentas,
            "historico": historico,
            "escreve": escreve,
        }))
    }
}
/// A borda da area escolhida, em tracos retos. Numa imagem grande, uma borda um pouco mais grossa basta para ver.
fn contorno(s: &photocraft_raster::Surface) -> String {
    let r = s.content_bounds();
    if r.is_empty() {
        return String::new();
    }
    let passo = (r.width().max(r.height()) as i32 / 600).max(1);
    let (w, h) = (
        r.width().div_ceil(passo as u32) as usize,
        r.height().div_ceil(passo as u32) as usize,
    );
    let mut dentro = vec![false; (w + 2) * (h + 2)];
    let mut linha = vec![0.0; w];
    for y in 0..h {
        s.sample_row_strided(r.y0 + y as i32 * passo, r.x0, passo, 0, &mut linha);
        for x in 0..w {
            dentro[(y + 1) * (w + 2) + x + 1] = linha[x] > 0.5;
        }
    }
    let em = |x: usize, y: usize| dentro[y * (w + 2) + x];
    let mut t = String::new();
    let (px, py) = (
        |x: usize| (r.x0 + (x as i32 - 1) * passo).min(r.x1),
        |y: usize| (r.y0 + (y as i32 - 1) * passo).min(r.y1),
    );
    for y in 1..h + 2 {
        let mut x = 1;
        while x < w + 1 {
            let de = x;
            while x < w + 1 && em(x, y) != em(x, y - 1) {
                x += 1;
            }
            if x > de {
                t += &format!("M{} {}H{}", px(de), py(y), px(x));
            }
            x += 1;
        }
    }
    for x in 1..w + 2 {
        let mut y = 1;
        while y < h + 1 {
            let de = y;
            while y < h + 1 && em(x, y) != em(x - 1, y) {
                y += 1;
            }
            if y > de {
                t += &format!("M{} {}V{}", px(x), py(de), py(y));
            }
            y += 1;
        }
    }
    t
}
