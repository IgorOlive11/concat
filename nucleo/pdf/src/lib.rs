//! PDF aberto. O motor desenha, comenta, preenche formulario, troca texto, mexe nas paginas e protege. A tela fala por
//! ferramentas com nome; aqui o documento e sempre um, e a pasta do trabalho some junto com ele.
#[cfg(test)]
mod tests;

use base64::{Engine as _, engine::general_purpose::STANDARD as B64};
use pdfcraft_automation::{Automation, Content};
use pdfcraft_engine::DocId;
use serde_json::{Value, json};
use std::{
    path::{Path, PathBuf},
    sync::{
        Arc, Mutex, MutexGuard,
        atomic::{AtomicU64, Ordering},
    },
};

pub type R<T> = Result<T, String>;
/// Largura, altura e os pontos em RGBA.
pub type Quadro = (u32, u32, Vec<u8>);

/// As que respondem sem mudar nada.
const PERGUNTAS: &[&str] = &[
    "doc_info",
    "text_extract",
    "text_find",
    "text_lines",
    "text_paragraphs",
    "text_edit_layout",
    "comment_list",
    "form_fields",
    "content_list",
    "object_list",
    "bookmark_list",
    "link_list",
    "page_images",
    "image_hit",
    "sign_list",
    "doc_hidden_info",
    "doc_audit_space",
    "accessibility_check",
    "text_word_count",
    "page_render",
];
/// As que mudam o documento aberto, ou gravam uma copia onde a pessoa mandou.
const MUDANCAS: &[&str] = &[
    "text_edit",
    "text_replace",
    "page_rotate",
    "page_delete",
    "page_move",
    "page_reverse",
    "page_insert_blank",
    "page_insert_file",
    "page_extract",
    "page_duplicate",
    "page_replace",
    "page_set_box",
    "page_scale",
    "page_number",
    "page_add_text",
    "page_add_image",
    "content_update",
    "content_delete",
    "object_move",
    "image_edit",
    "comment_add",
    "comment_edit",
    "comment_delete",
    "comment_reply",
    "comment_set_status",
    "form_fill",
    "form_reset",
    "form_add_field",
    "form_delete_field",
    "form_detect_fields",
    "fill_sign_add",
    "redact_mark",
    "redact_apply",
    "redact_clear",
    "doc_watermark",
    "doc_header_footer",
    "doc_background",
    "doc_remove_marks",
    "doc_protect",
    "doc_unprotect",
    "doc_flatten",
    "doc_set_info",
    "doc_remove_hidden",
    "bookmark_add",
    "bookmark_rename",
    "bookmark_delete",
    "link_add",
    "link_delete",
    "links_from_urls",
    "edit_undo",
    "edit_redo",
];

pub struct Pdf {
    a: Arc<Mutex<Automation>>,
    doc: u64,
    nome: String,
    pasta: PathBuf,
    /// Quantas mudancas ja houve, para a tela saber quando desenhar de novo.
    versao: u64,
    salva: u64,
}
impl Drop for Pdf {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.pasta);
    }
}
fn pasta_nova() -> R<PathBuf> {
    static N: AtomicU64 = AtomicU64::new(0);
    let p = std::env::temp_dir().join(format!("concat-pdf-{}-{}", std::process::id(), N.fetch_add(1, Ordering::Relaxed)));
    std::fs::create_dir_all(&p).map_err(|e| format!("Não consegui preparar o arquivo: {e}"))?;
    Ok(p)
}
fn chama(a: &mut Automation, nome: &str, p: &Value) -> R<Value> {
    let v = a.call(nome, p).map_err(|e| e.to_string())?;
    Ok((v.into_iter().find_map(|c| match c {
        Content::Json(j) => Some(j),
        Content::Png { .. } => None,
    }))
    .unwrap_or(Value::Null))
}

impl Pdf {
    pub fn abrir(nome: &str, b: &[u8], senha: Option<&str>) -> R<Self> {
        let pasta = pasta_nova()?;
        let arquivo = pasta.join("documento.pdf");
        std::fs::write(&arquivo, b).map_err(|e| format!("Não consegui preparar o arquivo: {e}"))?;
        let mut a = Automation::new();
        let mut p = json!({ "path": arquivo.to_string_lossy() });
        if let Some(s) = senha {
            p["password"] = json!(s);
        }
        let r = chama(&mut a, "doc_open", &p).map_err(|e| {
            if e.to_lowercase().contains("password") {
                "SENHA".into()
            } else {
                format!("Não consegui abrir esse PDF: {e}")
            }
        })?;
        let doc = r["doc"].as_u64().or(r["id"].as_u64()).ok_or("Não consegui abrir esse PDF")?;
        Ok(Pdf {
            a: Arc::new(Mutex::new(a)),
            doc,
            nome: nome.into(),
            pasta,
            versao: 0,
            salva: 0,
        })
    }
    /// Uma folha A4 em branco.
    pub fn novo(nome: &str) -> R<Self> {
        let b = pdfcraft_engine::Session::new()
            .create_blank(595.0, 842.0, 1)
            .map_err(|e| e.to_string())?;
        Self::abrir(nome, &b, None)
    }
    fn a(&self) -> MutexGuard<'_, Automation> {
        self.a.lock().unwrap_or_else(|e| e.into_inner())
    }
    pub fn nome(&self) -> &str {
        &self.nome
    }
    fn com_doc(&self, p: Value) -> Value {
        let mut p = if p.is_object() { p } else { json!({}) };
        p["doc"] = json!(self.doc);
        p
    }
    pub fn pergunta(&mut self, qual: &str, p: Value) -> R<Value> {
        if !PERGUNTAS.contains(&qual) {
            return Err(format!("{qual} não é uma pergunta"));
        }
        let p = self.com_doc(p);
        chama(&mut self.a(), qual, &p)
    }
    pub fn faz(&mut self, qual: &str, p: Value) -> R<Value> {
        if !MUDANCAS.contains(&qual) {
            return Err(format!("O editor não conhece {qual}"));
        }
        let mut p = self.com_doc(p);
        // Uma figura feita na tela, como a assinatura desenhada, chega em base64: o motor le de um arquivo.
        let figura = match p["data"].take().as_str() {
            Some(d) => {
                let b = B64.decode(d).map_err(|_| "A imagem chegou estragada")?;
                let c = self.pasta.join("figura.png");
                std::fs::write(&c, b).map_err(|e| format!("Não consegui preparar a imagem: {e}"))?;
                p["path"] = json!(c.to_string_lossy());
                Some(c)
            }
            None => None,
        };
        if let Some(o) = p.as_object_mut() {
            o.remove("data");
        }
        let r = chama(&mut self.a(), qual, &p);
        if let Some(c) = figura {
            let _ = std::fs::remove_file(c);
        }
        let r = r?;
        self.versao += 1;
        Ok(r)
    }
    /// Um passo so de desfazer para cada mudanca. Se uma falha, as anteriores deste pedido voltam.
    pub fn passos(&mut self, v: Vec<(String, Value)>) -> R<Vec<Value>> {
        let antes = self.fundo();
        let mut r = vec![];
        for (c, p) in v {
            match self.faz(&c, p) {
                Ok(x) => r.push(x),
                Err(e) => {
                    while self.fundo() > antes {
                        let p = self.com_doc(json!({}));
                        if chama(&mut self.a(), "edit_undo", &p).is_err() {
                            break;
                        }
                    }
                    return Err(e);
                }
            }
        }
        Ok(r)
    }
    fn fundo(&self) -> usize {
        self.a().session().get(DocId(self.doc)).map_or(0, |d| d.undo_depth())
    }
    pub fn sujo(&self) -> bool {
        self.versao != self.salva
    }
    pub fn salvou(&mut self) {
        self.salva = self.versao;
    }
    /// Grava o que foi acrescentado no fim do arquivo, como o Acrobat: uma assinatura que ja havia continua valendo.
    pub fn bytes(&mut self) -> R<Vec<u8>> {
        let destino = self.pasta.join("documento.pdf");
        let p = self.com_doc(json!({}));
        chama(&mut self.a(), "doc_save", &p).map_err(|e| format!("Não consegui salvar: {e}"))?;
        std::fs::read(destino).map_err(|e| format!("Não consegui salvar: {e}"))
    }
    /// Outro formato, pelo fim do nome: docx, pptx, html, rtf, md, txt; `menor` grava um PDF mais leve.
    pub fn exporta(&mut self, destino: &Path, p: &Value) -> R<Value> {
        let onde = destino.to_string_lossy().to_string();
        let fim = destino.extension().map(|f| f.to_string_lossy().to_lowercase()).unwrap_or_default();
        let (qual, x) = match fim.as_str() {
            "pdf" if p["menor"] == true => ("doc_reduce", json!({ "path": onde, "quality": "screen" })),
            "pdf" if p["paginas"].is_array() => ("page_extract", json!({ "pages": p["paginas"], "out": onde, "open": false })),
            "pdf" => {
                let b = self.bytes()?;
                std::fs::write(destino, b).map_err(|e| format!("Não consegui gravar: {e}"))?;
                return Ok(Value::Null);
            }
            "txt" => {
                let t = self.pergunta("text_extract", json!({}))?;
                let t = t["pages"].as_array().map_or_else(
                    || t["text"].as_str().unwrap_or_default().to_string(),
                    |v| v.iter().filter_map(|p| p["text"].as_str()).collect::<Vec<_>>().join("\n\n"),
                );
                std::fs::write(destino, t).map_err(|e| format!("Não consegui gravar: {e}"))?;
                return Ok(Value::Null);
            }
            "png" | "jpg" | "jpeg" => {
                let pasta = destino.parent().ok_or("Escolha onde salvar")?;
                let formato = if fim == "png" { "png" } else { "jpeg" };
                (
                    "doc_export_images",
                    json!({ "folder": pasta.to_string_lossy(), "format": formato, "dpi": 200, "pages": p["paginas"] }),
                )
            }
            _ => ("doc_export_office", json!({ "path": onde })),
        };
        let mut x = self.com_doc(x);
        if x["pages"].is_null()
            && let Some(o) = x.as_object_mut()
        {
            o.remove("pages");
        }
        chama(&mut self.a(), qual, &x).map_err(|e| format!("Não consegui exportar: {e}"))
    }
    pub fn estado(&mut self) -> R<Value> {
        let mut info = self.pergunta("doc_info", json!({}))?;
        let campos = self.pergunta("form_fields", json!({})).unwrap_or_default();
        let comentarios = self.pergunta("comment_list", json!({})).unwrap_or_default();
        let postos = self.pergunta("content_list", json!({})).unwrap_or_default();
        let a = self.a();
        let d = a.session().get(DocId(self.doc)).ok_or("Esse PDF fechou")?;
        Ok(json!({
            "versao": self.versao,
            "sujo": self.sujo(),
            "desfaz": d.can_undo().is_some(),
            "refaz": d.can_redo().is_some(),
            "paginas": info["pages"].take(),
            "titulo": info["title"],
            "senha": info["document"]["encrypted"],
            "indice": info["outline"].take(),
            "campos": campos.get("fields").cloned().unwrap_or(campos),
            "comentarios": comentarios.get("comments").cloned().unwrap_or(comentarios),
            "postos": postos.get("items").or(postos.get("content")).cloned().unwrap_or(postos),
            "tarjas": d.redaction_marks(),
            "edita": d.editable() && d.allows_modification(),
            "assinado": d.is_signed(),
        }))
    }
    pub fn comandos(busca: &str) -> Vec<Value> {
        let b = busca.to_lowercase();
        (pdfcraft_automation::tools().iter())
            .filter(|t| PERGUNTAS.contains(&t.name) || MUDANCAS.contains(&t.name))
            .filter(|t| t.name.contains(&b) || t.title.to_lowercase().contains(&b) || t.description.to_lowercase().contains(&b))
            .map(|t| json!({ "comando": t.name, "faz": t.description, "recebe": t.input_schema }))
            .collect()
    }
    pub fn retrato(&self) -> Retrato {
        Retrato {
            a: self.a.clone(),
            doc: self.doc,
        }
    }
}
#[derive(Clone)]
pub struct Retrato {
    a: Arc<Mutex<Automation>>,
    doc: u64,
}
impl Retrato {
    pub fn pinta(&self, pagina: usize, escala: f32) -> R<Quadro> {
        let mut a = self.a.lock().unwrap_or_else(|e| e.into_inner());
        let (w, h, px) = a
            .render_pixels(self.doc, pagina + 1, escala.clamp(0.05, 6.0))
            .map_err(|e| e.to_string())?;
        Ok((w, h, px.to_vec()))
    }
}
/// Junta arquivos num PDF novo: PDF, imagem e texto, na ordem.
pub fn junta(arquivos: &[String], destino: &Path) -> R<()> {
    let p = json!({ "paths": arquivos, "out": destino.to_string_lossy(), "open": false });
    chama(&mut Automation::new(), "doc_combine", &p)
        .map(drop)
        .map_err(|e| format!("Não consegui juntar: {e}"))
}
