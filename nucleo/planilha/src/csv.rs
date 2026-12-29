//! CSV e TSV. O arquivo costuma ser do Brasil (`;` e virgula decimal), mas o motor le como nos Estados Unidos.
//! Por isso o Concat le os campos, e ao salvar devolve com as mesmas letras tudo o que ninguem mexeu.
use super::{R, digitado, g, nomes};
use g::core::{CellRef, Value};
use g::model::{Sheet, Workbook};
use serde_json::{Value as Json, json};
use std::collections::HashMap;

pub struct Cru {
    pub sep: char,
    campos: Vec<Vec<String>>,
    /// Como o motor escreveria cada campo logo depois de abrir.
    motor: Vec<Vec<String>>,
    /// O mesmo valor sempre foi escrito do mesmo jeito: vale mesmo se a linha mudou de lugar.
    /// Onde estava cada linha. Nenhum quando duas iguais foram escritas de jeitos diferentes.
    linhas: HashMap<Vec<String>, Option<usize>>,
    jeito: HashMap<String, Option<String>>,
    marca: bool,
    quebra: &'static str,
    fim: bool,
}
fn separa(t: &str, sep: char) -> Vec<Vec<String>> {
    let (mut v, mut l, mut campo, mut dentro) = (vec![], vec![], String::new(), false);
    let mut i = t.chars().peekable();
    while let Some(c) = i.next() {
        if dentro {
            if c == '"' {
                if i.peek() == Some(&'"') {
                    i.next();
                    campo.push('"');
                } else {
                    dentro = false;
                }
            } else {
                campo.push(c);
            }
        } else if c == '"' && campo.is_empty() {
            dentro = true;
        } else if c == sep {
            l.push(std::mem::take(&mut campo));
        } else if c == '\n' || (c == '\r' && i.peek() == Some(&'\n')) {
            if c == '\r' {
                i.next();
            }
            l.push(std::mem::take(&mut campo));
            v.push(std::mem::take(&mut l));
        } else {
            campo.push(c);
        }
    }
    if !campo.is_empty() || !l.is_empty() {
        l.push(campo);
        v.push(l);
    }
    v
}
/// O separador que mais divide as primeiras linhas, fora das aspas.
fn separador(t: &str) -> char {
    let conta = |s: char| {
        let v: Vec<usize> = separa(&t.lines().take(20).collect::<Vec<_>>().join("\n"), s)
            .iter()
            .map(Vec::len)
            .collect();
        let a = v.first().copied().unwrap_or(1);
        (a > 1).then(|| v.iter().filter(|n| **n == a).count() * a).unwrap_or(0)
    };
    let mut melhor = (',', conta(','));
    for s in [';', '\t', '|'] {
        let n = conta(s);
        if n > melhor.1 {
            melhor = (s, n);
        }
    }
    melhor.0
}
fn texto_de(b: &[u8]) -> (String, bool) {
    let (b, marca) = b.strip_prefix(b"\xef\xbb\xbf").map_or((b, false), |x| (x, true));
    // Exportado do Excel antigo: nao e UTF-8, e Latin 1.
    (
        String::from_utf8(b.to_vec()).unwrap_or_else(|_| b.iter().map(|c| *c as char).collect()),
        marca,
    )
}
/// Codigo com zero na frente, CPF e telefone sao texto, e nao numero.
fn e_codigo(t: &str) -> bool {
    let d = t.trim();
    d.chars().all(|c| c.is_ascii_digit()) && (d.len() > 15 || (d.len() > 1 && d.starts_with('0')))
}
impl Cru {
    pub fn abrir(s: &mut g::Session, nome: &str, bytes: &[u8], tab: bool) -> R<Cru> {
        let (t, _) = texto_de(bytes);
        let sep = if tab { '\t' } else { separador(&t) };
        let campos = separa(&t, sep);
        let e = |e: g::EngineError| e.to_string();
        s.execute_headless("file.new", json!({})).map_err(e)?;
        let folha: String = nome
            .rsplit(['/', '\\'])
            .next()
            .unwrap_or(nome)
            .trim_end_matches(".csv")
            .trim_end_matches(".tsv")
            .chars()
            .filter(|c| !":\\/?*[]'".contains(*c))
            .take(31)
            .collect();
        if !folha.trim().is_empty() {
            let _ = s.execute_headless("sheet.rename", json!({ "name": folha }));
        }
        let quadro: Vec<Vec<Json>> = {
            let wb = &s.doc().map_err(e)?.wb;
            campos
                .iter()
                .map(|l| {
                    l.iter()
                        .map(|t| match t.as_str() {
                            "" => Json::Null,
                            t if e_codigo(t) || t.starts_with('\'') => json!(format!("'{t}")),
                            // Com virgula separando, o ponto e que marca os centavos.
                            t if sep == ',' && !t.starts_with('=') => json!(t),
                            t => json!(digitado(wb, t)),
                        })
                        .collect()
                })
                .collect()
        };
        if !quadro.is_empty() {
            s.execute_headless("range.setValues", json!({ "range": "A1", "values": quadro }))
                .map_err(e)?;
            let n = campos.iter().map(Vec::len).max().unwrap_or(1) as u32;
            let _ = s.execute_headless("home.autofitColumnWidth", json!({ "cols": g::core::RangeRef::cols(0, n - 1).a1() }));
        }
        let d = s.doc_mut().map_err(e)?;
        // Abrir nao e mudar: o desfazer comeca vazio.
        d.undo.clear();
        d.redo.clear();
        d.saved = d.wb.clone();
        let wb = d.wb.clone();
        Ok(Cru::de(bytes, sep, &wb, &wb.sheets[0]))
    }
    pub fn de(bytes: &[u8], sep: char, wb: &Workbook, sh: &Sheet) -> Cru {
        let (t, marca) = texto_de(bytes);
        let campos = separa(&t, sep);
        let motor: Vec<Vec<String>> = campos
            .iter()
            .enumerate()
            .map(|(l, r)| (0..r.len()).map(|c| campo(wb, sh, CellRef::new(l as u32, c as u32), sep)).collect())
            .collect();
        let mut jeito: HashMap<String, Option<String>> = HashMap::new();
        for (a, b) in campos.iter().flatten().zip(motor.iter().flatten()) {
            jeito
                .entry(b.clone())
                .and_modify(|x| {
                    if x.as_ref() != Some(a) {
                        *x = None
                    }
                })
                .or_insert_with(|| Some(a.clone()));
        }
        let mut linhas: HashMap<Vec<String>, Option<usize>> = HashMap::new();
        for (i, l) in motor.iter().enumerate() {
            let c = chave(l.iter().cloned());
            if !c.is_empty() {
                linhas
                    .entry(c)
                    .and_modify(|x| *x = x.filter(|j| campos[*j] == campos[i]))
                    .or_insert(Some(i));
            }
        }
        Cru {
            linhas,
            sep,
            campos,
            motor,
            jeito,
            marca,
            quebra: if t.contains("\r\n") { "\r\n" } else { "\n" },
            fim: t.is_empty() || t.ends_with('\n'),
        }
    }
}
/// O campo como a pessoa escreveria: formula em portugues, numero com virgula quando ela nao separa colunas.
fn campo(wb: &Workbook, sh: &Sheet, at: CellRef, sep: char) -> String {
    if let Some(f) = sh.cell(at).and_then(|c| c.formula.as_ref()) {
        return nomes::para_pessoa(&format!("={}", f.text));
    }
    match sh.value(at) {
        Value::Text(t) => t.to_string(),
        Value::Bool(_) | Value::Error(_) => super::mostra(wb, sh, at),
        Value::Number(_) => {
            let t = g::display::value_text(wb, sh, at);
            let simples = t.parse::<f64>().is_ok();
            match (simples, sep) {
                (true, ',') => t,
                (true, _) => t.replace('.', ","),
                _ => g::display::cell_text(wb, sh, at),
            }
        }
        _ => String::new(),
    }
}
/// Uma linha para achar de novo, sem as vazias do fim.
fn chave(l: impl Iterator<Item = String>) -> Vec<String> {
    let mut v: Vec<String> = l.collect();
    v.truncate(v.iter().rposition(|t| !t.is_empty()).map_or(0, |i| i + 1));
    v
}
pub fn escreve(wb: &Workbook, sh: &Sheet, cru: Option<&Cru>, sep: char) -> Vec<u8> {
    let u = sh.used_range();
    let quebra = cru.map_or("\n", |c| c.quebra);
    let mut linhas = vec![];
    // Linha em branco no fim do arquivo continua la enquanto a folha nao encolheu.
    let total = u.map_or(0, |r| r.end.row as usize + 1);
    for l in 0..total {
        let cheio = u.map_or(0, |r| r.end.col as usize + 1);
        let tinha = cru.and_then(|c| c.campos.get(l)).map_or(cheio, Vec::len);
        let mut r: Vec<String> = (0..cheio.max(tinha))
            .map(|c| campo(wb, sh, CellRef::new(l as u32, c as u32), sep))
            .enumerate()
            .map(|(c, t)| {
                let Some(k) = cru else { return t };
                if k.motor.get(l).and_then(|x| x.get(c)) == Some(&t) {
                    return k.campos[l][c].clone();
                }
                k.jeito.get(&t).cloned().flatten().unwrap_or(t)
            })
            .collect();
        while r.len() > tinha && r.last().is_some_and(String::is_empty) {
            r.pop();
        }
        // Linha inteira que so mudou de lugar volta com as letras que tinha.
        if let Some(k) = cru
            && let Some(&Some(i)) = k
                .linhas
                .get(&chave((0..cheio).map(|c| campo(wb, sh, CellRef::new(l as u32, c as u32), sep))))
        {
            r = k.campos[i].clone();
        }
        let aspas = |t: &String| {
            if t.contains([sep, '"', '\n', '\r']) {
                format!("\"{}\"", t.replace('"', "\"\""))
            } else {
                t.clone()
            }
        };
        linhas.push(r.iter().map(aspas).collect::<Vec<_>>().join(&sep.to_string()));
    }
    let mut t = linhas.join(quebra);
    if cru.is_none_or(|c| c.fim) && !t.is_empty() {
        t.push_str(quebra);
    }
    let mut b = if cru.is_none_or(|c| c.marca) {
        b"\xef\xbb\xbf".to_vec()
    } else {
        vec![]
    };
    b.extend(t.into_bytes());
    b
}
