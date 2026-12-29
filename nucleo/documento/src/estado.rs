//! O que a tela mostra em volta das folhas: cursor, trecho escolhido, formato, estilos, secao e objeto.
use crate::{R, Texto};
use serde_json::{Value, json};
use wordcraft_doc::{InlineObject, Pos};

fn r2(v: f32) -> f64 {
    (f64::from(v) * 100.0).round() / 100.0
}
impl Texto {
    pub fn estado(&mut self) -> R<Value> {
        let l = self.s.layout();
        let formato = self.s.run("format.state", &json!({})).unwrap_or_default();
        let s = &self.s;
        let foco = &s.sel.focus;
        let (a, b) = s.sel.ordered();
        // Um objeto escolhido e um trecho de uma letra so, a do objeto.
        let paragrafo = s.doc.para_at(&a);
        let so_um = a.story == b.story && a.path == b.path && b.off == a.off + '\u{FFFC}'.len_utf8();
        let objeto = (so_um.then(|| paragrafo.and_then(|p| p.object_at(a.off))).flatten())
            .zip(l.object(&a, s.page_hint))
            .map(|(o, h)| {
                let tipo = match o {
                    InlineObject::Image { .. } => "imagem",
                    _ if h.text_box.is_some() => "caixa",
                    _ => "forma",
                };
                json!({
                    "tipo": tipo, "pagina": h.page, "x": r2(h.rect.x), "y": r2(h.rect.y), "w": r2(h.rect.w), "h": r2(h.rect.h),
                    "solto": h.floating(), "atras": h.behind(),
                })
            });
        let areas: Vec<Value> = if s.sel.is_collapsed() || objeto.is_some() {
            vec![]
        } else {
            let v: Vec<(Pos, Pos)> = s.column_segments().map_or_else(|| vec![(a.clone(), b.clone())], <[_]>::to_vec);
            (v.iter().flat_map(|(a, b)| l.selection_rects(&s.doc, a, b, s.page_hint)))
                .map(|(p, r)| json!([p, r2(r.x), r2(r.y), r2(r.w), r2(r.h)]))
                .collect()
        };
        let cursor = l
            .caret_on(foco, s.page_hint)
            .map(|c| json!({ "pagina": c.page, "x": r2(c.x), "y": r2(c.top), "h": r2(c.height) }));
        let par = l.para_props_at(foco, s.page_hint);
        let secoes = s.doc.sections();
        let agora = cursor.as_ref().and_then(|c| c["pagina"].as_u64()).unwrap_or(0) as usize;
        let secao = l.pages.get(agora).and_then(|p| secoes.get(p.section)).map(|(_, x)| {
            json!({
                "w": r2(x.page_w), "h": r2(x.page_h), "deitada": x.landscape,
                "margens": [r2(x.margin_top), r2(x.margin_right), r2(x.margin_bottom), r2(x.margin_left)],
                "colunas": serde_json::to_value(&x.columns).unwrap_or_default(),
            })
        });
        let titulos: Vec<Value> = s
            .doc
            .body
            .iter()
            .enumerate()
            .filter_map(|(i, _)| {
                let pos = Pos::body(i, 0);
                let p = s.doc.para_at(&pos)?;
                let nivel = l.para_props_at(&pos, 0)?.outline_level.filter(|n| *n < 4)?;
                let texto: String = p.text.replace('\u{FFFC}', "").trim().chars().take(90).collect();
                (!texto.is_empty()).then(|| json!({ "nivel": nivel, "texto": texto, "pos": pos, "pagina": l.page_of(&pos) }))
            })
            .take(400)
            .collect();
        Ok(json!({
            "versao": s.rev(),
            "sujo": s.dirty,
            "desfaz": s.can_undo(),
            "refaz": s.can_redo(),
            "paginas": l.pages.iter().map(|p| json!([r2(p.w), r2(p.h)])).collect::<Vec<_>>(),
            "agora": agora,
            "cursor": cursor,
            "trecho": !s.sel.is_collapsed(),
            "areas": areas,
            "objeto": objeto,
            "tabela": a.path.0.len() > 1,
            "cabecalho": s.in_header_footer(),
            "formato": formato,
            "paragrafo": par.map(|p| json!({
                "alinha": p.align, "esquerda": r2(p.indent_left), "direita": r2(p.indent_right), "primeira": r2(p.indent_first),
                "antes": r2(p.space_before), "depois": r2(p.space_after), "linha": p.line_spacing,
                "lista": p.numbering.is_some(),
            })),
            "estilos": s.doc.styles.styles.iter().filter(|x| x.quick).map(|x| json!({ "id": x.id, "nome": x.name })).collect::<Vec<_>>(),
            "secao": secao,
            "titulos": titulos,
            "palavras": s.word_count(),
            "alteracoes": s.doc.settings.track_changes,
        }))
    }
}
