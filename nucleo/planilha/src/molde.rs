//! O molde do `TEXTO(A1;"dd/mm/aaaa")`. O Excel em portugues grava esse texto do jeito da pessoa, e o motor so entende o
//! ingles. Aqui ele troca de lingua ao abrir e volta ao salvar, para a conta dar certo nos dois.
use crate::nomes::{Peca, pecas};
use std::io::{Cursor, Read, Write};

/// Troca as marcas de data e os separadores de numero. Fazer duas vezes volta ao comeco.
fn vira(t: &str, de: char, para: char) -> String {
    let v: Vec<char> = t.chars().collect();
    // Trecho entre aspas (`""` dentro da formula) e letra depois de barra sao texto, nao marca.
    let (mut r, mut i, mut solto) = (String::new(), 0, true);
    while i < v.len() {
        let c = v[i];
        if c == '"' {
            solto = !solto;
        }
        if !solto {
            r.push(c);
        } else if c == '\\' {
            r.push(c);
            i += 1;
            r.extend(v.get(i));
        } else if c.eq_ignore_ascii_case(&de) {
            let n = v[i..].iter().take_while(|x| x.eq_ignore_ascii_case(&de)).count();
            r.extend(std::iter::repeat_n(if n > 1 { para } else { c }, n));
            i += n;
            continue;
        } else {
            r.push(match c {
                '.' => ',',
                ',' => '.',
                c => c,
            });
        }
        i += 1;
    }
    r
}
/// `Some(true)` se o molde so pode ser portugues, `Some(false)` se so pode ser ingles.
fn lingua(t: &str) -> Option<bool> {
    let b = t.to_lowercase();
    if b.contains("aa") && !b.contains('y') {
        return Some(true);
    }
    if b.contains("yy") {
        return Some(false);
    }
    let (ponto, virgula) = (b.find('.'), b.find(','));
    match (ponto, virgula) {
        (Some(p), Some(v)) => Some(p < v),
        (Some(_), None) => Some(b.contains(".##")),
        (None, Some(_)) => Some(!b.contains(",##")),
        _ => None,
    }
}
/// Passa pelos moldes de uma formula (sem o `=`), que podem estar com qualquer dos dois separadores.
fn cada(corpo: &str, mut f: impl FnMut(&str) -> Option<String>) -> String {
    let v = pecas(corpo, false);
    let mut r = String::with_capacity(corpo.len());
    let mut dentro: Vec<bool> = vec![];
    let mut nome = "";
    for (i, p) in v.iter().enumerate() {
        match p {
            Peca::Nome(n) => nome = n,
            Peca::Outro('(') => {
                dentro.push(matches!(nome.to_uppercase().as_str(), "TEXT" | "TEXTO"));
                nome = "";
            }
            Peca::Outro(')') => {
                dentro.pop();
            }
            Peca::Outro(' ') => {}
            _ => nome = "",
        }
        match p {
            Peca::Crua(t) if t.starts_with('"') && t.len() > 2 && t.ends_with('"') && dentro.last() == Some(&true) => {
                let fecha = v[i + 1..].iter().find(|p| !matches!(p, Peca::Outro(' '))) == Some(&Peca::Outro(')'));
                let meio = &t[1..t.len() - 1];
                match if fecha { f(meio) } else { None } {
                    Some(x) => {
                        r.push('"');
                        r.push_str(&x);
                        r.push('"');
                    }
                    None => r.push_str(t),
                }
            }
            Peca::Crua(t) | Peca::Nome(t) | Peca::Numero(t) => r.push_str(t),
            Peca::Outro(c) => r.push(*c),
        }
    }
    r
}
pub fn para_motor(corpo: &str) -> String {
    cada(corpo, |t| (lingua(t) == Some(true)).then(|| vira(t, 'a', 'y')))
}
pub fn para_pessoa(corpo: &str) -> String {
    cada(corpo, |t| (lingua(t) == Some(false)).then(|| vira(t, 'y', 'a')))
}

/// Aplica `f` em cada formula das folhas de um xlsx. Arquivo sem `TEXT(` volta igual, sem copia.
fn nas_formulas(xlsx: &[u8], mut f: impl FnMut(&str) -> String) -> Option<Vec<u8>> {
    let mut z = zip::ZipArchive::new(Cursor::new(xlsx)).ok()?;
    let mut novas = vec![];
    for i in 0..z.len() {
        let mut a = z.by_index(i).ok()?;
        if !a.name().is_ok_and(|n| n.starts_with("xl/worksheets/") && n.ends_with(".xml")) {
            continue;
        }
        let mut t = String::new();
        a.read_to_string(&mut t).ok()?;
        if !t.contains("TEXT(") {
            continue;
        }
        let (mut r, mut resto) = (String::with_capacity(t.len()), t.as_str());
        while let Some(de) = resto.find("<f") {
            let Some(abre) = resto[de..].find('>').map(|x| de + x + 1) else {
                break;
            };
            r.push_str(&resto[..abre]);
            let formula = matches!(resto.as_bytes()[de + 2], b'>' | b' ') && !resto[..abre].ends_with("/>");
            resto = &resto[abre..];
            if let (true, Some(ate)) = (formula, resto.find("</f>")) {
                let corpo = &resto[..ate];
                if corpo.contains("TEXT(") {
                    let limpo = corpo
                        .replace("&quot;", "\"")
                        .replace("&lt;", "<")
                        .replace("&gt;", ">")
                        .replace("&amp;", "&");
                    r.push_str(&f(&limpo).replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;"));
                } else {
                    r.push_str(corpo);
                }
                resto = &resto[ate..];
            }
        }
        r.push_str(resto);
        if r != t {
            novas.push((i, r));
        }
    }
    if novas.is_empty() {
        return None;
    }
    let mut w = zip::ZipWriter::new(Cursor::new(Vec::with_capacity(xlsx.len())));
    for i in 0..z.len() {
        if let Some((_, t)) = novas.iter().find(|n| n.0 == i) {
            let nome = z.by_index_raw(i).ok()?.name().ok()?.to_string();
            w.start_file(nome, zip::write::SimpleFileOptions::default()).ok()?;
            w.write_all(t.as_bytes()).ok()?;
        } else {
            w.raw_copy_file(z.by_index_raw(i).ok()?).ok()?;
        }
    }
    Some(w.finish().ok()?.into_inner())
}
/// O arquivo como o motor entende, e se os moldes dele sao em portugues.
pub fn ao_abrir(xlsx: &[u8]) -> (Option<Vec<u8>>, bool) {
    let (mut pt, mut en) = (false, false);
    let novo = nas_formulas(xlsx, |t| {
        cada(t, |m| {
            match lingua(m) {
                Some(true) => pt = true,
                Some(false) => en = true,
                None => {}
            }
            None
        });
        para_motor(t)
    });
    (novo, pt || !en)
}
pub fn ao_salvar(xlsx: Vec<u8>) -> Vec<u8> {
    nas_formulas(&xlsx, para_pessoa).unwrap_or(xlsx)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn vai_e_volta() {
        for (pt, en) in [
            ("TEXT(A1,\"dd/mm/aaaa\")", "TEXT(A1,\"dd/mm/yyyy\")"),
            ("TEXT(A1,\"#.##0,00\")&\"a.b\"", "TEXT(A1,\"#,##0.00\")&\"a.b\""),
            ("\"dd/aaaa\"&TEXT(SUM(A1,2),\"mmm/aa\")", "\"dd/aaaa\"&TEXT(SUM(A1,2),\"mmm/yy\")"),
            ("TEXT(\"01/aa\",\"0\")", "TEXT(\"01/aa\",\"0\")"),
            ("TEXT(A1,\"0,0%\")", "TEXT(A1,\"0.0%\")"),
        ] {
            assert_eq!(para_motor(pt), en);
            assert_eq!(para_pessoa(en), pt);
            assert_eq!(para_motor(en), en);
        }
    }
}
