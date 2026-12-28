//! Tarefas do quadro: a frase escrita como se fala vira titulo, prazo, hora e tempo. Puro: sem rede e sem banco.
pub mod estimativa;
pub mod frase;
pub mod hora;
pub mod ordem;
pub mod sintaxe;
pub use hora::Hora;
use serde::{Deserialize, Serialize};

/// O papel de uma coluna. O nome pode mudar; o tipo diz ao agente o que é "feito".
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TipoColuna {
    AFazer,
    Fazendo,
    Feito,
    Outra,
}

impl TipoColuna {
    pub fn como_texto(self) -> &'static str {
        match self {
            Self::AFazer => "a_fazer",
            Self::Fazendo => "fazendo",
            Self::Feito => "feito",
            Self::Outra => "outra",
        }
    }

    pub fn de_texto(s: &str) -> Option<Self> {
        Some(match s {
            "a_fazer" => Self::AFazer,
            "fazendo" => Self::Fazendo,
            "feito" => Self::Feito,
            "outra" => Self::Outra,
            _ => return None,
        })
    }
}

/// Limpa uma etiqueta: sem `#`, minúscula, sem espaços nas pontas, até 32 caracteres.
pub fn etiqueta_limpa(s: &str) -> Option<String> {
    let t: String = s.trim().trim_start_matches('#').trim().to_lowercase().chars().take(32).collect();
    (!t.is_empty()).then_some(t)
}

/// Corta um texto em `max` caracteres (não bytes), sem espaços nas pontas.
pub fn cortar(s: &str, max: usize) -> String {
    s.trim().chars().take(max).collect::<String>().trim_end().to_string()
}
