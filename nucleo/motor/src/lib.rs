//! Conversa com os agentes oficiais instalados na maquina da pessoa.
//! Cada agente fala um protocolo; aqui todos viram os mesmos [`Evento`]s.
pub mod acp;
pub mod claude;
pub mod codex;
mod sessao;
pub use sessao::{Sessao, abrir, achar};

use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Agente {
    Claude,
    Codex,
    Gemini,
    Antigravity,
    Opencode,
}

impl Agente {
    pub const TODOS: [Agente; 5] = [
        Agente::Claude,
        Agente::Codex,
        Agente::Gemini,
        Agente::Antigravity,
        Agente::Opencode,
    ];

    pub const fn chave(self) -> &'static str {
        match self {
            Agente::Claude => "claude",
            Agente::Codex => "codex",
            Agente::Gemini => "gemini",
            Agente::Antigravity => "antigravity",
            Agente::Opencode => "opencode",
        }
    }

    pub const fn nome(self) -> &'static str {
        match self {
            Agente::Claude => "Claude",
            Agente::Codex => "Codex",
            Agente::Gemini => "Gemini",
            Agente::Antigravity => "Antigravity",
            Agente::Opencode => "OpenCode",
        }
    }
}

/// O que aconteceu na conversa. A tela so conhece isto.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "tipo", rename_all = "camelCase")]
pub enum Evento {
    /// A conversa existe; `sessao` serve para retomar depois.
    Pronto { sessao: String },
    Pedaco { id: String, texto: String },
    Mensagem { id: String, texto: String },
    /// O agente comecou a fazer algo: rodar comando, ler, editar.
    Acao { id: String, nome: String, alvo: String },
    AcaoFim { id: String, ok: bool },
    /// O agente quer fazer algo e espera a pessoa.
    Permissao { id: String, nome: String, alvo: String, motivo: String },
    /// A conta chegou ao limite. `volta` em segundos desde 1970.
    Limite { volta: Option<i64> },
    /// Uso da conta, de 0 a 100.
    Uso { usado: u8, volta: Option<i64> },
    Fim { erro: Option<String> },
    /// O programa fechou.
    Caiu { motivo: String },
}

/// Traduz as linhas de um agente. Um por conversa.
pub trait Protocolo: Send {
    /// Linhas a mandar assim que o programa abre.
    fn inicio(&mut self) -> Vec<Value>;
    fn ler(&mut self, linha: &Value) -> Passo;
    fn dizer(&mut self, texto: &str) -> Vec<Value>;
    fn responder(&mut self, id: &str, sim: bool) -> Vec<Value>;
    fn parar(&mut self) -> Vec<Value>;
}

#[derive(Default, Debug)]
pub struct Passo { pub eventos: Vec<Evento>, pub mandar: Vec<Value> }
impl From<Vec<Evento>> for Passo { fn from(eventos: Vec<Evento>) -> Self { Passo { eventos, mandar: vec![] } } }

/// Onde a conversa roda.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Pedido {
    pub agente: Agente,
    pub pasta: std::path::PathBuf,
    /// Pasta da conta. Vazio usa o login padrao da maquina.
    pub conta: Option<std::path::PathBuf>,
    pub modelo: Option<String>,
    /// Sessao a retomar.
    pub retomar: Option<String>,
    /// Papel do agente, somado as instrucoes dele.
    pub papel: Option<String>,
}

/// O que mostrar de uma ferramenta: o comando, o arquivo ou o endereco.
pub(crate) fn alvo(entrada: &Value) -> String {
    for k in ["command", "file_path", "path", "notebook_path", "pattern", "url", "query", "description"] {
        if let Some(s) = entrada.get(k).and_then(Value::as_str) { return s.chars().take(400).collect(); }
    }
    String::new()
}
pub(crate) fn texto(v: &Value, caminho: &str) -> String { v.pointer(caminho).and_then(Value::as_str).unwrap_or_default().to_string() }
