//! Conversa com os agentes oficiais instalados na maquina da pessoa.
//! Cada agente fala um protocolo; aqui todos viram os mesmos [`Evento`]s.
pub mod acp;
pub mod claude;
pub mod codex;
mod sessao;
pub use sessao::{Sessao, abrir, achar, caminho_de_la, encerrar_remota, ler_saida, pedido_solto, uso};

use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Agente {
    #[default]
    Claude,
    Codex,
    Gemini,
    Antigravity,
    Opencode,
}

impl Agente {
    pub const TODOS: [Agente; 5] = [Agente::Claude, Agente::Codex, Agente::Gemini, Agente::Antigravity, Agente::Opencode];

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

/// Quanto o agente decide sozinho nesta conversa.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Modo {
    /// Pergunta antes de mudar arquivo ou rodar comando.
    #[default]
    Perguntar,
    /// Muda arquivos do projeto; comando continua perguntando.
    Edicoes,
    /// So le e escreve um plano.
    Planejar,
    /// Faz o trabalho e so pergunta o que for arriscado.
    Automatico,
}

/// Arquivo que a pessoa juntou a mensagem. `dados` em base64 so para imagem que o agente ve direto.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Anexo {
    pub caminho: String,
    pub tipo: String,
    pub dados: Option<String>,
}

/// Uma janela de limite do plano: a de 5 horas, a da semana.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Janela {
    pub nome: String,
    pub usado: u8,
    pub volta: Option<i64>,
}
#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Uso {
    pub plano: Option<String>,
    pub janelas: Vec<Janela>,
}

/// O que o agente quer mudar num arquivo, para a pessoa ver antes de aceitar.
#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Mudanca {
    pub arquivo: String,
    /// Pares de texto: o que sai e o que entra.
    pub trocas: Vec<(String, String)>,
    /// O arquivo inteiro, quando o agente escreve do zero.
    pub inteiro: Option<String>,
    /// Diferenca pronta, quando e so isso que o agente manda.
    pub remendo: Option<String>,
}

/// O que aconteceu na conversa. A tela so conhece isto.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "tipo", rename_all = "camelCase")]
pub enum Evento {
    /// A conversa existe; `sessao` serve para retomar depois.
    Pronto {
        sessao: String,
    },
    Pedaco {
        id: String,
        texto: String,
    },
    Mensagem {
        id: String,
        texto: String,
    },
    /// O agente comecou a fazer algo: rodar comando, ler, editar.
    Acao {
        id: String,
        nome: String,
        alvo: String,
    },
    AcaoFim {
        id: String,
        ok: bool,
    },
    /// O agente quer fazer algo e espera a pessoa.
    Permissao {
        id: String,
        nome: String,
        alvo: String,
        motivo: String,
        mudancas: Vec<Mudanca>,
        /// Da para liberar o mesmo pedido ate o fim da conversa.
        sempre: bool,
    },
    /// A conta chegou ao limite. `volta` em segundos desde 1970.
    Limite {
        volta: Option<i64>,
    },
    /// Uso da conta, de 0 a 100.
    Uso {
        usado: u8,
        volta: Option<i64>,
    },
    /// Todas as janelas do plano, lidas do proprio agente.
    Janelas(Uso),
    /// O modo que vale agora. Pode ser outro que o pedido, se a conta nao tiver aquele.
    Modo {
        modo: Modo,
    },
    /// O que da para pedir a este agente: comandos de barra e modelos. Lista vazia: ele nao disse agora.
    Sabe {
        comandos: Vec<Opcao>,
        modelos: Vec<Opcao>,
    },
    /// A conta entrou, mas nao tem plano que sirva para este agente.
    SemPlano,
    Fim {
        erro: Option<String>,
    },
    /// O programa fechou. `continua`: so a conexao caiu, o agente segue trabalhando na VPS.
    Caiu {
        motivo: String,
        continua: bool,
    },
}

/// Algo que a pessoa pode escolher, com o nome que o agente entende.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Opcao {
    pub id: String,
    pub nome: String,
    pub sobre: String,
}
/// Le uma lista de opcoes do agente, cada um com os seus nomes de campo.
pub(crate) fn opcoes(l: &Value, id: &str, nome: &str, sobre: &str) -> Vec<Opcao> {
    (l.as_array().into_iter().flatten())
        .map(|x| Opcao {
            id: texto(x, id),
            nome: texto(x, nome),
            sobre: texto(x, sobre),
        })
        .filter(|x| !x.id.is_empty())
        .collect()
}

/// Traduz as linhas de um agente. Um por conversa.
pub trait Protocolo: Send {
    /// Linhas a mandar assim que o programa abre.
    fn inicio(&mut self) -> Vec<Value>;
    fn ler(&mut self, linha: &Value) -> Passo;
    fn dizer(&mut self, texto: &str, anexos: &[Anexo]) -> Vec<Value>;
    /// `sempre`: vale para pedidos iguais ate o fim da conversa.
    fn responder(&mut self, id: &str, sim: bool, sempre: bool) -> Vec<Value>;
    /// Troca o modo sem fechar a conversa. `None`: este agente so troca abrindo de novo.
    fn mudar_modo(&mut self, _: Modo) -> Option<Vec<Value>> {
        None
    }
    fn parar(&mut self) -> Vec<Value>;
    /// Ao religar uma conversa que ficou rodando na VPS: uma linha que ja tinhamos mandado. Tira da espera o que ja foi respondido.
    fn lembrar(&mut self, linha: &Value);
    /// Permissoes que ainda esperam a pessoa.
    fn espera(&self, id: &str) -> bool;
}

#[derive(Default, Debug)]
pub struct Passo {
    pub eventos: Vec<Evento>,
    pub mandar: Vec<Value>,
}
impl From<Vec<Evento>> for Passo {
    fn from(eventos: Vec<Evento>) -> Self {
        Passo { eventos, mandar: vec![] }
    }
}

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
    #[serde(default)]
    pub modo: Modo,
    /// Pasta de fora do projeto que o agente pode ler: os anexos da conversa.
    #[serde(default)]
    pub anexos: Option<String>,
    /// Ferramentas do Concat: um servidor MCP por entrada e saida.
    #[serde(default)]
    pub ferramentas: Option<Ferramentas>,
    /// Roda na VPS e continua la quando o Concat fecha.
    #[serde(default)]
    pub remoto: Option<Remoto>,
}

#[derive(Clone, Debug, Deserialize)]
pub struct Ferramentas {
    pub comando: std::path::PathBuf,
    pub args: Vec<String>,
    pub ambiente: Vec<(String, String)>,
    /** onde gravar a configuracao, fora do projeto */
    pub guarda: std::path::PathBuf,
}
/// `conversa` da nome a pasta dela na VPS; `lidas` diz quantas linhas a tela ja mostrou.
#[derive(Clone, Debug, Deserialize)]
pub struct Remoto {
    pub maquina: String,
    pub pasta: String,
    pub conversa: String,
    pub lidas: usize,
}

/// O que mostrar de uma ferramenta: o comando, o arquivo ou o endereco.
pub(crate) fn alvo(entrada: &Value) -> String {
    for k in [
        "command",
        "file_path",
        "path",
        "notebook_path",
        "pattern",
        "url",
        "query",
        "description",
    ] {
        if let Some(s) = entrada.get(k).and_then(Value::as_str) {
            return s.chars().take(400).collect();
        }
    }
    String::new()
}
pub(crate) fn texto(v: &Value, caminho: &str) -> String {
    v.pointer(caminho).and_then(Value::as_str).unwrap_or_default().to_string()
}
