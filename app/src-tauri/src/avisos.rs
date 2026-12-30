//! O aviso do sistema e para onde o clique nele leva.
use serde_json::Value;
use std::collections::HashMap;
use tauri::AppHandle;
use tauri_plugin_notification::NotificationExt;

/// O que o clique abre.
#[derive(Clone, Debug, PartialEq)]
pub enum Destino {
    Conversa(String),
    Tarefa(String),
}
impl Destino {
    /// O aviso leva o destino junto, com este nome.
    fn chave(&self) -> (&'static str, &str) {
        match self {
            Destino::Conversa(id) => ("conversa", id),
            Destino::Tarefa(id) => ("tarefa", id),
        }
    }
    fn ler(extra: &HashMap<String, Value>) -> Option<Self> {
        let id = |k: &str| extra.get(k).and_then(Value::as_str).map(String::from);
        id("conversa").map(Destino::Conversa).or_else(|| id("tarefa").map(Destino::Tarefa))
    }
}

pub fn mostra(app: &AppHandle, titulo: &str, texto: &str, destino: &Destino) {
    let (k, id) = destino.chave();
    let _ = app.notification().builder().title(titulo).body(texto).extra(k, id).show();
}
/// Clicar num aviso traz o Concat para a frente e abre o que ele avisou.
/// No Windows, o clique so chega enquanto o aviso esta na tela, nao depois que ele foi para a central.
pub fn ouvir(app: &AppHandle) {
    let a = app.clone();
    let _ = app.notification().on_action(move |x| {
        if x.action_id() != "tap" {
            return;
        }
        let (conversa, tarefa) = match x.notification().and_then(|n| Destino::ler(n.extra())) {
            Some(Destino::Conversa(id)) => (Some(id), None),
            Some(Destino::Tarefa(id)) => (None, Some(id)),
            None => (None, None),
        };
        crate::janelas::mostrar(a.clone(), conversa, None, tarefa);
    });
}

#[cfg(test)]
mod testes {
    use super::*;
    #[test]
    fn o_destino_vai_e_volta_no_aviso() {
        for d in [Destino::Conversa("c1".into()), Destino::Tarefa("t1".into())] {
            let (k, id) = d.chave();
            let extra = HashMap::from([(k.to_string(), Value::from(id))]);
            assert_eq!(Destino::ler(&extra), Some(d));
        }
        assert_eq!(Destino::ler(&HashMap::new()), None);
        assert_eq!(Destino::ler(&HashMap::from([("tarefa".to_string(), Value::from(7))])), None);
    }
}
