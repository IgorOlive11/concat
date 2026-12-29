//! Planilha do Concat: o motor do GridCraft por baixo, a nossa tela por cima. Aqui entra um arquivo, sai o pedaco
//! que cabe na tela, e a pessoa e o agente mexem pelos mesmos comandos.
mod csv;
mod desenho;
mod molde;
pub mod nomes;

use base64::{Engine as _, engine::general_purpose::STANDARD as B64};
use g::cf::CfCache;
use g::core::{CellRef, RangeRef, Value};
use g::model::{
    BorderLine, BorderStyle, Color, HAlign, LineIndex, PatternType, ShapeKind, Sheet, Style, Underline, VAlign, ValidationKind, VertAlign,
    Visibility, Workbook,
};
use gridcraft_engine as g;
use serde::Deserialize;
use serde_json::{Value as Json, json};
use std::collections::HashMap;

pub type R<T> = Result<T, String>;
/// O Excel desenha uma folha a 96 pontos por polegada, com a letra em 1/72.
const PX: f32 = 96.0 / 72.0;
const MAX_CELULAS: usize = 20_000;

pub struct Planilha {
    s: g::Session,
    /// Como o CSV estava escrito. O que a pessoa nao mexeu volta com as mesmas letras.
    cru: Option<csv::Cru>,
    fim: String,
    /// O molde do TEXTO se grava em portugues, menos num arquivo que ja veio em ingles.
    molde_pt: bool,
}
/// O pedaco que a tela quer ver, em pontos a partir do canto da folha.
#[derive(Deserialize, Clone, Copy)]
pub struct Janela {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    /// Versao dos objetos que a tela ja tem. Grafico e foto so vao de novo quando mudam.
    #[serde(default)]
    pub tem: u64,
}
/// Celulas escolhidas: de onde ate onde, contando do zero.
#[derive(Deserialize, Clone, Copy)]
pub struct Faixa {
    pub l0: u32,
    pub c0: u32,
    pub l1: u32,
    pub c1: u32,
}
impl Faixa {
    fn motor(self) -> RangeRef {
        RangeRef::new(CellRef::new(self.l0, self.c0), CellRef::new(self.l1, self.c1))
    }
}

/// O que cada comando pode tocar. Abrir, salvar, macro, janela e preferencia do motor ficam de fora:
/// disco e permissao sao com o Concat.
const PODE: &[&str] = &[
    "cell.",
    "range.",
    "selection.",
    "edit.",
    "home.",
    "sheet.",
    "insert.",
    "table.",
    "chart.",
    "object.",
    "shape.",
    "arrange.",
    "data.",
    "formulas.",
    "review.",
    "view.",
    "pageLayout.",
    "pivot.",
    "slicer.",
    "document.inspect",
    "history.list",
    "app.commands",
    "equation.",
];
const NAO: &[&str] = &[
    "insert.button",
    "view.newWindow",
    "view.macros",
    "edit.beginEdit",
    "formulas.python",
];
fn pode(id: &str) -> bool {
    PODE.iter().any(|p| id.starts_with(p)) && !NAO.contains(&id)
}
fn tem_caminho(p: &Json) -> bool {
    match p {
        Json::Object(o) => o
            .iter()
            .any(|(k, v)| matches!(k.as_str(), "path" | "command" | "commands" | "macro") || tem_caminho(v)),
        Json::Array(v) => v.iter().any(tem_caminho),
        _ => false,
    }
}
/// As dez cores fixas do seletor do Excel.
const PADRAO: [&str; 10] = [
    "#c00000", "#ff0000", "#ffc000", "#ffff00", "#92d050", "#00b050", "#00b0f0", "#0070c0", "#002060", "#7030a0",
];
/// Os realces prontos do Excel, pelo nome: `ruim`, `atencao` e `bom`.
fn realce(p: &mut Json) {
    let Some(r) = p.get_mut("rule") else { return };
    let (letra, fundo) = match r["style"].as_str() {
        Some("ruim") => ("#9C0006", "#FFC7CE"),
        Some("atencao") => ("#9C5700", "#FFEB9C"),
        Some("bom") => ("#006100", "#C6EFCE"),
        _ => {
            if r["type"] == "colorScale" && r["colors"].is_null() {
                r["colors"] = json!(["#F8696B", "#FFEB84", "#63BE7B"]);
            } else if r["type"] == "dataBar" && r["color"].is_null() {
                r["color"] = json!("#638EC6");
            }
            return;
        }
    };
    r["style"] = json!({ "font": { "color": letra }, "fill": fundo });
}
/// O recado do motor vem em ingles. Os que a pessoa encontra no dia a dia tem frase propria.
fn recado(e: &g::EngineError) -> String {
    let t = e.to_string();
    let m = t.to_lowercase();
    if m.contains("protected") {
        "Esta parte da planilha está protegida"
    } else if m.contains("formula") || m.contains("expected") {
        "Não entendi esta fórmula"
    } else if m.starts_with("confirm") || m.contains("replace") {
        "Aqui já tem conteúdo. Escolha um lugar vazio"
    } else if m.contains("merge") {
        "Aqui há células mescladas. Separe antes"
    } else if m.contains("array") {
        "Esta célula faz parte de uma fórmula maior"
    } else if m.contains("name") && m.contains("sheet") {
        "Este nome de folha não serve"
    } else if m.contains("valid") {
        "Esta célula não aceita esse valor"
    } else {
        return format!("Não consegui fazer isso na planilha: {t}");
    }
    .into()
}
fn fim(nome: &str) -> String {
    nome.rsplit('.').next().unwrap_or("").to_lowercase()
}

impl Planilha {
    pub fn abrir(nome: &str, bytes: &[u8]) -> R<Planilha> {
        let f = fim(nome);
        let mut s = g::Session::new();
        s.set_region("pt-BR").map_err(|e| e.to_string())?;
        // Sem isto as colunas se ajustariam por uma conta aproximada.
        s.text_width = Some(std::sync::Arc::new(|t, f: &g::model::Font, _| {
            let qual = if f.bold {
                gridcraft_pdf::Font::HelveticaBold
            } else {
                gridcraft_pdf::Font::Helvetica
            };
            gridcraft_pdf::text_width(qual, f.size, t)
        }));
        if matches!(f.as_str(), "csv" | "tsv") {
            let cru = csv::Cru::abrir(&mut s, nome, bytes, f == "tsv")?;
            return Ok(Planilha {
                s,
                cru: Some(cru),
                fim: f,
                molde_pt: true,
            });
        }
        let (novo, molde_pt) = molde::ao_abrir(bytes);
        s.execute_headless(
            "file.open",
            json!({ "name": nome, "base64": B64.encode(novo.as_deref().unwrap_or(bytes)) }),
        )
        .map_err(|e| {
            let t = e.to_string().to_lowercase();
            if t.contains("password") {
                "Esta planilha tem senha".to_string()
            } else {
                "Não consegui ler esta planilha".into()
            }
        })?;
        Ok(Planilha {
            s,
            cru: None,
            fim: f,
            molde_pt,
        })
    }
    fn doc(&self) -> &g::DocState {
        // Uma planilha sempre tem o documento que abriu: nenhum comando que fecha passa por `pode`.
        &self.s.documents()[0]
    }
    fn folha(&self) -> (&Workbook, usize, &Sheet) {
        let wb = &*self.doc().wb;
        let i = wb.active_sheet();
        (wb, i, wb.sheet(i).unwrap_or(&wb.sheets[0]))
    }
    pub fn sujo(&self) -> bool {
        self.doc().is_dirty()
    }
    pub fn versao(&self) -> u64 {
        self.doc().revision
    }
    /// Arquivo antigo abre, mas so se salva como xlsx.
    pub fn so_le(&self) -> bool {
        matches!(self.fim.as_str(), "xls" | "xlsb" | "ods" | "slk")
    }
    pub fn estado(&self) -> Json {
        let d = self.doc();
        json!({
            "folhas": d.wb.sheets.iter().map(|s| json!({ "nome": s.name, "cor": s.tab_color.and_then(|c| c.hex(&d.wb.theme)), "oculta": s.visibility != Visibility::Visible })).collect::<Vec<_>>(),
            "atual": d.wb.active_sheet(),
            "sujo": d.is_dirty(),
            "desfaz": !d.undo.is_empty(),
            "refaz": !d.redo.is_empty(),
            "versao": d.revision,
            "soLe": self.so_le(),
            "paleta": d.wb.theme.colors.iter().take(10).map(|c| format!("#{c:06x}")).chain(PADRAO.iter().map(|c| (*c).into())).collect::<Vec<String>>(),
        })
    }

    /// Tudo o que aparece num pedaco da folha, ja com formato, tabela e formatacao condicional aplicados.
    pub fn ver(&self, j: Janela) -> Json {
        let (wb, si, sh) = self.folha();
        let linhas = LineIndex::new(&sh.rows, sh.default_row_height, g::core::MAX_ROWS);
        let colunas = LineIndex::new(&sh.cols, sh.default_col_width, g::core::MAX_COLS);
        let usada = sh.used_range().unwrap_or(RangeRef::cell(CellRef::new(0, 0)));
        // A folha cresce enquanto a pessoa anda, como no Excel, sem fazer uma barra de rolagem de um milhao de linhas.
        let (ate_l, ate_c) = (
            (usada.end.row + 60).max(linhas.at(j.y + j.h) + 40).min(g::core::MAX_ROWS - 1),
            (usada.end.col + 8)
                .max(25)
                .max(colunas.at(j.x + j.w) + 6)
                .min(g::core::MAX_COLS - 1),
        );
        let (fl, fc) = sh.freeze.unwrap_or((0, 0));
        let eixo = |x: &LineIndex, de: f64, tam: f64, preso: u32, ate: u32| {
            let presos: Vec<u32> = x.visible(0, preso.saturating_sub(1)).take(preso as usize).collect();
            let (a, b) = (x.at(de).max(preso), x.at(de + tam).min(ate));
            let mut v = presos;
            if a <= b {
                v.extend(x.visible(a, b).take(2000));
            }
            v.into_iter()
                .map(|i| (i, x.start(i), x.start(i + 1) - x.start(i)))
                .collect::<Vec<_>>()
        };
        let (vl, vc) = (eixo(&linhas, j.y, j.h, fl, ate_l), eixo(&colunas, j.x, j.w, fc, ate_c));
        let mut cf = CfCache::new();
        let mut estilos: Vec<Json> = vec![];
        let mut achados: HashMap<String, usize> = HashMap::new();
        let mut celulas = vec![];
        'fora: for (l, _, _) in &vl {
            for (c, _, larg) in &vc {
                let at = CellRef::new(*l, *c);
                let (st, cf) = aparencia(wb, si, sh, at, &mut cf);
                let v = sh.value(at);
                let (texto, cor, num) = self.texto(wb, sh, at, &v, &st, *larg as f32, cf.as_ref());
                let e = estilo(wb, &st, cor, cf.as_ref().and_then(|x| x.scale_fill));
                let mut extra = serde_json::Map::new();
                if let Some(x) = &cf {
                    if let Some((f, cor, degrade)) = x.bar {
                        extra.insert("barra".into(), json!([f, hex(cor), degrade]));
                    }
                    if let Some((nome, i)) = &x.icon {
                        extra.insert("icone".into(), json!([nome, i, g::model::icon_count(nome)]));
                    }
                }
                if let Some(x) = sh.comments.get(&at) {
                    extra.insert("nota".into(), json!(x.text));
                }
                if let Some(x) = sh.hyperlinks.get(&at) {
                    extra.insert("elo".into(), json!(x.target));
                }
                if sh.has_filter_button(at) {
                    extra.insert("filtro".into(), json!(true));
                }
                if let Value::Bool(b) = v
                    && st.num_fmt.as_str() == "checkbox"
                {
                    extra.insert("caixa".into(), json!(b));
                }
                for sp in sh.sparklines.iter().filter(|x| x.cell == at) {
                    let v: Vec<Option<f64>> = match g::calc::evaluate(wb, si, at, &sp.source) {
                        Value::Array(a) => a.iter().take(2000).map(Value::as_f64).collect(),
                        v => vec![v.as_f64()],
                    };
                    let [r, gr, b] = sp.color.resolve(&wb.theme).unwrap_or([0x15, 0x60, 0x82]);
                    let (w, h) = (*larg as f32, sh.row_height(*l));
                    extra.insert(
                        "mini".into(),
                        json!(desenho::svg(
                            &gridcraft_chart::render_sparkline(sp.kind, &v, [r, gr, b, 255], sp.markers, w, h),
                            w,
                            h
                        )),
                    );
                }
                if texto.is_empty() && extra.is_empty() && e.is_null() {
                    continue;
                }
                let k = e.to_string();
                let n = *achados.entry(k).or_insert_with(|| {
                    estilos.push(e);
                    estilos.len() - 1
                });
                let mut x = vec![json!(l), json!(c), json!(texto), json!(n), json!(u8::from(num))];
                if !extra.is_empty() {
                    x.push(Json::Object(extra));
                }
                celulas.push(Json::Array(x));
                if celulas.len() >= MAX_CELULAS {
                    break 'fora;
                }
            }
        }
        let caixa = |r: &RangeRef| {
            [
                colunas.start(r.start.col),
                linhas.start(r.start.row),
                colunas.start(r.end.col + 1),
                linhas.start(r.end.row + 1),
            ]
        };
        let toca = |[a, b, c, d]: [f64; 4]| c >= j.x && a <= j.x + j.w && d >= j.y && b <= j.y + j.h;
        let v = self.versao();
        json!({
            "versao": v,
            "linhas": vl,
            "colunas": vc,
            "alto": linhas.start(ate_l + 1),
            "largo": colunas.start(ate_c + 1),
            "nL": ate_l + 1,
            "nC": ate_c + 1,
            "usada": [usada.end.row + 1, usada.end.col + 1],
            "preso": { "l": fl, "c": fc, "alto": linhas.start(fl), "largo": colunas.start(fc) },
            "grade": sh.show_gridlines,
            "estilos": estilos,
            "celulas": celulas,
            "juntas": sh.merges.iter().filter(|m| toca(caixa(m)) || m.start.row < fl || m.start.col < fc).map(|m| json!([m.start.row, m.start.col, m.end.row, m.end.col, caixa(m)])).collect::<Vec<_>>(),
            "objetos": if j.tem == v { Json::Null } else { json!(self.objetos(wb, si, sh, &linhas, &colunas)) },
        })
    }
    /// O que a celula mostra: texto, cor pedida pelo formato e se alinha como numero.
    #[allow(clippy::too_many_arguments)]
    fn texto(
        &self,
        wb: &Workbook,
        sh: &Sheet,
        at: CellRef,
        v: &Value,
        st: &Style,
        larg: f32,
        cf: Option<&g::cf::CfLook>,
    ) -> (String, Option<String>, bool) {
        if cf.is_some_and(|x| x.hide_value) || (!sh.show_zeros && v.as_f64() == Some(0.0)) {
            return (String::new(), None, false);
        }
        if sh.show_formulas
            && let Some(f) = sh.cell(at).and_then(|c| c.formula.as_ref())
        {
            return (nomes::para_pessoa(&format!("={}", f.text)), None, false);
        }
        let codigo = st.num_fmt.as_str();
        if codigo == "checkbox" && matches!(v, Value::Bool(_) | Value::Empty) {
            return (String::new(), None, false);
        }
        match v {
            Value::Empty => (String::new(), None, false),
            Value::Error(e) => (nomes::erro(e.as_str()).into(), None, false),
            Value::Bool(b) => (if *b { "VERDADEIRO" } else { "FALSO" }.into(), None, false),
            Value::Number(x) if codigo == "General" => {
                let cabe = (((larg - 6.0) / (st.font.size * PX * 0.53)).floor().max(1.0) as usize).min(11);
                (
                    g::numfmt::format_general_fit_in(*x, cabe, wb.region).unwrap_or_else(|| "#".repeat(cabe)),
                    None,
                    true,
                )
            }
            _ => {
                let f = g::display::format(v, codigo, wb);
                (f.text, f.color.and_then(|c| c.rgb()).map(hex), f.numeric)
            }
        }
    }
    fn objetos(&self, wb: &Workbook, si: usize, sh: &Sheet, linhas: &LineIndex, colunas: &LineIndex) -> Vec<Json> {
        let lugar = |a: &g::model::Anchor| {
            [
                colunas.start(a.cell.col) + f64::from(a.dx),
                linhas.start(a.cell.row) + f64::from(a.dy),
                f64::from(a.width),
                f64::from(a.height),
            ]
        };
        let mut v = vec![];
        for x in &sh.images {
            v.push(json!({ "que": "image", "id": x.id, "lugar": lugar(&x.anchor), "src": format!("data:{};base64,{}", x.mime, B64.encode(&*x.data)), "nome": x.alt }));
        }
        for x in sh.shapes.iter().filter(|x| !matches!(x.kind, ShapeKind::Icon | ShapeKind::Ink)) {
            let c = |c: &Color| c.hex(&wb.theme);
            v.push(json!({ "que": "shape", "id": x.id, "lugar": lugar(&x.anchor), "forma": format!("{:?}", x.kind), "fundo": c(&x.fill), "linha": c(&x.line), "texto": x.text, "gira": x.rotation }));
        }
        for x in &sh.charts {
            let [_, _, w, h] = lugar(&x.anchor);
            let (w, h) = ((w as f32).clamp(1.0, 8000.0), (h as f32).clamp(1.0, 8000.0));
            let t = desenho::svg(
                &gridcraft_chart::render(x, &gridcraft_chart::resolve(wb, si, x), w, h, &desenho::Regua),
                w,
                h,
            );
            v.push(json!({ "que": "chart", "id": x.id, "lugar": lugar(&x.anchor), "svg": t }));
        }
        v
    }

    /// Uma celula aberta para editar, com o formato que os botoes da barra acendem.
    pub fn celula(&mut self, l: u32, c: u32) -> Json {
        let at = CellRef::new(l, c);
        let lista = {
            let (_, _, sh) = self.folha();
            sh.validations
                .iter()
                .any(|v| v.kind == ValidationKind::List && v.in_cell_dropdown && v.ranges.iter().any(|r| r.contains(at)))
        };
        let opcoes = lista
            .then(|| self.s.execute_headless("data.validationList", json!({ "cell": at.a1() })).ok())
            .flatten();
        let (wb, _, sh) = self.folha();
        let st = wb.styles.get(sh.style_id(at));
        let formula = sh.cell(at).is_some_and(|x| x.formula.is_some());
        let texto = if g::display::formula_hidden(wb, sh, at) {
            String::new()
        } else if formula {
            nomes::para_pessoa(&g::display::edit_text(wb, sh, at))
        } else if let Value::Bool(b) = sh.value(at) {
            if b { "VERDADEIRO".into() } else { "FALSO".into() }
        } else if let (Value::Number(x), true) = (sh.value(at), st.num_fmt.as_str().ends_with('%')) {
            // Dez por cento se edita como 10%, e nao como 0,1.
            format!("{}%", (x * 1e14).round() / 1e12).replace('.', ",")
        } else {
            g::display::edit_text(wb, sh, at)
        };
        json!({
            "texto": texto,
            "nota": sh.comments.get(&at).map(|x| &x.text),
            "elo": sh.hyperlinks.get(&at).map(|x| &x.target),
            "opcoes": opcoes.map(|x| x["items"].clone()),
            "formato": st.num_fmt.as_str(),
            "junta": sh.merge_at(at).map(|m| [m.start.row, m.start.col, m.end.row, m.end.col]),
            "estilo": {
                "n": st.font.bold, "i": st.font.italic, "s": st.font.underline != Underline::None, "t": st.font.strike, "z": st.font.size, "ff": st.font.name,
                "h": alinha(st.align.h), "v": alinha_v(st.align.v), "w": st.align.wrap,
                "c": st.font.color.hex(&wb.theme), "f": if st.fill.pattern == PatternType::None { None } else { st.fill.fg.hex(&wb.theme) },
            },
        })
    }
    /// O que a pessoa digitou, em portugues: `1,5`, `28/12/2026`, `=SOMA(A1:A3)`.
    pub fn escreve(&mut self, l: u32, c: u32, texto: &str) -> R<()> {
        let at = CellRef::new(l, c);
        let t = {
            let (wb, _, sh) = self.folha();
            if wb.styles.get(sh.style_id(at)).num_fmt.as_str() == "@" {
                texto.to_string()
            } else {
                digitado(wb, texto)
            }
        };
        let r = self.s.execute_headless("data.validate", json!({ "cell": at.a1(), "input": t }));
        if let Ok(x) = r
            && x["ok"] == json!(false)
        {
            return Err(x["message"]
                .as_str()
                .filter(|m| !m.is_empty())
                .unwrap_or("Esta célula não aceita esse valor")
                .into());
        }
        self.s
            .execute_headless("cell.set", json!({ "cell": at.a1(), "input": t }))
            .map_err(|e| recado(&e))?;
        Ok(())
    }
    /// Um comando do motor. Sem `range`, vale para o que esta escolhido.
    pub fn faz(&mut self, comando: &str, params: Json, em: Option<Faixa>) -> R<Json> {
        if !pode(comando) || g::find_command(comando).is_none() {
            return Err(format!("A planilha não tem o comando {comando}"));
        }
        if tem_caminho(&params) {
            return Err("A planilha não abre arquivo por aqui".into());
        }
        if let Some(f) = em {
            let r = f.motor();
            self.s
                .execute_headless("selection.set", json!({ "range": r.a1(), "active": r.start.a1() }))
                .map_err(|e| recado(&e))?;
        }
        let mut p = traduz(params);
        realce(&mut p);
        self.s.execute_headless(comando, p).map_err(|e| recado(&e))
    }
    /// Onde a selecao para com Ctrl e seta: na ponta dos dados.
    pub fn pula(&mut self, l: u32, c: u32, dl: i32, dc: i32) -> R<[u32; 2]> {
        let at = CellRef::new(l, c).a1();
        self.s
            .execute_headless("selection.set", json!({ "range": at }))
            .map_err(|e| recado(&e))?;
        self.s
            .execute_headless("selection.move", json!({ "dr": dl, "dc": dc, "jump": true }))
            .map_err(|e| recado(&e))?;
        let a = self.doc().selection.active;
        Ok([a.row, a.col])
    }
    /// Os valores de uma coluna com filtro, para a pessoa marcar os que ficam.
    pub fn filtro(&self, l: u32, c: u32) -> R<Json> {
        let (wb, _, sh) = self.folha();
        let at = CellRef::new(l, c);
        let r = (sh.autofilter.as_ref().map(|f| f.range))
            .filter(|r| r.start.row == l && r.contains(at))
            .or_else(|| sh.table_at(at).map(|t| t.range))
            .ok_or("Esta coluna não tem filtro")?;
        let fim = r.end.row.min(sh.used_range().map_or(r.end.row, |u| u.end.row));
        let mut v: Vec<(String, bool)> = vec![];
        let mut visto: HashMap<String, usize> = HashMap::new();
        for i in l + 1..=fim {
            let t = mostra(wb, sh, CellRef::new(i, c));
            let fica = !sh.is_row_filtered(i);
            match visto.get(&t) {
                Some(k) => v[*k].1 |= fica,
                None if v.len() < 2000 => {
                    visto.insert(t.clone(), v.len());
                    v.push((t, fica));
                }
                None => {}
            }
        }
        Ok(json!({ "coluna": g::core::col_to_letters(c), "valores": v }))
    }
    /// Uma planilha em branco, pronta para gravar.
    pub fn nova() -> R<Vec<u8>> {
        let mut s = g::Session::new();
        s.execute_headless("file.new", json!({})).map_err(|e| e.to_string())?;
        s.execute_headless("sheet.rename", json!({ "name": "Planilha1" }))
            .map_err(|e| e.to_string())?;
        g::io::save_bytes(&s.documents()[0].wb, "nova.xlsx").map_err(|e| e.to_string())
    }
    /// Cola um quadro de textos a partir de uma celula, como se a pessoa tivesse digitado cada um.
    pub fn cola(&mut self, l: u32, c: u32, quadro: &[Vec<String>]) -> R<()> {
        let v: Vec<Vec<Json>> = {
            let wb = &self.doc().wb;
            quadro
                .iter()
                .map(|r| {
                    r.iter()
                        .map(|t| if t.is_empty() { Json::Null } else { json!(digitado(wb, t)) })
                        .collect()
                })
                .collect()
        };
        self.s
            .execute_headless("range.setValues", json!({ "range": CellRef::new(l, c).a1(), "values": v }))
            .map_err(|e| recado(&e))?;
        Ok(())
    }
    /// Os textos de uma faixa, como aparecem. E o que vai para a area de transferencia.
    pub fn textos(&self, f: Faixa) -> Vec<Vec<String>> {
        let (wb, _, sh) = self.folha();
        let u = sh.used_range().map_or((0, 0), |r| (r.end.row, r.end.col));
        (f.l0..=f.l1.min(u.0.max(f.l0)))
            .map(|l| {
                (f.c0..=f.c1.min(u.1.max(f.c0)))
                    .map(|c| mostra(wb, sh, CellRef::new(l, c)))
                    .collect()
            })
            .collect()
    }
    /// Soma, media e contagem do que esta escolhido.
    pub fn resumo(&self, f: Faixa) -> Json {
        let (_, _, sh) = self.folha();
        let s = g::display::stats(sh, &[f.motor()]);
        json!({ "cheias": s.count, "numeros": s.numeric, "soma": s.sum, "media": s.average, "min": s.min, "max": s.max })
    }

    /// O arquivo pronto para gravar, no formato pedido pelo fim do nome.
    pub fn bytes(&mut self, nome: &str) -> R<Vec<u8>> {
        let f = fim(nome);
        match f.as_str() {
            "csv" | "tsv" => {
                let sep = if f == "tsv" {
                    '\t'
                } else {
                    self.cru.as_ref().map_or(';', |c| c.sep)
                };
                let (wb, _, sh) = self.folha();
                Ok(csv::escreve(wb, sh, self.cru.as_ref().filter(|c| c.sep == sep), sep))
            }
            "pdf" => {
                // O motor so entrega o PDF num arquivo.
                let d = std::env::temp_dir().join(format!("concat-planilha-{}-{}.pdf", std::process::id(), self.doc().uid));
                let r = self
                    .s
                    .execute_headless("file.exportPdf", json!({ "path": d.to_string_lossy() }))
                    .map_err(|e| recado(&e));
                let b = std::fs::read(&d).map_err(|e| e.to_string());
                let _ = std::fs::remove_file(&d);
                r.and(b)
            }
            _ => {
                let b = g::io::save_bytes(&self.doc().wb, nome).map_err(|e| recado(&e))?;
                Ok(if self.molde_pt { molde::ao_salvar(b) } else { b })
            }
        }
    }
    /// Marca que o que esta na tela e o que esta no disco.
    pub fn salvou(&mut self, bytes: &[u8]) {
        if let Some(d) = self.s.active_mut() {
            d.saved = d.wb.clone();
        }
        if let Some(c) = &self.cru {
            let sep = c.sep;
            let (wb, _, sh) = self.folha();
            self.cru = Some(csv::Cru::de(bytes, sep, wb, sh));
        }
    }
    /// Os comandos que o agente pode usar, com o que cada um recebe.
    pub fn comandos(busca: &str) -> Vec<Json> {
        let q = busca.to_lowercase();
        g::command_specs()
            .iter()
            .filter(|c| {
                pode(c.id)
                    && (q.is_empty()
                        || q.split_whitespace()
                            .any(|w| c.id.to_lowercase().contains(w) || c.label.to_lowercase().contains(w)))
            })
            .map(|c| json!({ "comando": c.id, "o_que": c.label, "params": c.params }))
            .collect()
    }
    /// Uma faixa como o agente le: o valor e, onde houver, a formula.
    pub fn le(&mut self, faixa: Option<&str>, folha: Option<&str>) -> R<Json> {
        let mut p = json!({ "formulas": true });
        if let Some(f) = faixa {
            p["range"] = json!(f);
        }
        if let Some(f) = folha {
            p["sheet"] = json!(f);
        }
        let formulas = self.s.execute_headless("sheet.read", p.clone()).map_err(|e| recado(&e))?;
        p["formulas"] = json!(false);
        p["formatted"] = json!(true);
        let valores = self.s.execute_headless("sheet.read", p).map_err(|e| recado(&e))?;
        Ok(json!({ "mostra": valores, "conteudo": formulas }))
    }
}

fn hex([r, g, b]: [u8; 3]) -> String {
    format!("#{r:02x}{g:02x}{b:02x}")
}
/// Entrada da pessoa na escrita que o motor le.
fn digitado(wb: &Workbook, t: &str) -> String {
    let limpo = t.trim();
    if t.starts_with('=') {
        return nomes::para_motor(t);
    }
    match limpo.to_uppercase().as_str() {
        "VERDADEIRO" => return "TRUE".into(),
        "FALSO" => return "FALSE".into(),
        _ => {}
    }
    // `3.5` e `0.125` sao numeros quebrados, nao 3 de maio nem 125. `1.234` continua sendo mil e tanto.
    if let Some((i, d)) = limpo.trim_start_matches('-').split_once('.')
        && !i.is_empty()
        && !d.is_empty()
        && i.bytes().chain(d.bytes()).all(|b| b.is_ascii_digit())
        && (d.len() != 3 || i.len() > 3 || i.starts_with('0'))
    {
        return limpo.into();
    }
    g::core::parse::canonical_typed_input(t, wb.date_system, wb.region).unwrap_or_else(|| t.into())
}
/// Formula dentro dos parametros de um comando tambem vem em portugues.
fn traduz(p: Json) -> Json {
    match p {
        Json::String(t) if t.starts_with('=') => json!(nomes::para_motor(&t)),
        Json::Array(v) => Json::Array(v.into_iter().map(traduz).collect()),
        Json::Object(o) => Json::Object(o.into_iter().map(|(k, v)| (k, traduz(v))).collect()),
        x => x,
    }
}
fn mostra(wb: &Workbook, sh: &Sheet, at: CellRef) -> String {
    match sh.value(at) {
        Value::Error(e) => nomes::erro(e.as_str()).into(),
        Value::Bool(b) => if b { "VERDADEIRO" } else { "FALSO" }.into(),
        _ => g::display::cell_text(wb, sh, at),
    }
}
/// O estilo da celula somado ao da tabela e ao da formatacao condicional.
fn aparencia(wb: &Workbook, si: usize, sh: &Sheet, at: CellRef, cf: &mut CfCache) -> (Style, Option<g::cf::CfLook>) {
    let mut st = match sh.table_at(at) {
        Some(t) => g::tables::table_cell_shown_style(wb, si, t, cf.table_edges(sh, t), at),
        None => wb.styles.get(sh.style_id(at)).clone(),
    };
    let look = cf.look(wb, si, at);
    if let Some(x) = look.as_ref().and_then(|l| l.style.as_ref()) {
        if x.fill.pattern != PatternType::None {
            st.fill = x.fill;
        }
        if x.font.color != Color::Auto {
            st.font.color = x.font.color;
        }
        st.font.bold |= x.font.bold;
        st.font.italic |= x.font.italic;
        st.font.strike |= x.font.strike;
        if x.font.underline != Underline::None {
            st.font.underline = x.font.underline;
        }
        if x.num_fmt.as_str() != "General" {
            st.num_fmt = x.num_fmt.clone();
        }
        let (a, b) = (&mut st.borders, &x.borders);
        for (de, para) in [
            (b.left, &mut a.left),
            (b.right, &mut a.right),
            (b.top, &mut a.top),
            (b.bottom, &mut a.bottom),
        ] {
            if !de.is_none() {
                *para = de;
            }
        }
    }
    (st, look)
}
fn alinha(h: HAlign) -> Option<&'static str> {
    Some(match h {
        HAlign::General | HAlign::Fill => return None,
        HAlign::Left => "left",
        HAlign::Center | HAlign::CenterAcross | HAlign::Distributed => "center",
        HAlign::Right => "right",
        HAlign::Justify => "justify",
    })
}
fn alinha_v(v: VAlign) -> Option<&'static str> {
    match v {
        VAlign::Bottom => None,
        VAlign::Top => Some("top"),
        _ => Some("middle"),
    }
}
/// Nulo quando a celula e como todas as outras: assim ela nem vai para a tela.
fn estilo(wb: &Workbook, s: &Style, cor: Option<String>, escala: Option<[u8; 3]>) -> Json {
    let mut o = serde_json::Map::new();
    let mut poe = |k: &str, v: Json| {
        if !v.is_null() && v != json!(false) {
            o.insert(k.into(), v);
        }
    };
    let c = |c: Color| c.resolve(&wb.theme);
    let fundo = escala.or_else(|| match s.fill.pattern {
        PatternType::None => None,
        PatternType::Solid => c(s.fill.fg),
        _ => {
            let (a, b) = (c(s.fill.fg).unwrap_or([0; 3]), c(s.fill.bg).unwrap_or([255; 3]));
            Some(std::array::from_fn(|i| ((u16::from(a[i]) + u16::from(b[i]) * 3) / 4) as u8))
        }
    });
    poe("f", json!(fundo.map(hex)));
    // Preto do tema e a cor de texto da nossa tela, seja o tema claro ou escuro.
    let tinta = if matches!(s.font.color, Color::Theme(1, 0) | Color::Auto) {
        None
    } else {
        c(s.font.color).map(hex)
    };
    poe("c", json!(cor.or(tinta)));
    poe("n", json!(s.font.bold));
    poe("i", json!(s.font.italic));
    poe("s", json!(s.font.underline != Underline::None));
    poe("t", json!(s.font.strike));
    if (s.font.size - 11.0).abs() > 0.1 {
        poe("z", json!(s.font.size));
    }
    if !matches!(s.font.name.as_str(), "Calibri" | "Aptos Narrow" | "Aptos" | "Arial") {
        poe("ff", json!(s.font.name));
    }
    poe(
        "sobe",
        json!(match s.font.vert {
            VertAlign::Superscript => Some("super"),
            VertAlign::Subscript => Some("sub"),
            VertAlign::Baseline => None,
        }),
    );
    poe("h", json!(alinha(s.align.h)));
    poe("v", json!(alinha_v(s.align.v)));
    poe("w", json!(s.align.wrap));
    if s.align.indent > 0 {
        poe("r", json!(s.align.indent));
    }
    if s.align.rotation != 0 {
        poe("gira", json!(s.align.rotation));
    }
    let lado = |b: BorderLine| {
        (!b.is_none()).then(|| {
            let t = match b.style {
                BorderStyle::Double => "double",
                BorderStyle::Dotted | BorderStyle::Hair => "dotted",
                BorderStyle::Dashed
                | BorderStyle::MediumDashed
                | BorderStyle::DashDot
                | BorderStyle::DashDotDot
                | BorderStyle::MediumDashDot
                | BorderStyle::MediumDashDotDot
                | BorderStyle::SlantDashDot => "dashed",
                _ => "solid",
            };
            json!([
                b.style.width().max(1.0).round() as u8 + 2 * u8::from(t == "double"),
                t,
                if matches!(b.color, Color::Theme(1, 0)) {
                    None
                } else {
                    c(b.color).map(hex)
                }
            ])
        })
    };
    let b = [s.borders.top, s.borders.right, s.borders.bottom, s.borders.left];
    if b.iter().any(|x| !x.is_none()) {
        poe("b", json!(b.map(lado)));
    }
    if o.is_empty() { Json::Null } else { Json::Object(o) }
}

#[cfg(test)]
mod tests;
