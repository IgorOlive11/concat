//! O tempo estimado de uma tarefa, em minutos. Ao Fazer, a ampulheta do Foco usa a estimativa do
//! cartão no lugar do Foco das Opções.
//!
//! ```text
//! ~30min  ~30m  ~30   → 30 minutos
//! ~1h     ~2h         → 60, 120
//! ~1h30   ~1h30min    → 90
//! ```

use serde::{Deserialize, Deserializer};

/// O menor e o maior tempo que um cartão aceita: um minuto e um dia de trabalho.
pub const MIN: u32 = 1;
pub const MAX: u32 = 8 * 60;

/// Deixa uma estimativa dentro do que o cartão aceita. Zero ou negativo vira "sem estimativa".
pub fn limitar(m: i64) -> Option<u32> {
    (m >= i64::from(MIN)).then(|| u32::try_from(m.min(i64::from(MAX))).unwrap_or(MAX))
}

/// Lê `30`, `30min`, `30m`, `1h`, `1h30`, `1h30min`. Sem unidade, são minutos.
pub fn ler(s: &str) -> Option<u32> {
    let s = s.trim().to_lowercase();
    let s = s.trim_end_matches(['.', ',', ';', ')']);
    let numero = |x: &str| {
        (!x.is_empty() && x.len() <= 3 && x.bytes().all(|b| b.is_ascii_digit()))
            .then(|| x.parse::<i64>().ok())
            .flatten()
    };
    let minutos = if let Some((h, resto)) = s.split_once('h') {
        let m = resto.trim_end_matches("min").trim_end_matches('m');
        numero(h)? * 60
            + if m.is_empty() {
                0
            } else {
                numero(m).filter(|m| *m < 60)?
            }
    } else {
        numero(s.trim_end_matches("min").trim_end_matches('m'))?
    };
    limitar(minutos)
}

/// Escreve como a pessoa leria: `30 min`, `1h`, `1h30`.
pub fn escrever(m: u32) -> String {
    match (m / 60, m % 60) {
        (0, m) => format!("{m} min"),
        (h, 0) => format!("{h}h"),
        (h, m) => format!("{h}h{m:02}"),
    }
}

/// Para a proposta do modelo: aceita número ou texto (`"1h30"`); o que não se lê cai, sem derrubar o item.
pub fn tolerante<'de, D: Deserializer<'de>>(d: D) -> Result<Option<u32>, D::Error> {
    let v = Option::<serde_json::Value>::deserialize(d)?;
    Ok(match v {
        Some(serde_json::Value::Number(n)) => n
            .as_i64()
            .or_else(|| n.as_f64().map(|f| f.round() as i64))
            .and_then(limitar),
        Some(serde_json::Value::String(s)) => ler(&s),
        _ => None,
    })
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn formas_aceitas() {
        assert_eq!(ler("30"), Some(30));
        assert_eq!(ler("30min"), Some(30));
        assert_eq!(ler("45m"), Some(45));
        assert_eq!(ler("1h"), Some(60));
        assert_eq!(ler("1h30"), Some(90));
        assert_eq!(ler("2H15min"), Some(135));
        assert_eq!(ler("20h"), Some(MAX));
    }

    #[test]
    fn formas_recusadas() {
        for s in ["", "0", "h", "1h75", "meia", "-5", "1.5h", "abc", "1h3x"] {
            assert_eq!(ler(s), None, "{s}");
        }
    }

    #[test]
    fn escrita() {
        assert_eq!(escrever(25), "25 min");
        assert_eq!(escrever(60), "1h");
        assert_eq!(escrever(95), "1h35");
    }
}
