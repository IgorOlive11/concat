//! A hora de um prazo: só hora e minuto, no fuso da pessoa (o mesmo de "hoje").
//!
//! No JSON e no banco é `"HH:MM"`. Na leitura aceita também `14h`, `14h30`,
//! `9:05` e `14:30:00`, que é como as pessoas e os modelos escrevem.

use chrono::{NaiveTime, Timelike};
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use std::fmt;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Hora(NaiveTime);

impl Hora {
    pub fn nova(h: u32, m: u32) -> Option<Self> {
        NaiveTime::from_hms_opt(h, m, 0).map(Self)
    }

    /// Lê `14:30`, `14h30`, `14h`, `9h`, `09:05` ou `14:30:00`. Segundos são descartados.
    pub fn ler(s: &str) -> Option<Self> {
        let s = s.trim().to_lowercase();
        let (h, m) = if let Some((h, m)) = s.split_once('h') {
            (h, if m.is_empty() { "00" } else { m })
        } else {
            let mut p = s.splitn(3, ':');
            let (h, m) = (p.next()?, p.next()?);
            if let Some(seg) = p.next()
                && (seg.len() != 2 || !seg.bytes().all(|b| b.is_ascii_digit()) || seg.parse::<u32>().ok()? > 59)
            {
                return None;
            }
            (h, m)
        };
        let curto = |x: &str, max: usize| !x.is_empty() && x.len() <= max && x.bytes().all(|b| b.is_ascii_digit());
        if !curto(h, 2) || !curto(m, 2) || m.len() != 2 {
            return None;
        }
        Self::nova(h.parse().ok()?, m.parse().ok()?)
    }

    pub fn hora(self) -> u32 {
        self.0.hour()
    }

    pub fn minuto(self) -> u32 {
        self.0.minute()
    }
}

impl fmt::Display for Hora {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{:02}:{:02}", self.hora(), self.minuto())
    }
}

impl Serialize for Hora {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.collect_str(self)
    }
}

impl<'de> Deserialize<'de> for Hora {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        let s = String::deserialize(d)?;
        Hora::ler(&s).ok_or_else(|| serde::de::Error::custom(format!("hora inválida: {s:?}")))
    }
}

/// Para campos que vêm do modelo: hora que não se lê vira `None`, em vez de derrubar a proposta.
pub fn tolerante<'de, D: Deserializer<'de>>(d: D) -> Result<Option<Hora>, D::Error> {
    let v = Option::<serde_json::Value>::deserialize(d)?;
    Ok(v.as_ref().and_then(serde_json::Value::as_str).and_then(Hora::ler))
}

#[cfg(test)]
mod testes {
    use super::*;

    fn h(a: u32, b: u32) -> Option<Hora> {
        Hora::nova(a, b)
    }

    #[test]
    fn formas_aceitas() {
        assert_eq!(Hora::ler("14:30"), h(14, 30));
        assert_eq!(Hora::ler("9:05"), h(9, 5));
        assert_eq!(Hora::ler("09:05"), h(9, 5));
        assert_eq!(Hora::ler("14:30:00"), h(14, 30));
        assert_eq!(Hora::ler("14h"), h(14, 0));
        assert_eq!(Hora::ler("9h"), h(9, 0));
        assert_eq!(Hora::ler("14h30"), h(14, 30));
        assert_eq!(Hora::ler("14H30"), h(14, 30));
        assert_eq!(Hora::ler("0h"), h(0, 0));
        assert_eq!(Hora::ler("23:59"), h(23, 59));
    }

    // A mesma lista está em services/agente/src/proposta.test.ts: os dois lados aceitam o mesmo.
    #[test]
    fn formas_recusadas() {
        for s in [
            "", "h", "24:00", "12:60", "14:3", "14h3", "1430", "amanhã", "-1:00", "14:30:99", "sex", "14:30:0", "123:00", "14h30m", "14h0",
        ] {
            assert_eq!(Hora::ler(s), None, "{s:?}");
        }
    }

    #[test]
    fn json_em_hh_mm() {
        assert_eq!(serde_json::to_string(&h(9, 5).unwrap()).unwrap(), "\"09:05\"");
        assert_eq!(serde_json::from_str::<Hora>("\"14h\"").unwrap(), h(14, 0).unwrap());
        assert!(serde_json::from_str::<Hora>("\"meio-dia\"").is_err());
    }
}
