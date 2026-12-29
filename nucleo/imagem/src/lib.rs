//! Imagem em camadas. Quem pinta, recorta, escreve, ajusta e grava em PSD e o motor; aqui fica o que o Concat precisa em
//! volta dele: um desfazer por gesto, previa enquanto a mao arrasta, texto escrito em cima da folha e o desenho da tela.
mod antigo;
mod estado;
mod letras;
#[cfg(test)]
mod tests;

use base64::{Engine as _, engine::general_purpose::STANDARD as B64};
use photocraft_automation::files;
use photocraft_compose::{PrefixCache, render_cached, render_layer_in, render_reduced_by, render_reduced_rect};
use photocraft_doc::{Document, LayerId};
use photocraft_engine::{Session, command_specs, file_cmds};
use photocraft_geom::Rect;
use photocraft_io::{ExportOptions, ImportOptions};
use serde_json::{Value, json};
use std::{collections::HashMap, path::Path, sync::Arc};

pub type R<T> = Result<T, String>;
/// Largura, altura e os pontos em RGBA.
pub type Quadro = (u32, u32, Vec<u8>);
/// Os formatos que guardam as camadas. Mexer em qualquer outro cria um PSD ao lado: a foto original nunca muda sozinha.
const GUARDAM: [&str; 3] = ["psd", "psb", "pcraft"];

pub struct Foto {
    s: Session,
    nome: String,
    /// Varios comandos que a pessoa ve como um: do estado em que terminou para o estado em que comecou.
    grupos: HashMap<u64, u64>,
    /// Onde a historia estava quando o arrasto comecou.
    previa: Option<u64>,
    escreve: Option<letras::Escrita>,
    copiadas: Vec<u64>,
    versao: u64,
    salva: u64,
    base: Arc<PrefixCache>,
}

fn fim(nome: &str) -> String {
    let n = nome.to_lowercase();
    if n.ends_with(".imagem.json") {
        "imagem".into()
    } else {
        n.rsplit('.').next().unwrap_or_default().into()
    }
}
fn erro(e: impl std::fmt::Display) -> String {
    e.to_string()
}

impl Foto {
    pub fn abrir(nome: &str, b: &[u8], raiz: Option<&Path>) -> R<Self> {
        if fim(nome) == "imagem" {
            return antigo::converte(nome, b, raiz);
        }
        let curto = nome.rsplit(['/', '\\']).next().unwrap_or(nome);
        let a = files::open_bytes_with_options(curto, b, &ImportOptions::default())
            .map_err(|e| format!("Não consegui abrir essa imagem: {e}"))?;
        let mut s = Session::new();
        s.add_document(a.document, None);
        let guarda = GUARDAM.contains(&fim(nome).as_str());
        let base = &nome[..nome.rfind('.').unwrap_or(nome.len())];
        Ok(Self::com(s, if guarda { nome.into() } else { format!("{base}.psd") }))
    }
    /// Uma folha branca. O tamanho comum e o de um post em pe.
    pub fn novo(nome: &str, w: u32, h: u32) -> R<Self> {
        let mut s = Session::new();
        s.execute(
            "file.new",
            json!({ "width": w, "height": h, "background": "white", "resolution": 72 }),
        )
        .map_err(erro)?;
        let base = &nome[..nome.rfind('.').unwrap_or(nome.len())];
        Ok(Self::com(
            s,
            if GUARDAM.contains(&fim(nome).as_str()) {
                nome.into()
            } else {
                format!("{base}.psd")
            },
        ))
    }
    fn com(mut s: Session, nome: String) -> Self {
        // Uma foto posta na folha fica inteira na memoria: aumentar de novo nao perde nitidez.
        s.edit_prefs(|p| {
            p.general.resize_image_during_place = true;
            p.general.always_create_smart_objects_when_placing = true;
        });
        Foto {
            s,
            nome,
            grupos: HashMap::new(),
            previa: None,
            escreve: None,
            copiadas: vec![],
            versao: 0,
            salva: 0,
            base: Arc::new(PrefixCache::with_budget(128 << 20)),
        }
    }
    pub fn nome(&self) -> &str {
        &self.nome
    }
    pub fn muda_nome(&mut self, nome: &str) {
        self.nome = nome.into();
    }
    fn doc(&self) -> R<&Document> {
        self.s.active().map(|d| &*d.doc).ok_or_else(|| "Essa imagem fechou".into())
    }
    /// Onde a historia esta agora.
    fn marca(&self) -> u64 {
        self.s
            .active()
            .and_then(|d| d.history.row_ids().nth(d.history.past_len()))
            .unwrap_or(0)
    }
    fn volta_ate(&mut self, m: u64) {
        while self.marca() != m && self.s.rollback() {}
    }
    fn agrupa(&mut self, de: u64) {
        let ate = self.marca();
        if ate != de {
            self.grupos.insert(ate, de);
        }
    }

    pub fn pergunta(&mut self, qual: &str, p: Value) -> R<Value> {
        match qual {
            "fontes" => {
                let f = self.s.execute("type.fonts", json!({})).map_err(erro)?;
                return Ok(f.get("families").cloned().unwrap_or(f));
            }
            _ if command_specs().iter().any(|c| c.id == qual && c.journal) => return Err(format!("{qual} muda a imagem")),
            _ if qual.starts_with("file.") => return Err("Abrir e salvar passam pelo Concat".into()),
            _ => {}
        }
        self.s.execute(qual, p).map_err(erro)
    }
    fn um(&mut self, comando: &str, p: Value) -> R<Value> {
        match comando {
            "edit.undo" => {
                self.larga_previa();
                let (agora, mut n) = (self.marca(), 0);
                let alvo = self.grupos.get(&agora).copied();
                while self.s.undo() {
                    n += 1;
                    if alvo.is_none_or(|a| a == self.marca()) {
                        break;
                    }
                }
                self.confere_escrita();
                return Ok(json!(n > 0));
            }
            "edit.redo" => {
                let de = self.marca();
                let alvo = self.grupos.iter().find(|(_, v)| **v == de).map(|(k, _)| *k);
                while self.s.redo() {
                    if alvo.is_none_or(|a| a == self.marca()) {
                        break;
                    }
                }
                self.confere_escrita();
                return Ok(Value::Null);
            }
            "insert.picture" => return self.poe_foto(&p),
            "edit.copy" | "edit.cut" | "edit.paste" => {
                if let Some(r) = self.area_de_transferencia(comando, &p) {
                    return r;
                }
            }
            c if c.starts_with("file.") || c.starts_with("actions.") || c.starts_with("plugin.") => {
                return Err("Abrir e salvar passam pelo Concat".into());
            }
            _ => {}
        }
        self.s.execute(comando, p).map_err(erro)
    }
    fn poe_foto(&mut self, p: &Value) -> R<Value> {
        let nome = p["name"].as_str().or(p["path"].as_str()).unwrap_or("foto.png");
        let nome = nome.rsplit(['/', '\\']).next().unwrap_or(nome).to_string();
        let b = match (p["path"].as_str(), p["data"].as_str()) {
            (Some(c), _) => std::fs::read(c).map_err(|e| format!("Não consegui ler {nome}: {e}"))?,
            (_, Some(d)) => B64.decode(d).map_err(|_| "A imagem chegou estragada")?,
            _ => return Err("Falta a imagem".into()),
        };
        let mut o = json!({ "frame": false });
        for k in ["center", "fit", "scale", "artboard"] {
            if !p[k].is_null() {
                o[k] = p[k].clone();
            }
        }
        file_cmds::place_bytes(&mut self.s, &nome, b, None, &o).map_err(erro)
    }
    /// Sem area escolhida, copiar e colar levam a camada inteira, com texto e efeitos.
    fn area_de_transferencia(&mut self, comando: &str, p: &Value) -> Option<R<Value>> {
        if self.escreve.is_some() {
            return Some(self.texto_copiado(comando, p));
        }
        let d = self.s.active()?;
        let escolhidas: Vec<u64> = d.selected_layers().iter().map(|l| l.0).collect();
        match comando {
            "edit.paste" if !self.copiadas.is_empty() => {
                let v = std::mem::take(&mut self.copiadas);
                let r = self.s.execute("layer.duplicate", json!({ "layers": v })).map_err(erro);
                self.copiadas = v;
                Some(r)
            }
            "edit.paste" => None,
            _ if d.doc.selection.is_some() => {
                self.copiadas.clear();
                None
            }
            "edit.copy" => {
                self.copiadas = escolhidas;
                Some(Ok(json!({})))
            }
            _ => {
                self.copiadas.clear();
                Some(self.s.execute("layer.delete", json!({ "layers": escolhidas })).map_err(erro))
            }
        }
    }
    /// Tudo o que vem junto e um desfazer so. Se um falha, volta para como estava.
    pub fn passos(&mut self, v: Vec<(String, Value)>) -> R<Vec<Value>> {
        self.firma();
        self.varios(v)
    }
    fn varios(&mut self, v: Vec<(String, Value)>) -> R<Vec<Value>> {
        let de = self.marca();
        let so = v.len() == 1;
        let mut r = vec![];
        for (c, p) in v {
            match self.um(&c, p) {
                Ok(x) => r.push(x),
                Err(e) => {
                    if !so {
                        self.volta_ate(de);
                    }
                    return Err(e);
                }
            }
        }
        if !so {
            self.agrupa(de);
        }
        self.versao += 1;
        Ok(r)
    }
    /// O gesto ainda corre: cada pedido novo troca o anterior, e o desfazer so guarda o ultimo.
    pub fn previa(&mut self, v: Vec<(String, Value)>) -> R<Value> {
        let de = *self.previa.get_or_insert(0);
        let de = if de == 0 { self.marca() } else { de };
        self.previa = Some(de);
        self.volta_ate(de);
        let r = self.varios(v);
        self.versao += 1;
        r.map(Value::from)
    }
    pub fn firma(&mut self) {
        if let Some(de) = self.previa.take() {
            self.agrupa(de);
        }
    }
    pub fn larga_previa(&mut self) {
        if let Some(de) = self.previa.take() {
            self.volta_ate(de);
            self.versao += 1;
        }
    }
    pub fn sujo(&self) -> bool {
        self.previa.is_none() && self.revisao() != self.salva
    }
    fn revisao(&self) -> u64 {
        self.marca()
    }
    pub fn salvou(&mut self) {
        self.salva = self.revisao();
    }
    pub fn bytes(&self) -> R<Vec<u8>> {
        self.em(&self.nome, None)
    }
    /// A imagem em outro formato, pelo fim do nome. `qualidade` vai de 1 a 100.
    pub fn em(&self, nome: &str, qualidade: Option<u8>) -> R<Vec<u8>> {
        let curto = nome.rsplit(['/', '\\']).next().unwrap_or(nome);
        let mut o = ExportOptions::default();
        if let Some(q) = qualidade {
            o.encode.jpeg_quality = q.clamp(1, 100);
            o.encode.webp_quality = q.clamp(1, 100);
            o.encode.webp_lossless = false;
        }
        files::save_bytes(self.doc()?, curto, None, &o)
            .map(|x| x.0)
            .map_err(|e| format!("Não consegui salvar: {e}"))
    }
    pub fn comandos(busca: &str) -> Vec<Value> {
        let b = busca.to_lowercase();
        let fora = [
            "file.", "actions.", "plugin.", "view.", "window.", "help.", "test.", "history.", "jobs.",
        ];
        let extra = json!({ "comando": "insert.picture", "faz": "Place a picture as a new layer", "recebe": "{\"path\":str,\"fit\":bool=true,\"center\":[x,y]?,\"scale\":%?}" });
        (command_specs().iter())
            .filter(|c| !fora.iter().any(|f| c.id.starts_with(f)))
            .filter(|c| c.id.to_lowercase().contains(&b) || c.label.to_lowercase().contains(&b))
            .map(|c| json!({ "comando": c.id, "faz": c.label, "recebe": c.params }))
            .chain(
                ["insert.picture", "place", "image", "photo"]
                    .iter()
                    .any(|x| x.contains(&b))
                    .then_some(extra),
            )
            .collect()
    }
    pub fn retrato(&self) -> R<Retrato> {
        Ok(Retrato {
            doc: self.doc()?.clone(),
            base: self.base.clone(),
        })
    }
}

/// A imagem parada num instante.
pub struct Retrato {
    doc: Document,
    base: Arc<PrefixCache>,
}
impl Retrato {
    /// O pedaco pedido, em pontos da imagem. `por` junta tantos pontos num so, para ver de longe sem serrilhar.
    pub fn pinta(&self, [x, y, w, h]: [i32; 4], por: u32) -> Option<Quadro> {
        let r = Rect::from_xywh(x, y, w.max(1) as u32, h.max(1) as u32).intersect(&self.doc.bounds());
        if r.is_empty() {
            return None;
        }
        let b = if por <= 1 {
            render_cached(&self.doc, r, &self.base)
        } else {
            render_reduced_by(&self.doc, r, por)
        };
        let i = b.to_rgba8();
        Some((i.width, i.height, i.pixels.to_vec()))
    }
    /// Uma camada sozinha, ou a imagem inteira, no tamanho de uma miniatura.
    pub fn mini(&self, camada: Option<u64>, lado: u32) -> Option<Quadro> {
        let b = self.doc.bounds();
        let k = f64::from(lado) / f64::from(b.width().max(b.height()).max(1));
        let (w, h) = (
            (f64::from(b.width()) * k).round().max(1.0) as u32,
            (f64::from(b.height()) * k).round().max(1.0) as u32,
        );
        let i = match camada {
            None => render_reduced_rect(&self.doc, b, w, h).to_rgba8(),
            Some(id) => {
                let l = self.doc.layer(LayerId(id))?;
                let c = render_layer_in(&self.doc, l, b);
                let mut px = Vec::with_capacity((w * h * 4) as usize);
                for y in 0..h {
                    for x in 0..w {
                        let p = c.get(b.x0 + (f64::from(x) / k) as i32, b.y0 + (f64::from(y) / k) as i32);
                        px.extend(p.map(|v| (v.clamp(0.0, 1.0) * 255.0 + 0.5) as u8));
                    }
                }
                return Some((w, h, px));
            }
        };
        Some((i.width, i.height, i.pixels.to_vec()))
    }
}
