//! A pasta do projeto: arquivos, busca, Git, GitHub e testes. Funciona igual na maquina da pessoa e numa VPS por SSH.
pub mod arquivos;
pub mod copia;
pub mod git;
pub mod github;
pub mod lugar;
pub mod provas;

pub use lugar::{Lugar, Saida};
pub type R<T> = Result<T, String>;

/// Texto de erro que serve para a tela: a ultima linha que diz algo.
pub(crate) fn motivo(s: &str, padrao: &str) -> String {
    s.lines()
        .rev()
        .map(str::trim)
        .find(|l| !l.is_empty() && !l.starts_with("hint:"))
        .unwrap_or(padrao)
        .trim_start_matches("fatal: ")
        .trim_start_matches("error: ")
        .chars()
        .take(400)
        .collect()
}
