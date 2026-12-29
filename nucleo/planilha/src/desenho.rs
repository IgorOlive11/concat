//! Grafico como SVG. Os tracos vem prontos do motor; aqui eles so viram texto. O texto segue o `chart_svg.rs`
//! do GridCraft (MIT ou Apache 2.0), que la e privado.
use gridcraft_chart::{HAlign, Measure, Prim, Rgba, VAlign};
use std::fmt::Write as _;

pub struct Regua;
impl Measure for Regua {
    fn text_width(&self, t: &str, corpo: f32, forte: bool) -> f32 {
        gridcraft_pdf::text_width(
            if forte {
                gridcraft_pdf::Font::HelveticaBold
            } else {
                gridcraft_pdf::Font::Helvetica
            },
            corpo,
            t,
        )
    }
}
fn n(v: f32) -> String {
    if !v.is_finite() {
        return "0".into();
    }
    let s = format!("{v:.2}");
    s.trim_end_matches('0').trim_end_matches('.').into()
}
fn cor(c: Rgba) -> String {
    format!("#{:02x}{:02x}{:02x}", c[0], c[1], c[2])
}
fn veu(que: &str, c: Rgba) -> String {
    if c[3] == 255 {
        String::new()
    } else {
        format!(" {que}-opacity=\"{:.2}\"", f32::from(c[3]) / 255.0)
    }
}
fn tinta(dentro: Option<Rgba>, traco: Option<(Rgba, f32)>) -> String {
    let mut s = dentro.map_or(" fill=\"none\"".into(), |c| format!(" fill=\"{}\"{}", cor(c), veu("fill", c)));
    if let Some((c, w)) = traco {
        let _ = write!(s, " stroke=\"{}\" stroke-width=\"{}\"{}", cor(c), n(w), veu("stroke", c));
    }
    s
}
fn pontos(v: &[[f32; 2]]) -> String {
    v.iter().map(|p| format!("{},{}", n(p[0]), n(p[1]))).collect::<Vec<_>>().join(" ")
}
pub fn escapa(t: &str) -> String {
    t.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}
fn fatia(cx: f32, cy: f32, fora: f32, dentro: f32, a0: f32, a1: f32) -> String {
    let volta = std::f32::consts::TAU - 0.001;
    let vao = (a1 - a0).clamp(-volta, volta);
    let a1 = a0 + vao;
    let em = |a: f32, r: f32| format!("{} {}", n(cx + r * a.sin()), n(cy - r * a.cos()));
    let (longo, lado) = (u8::from(vao.abs() > std::f32::consts::PI), u8::from(vao >= 0.0));
    let r = n(fora);
    let mut d = format!("M{} A{r} {r} 0 {longo} {lado} {}", em(a0, fora), em(a1, fora));
    if dentro > 0.0 {
        let r = n(dentro);
        let _ = write!(d, " L{} A{r} {r} 0 {longo} {} {} Z", em(a1, dentro), 1 - lado, em(a0, dentro));
    } else {
        let _ = write!(d, " L{} {} Z", n(cx), n(cy));
    }
    d
}
pub fn svg(v: &[Prim], w: f32, h: f32) -> String {
    let mut s = format!(
        "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 {w} {h}\" font-family=\"Archivo Variable,Helvetica,Arial,sans-serif\">"
    );
    for p in v {
        let _ = match p {
            Prim::Rect {
                x,
                y,
                w,
                h,
                fill,
                stroke,
                radius,
            } => {
                write!(
                    s,
                    "<rect x=\"{}\" y=\"{}\" width=\"{}\" height=\"{}\" rx=\"{}\"{}/>",
                    n(*x),
                    n(*y),
                    n(*w),
                    n(*h),
                    n(*radius),
                    tinta(*fill, *stroke)
                )
            }
            Prim::Line { pts, color, width, dash } => {
                let t = if *dash { " stroke-dasharray=\"3 2\"" } else { "" };
                write!(
                    s,
                    "<polyline points=\"{}\"{}{t}/>",
                    pontos(pts),
                    tinta(None, Some((*color, *width)))
                )
            }
            Prim::Polygon { pts, fill, stroke } => write!(s, "<polygon points=\"{}\"{}/>", pontos(pts), tinta(Some(*fill), *stroke)),
            Prim::Wedge {
                cx,
                cy,
                r_outer,
                r_inner,
                a0,
                a1,
                fill,
                stroke,
            } => {
                write!(
                    s,
                    "<path d=\"{}\"{}/>",
                    fatia(*cx, *cy, *r_outer, *r_inner, *a0, *a1),
                    tinta(Some(*fill), *stroke)
                )
            }
            Prim::Circle { cx, cy, r, fill, stroke } => {
                write!(
                    s,
                    "<circle cx=\"{}\" cy=\"{}\" r=\"{}\"{}/>",
                    n(*cx),
                    n(*cy),
                    n(*r),
                    tinta(*fill, *stroke)
                )
            }
            Prim::Text {
                x,
                y,
                text,
                size,
                color,
                bold,
                align,
                valign,
                rotation,
            } => {
                let dy = match valign {
                    VAlign::Top => size * 0.78,
                    VAlign::Middle => size * 0.35,
                    VAlign::Bottom => -size * 0.21,
                };
                let ancora = match align {
                    HAlign::Left => "start",
                    HAlign::Center => "middle",
                    HAlign::Right => "end",
                };
                let gira = if rotation.is_finite() && *rotation != 0.0 {
                    format!(" transform=\"rotate({} {} {})\"", n(rotation.to_degrees()), n(*x), n(*y))
                } else {
                    String::new()
                };
                let peso = if *bold { " font-weight=\"600\"" } else { "" };
                write!(
                    s,
                    "<text x=\"{}\" y=\"{}\" font-size=\"{}\" text-anchor=\"{ancora}\"{peso}{gira} fill=\"{}\"{}>{}</text>",
                    n(*x),
                    n(y + dy),
                    n(*size),
                    cor(*color),
                    veu("fill", *color),
                    escapa(text)
                )
            }
        };
    }
    s.push_str("</svg>");
    s
}
