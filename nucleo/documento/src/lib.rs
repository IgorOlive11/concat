//! Documento aberto: Word, OpenDocument e RTF. O motor le, grava, pagina e desenha; aqui fica o que a tela do Concat
//! precisa saber dele. Toda medida e em pontos da pagina.
mod estado;
#[cfg(test)]
mod tests;

use serde::Deserialize;
use serde_json::{Value, json};
use std::sync::Arc;
use wordcraft_doc::{Document, Pos, StoryRef};
use wordcraft_engine::{CmdError, Selection, Session, io};
use wordcraft_layout::DocLayout;
use wordcraft_render::RenderOptions;

pub type R<T> = Result<T, String>;
/// Largura, altura e os pontos em RGBA.
pub type Quadro = (u32, u32, Vec<u8>);

pub struct Texto {
    s: Session,
    nome: String,
    /// De onde saiu o arrasto que escolhe texto, e se ele anda por letra, palavra ou paragrafo.
    arrasto: Option<(Pos, Pos, &'static str)>,
}
#[derive(Clone, Copy, Debug, Deserialize)]
pub struct Ponteiro {
    pub faz: Gesto,
    pub pagina: usize,
    pub x: f32,
    pub y: f32,
    #[serde(default)]
    pub shift: bool,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Gesto {
    Desce,
    Arrasta,
    Sobe,
    Duplo,
    Triplo,
    Menu,
}
/// Uma tecla com o nome do navegador.
#[derive(Clone, Debug, Deserialize)]
pub struct Tecla {
    pub tecla: String,
    #[serde(default)]
    pub shift: bool,
    #[serde(default)]
    pub alt: bool,
    #[serde(default)]
    pub ctrl: bool,
}

fn erro(e: CmdError) -> String {
    match e {
        CmdError::Unknown(c) => format!("O editor não conhece {c}"),
        CmdError::Disabled(m) => format!("Isso não vale aqui agora ({m})"),
        CmdError::ClipboardEmpty => "Não há nada para colar".into(),
        CmdError::Params(m) | CmdError::Failed(m) => m,
    }
}
fn fim(nome: &str) -> String {
    nome.rsplit('.').next().unwrap_or_default().to_lowercase()
}

impl Texto {
    fn com(doc: Document, nome: &str) -> Self {
        let mut s = Session::new(doc);
        s.author = "Concat".into();
        s.view.proofing = false;
        let _ = s.run("font.loadSystem", &json!({}));
        // O que o motor le mas nao grava igual, como o .doc antigo, sai como .docx.
        let nome = match fim(nome).as_str() {
            "docx" | "docm" | "dotx" | "odt" | "rtf" => nome.into(),
            f => format!(
                "{}.docx",
                nome.strip_suffix(&format!(".{f}")).unwrap_or(&nome[..nome.len() - f.len()])
            ),
        };
        s.dirty = false;
        Texto { s, nome, arrasto: None }
    }
    pub fn abrir(nome: &str, b: &[u8]) -> R<Self> {
        let curto = nome.rsplit(['/', '\\']).next().unwrap_or(nome);
        let d = io::open_bytes(curto, b).map_err(|e| {
            if io::needs_password(&e) || io::wrong_password(&e) {
                "Esse documento tem senha. Tire a senha no Word para abrir aqui".into()
            } else {
                format!("Não consegui abrir esse documento: {e}")
            }
        })?;
        Ok(Self::com(d, nome))
    }
    pub fn novo(nome: &str) -> R<Self> {
        let mut t = Self::com(Document::default(), nome);
        t.s.run("file.new", &json!({ "template": "blank" })).map_err(erro)?;
        // Folha A4, como aqui. O modelo do motor nasce em carta.
        let _ = t.s.run("layout.size", &json!({ "name": "A4" }));
        t.s.author = "Concat".into();
        t.s.reset_history();
        t.s.dirty = false;
        Ok(t)
    }
    pub fn muda_nome(&mut self, nome: &str) {
        self.nome = nome.into();
    }
    pub fn nome(&self) -> &str {
        &self.nome
    }
    pub fn faz(&mut self, comando: &str, params: Value) -> R<Value> {
        // Abrir, salvar e trocar de documento passam pelo Concat, que sabe onde o arquivo mora.
        if comando.starts_with("file.") && !["file.properties", "file.info", "file.protect"].contains(&comando) {
            return Err("Esse comando não vale aqui".into());
        }
        self.s.run(comando, &params).map_err(erro)
    }
    pub fn pergunta(&mut self, qual: &str, params: Value) -> R<Value> {
        if self.s.registry.get(qual).is_none_or(|c| c.mutates) {
            return Err(format!("{qual} não é uma pergunta"));
        }
        let (sel, sujo) = (self.s.sel.clone(), self.s.dirty);
        let r = self.faz(qual, params);
        self.s.sel = sel;
        self.s.dirty = sujo;
        r
    }
    /// Varios comandos com um desfazer so. Se um falha, tudo volta.
    pub fn passos(&mut self, v: Vec<(String, Value)>) -> R<Vec<Value>> {
        let marca = self.s.undo_mark();
        let sel = self.s.sel.clone();
        let mut r = vec![];
        for (c, p) in v {
            match self.faz(&c, p) {
                Ok(x) => r.push(x),
                Err(e) => {
                    self.s.revert_since(marca);
                    self.s.sel = sel;
                    self.s.clamp_selection();
                    return Err(e);
                }
            }
        }
        self.s.merge_undo_since(marca);
        Ok(r)
    }
    fn onde(&mut self, p: &Ponteiro) -> Option<Pos> {
        let l = self.s.layout();
        let story = l.story_at(p.pagina, p.x, p.y).unwrap_or(self.s.story());
        // Fora do cabecalho, a mao so alcanca o corpo; dentro dele, so ele.
        let story = if self.s.in_header_footer() {
            self.s.story()
        } else if self.no_cabecalho(&l, p) {
            StoryRef::Body
        } else {
            story
        };
        l.hit(p.pagina, p.x, p.y, story).map(|x| self.s.doc.clamp(&x))
    }
    fn no_cabecalho(&self, l: &DocLayout, p: &Ponteiro) -> bool {
        l.header_footer_at(p.pagina, p.y).is_some()
    }
    pub fn ponteiro(&mut self, p: Ponteiro) -> R<()> {
        let l = self.s.layout();
        self.s.set_page_hint(p.pagina);
        if matches!(p.faz, Gesto::Desce | Gesto::Menu | Gesto::Duplo) {
            // Um objeto se escolhe inteiro, como uma letra so.
            if let Some(o) = l
                .object_at(p.pagina, p.x, p.y, 3.0)
                .filter(|o| o.text_box.is_none() || p.faz != Gesto::Duplo)
            {
                let a = o.pos();
                let b = Pos {
                    off: a.off + '\u{FFFC}'.len_utf8(),
                    ..a.clone()
                };
                self.s.set_selection(Selection { anchor: a, focus: b });
                self.arrasto = None;
                return Ok(());
            }
        }
        let Some(em) = self.onde(&p) else { return Ok(()) };
        match p.faz {
            Gesto::Desce => {
                let mut sel = Selection::caret(em.clone());
                if p.shift {
                    sel.anchor = self.s.sel.anchor.clone();
                }
                self.arrasto = Some((sel.anchor.clone(), sel.anchor.clone(), ""));
                self.s.set_selection(sel);
            }
            Gesto::Menu => {
                let (a, b) = self.s.sel.ordered();
                if self.s.sel.is_collapsed() || em < a || em > b {
                    self.s.set_selection(Selection::caret(em));
                }
            }
            Gesto::Duplo | Gesto::Triplo => {
                // Dois cliques no alto ou no pe da folha entram no cabecalho; no corpo, saem dele.
                if let (Gesto::Duplo, Some((_, topo))) = (p.faz, l.header_footer_zone(p.pagina, p.y)) {
                    let c = if topo { "insert.editHeader" } else { "insert.editFooter" };
                    return self.s.run(c, &json!({ "page": p.pagina })).map(drop).map_err(erro);
                }
                if p.faz == Gesto::Duplo && self.s.in_header_footer() {
                    return self.s.run("insert.closeHeader", &json!({})).map(drop).map_err(erro);
                }
                self.s.set_selection(Selection::caret(em));
                let un = if p.faz == Gesto::Duplo { "word" } else { "paragraph" };
                self.s.run(&format!("select.{un}"), &json!({})).map_err(erro)?;
                let (a, b) = self.s.sel.ordered();
                self.arrasto = Some((a, b, un));
            }
            Gesto::Arrasta => match self.arrasto.clone() {
                Some((a, _, "")) => self.s.set_selection(Selection { anchor: a, focus: em }),
                Some((a, b, un)) => {
                    let j = |p: &Pos| serde_json::to_value(p).unwrap_or_default();
                    self.s
                        .run(
                            "select.dragUnit",
                            &json!({ "unit": un, "start": j(&a), "end": j(&b), "pos": j(&em) }),
                        )
                        .map_err(erro)?;
                }
                None => {}
            },
            Gesto::Sobe => self.arrasto = None,
        }
        Ok(())
    }
    /// Devolve se a tecla fez alguma coisa.
    pub fn tecla(&mut self, t: &Tecla) -> R<bool> {
        let nome = match t.tecla.as_str() {
            "ArrowLeft" => "Left",
            "ArrowRight" => "Right",
            "ArrowUp" => "Up",
            "ArrowDown" => "Down",
            " " => "Space",
            k => k,
        };
        let nome = if nome.chars().count() == 1 {
            nome.to_uppercase()
        } else {
            nome.into()
        };
        let junta = |shift: bool| {
            format!(
                "{}{}{}{nome}",
                if t.ctrl { "Mod+" } else { "" },
                if shift { "Shift+" } else { "" },
                if t.alt { "Alt+" } else { "" }
            )
        };
        let r = self.s.registry.clone();
        let acha = |k: &str| {
            r.all()
                .iter()
                .find(|c| c.shortcut.split(" / ").any(|x| x == k))
                .map(|c| (c.id, c.mutates))
        };
        let (id, params) = match (acha(&junta(t.shift)), t.shift) {
            (Some((id, _)), _) => (id, json!({})),
            // Com Shift, o mesmo caminho do cursor escolhe o texto.
            (None, true) => match acha(&junta(false)) {
                Some((id, _)) if id.starts_with("caret.") => (id, json!({ "extend": true })),
                _ => return Ok(false),
            },
            _ => return Ok(false),
        };
        if id.starts_with("file.")
            || id.starts_with("view.")
            || ["edit.find", "edit.findReplace", "format.fontDialog", "insert.link"].contains(&id)
        {
            return Ok(false);
        }
        self.s.run(id, &params).map_err(erro)?;
        Ok(true)
    }
    pub fn escreve(&mut self, texto: &str) -> R<()> {
        self.s.run("text.insert", &json!({ "text": texto })).map(drop).map_err(erro)
    }
    pub fn sujo(&self) -> bool {
        self.s.dirty
    }
    pub fn salvou(&mut self) {
        self.s.dirty = false;
    }
    pub fn bytes(&self) -> R<Vec<u8>> {
        self.em(&self.nome)
    }
    /// O documento em outro formato, pelo fim do nome: pdf, docx, odt, rtf, html, md, txt.
    pub fn em(&self, nome: &str) -> R<Vec<u8>> {
        let curto = nome.rsplit(['/', '\\']).next().unwrap_or(nome);
        io::save_bytes(curto, &self.s.doc).map_err(|e| format!("Não consegui salvar: {e}"))
    }
    pub fn comandos(busca: &str) -> Vec<Value> {
        let b = busca.to_lowercase();
        let s = Session::new(Document::default());
        (s.registry.all().iter())
            .filter(|c| !c.id.starts_with("file.") && !c.id.starts_with("view."))
            .filter(|c| c.id.to_lowercase().contains(&b) || c.label.to_lowercase().contains(&b) || c.location.to_lowercase().contains(&b))
            .map(|c| json!({ "comando": c.id, "faz": c.label, "recebe": c.params }))
            .collect()
    }
    pub fn retrato(&mut self) -> Retrato {
        Retrato {
            layout: self.s.layout(),
            doc: Arc::new(self.s.doc.clone()),
        }
    }
}

/// O documento parado num instante, para desenhar sem segurar quem escreve.
#[derive(Clone)]
pub struct Retrato {
    doc: Arc<Document>,
    layout: Arc<DocLayout>,
}
impl Retrato {
    pub fn pinta(&self, pagina: usize, escala: f32) -> Option<Quadro> {
        let p = self.layout.pages.get(pagina)?;
        let o = RenderOptions {
            hinting: true,
            baseline_snap: true,
            ..Default::default()
        };
        let r = wordcraft_render::render_page(&self.doc, p, escala.clamp(0.05, 6.0), &o);
        Some((r.width, r.height, r.to_straight()))
    }
}
