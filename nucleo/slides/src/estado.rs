//! O que a tela mostra em volta da pagina: miniaturas, escolhidos, alcas, cursor, guias e a cara do que esta escolhido.
use crate::{Deck, R};
use deckcraft_engine::{
    DocState, Target, ToolKind, cmd,
    geom::{Affine, Point, Rect},
    model::{
        Presentation, Rgba, Shape, ShapeKind,
        resolve::{self, Ctx},
        style::Fill,
    },
    render,
    tools::{box_handles, wordart_handles},
};
use deckcraft_text::Pos;
use serde_json::{Value, json};
use std::sync::Arc;

fn r2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}
fn pt(p: Point) -> Value {
    json!([r2(p.x), r2(p.y)])
}
fn quad(m: Affine, r: Rect) -> Value {
    json!([
        pt(m * Point::new(r.x0, r.y0)),
        pt(m * Point::new(r.x1, r.y0)),
        pt(m * Point::new(r.x1, r.y1)),
        pt(m * Point::new(r.x0, r.y1))
    ])
}
pub fn cor(c: Rgba) -> String {
    format!("#{:02X}{:02X}{:02X}", c.r, c.g, c.b)
}
pub fn le_cor(t: &str) -> Option<Rgba> {
    let n = u32::from_str_radix(t.strip_prefix('#')?, 16).ok()?;
    Some(Rgba {
        r: (n >> 16) as u8,
        g: (n >> 8) as u8,
        b: n as u8,
        a: 255,
    })
}
fn tipo(s: &Shape) -> &'static str {
    match &s.kind {
        ShapeKind::Shape if s.text_box => "texto",
        ShapeKind::Shape if s.ph.is_some() => "espaco",
        ShapeKind::Shape => "forma",
        ShapeKind::Picture { .. } => "imagem",
        ShapeKind::Group { .. } if s.diagram.is_some() => "diagrama",
        ShapeKind::Group { .. } => "grupo",
        ShapeKind::Connector { .. } => "linha",
        ShapeKind::Table(_) => "tabela",
        ShapeKind::Chart(_) => "grafico",
        ShapeKind::Media(_) => "midia",
        ShapeKind::Ink { .. } => "traco",
        ShapeKind::Model3d { .. } => "modelo",
        ShapeKind::Opaque { .. } => "outro",
    }
}
fn texto_de(s: &Shape) -> String {
    let t = s
        .text
        .iter()
        .flat_map(|t| &t.paragraphs)
        .map(|p| p.runs.iter().map(|r| r.text.as_str()).collect::<String>());
    t.collect::<Vec<_>>()
        .join(" ")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .take(60)
        .collect()
}
fn ctx<'a>(st: &'a DocState) -> Option<Ctx<'a>> {
    let d: &'a Presentation = &st.doc;
    match st.selection.target {
        Target::Slides => Ctx::for_slide(d, st.current_slide()?),
        Target::Master { master } => Some(Ctx::for_master(d, d.masters.get(master)?)),
        Target::Layout { master, layout } => {
            let m = d.masters.get(master)?;
            Some(Ctx::for_layout(d, m, m.layouts.get(layout)?))
        }
        _ => None,
    }
}
fn pinta_de(c: &Ctx, f: Option<&Fill>, ph: Option<Rgba>) -> Value {
    match f {
        Some(Fill::Solid { color }) => {
            let k = c.color(color, ph);
            json!({ "t": "cor", "cor": cor(k), "alfa": r2(f64::from(k.a) / 255.0) })
        }
        Some(Fill::Gradient(g)) => {
            json!({ "t": "degrade", "cores": g.stops.iter().map(|s| cor(c.color(&s.color, ph))).collect::<Vec<_>>() })
        }
        Some(Fill::Picture(_)) => json!({ "t": "imagem" }),
        Some(Fill::Pattern(_)) => json!({ "t": "trama" }),
        Some(Fill::Background) => json!({ "t": "fundo" }),
        _ => json!({ "t": "nada" }),
    }
}
/// A cara do objeto escolhido, com o que vem do tema ja resolvido.
fn cara(st: &DocState, c: &Ctx, s: &Shape) -> Value {
    let (f, fp) = resolve::fill(c, s);
    let (l, lp) = resolve::line(c, s);
    let corpo = resolve::body(c, s);
    let dono = match &s.kind {
        ShapeKind::Table(t) => json!({ "linhas": t.rows.len(), "colunas": t.cols.len(), "estilo": t }),
        ShapeKind::Chart(g) => serde_json::to_value(g).unwrap_or_default(),
        ShapeKind::Media(m) => serde_json::to_value(m).unwrap_or_default(),
        ShapeKind::Picture { fill } => serde_json::to_value(fill).unwrap_or_default(),
        _ => Value::Null,
    };
    let e = resolve::effects(c, s).0.unwrap_or_default();
    json!({
        "fundo": pinta_de(c, f.as_ref(), fp),
        "linha": {
            "pinta": pinta_de(c, l.fill.as_ref(), lp),
            "largura": l.width.map(r2),
            "traco": serde_json::to_value(&l.dash).unwrap_or_default(),
        },
        "forma": serde_json::to_value(&s.geom).unwrap_or_default(),
        "corpo": serde_json::to_value(&corpo).unwrap_or_default(),
        "sombra": e.outer_shadow.is_some() || e.inner_shadow.is_some(),
        "brilho": e.glow.is_some(),
        "reflexo": e.reflection.is_some(),
        "borrado": e.soft_edge,
        "descreve": s.descr,
        "preso": s.locked,
        "liga": s.click,
        "dono": dono,
        "anima": st.current_slide().map(|x| x.animations.iter().filter(|a| a.shape == s.id).count()),
    })
}

impl Deck {
    pub fn estado(&mut self) -> R<Value> {
        let formato = self.s.execute("format.state", &json!({})).unwrap_or_default();
        let arrasta = self.s.tool.dragging();
        let st = self.s.doc().map_err(super::erro)?;
        let (d, sel) = (&st.doc, &st.selection);
        let c = ctx(st);
        let caixa = |s: &Shape| {
            let x = cmd::xfrm_of(d, sel, s);
            json!({ "x": r2(x.x), "y": r2(x.y), "w": r2(x.w), "h": r2(x.h), "giro": r2(x.rot) })
        };
        let alcas: Vec<Value> = st
            .selected_shapes()
            .iter()
            .map(|s| {
                let x = cmd::xfrm_of(d, sel, s);
                let a = x.affine();
                if s.is_line() {
                    return json!({ "id": s.id.0, "linha": [pt(a * Point::ZERO), pt(a * Point::new(x.w, x.h))] });
                }
                let (p, giro) = box_handles(&x);
                let mut ajuste: Vec<Value> = render::shape_geometry(s, x.w, x.h).handles.iter().map(|h| pt(a * h.pos)).collect();
                ajuste.extend(wordart_handles(d, sel, s, x.w, x.h).iter().map(|h| pt(a * h.pos)));
                json!({ "id": s.id.0, "cantos": p.map(pt), "gira": pt(giro), "ajuste": ajuste, "preso": s.locked })
            })
            .collect();
        let texto = sel.text.as_ref().filter(|t| !t.notes).map(|t| {
            let mut areas = vec![];
            if t.is_range()
                && let Some((l, m)) = cmd::text::text_frame(st, t)
            {
                let (a, b) = t.ordered();
                areas = (l.selection_rects(Pos { para: a.0, ch: a.1 }, Pos { para: b.0, ch: b.1 }))
                    .into_iter()
                    .map(|r| quad(m, r))
                    .collect();
            }
            json!({
                "id": t.shape.0,
                "cursor": cmd::text::caret_line(st, t).map(|(a, b)| [pt(a), pt(b)]),
                "areas": areas,
                "trecho": t.is_range(),
                "celula": t.cell,
            })
        });
        let mut celulas = vec![];
        if let Some((id, ..)) = sel.cells
            && sel.text.is_none()
            && let Some(s) = st.shape(id)
            && let ShapeKind::Table(t) = &s.kind
            && let Some(f) = cmd::table::table_frame(st, s)
        {
            let v = cmd::table::selected_range(sel.cells, id, t);
            celulas = f
                .cells
                .iter()
                .filter(|(r, k, _)| v.is_some() && cmd::table::in_range(v, *r, *k))
                .map(|(_, _, r)| quad(f.affine, *r))
                .collect();
        }
        let t = &self.s.tool;
        let (mut pontos, mut puxa) = (vec![], vec![]);
        if let Some(s) = t.editing_points(st).and_then(|id| st.shape(id)) {
            for (i, v) in cmd::points::slide_vertices(d, sel, s).into_iter().enumerate() {
                pontos.extend(
                    v.into_iter()
                        .enumerate()
                        .map(|(n, p)| json!({ "p": pt(p), "sel": t.edit_vertex == Some((i, n)) })),
                );
            }
            if let Some((a, b)) = t.edit_vertex
                && let Some((x, y, v)) = cmd::points::slide_handles(d, sel, s, a, b)
            {
                puxa = [x, y].into_iter().flatten().map(|h| json!([pt(v), pt(h)])).collect();
            }
        }
        let slides: Vec<Value> = d
            .slides
            .iter()
            .enumerate()
            .map(|(n, s)| {
                let titulo = s.shapes.iter().find(|f| f.ph.as_ref().is_some_and(|p| p.kind.is_title())).map(texto_de).unwrap_or_default();
                json!({
                    "id": s.id.0,
                    // Muda quando o desenho pode ter mudado: a pagina, o tema ou o tamanho.
                    "v": format!("{:x}.{:x}.{}x{}", Arc::as_ptr(s) as usize, d.masters.iter().map(|m| Arc::as_ptr(m) as usize).fold(0, |a, b| a ^ b), d.slide_size.width, d.slide_size.height),
                    "n": n,
                    "titulo": titulo,
                    "escondido": s.hidden,
                    "troca": s.transition.as_ref().filter(|t| t.kind != "none").map(|t| json!({ "tipo": t.kind, "jeito": t.option, "dura": t.duration_ms, "clique": t.advance_on_click, "depois": t.advance_after_ms })),
                    "anima": s.animations.len(),
                    "comentarios": s.comments.len(),
                })
            })
            .collect();
        let atual = st.current_slide();
        let r = |r: Rect| json!([r2(r.x0), r2(r.y0), r2(r.x1), r2(r.y1)]);
        Ok(json!({
            "w": d.slide_size.width,
            "h": d.slide_size.height,
            "versao": st.revision,
            "sujo": st.is_dirty(),
            "desfaz": !st.history.undo.is_empty(),
            "refaz": !st.history.redo.is_empty(),
            "slides": slides,
            "secoes": d.sections.iter().map(|s| json!({ "nome": s.name, "slides": s.slides.iter().map(|i| i.0).collect::<Vec<_>>() })).collect::<Vec<_>>(),
            "agora": sel.slide,
            "paginas": sel.slides.iter().map(|i| i.0).collect::<Vec<_>>(),
            "mestre": sel.target != Target::Slides,
            "sel": sel.shapes.iter().map(|i| i.0).collect::<Vec<_>>(),
            "formas": st.shapes().iter().map(|s| json!({
                "id": s.id.0, "nome": s.name, "tipo": tipo(s), "texto": texto_de(s), "some": s.hidden, "preso": s.locked, "caixa": caixa(s),
            })).collect::<Vec<_>>(),
            "alcas": alcas,
            "texto": texto,
            "celulas": celulas,
            "pontos": pontos,
            "puxa": puxa,
            "ferramenta": match &t.kind {
                ToolKind::Select => json!(""),
                ToolKind::TextBox => json!("texto"),
                ToolKind::Shape { preset } => json!(preset),
                ToolKind::Ink { mode, .. } => json!(mode),
            },
            "arrasta": arrasta,
            "laco": t.marquee.map(r),
            "previa": t.preview.map(|x| quad(x.affine(), Rect::new(0.0, 0.0, x.w, x.h))),
            "guias": t.guides.iter().map(|g| json!({ "v": g.vertical, "em": r2(g.pos), "de": r2(g.from), "ate": r2(g.to) })).collect::<Vec<_>>(),
            "encaixes": t.sites.iter().copied().map(pt).collect::<Vec<_>>(),
            "traco": if t.path_preview.is_empty() { t.ink_preview.iter().map(|p| json!([r2(p.0), r2(p.1)])).collect::<Vec<_>>() } else { t.path_preview.iter().copied().map(pt).collect() },
            "formato": formato,
            "corTexto": c.as_ref().and_then(|c| cor_do_texto(st, c)),
            "cara": match (st.selected_shapes().as_slice(), &c) {
                ([s], Some(c)) if !arrasta => cara(st, c, s),
                _ => Value::Null,
            },
            "tema": c.as_ref().map(|c| cores_do_tema(c)),
            "layout": atual.and_then(|s| d.masters.iter().flat_map(|m| &m.layouts).find(|l| l.id == s.layout)).map(|l| l.name.clone()),
            "layouts": d.masters.iter().flat_map(|m| m.layouts.iter().map(|l| l.name.clone())).collect::<Vec<_>>(),
            "anotacoes": atual.map(|s| s.notes.paragraphs.iter().map(|p| p.runs.iter().map(|r| r.text.as_str()).collect::<String>()).collect::<Vec<_>>().join("\n")),
            "fundo": c.as_ref().map(|c| { let (f, p) = resolve::background(c, atual); pinta_de(c, Some(&f), p) }),
            "faltam": st.missing_fonts,
        }))
    }
}
/// A cor do texto onde esta o cursor, ou do primeiro trecho do objeto escolhido.
fn cor_do_texto(st: &DocState, c: &Ctx) -> Option<String> {
    let t = st.selection.text.as_ref().filter(|t| !t.notes);
    let s = match t {
        Some(t) => st.shape(t.shape)?,
        None => *st.selected_shapes().first()?,
    };
    let corpo = s.text.as_ref()?;
    let p = corpo.paragraphs.get(t.map_or(0, |t| t.ordered().0.0))?;
    let mut n = t.map_or(0, |t| t.ordered().0.1);
    let mut trecho = p.runs.first();
    for r in &p.runs {
        trecho = Some(r);
        let k = r.text.chars().count();
        if n < k {
            break;
        }
        n -= k;
    }
    let props = resolve::run(c, s, p, trecho.map_or(&p.end_props, |r| &r.props));
    Some(cor(resolve::text_color(c, &props)))
}
/// As cores do tema, com o nome que o comando entende: mudar o tema muda tudo que as usa.
fn cores_do_tema(c: &Ctx) -> Value {
    use deckcraft_engine::model::{ColorRef, SchemeSlot as S};
    let v = [
        ("bg1", S::Bg1),
        ("tx1", S::Tx1),
        ("bg2", S::Bg2),
        ("tx2", S::Tx2),
        ("accent1", S::Accent1),
        ("accent2", S::Accent2),
        ("accent3", S::Accent3),
        ("accent4", S::Accent4),
        ("accent5", S::Accent5),
        ("accent6", S::Accent6),
    ];
    v.into_iter()
        .map(|(n, s)| json!({ "nome": n, "cor": cor(c.color(&ColorRef::scheme(s), None)) }))
        .collect()
}
