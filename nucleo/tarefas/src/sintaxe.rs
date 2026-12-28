//! A sintaxe rápida: a mesma notação do caderno, para digitar no widget,
//! na invocação (o atalho de anotar) e na CLI.
//!
//! ```text
//! ! cancelar a QNAX @qui #infra      → urgente, prazo na quinta, etiqueta infra
//! dentista @sex 14h30                → prazo na sexta, às 14h30
//! ligar pro banco @16h               → prazo hoje, às 16h
//! relatório ~1h30                    → tempo estimado: 90 minutos (o Foco usa ao Fazer)
//! → migrar o painel                  → vai direto para Fazendo
//! [x] relatório                      → vai para Feito
//! ```

use crate::{Hora, TipoColuna, cortar, estimativa, etiqueta_limpa};
use chrono::{Datelike, Duration, NaiveDate, Weekday};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
pub struct Rapido {
    pub titulo: String,
    pub etiquetas: Vec<String>,
    pub prazo: Option<NaiveDate>,
    pub hora: Option<Hora>,
    /// Tempo estimado, em minutos (`~30min`, `~1h30`).
    #[serde(default)]
    pub estimativa: Option<u32>,
    pub coluna: Option<TipoColuna>,
}

fn dia_da_semana(s: &str) -> Option<Weekday> {
    let s = s.trim_end_matches(['.', ',']);
    Some(match s {
        "seg" | "segunda" => Weekday::Mon,
        "ter" | "terca" | "terça" => Weekday::Tue,
        "qua" | "quarta" => Weekday::Wed,
        "qui" | "quinta" => Weekday::Thu,
        "sex" | "sexta" => Weekday::Fri,
        "sab" | "sáb" | "sabado" | "sábado" => Weekday::Sat,
        "dom" | "domingo" => Weekday::Sun,
        _ => return None,
    })
}

/// Lê um prazo como `hoje`, `amanhã`, `sex`, `12/12`, `12/12/2026` ou `2026-12-12`.
/// Dia da semana é o próximo a partir de hoje (hoje conta). Data sem ano que já passou vai para o ano seguinte.
pub fn ler_prazo(s: &str, hoje: NaiveDate) -> Option<NaiveDate> {
    let s = s.trim().to_lowercase();
    match s.as_str() {
        "hoje" => return Some(hoje),
        "amanha" | "amanhã" => return Some(hoje + Duration::days(1)),
        _ => {}
    }
    if let Some(d) = dia_da_semana(&s) {
        let delta = (7 + d.num_days_from_monday() as i64 - hoje.weekday().num_days_from_monday() as i64) % 7;
        return Some(hoje + Duration::days(delta));
    }
    if let Ok(d) = NaiveDate::parse_from_str(&s, "%Y-%m-%d") {
        return Some(d);
    }
    let partes: Vec<&str> = s.split('/').collect();
    match partes.as_slice() {
        [d, m] => {
            let (d, m): (u32, u32) = (d.parse().ok()?, m.parse().ok()?);
            let este = NaiveDate::from_ymd_opt(hoje.year(), m, d)?;
            if este < hoje {
                NaiveDate::from_ymd_opt(hoje.year() + 1, m, d)
            } else {
                Some(este)
            }
        }
        [d, m, a] => {
            let (d, m, mut a): (u32, u32, i32) = (d.parse().ok()?, m.parse().ok()?, a.parse().ok()?);
            if a < 100 {
                a += 2000;
            }
            NaiveDate::from_ymd_opt(a, m, d)
        }
        _ => None,
    }
}

/// Interpreta uma linha digitada.
pub fn ler(linha: &str, hoje: NaiveDate) -> Rapido {
    let mut r = Rapido::default();
    let mut s = linha.trim();

    // Marcas do início da linha, em qualquer ordem.
    loop {
        if let Some(rest) = s.strip_prefix('!') {
            r.etiquetas.push("urgente".into());
            s = rest.trim_start();
        } else if let Some(rest) = s.strip_prefix('→').or_else(|| s.strip_prefix("->")) {
            r.coluna = Some(TipoColuna::Fazendo);
            s = rest.trim_start();
        } else if let Some(rest) = s.strip_prefix("[x]").or_else(|| s.strip_prefix("[X]")) {
            r.coluna = Some(TipoColuna::Feito);
            s = rest.trim_start();
        } else if let Some(rest) = s.strip_prefix("[ ]").or_else(|| s.strip_prefix("[]")) {
            r.coluna = Some(TipoColuna::AFazer);
            s = rest.trim_start();
        } else {
            break;
        }
    }

    let mut palavras = Vec::new();
    let mut tokens = s.split_whitespace().peekable();
    while let Some(p) = tokens.next() {
        if let Some(t) = p.strip_prefix('#').filter(|t| !t.is_empty())
            && let Some(e) = etiqueta_limpa(t)
        {
            if !r.etiquetas.contains(&e) {
                r.etiquetas.push(e);
            }
            continue;
        }
        // `~30min`, `~1h30`: o tempo estimado. `~` que não é tempo fica no título.
        if let Some(m) = p.strip_prefix('~').and_then(estimativa::ler) {
            r.estimativa = Some(m);
            continue;
        }
        if let Some(t) = p.strip_prefix('@') {
            if let Some(d) = ler_prazo(t, hoje) {
                r.prazo = Some(d);
                // `@sex 14h`: a hora logo depois do dia é do prazo.
                if let Some(h) = tokens.peek().and_then(|x| Hora::ler(x)) {
                    r.hora = Some(h);
                    tokens.next();
                }
                continue;
            }
            // `@14h` sozinho: hoje, a essa hora (se `@dia` vier depois, ele manda no dia).
            if let Some(h) = Hora::ler(t) {
                r.hora = Some(h);
                r.prazo.get_or_insert(hoje);
                continue;
            }
        }
        palavras.push(p);
    }
    r.titulo = cortar(&palavras.join(" "), 200);
    r
}

#[cfg(test)]
mod testes {
    use super::*;

    fn d(a: i32, m: u32, dia: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(a, m, dia).unwrap()
    }

    // 09/12/2026 é uma quarta-feira.
    const HOJE: (i32, u32, u32) = (2026, 12, 9);

    fn hoje() -> NaiveDate {
        d(HOJE.0, HOJE.1, HOJE.2)
    }

    #[test]
    fn prazos() {
        assert_eq!(ler_prazo("hoje", hoje()), Some(hoje()));
        assert_eq!(ler_prazo("amanhã", hoje()), Some(d(2026, 12, 10)));
        assert_eq!(ler_prazo("qua", hoje()), Some(hoje()));
        assert_eq!(ler_prazo("sex", hoje()), Some(d(2026, 12, 11)));
        assert_eq!(ler_prazo("seg", hoje()), Some(d(2026, 12, 14)));
        assert_eq!(ler_prazo("12/12", hoje()), Some(d(2026, 12, 12)));
        assert_eq!(ler_prazo("02/01", hoje()), Some(d(2027, 1, 2)));
        assert_eq!(ler_prazo("1/3/27", hoje()), Some(d(2027, 3, 1)));
        assert_eq!(ler_prazo("2026-12-31", hoje()), Some(d(2026, 12, 31)));
        assert_eq!(ler_prazo("31/02", hoje()), None);
        assert_eq!(ler_prazo("depois", hoje()), None);
    }

    #[test]
    fn linha_completa() {
        let r = ler("! → Cancelar a QNAX @qui #Infra #infra", hoje());
        assert_eq!(r.titulo, "Cancelar a QNAX");
        assert_eq!(r.etiquetas, vec!["urgente", "infra"]);
        assert_eq!(r.prazo, Some(d(2026, 12, 10)));
        assert_eq!(r.coluna, Some(TipoColuna::Fazendo));
    }

    #[test]
    fn prazo_com_hora() {
        let r = ler("dentista @sex 14h30 #saude", hoje());
        assert_eq!(r.titulo, "dentista");
        assert_eq!(r.prazo, Some(d(2026, 12, 11)));
        assert_eq!(r.hora, Hora::nova(14, 30));
        assert_eq!(r.etiquetas, vec!["saude"]);

        let r = ler("ligar pro banco @16h", hoje());
        assert_eq!(r.titulo, "ligar pro banco");
        assert_eq!((r.prazo, r.hora), (Some(hoje()), Hora::nova(16, 0)));

        let r = ler("reunião @9:15 @amanhã", hoje());
        assert_eq!((r.prazo, r.hora), (Some(d(2026, 12, 10)), Hora::nova(9, 15)));
    }

    #[test]
    fn tempo_estimado() {
        let r = ler("relatório ~1h30 @sex", hoje());
        assert_eq!((r.titulo.as_str(), r.estimativa), ("relatório", Some(90)));
        let r = ler("revisar ~45min", hoje());
        assert_eq!((r.titulo.as_str(), r.estimativa), ("revisar", Some(45)));
        let r = ler("~ e ~aproximado ficam", hoje());
        assert_eq!((r.titulo.as_str(), r.estimativa), ("~ e ~aproximado ficam", None));
    }

    #[test]
    fn hora_solta_fica_no_titulo() {
        let r = ler("reunião às 14h @sex", hoje());
        assert_eq!(r.titulo, "reunião às 14h");
        assert_eq!((r.prazo, r.hora), (Some(d(2026, 12, 11)), None));

        let r = ler("pagar @sex boleto", hoje());
        assert_eq!(r.titulo, "pagar boleto");
        assert_eq!(r.hora, None);
    }

    #[test]
    fn arroba_que_nao_e_prazo_fica_no_titulo() {
        let r = ler("[x] responder @bruno sobre o #", hoje());
        assert_eq!(r.titulo, "responder @bruno sobre o #");
        assert_eq!(r.coluna, Some(TipoColuna::Feito));
        assert!(r.etiquetas.is_empty());
    }
}
