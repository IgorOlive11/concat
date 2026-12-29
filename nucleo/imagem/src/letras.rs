//! Escrever em cima da imagem: cursor, trecho escolhido e teclado numa camada de texto.
use crate::{Foto, R, erro};
use serde::Deserialize;
use serde_json::{Value, json};
use std::time::Instant;

pub struct Escrita {
    pub camada: u64,
    /// De onde o trecho comeca e onde o cursor esta, em letras.
    pub de: usize,
    pub ate: usize,
    /// Quem anda para cima e para baixo volta para a mesma coluna.
    coluna: Option<f64>,
    /// Letras seguidas viram um desfazer so.
    corrida: Option<(Instant, u64)>,
}
#[derive(Clone, Debug, Deserialize)]
pub struct Tecla {
    pub tecla: String,
    #[serde(default)]
    pub shift: bool,
    #[serde(default)]
    pub ctrl: bool,
}

impl Foto {
    fn info(&mut self, camada: u64) -> R<Value> {
        self.s.execute("type.info", json!({ "layer": camada })).map_err(erro)
    }
    fn tamanho(&mut self, camada: u64) -> usize {
        self.info(camada)
            .ok()
            .and_then(|i| i["text"].as_str().map(|t| t.chars().count()))
            .unwrap_or(0)
    }
    /// Comeca a escrever numa camada: no ponto clicado, ou com tudo escolhido.
    pub fn escrever(&mut self, camada: u64, em: Option<[f64; 2]>) -> R<()> {
        let n = self.tamanho(camada);
        let (de, ate) = match em {
            Some(p) => {
                let i = self.letra_em(camada, p)?;
                (i, i)
            }
            None => (0, n),
        };
        self.escreve = Some(Escrita {
            camada,
            de,
            ate,
            coluna: None,
            corrida: None,
        });
        self.versao += 1;
        Ok(())
    }
    fn letra_em(&mut self, camada: u64, [x, y]: [f64; 2]) -> R<usize> {
        let r = self
            .s
            .execute("type.hitTest", json!({ "layer": camada, "x": x, "y": y }))
            .map_err(erro)?;
        Ok(r["index"].as_u64().unwrap_or(0) as usize)
    }
    /// A mao dentro do texto: `desce`, `arrasta`, `duplo` (palavra) e `triplo` (linha).
    pub fn aponta(&mut self, faz: &str, p: [f64; 2], shift: bool) -> R<()> {
        let Some(c) = self.escreve.as_ref().map(|e| e.camada) else {
            return Ok(());
        };
        let i = self.letra_em(c, p)?;
        let (a, b) = match faz {
            "duplo" => (self.anda(c, i, "wordPrev", None)?, self.anda(c, i, "wordNext", None)?),
            "triplo" => (self.anda(c, i, "lineStart", None)?, self.anda(c, i, "lineEnd", None)?),
            _ => (i, i),
        };
        if let Some(e) = &mut self.escreve {
            if faz == "arrasta" || shift {
                e.ate = i;
            } else {
                (e.de, e.ate) = (a, b);
            }
            (e.coluna, e.corrida) = (None, None);
        }
        self.versao += 1;
        Ok(())
    }
    fn anda(&mut self, camada: u64, i: usize, para: &str, x: Option<f64>) -> R<usize> {
        let mut p = json!({ "layer": camada, "index": i, "move": para });
        if let Some(x) = x {
            p["x"] = json!(x);
        }
        let r = self.s.execute("type.navigate", p).map_err(erro)?;
        Ok(r["index"].as_u64().unwrap_or(0) as usize)
    }
    fn risco(&mut self, camada: u64, i: usize) -> Option<[[f64; 2]; 2]> {
        let r = self.s.execute("type.caret", json!({ "layer": camada, "index": i })).ok()?;
        serde_json::from_value(r["segment"].clone()).ok()
    }
    pub fn digita(&mut self, texto: &str) -> R<()> {
        let Some(e) = &self.escreve else { return Ok(()) };
        let (c, a, b) = (e.camada, e.de.min(e.ate), e.de.max(e.ate));
        if a == b && texto.is_empty() {
            return Ok(());
        }
        let antes = self.marca();
        let seguida = e
            .corrida
            .filter(|(t, _)| t.elapsed().as_millis() < 900 && !texto.contains([' ', '\n']))
            .map(|x| x.1);
        self.s
            .execute(
                "type.edit",
                json!({ "layer": c, "replace": { "start": a, "end": b, "text": texto } }),
            )
            .map_err(erro)?;
        let i = a + texto.chars().count();
        let comeca = seguida.unwrap_or(antes);
        self.agrupa(comeca);
        if let Some(e) = &mut self.escreve {
            (e.de, e.ate, e.coluna, e.corrida) = (i, i, None, Some((Instant::now(), comeca)));
        }
        self.versao += 1;
        Ok(())
    }
    /// Se a tecla servia para o texto.
    pub fn tecla(&mut self, t: &Tecla) -> R<bool> {
        let Some(e) = &self.escreve else { return Ok(false) };
        let (c, de, ate, coluna) = (e.camada, e.de, e.ate, e.coluna);
        let trecho = de != ate;
        let para = match (t.tecla.as_str(), t.ctrl) {
            ("Enter", true) | ("Escape", _) => {
                self.para_de_escrever();
                return Ok(true);
            }
            ("Enter", _) => return self.digita("\n").map(|()| true),
            ("Backspace" | "Delete", palavra) => {
                if !trecho {
                    let n = self.tamanho(c);
                    let i = match (t.tecla.as_str(), palavra) {
                        ("Backspace", false) => ate.saturating_sub(1),
                        ("Backspace", true) => self.anda(c, ate, "wordPrev", None)?,
                        (_, false) => (ate + 1).min(n),
                        _ => self.anda(c, ate, "wordNext", None)?,
                    };
                    if let Some(e) = &mut self.escreve {
                        e.de = i;
                    }
                }
                return self.digita("").map(|()| true);
            }
            ("a" | "A", true) => {
                let n = self.tamanho(c);
                if let Some(e) = &mut self.escreve {
                    (e.de, e.ate) = (0, n);
                }
                self.versao += 1;
                return Ok(true);
            }
            ("ArrowLeft", false) => "-",
            ("ArrowRight", false) => "+",
            ("ArrowLeft", true) => "wordPrev",
            ("ArrowRight", true) => "wordNext",
            ("ArrowUp", _) => "linePrev",
            ("ArrowDown", _) => "lineNext",
            ("Home", false) => "lineStart",
            ("End", false) => "lineEnd",
            ("Home", true) => "start",
            ("End", true) => "end",
            _ => return Ok(false),
        };
        let mut x = None;
        let i = match para {
            "-" if trecho && !t.shift => de.min(ate),
            "+" if trecho && !t.shift => de.max(ate),
            "-" => ate.saturating_sub(1),
            "+" => (ate + 1).min(self.tamanho(c)),
            _ => {
                if para == "linePrev" || para == "lineNext" {
                    x = coluna.or_else(|| self.risco(c, ate).map(|r| r[0][0]));
                }
                self.anda(c, ate, para, x)?
            }
        };
        if let Some(e) = &mut self.escreve {
            e.ate = i;
            if !t.shift {
                e.de = i;
            }
            (e.coluna, e.corrida) = (x, None);
        }
        self.versao += 1;
        Ok(true)
    }
    /// Sair do texto. Uma camada que ficou sem letra nenhuma some.
    pub fn para_de_escrever(&mut self) {
        let Some(e) = self.escreve.take() else { return };
        self.versao += 1;
        if self.tamanho(e.camada) == 0 && self.info(e.camada).is_ok() {
            let de = self.marca();
            if self.s.execute("layer.delete", json!({ "layer": e.camada })).is_ok() {
                let de = self.grupos.get(&de).copied().unwrap_or(de);
                self.agrupa(de);
            }
        }
    }
    /// Depois de desfazer, a camada pode nao existir mais, ou ter ficado mais curta.
    pub(crate) fn confere_escrita(&mut self) {
        let Some(c) = self.escreve.as_ref().map(|e| e.camada) else { return };
        if self.info(c).is_err() {
            self.escreve = None;
            return;
        }
        let n = self.tamanho(c);
        if let Some(e) = &mut self.escreve {
            (e.de, e.ate, e.corrida) = (e.de.min(n), e.ate.min(n), None);
        }
    }
    pub(crate) fn texto_copiado(&mut self, comando: &str, p: &Value) -> R<Value> {
        if comando == "edit.paste" {
            let t = p["text"].as_str().unwrap_or_default().replace("\r\n", "\n");
            return self.digita(&t).map(|()| Value::Null);
        }
        let Some((c, a, b)) = self.escreve.as_ref().map(|e| (e.camada, e.de.min(e.ate), e.de.max(e.ate))) else {
            return Ok(Value::Null);
        };
        let t = self.info(c)?["text"]
            .as_str()
            .unwrap_or_default()
            .chars()
            .skip(a)
            .take(b - a)
            .collect::<String>();
        if comando == "edit.cut" && a != b {
            self.digita("")?;
        }
        Ok(json!({ "text": t }))
    }
    /// Cursor e areas escolhidas, para a tela.
    pub(crate) fn marcas_do_texto(&mut self) -> Value {
        let Some((c, de, ate)) = self.escreve.as_ref().map(|e| (e.camada, e.de, e.ate)) else {
            return Value::Null;
        };
        let cursor = self.risco(c, ate);
        let (mut i, b) = (de.min(ate), de.max(ate));
        let mut areas = vec![];
        while i < b && areas.len() < 200 {
            let f = self.anda(c, i, "lineEnd", None).unwrap_or(b).min(b);
            if f > i
                && let (Some(x), Some(y)) = (self.risco(c, i), self.risco(c, f))
            {
                areas.push(json!([x[0], y[0], y[1], x[1]]));
            }
            i = f.max(i) + 1;
        }
        json!({ "camada": c, "de": de, "ate": ate, "cursor": cursor, "areas": areas })
    }
}
