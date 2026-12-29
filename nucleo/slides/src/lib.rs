//! Apresentacao aberta. O motor le e grava PowerPoint, desenha a pagina e entende o ponteiro e o teclado; aqui fica o
//! que a tela do Concat precisa saber dele, sempre em pontos da pagina.
mod antigo;
mod estado;
#[cfg(test)]
mod tests;

use base64::{Engine as _, engine::general_purpose::STANDARD as B64};
use deckcraft_anim::{ShowState, Timeline};
use deckcraft_engine::{
    Mods, PointerEvent, PointerKind, Session, ToolKind,
    model::{Presentation, ShapeId},
    render::{self, ParaState, RenderOpts, ShapeState},
};
use deckcraft_fonts::FontDb;
use serde::Deserialize;
use serde_json::{Value, json};
use std::{path::Path, sync::Arc};

pub type R<T> = Result<T, String>;
/// Largura, altura e os pontos em RGBA.
pub type Quadro = (u32, u32, Vec<u8>);

pub struct Deck {
    s: Session,
    /// O nome com que grava. O que veio do modelo antigo ou do .ppt vira .pptx.
    nome: String,
}
/// O que o ponteiro fez, em pontos da pagina.
#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Ponteiro {
    pub faz: Gesto,
    pub x: f64,
    pub y: f64,
    /// Folga para acertar uma alca, em pontos no zoom de agora.
    #[serde(default)]
    pub folga: f64,
    #[serde(default)]
    pub shift: bool,
    #[serde(default)]
    pub alt: bool,
    #[serde(default)]
    pub ctrl: bool,
}
#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Gesto {
    Desce,
    Arrasta,
    Sobe,
    Passa,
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

fn erro(e: deckcraft_engine::EngineError) -> String {
    use deckcraft_engine::EngineError::*;
    match e {
        UnknownCommand(c) => format!("O editor não conhece {c}"),
        Disabled(..) => "Escolha um objeto ou um texto antes".into(),
        NoDocument => "Nenhuma apresentação aberta".into(),
        Internal(..) => "O editor falhou nessa mudança. A apresentação ficou como estava".into(),
        BadParams { msg, .. } | Other(msg) => msg,
    }
}
/// Os convites dos espacos vazios, que o motor escreve em ingles.
fn convite(t: &str) -> String {
    match t {
        "Click to add title" => "Clique para pôr um título",
        "Click to add subtitle" => "Clique para pôr um subtítulo",
        "Click to add text" => "Clique para pôr um texto",
        "Click to add notes" => "Clique para pôr anotações",
        t if t.contains("picture") => "Clique para pôr uma imagem",
        t if t.contains("chart") => "Clique para pôr um gráfico",
        t if t.contains("table") => "Clique para pôr uma tabela",
        _ => return t.into(),
    }
    .into()
}

impl Deck {
    fn com(mut s: Session, nome: &str) -> Self {
        s.mac_keys = false;
        s.prefs.author = "Concat".into();
        s.prefs.units = deckcraft_engine::geom::Unit::Centimeters;
        FontDb::global().scan_in_background();
        let fim = nome.rfind('.').map_or("", |i| &nome[i..]).to_lowercase();
        let nome = match fim.as_str() {
            ".pptx" | ".potx" | ".ppsx" => nome.into(),
            ".json" => antigo::destino(nome),
            _ => format!("{}.pptx", &nome[..nome.len() - fim.len()]),
        };
        Deck { s, nome }
    }
    /// Abre uma apresentacao do PowerPoint, ou o modelo antigo do Concat. `raiz` e onde as fotos do antigo moram.
    pub fn abrir(nome: &str, b: &[u8], raiz: Option<&Path>) -> R<Self> {
        if nome.to_lowercase().ends_with(".slides.json") {
            return antigo::converte(nome, b, raiz);
        }
        let curto = nome.rsplit(['/', '\\']).next().unwrap_or(nome);
        let mut s = Session::new();
        s.execute("file.openBytes", &json!({ "name": curto, "data": B64.encode(b) }))
            .map_err(|e| format!("Não consegui abrir essa apresentação: {}", erro(e)))?;
        let mut d = Self::com(s, nome);
        d.salvou();
        Ok(d)
    }
    pub fn novo(nome: &str) -> R<Self> {
        Ok(Self::com(Session::with_new(), nome))
    }
    /// Sem nenhum slide: quem monta por passos comeca do primeiro, sem uma pagina vazia sobrando na frente.
    pub fn vazio(nome: &str) -> R<Self> {
        let mut d = Self::novo(nome)?;
        d.faz("slide.delete", json!({}))?;
        if let Ok(st) = d.s.doc_mut() {
            st.history.undo.clear();
            st.saved_doc = st.doc.clone();
        }
        Ok(d)
    }
    pub fn muda_nome(&mut self, nome: &str) {
        self.nome = nome.into();
    }
    pub fn nome(&self) -> &str {
        &self.nome
    }
    pub fn faz(&mut self, comando: &str, params: Value) -> R<Value> {
        // Salvar e abrir passam por aqui dentro, que sabe onde o arquivo mora.
        if comando.starts_with("file.") && !["file.properties", "file.info"].contains(&comando) {
            return Err("Esse comando não vale aqui".into());
        }
        let mut params = params;
        // Sem titulo, o motor poria "Chart Title" na folha.
        if comando == "insert.chart" && params["title"].is_null() {
            let serie = params["series"]
                .as_array()
                .filter(|s| s.len() == 1)
                .and_then(|s| s[0]["name"].as_str());
            params["title"] = json!(serie.unwrap_or("Título do gráfico"));
        }
        self.s.execute(comando, &params).map_err(erro)
    }
    /// So os comandos que respondem sem mudar nada.
    pub fn pergunta(&mut self, qual: &str, params: Value) -> R<Value> {
        if deckcraft_engine::find_command(qual).is_none_or(|c| c.journal || c.undoable) {
            return Err(format!("{qual} não é uma pergunta"));
        }
        self.faz(qual, params)
    }
    /// Varios comandos com um desfazer so.
    pub fn passos(&mut self, v: Vec<(String, Value)>) -> R<Vec<Value>> {
        let antes = self.s.doc().map_err(erro)?.clone();
        let mut r = vec![];
        for (c, p) in v {
            match self.faz(&c, p) {
                Ok(x) => r.push(x),
                Err(e) => {
                    if let Ok(st) = self.s.doc_mut() {
                        let n = st.revision;
                        *st = antes;
                        st.revision = n + 1;
                    }
                    return Err(e);
                }
            }
        }
        if let Ok(st) = self.s.doc_mut() {
            let n = antes.history.undo.len();
            st.history.undo.truncate(n + 1);
        }
        Ok(r)
    }
    pub fn ponteiro(&mut self, p: Ponteiro) -> R<Value> {
        self.s
            .pointer(PointerEvent {
                kind: match p.faz {
                    Gesto::Desce => PointerKind::Down,
                    Gesto::Arrasta => PointerKind::Drag,
                    Gesto::Sobe => PointerKind::Up,
                    Gesto::Passa => PointerKind::Move,
                    Gesto::Duplo => PointerKind::DoubleClick,
                    Gesto::Triplo => PointerKind::TripleClick,
                    Gesto::Menu => PointerKind::ContextClick,
                },
                x: p.x,
                y: p.y,
                mods: Mods {
                    shift: p.shift,
                    alt: p.alt,
                    cmd: p.ctrl,
                },
                tol: p.folga,
                pressure: None,
            })
            .map_err(erro)
    }
    /// Devolve se a tecla fez alguma coisa.
    pub fn tecla(&mut self, t: &Tecla) -> R<bool> {
        let r = self
            .s
            .key(
                &t.tecla,
                Mods {
                    shift: t.shift,
                    alt: t.alt,
                    cmd: t.ctrl,
                },
            )
            .map_err(erro)?;
        Ok(r["handled"] == true)
    }
    pub fn escreve(&mut self, texto: &str) -> R<()> {
        self.s.type_text(texto).map(drop).map_err(erro)
    }
    /// Texto ainda sendo montado: acento, ideograma ou ditado.
    pub fn compoe(&mut self, texto: &str, pronto: bool) -> R<()> {
        if pronto {
            self.s.commit_text(texto)
        } else {
            self.s.compose_text(texto, None)
        }
        .map(drop)
        .map_err(erro)
    }
    pub fn larga(&mut self) {
        self.s.cancel_drag();
    }
    /// Escolhe o que o proximo arrasto desenha. Vazio volta a escolher objetos.
    pub fn ferramenta(&mut self, qual: &str, cor: Option<&str>, largura: Option<f64>) {
        self.s.set_tool(match qual {
            "" => ToolKind::Select,
            "texto" => ToolKind::TextBox,
            "pen" | "highlighter" | "eraser" => ToolKind::Ink {
                mode: qual.into(),
                color: cor.and_then(estado::le_cor).unwrap_or_default(),
                width: largura.unwrap_or(3.0),
            },
            p => ToolKind::Shape { preset: p.into() },
        });
    }
    pub fn sujo(&self) -> bool {
        self.s.active().is_some_and(|d| d.is_dirty())
    }
    /// O arquivo do jeito que vai para o disco. Depois de gravar, avise com `salvou`.
    pub fn bytes(&mut self) -> R<Vec<u8>> {
        self.em(self.nome.rsplit('.').next().unwrap_or("pptx").to_lowercase().as_str())
    }
    pub fn em(&mut self, formato: &str) -> R<Vec<u8>> {
        let r =
            (self.s.execute("file.saveBytes", &json!({ "format": formato }))).map_err(|e| format!("Não consegui salvar: {}", erro(e)))?;
        B64.decode(r["data"].as_str().unwrap_or_default())
            .map_err(|_| "Não consegui salvar".into())
    }
    pub fn salvou(&mut self) {
        if let Ok(st) = self.s.doc_mut() {
            st.saved_doc = st.doc.clone();
        }
    }
    /// Leva uma copia para outro formato: pdf, png, jpeg, gif, pptx.
    pub fn exporta(&mut self, destino: &Path, params: Value) -> R<Value> {
        let mut p = if params.is_object() { params } else { json!({}) };
        p["path"] = json!(destino.to_string_lossy());
        self.s
            .execute("file.export", &p)
            .map_err(|e| format!("Não consegui exportar: {}", erro(e)))
    }
    /// Os comandos que tem a palavra, com o que cada um recebe.
    pub fn comandos(busca: &str) -> Vec<Value> {
        let b = busca.to_lowercase();
        (deckcraft_engine::command_specs().iter())
            .filter(|c| !c.id.starts_with("file.") && !c.id.starts_with("window.") && !c.id.starts_with("view."))
            .filter(|c| {
                c.id.to_lowercase().contains(&b)
                    || c.label.to_lowercase().contains(&b)
                    || c.menu.iter().any(|m| m.to_lowercase().contains(&b))
            })
            .map(|c| json!({ "comando": c.id, "faz": c.label, "recebe": c.params }))
            .collect()
    }
    /// O contorno de cada forma num quadrado de 24, e os icones, para as galerias da tela.
    pub fn galeria(formas: &[&str]) -> Value {
        let contorno = |n: &str| {
            let g = deckcraft_engine::geom::preset::build(n, 20.0, 16.0, &[])?;
            Some(g.paths.iter().map(|p| p.path.to_svg()).collect::<Vec<_>>().join(" "))
        };
        json!({
            "formas": formas.iter().filter_map(|n| Some((n.to_string(), json!(contorno(n)?)))).collect::<serde_json::Map<_, _>>(),
            "icones": deckcraft_engine::icons::icons().iter().map(|i| json!({ "nome": i.name, "d": i.d.replace(" | ", " ") })).collect::<Vec<_>>(),
        })
    }
    pub fn fontes() -> Vec<String> {
        FontDb::global().families()
    }
    /// Uma foto do que ha para desenhar, para nao segurar quem edita.
    pub fn retrato(&self) -> R<Retrato> {
        let st = self.s.doc().map_err(erro)?;
        Ok(Retrato {
            doc: st.doc.clone(),
            edita: st.selection.text.as_ref().filter(|t| !t.notes).map(|t| t.shape),
        })
    }
}

/// A apresentacao parada num instante. Desenha de qualquer linha de execucao.
#[derive(Clone)]
pub struct Retrato {
    doc: Arc<Presentation>,
    edita: Option<ShapeId>,
}
fn linhas() -> u16 {
    std::thread::available_parallelism().map_or(1, |n| n.get().min(8) as u16)
}
impl Retrato {
    pub fn quantos(&self) -> usize {
        self.doc.slides.len()
    }
    /// `edita`: com os convites dos espacos vazios, como na mesa de trabalho.
    pub fn pinta(&self, n: usize, escala: f64, edita: bool) -> Option<Quadro> {
        self.doc.slides.get(n)?;
        let o = RenderOpts {
            scale: escala.clamp(0.02, 8.0),
            edit: edita,
            prompt: Some(&convite),
            editing_text: if edita { self.edita } else { None },
            threads: linhas(),
            ..Default::default()
        };
        let i = render::render_slide(&self.doc, n, &o);
        Some((i.width, i.height, i.to_straight()))
    }
    fn tempo(&self, n: usize) -> Timeline {
        ShowState::timeline(&self.doc, n)
    }
    /// Quantos cliques o slide tem, quanto cada um dura e quais seguem sozinhos. Mais a entrada do slide.
    pub fn roteiro(&self, n: usize) -> Value {
        let t = self.tempo(n);
        let troca = self.doc.slides.get(n).and_then(|s| s.transition.as_ref());
        json!({
            "passos": (0..=t.steps()).map(|i| json!({ "dura": t.step_duration(i), "sozinho": t.step_is_auto(i) })).collect::<Vec<_>>(),
            "troca": troca.filter(|t| t.kind != "none").map(|t| f64::from(t.duration_ms) / 1000.0),
            "segue": troca.and_then(|t| t.advance_after_ms).map(|m| f64::from(m) / 1000.0),
        })
    }
    /// Um instante da apresentacao: o slide `n`, no clique `passo`, `t` segundos depois dele.
    pub fn mostra(&self, n: usize, passo: usize, t: f64, largura: u32) -> Option<Quadro> {
        self.doc.slides.get(n)?;
        let tl = self.tempo(n);
        let f = |id: ShapeId| ShapeState {
            paras: tl
                .paragraph_targets(id)
                .into_iter()
                .map(|p| (p, ParaState::from(tl.state(id, Some(p), passo, t))))
                .collect(),
            ..ShapeState::from(tl.state(id, None, passo, t))
        };
        let o = RenderOpts {
            scale: f64::from(largura.clamp(16, 7680)) / self.doc.slide_size.width.max(1.0),
            state: Some(&f),
            threads: linhas(),
            ..Default::default()
        };
        let i = render::render_slide(&self.doc, n, &o);
        Some((i.width, i.height, i.to_straight()))
    }
    /// A troca do slide anterior para o `n`, de 0 a 1.
    pub fn troca(&self, n: usize, t: f64, largura: u32) -> Option<Quadro> {
        self.doc.slides.get(n)?;
        let o = RenderOpts {
            scale: f64::from(largura.clamp(16, 7680)) / self.doc.slide_size.width.max(1.0),
            threads: linhas(),
            ..Default::default()
        };
        let i = render::render_transition(&self.doc, n, t, &o);
        Some((i.width, i.height, i.to_straight()))
    }
}
