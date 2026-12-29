//! O que fica guardado: projetos, threads, contas e tema num arquivo, e uma conversa por arquivo.
use concat_motor::{Agente, Janela, Modo};
use concat_projeto::Lugar;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::HashMap,
    fs,
    io::Write,
    path::{Path, PathBuf},
};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Projeto {
    pub id: String,
    pub nome: String,
    pub pasta: PathBuf,
    /// Maquina da VPS, quando a pasta mora la.
    #[serde(default)]
    pub maquina: Option<String>,
    /// O lugar do agente geral: nao e pasta de codigo, ve todos os projetos e o quadro.
    #[serde(default)]
    pub geral: bool,
}
impl Projeto {
    pub fn novo(id: String, pasta: PathBuf, maquina: Option<String>, nome: Option<String>) -> Self {
        Projeto {
            id,
            nome: nome
                .or_else(|| pasta.file_name().map(|n| n.to_string_lossy().into()))
                .unwrap_or_else(|| "Projeto".into()),
            pasta,
            maquina,
            geral: false,
        }
    }
    pub fn lugar(&self) -> Lugar {
        match &self.maquina {
            Some(m) => Lugar::Ssh {
                maquina: m.clone(),
                pasta: self.pasta.to_string_lossy().into(),
            },
            None => Lugar::local(&self.pasta),
        }
    }
}

/// Quem trabalha no projeto. Cada oficio tem o seu gato e quantas conversas quiser.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Oficio {
    pub id: String,
    pub projeto: String,
    pub nome: String,
    pub agente: Agente,
    #[serde(default)]
    pub papel: String,
    #[serde(default)]
    pub gato: usize,
    /// Um por projeto: ve tudo e propoe quem chamar.
    #[serde(default)]
    pub orquestra: bool,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct Thread {
    pub id: String,
    pub projeto: String,
    pub agente: Agente,
    pub nome: String,
    #[serde(default)]
    pub papel: String,
    #[serde(default)]
    pub gato: usize,
    #[serde(default)]
    pub modelo: Option<String>,
    #[serde(default)]
    pub sessao: Option<String>,
    #[serde(default)]
    pub conta: Option<String>,
    #[serde(default)]
    pub oficio: String,
    /// Ultimo arquivo em que mexeu, para a miniatura.
    #[serde(default)]
    pub arquivo: Option<String>,
    /// Como as versoes antigas guardavam o modo. So e lido.
    #[serde(default, skip_serializing)]
    pub solto: bool,
    #[serde(default)]
    pub modo: Modo,
    /// A pessoa escolheu a conta nesta conversa: trocar a conta ativa nao mexe nela.
    #[serde(default)]
    pub fixa: bool,
    #[serde(default)]
    pub fixada: bool,
    #[serde(default)]
    pub arquivada: bool,
    /// Ultima fala, em segundos desde 1970.
    #[serde(default)]
    pub mexida: i64,
    /// A copia do projeto so desta conversa, aqui ao lado ou numa VPS.
    #[serde(default)]
    pub copia: Option<concat_projeto::copia::Copia>,
    /// O modo de antes de ir para longe: na volta ele vale de novo.
    #[serde(default)]
    pub modo_daqui: Option<Modo>,
    /// Conversa de onde esta veio.
    #[serde(default)]
    pub origem: Option<String>,
    /// Ja tem nome dado pela pessoa ou tirado da primeira mensagem.
    #[serde(default)]
    pub batizada: bool,
}

/// `pasta` vazia e o login padrao da maquina. `volta`: segundos desde 1970 em que o limite acaba.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Conta {
    pub id: String,
    pub agente: Agente,
    pub nome: String,
    #[serde(default)]
    pub email: Option<String>,
    #[serde(default)]
    pub organizacao: Option<String>,
    #[serde(default)]
    pub plano: Option<String>,
    #[serde(default)]
    pub padrao: bool,
    #[serde(default)]
    pub conectada: bool,
    #[serde(default)]
    pub pasta: Option<PathBuf>,
    #[serde(default)]
    pub volta: Option<i64>,
    #[serde(default)]
    pub usado: Option<u8>,
    #[serde(default)]
    pub janelas: Vec<Janela>,
    /// Entrou, mas o plano dela nao serve para este agente.
    #[serde(default)]
    pub sem_plano: bool,
}
impl Conta {
    pub fn serve(&self, agora: i64) -> bool {
        !self.sem_plano && self.volta.is_none_or(|v| v <= agora)
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Estado {
    pub projetos: Vec<Projeto>,
    pub threads: Vec<Thread>,
    #[serde(default)]
    pub oficios: Vec<Oficio>,
    /// Escolhas da pessoa que so a tela entende: atalho, temas salvos, tamanhos.
    #[serde(default)]
    pub gosto: Value,
    pub contas: Vec<Conta>,
    #[serde(default)]
    pub ativas: HashMap<Agente, String>,
    #[serde(default)]
    pub tema: Value,
    #[serde(default = "sim")]
    pub trocar: bool,
}
fn sim() -> bool {
    true
}

fn conta_padrao(agente: Agente) -> Conta {
    Conta {
        id: agente.chave().into(),
        agente,
        nome: "Padrão do sistema".into(),
        email: None,
        organizacao: None,
        plano: None,
        padrao: true,
        conectada: false,
        pasta: None,
        volta: None,
        usado: None,
        janelas: vec![],
        sem_plano: false,
    }
}

impl Default for Estado {
    fn default() -> Self {
        let mut ativas = HashMap::new();
        for a in Agente::TODOS {
            ativas.insert(a, a.chave().into());
        }
        Estado {
            projetos: vec![],
            threads: vec![],
            oficios: vec![],
            gosto: Value::Null,
            contas: Agente::TODOS.into_iter().map(conta_padrao).collect(),
            ativas,
            tema: Value::Null,
            trocar: true,
        }
    }
}

impl Thread {
    /// O nome do lugar dela para a tela e as ferramentas: o projeto ou a copia.
    pub fn onde(&self) -> String {
        if self.copia.is_some() {
            format!("{}~{}", self.projeto, self.id)
        } else {
            self.projeto.clone()
        }
    }
    /// Onde esta conversa trabalha: na copia dela, se houver, ou na pasta do projeto.
    pub fn lugar(&self, p: &Projeto) -> Lugar {
        self.copia.as_ref().map_or_else(|| p.lugar(), |c| c.lugar())
    }
}
impl Estado {
    pub fn ler(raiz: &Path) -> Self {
        let p = raiz.join("estado.json");
        let Ok(t) = fs::read_to_string(&p) else { return Self::default() };
        // Arquivo estragado nao apaga nada: fica guardado ao lado.
        let mut estado: Self = serde_json::from_str(&t).unwrap_or_else(|_| {
            let _ = fs::rename(&p, raiz.join("estado-estragado.json"));
            Self::default()
        });
        for t in &mut estado.threads {
            if std::mem::take(&mut t.solto) {
                t.modo = Modo::Edicoes;
            }
        }
        estado.garantir_padroes();
        estado.garantir_geral(raiz);
        estado.garantir_oficios();
        estado
    }
    /// O agente geral trabalha numa pasta dele, dentro dos dados do Concat.
    pub fn garantir_geral(&mut self, raiz: &Path) {
        let pasta = raiz.join("geral");
        let _ = fs::create_dir_all(&pasta);
        if let Some(p) = self.projetos.iter_mut().find(|p| p.geral) {
            p.pasta = pasta;
            return;
        }
        self.projetos.push(Projeto {
            geral: true,
            ..Projeto::novo("geral".into(), pasta, None, Some("Geral".into()))
        });
    }
    /// A mesma pasta nunca entra duas vezes.
    pub fn junta_projeto(&mut self, p: Projeto) -> Projeto {
        if let Some(x) = self.projetos.iter().find(|x| x.pasta == p.pasta && x.maquina == p.maquina) {
            return x.clone();
        }
        self.projetos.push(p.clone());
        self.garantir_oficios();
        p
    }

    /// Garante que todos os agentes suportados tenham uma conta padrao do sistema.
    pub fn garantir_padroes(&mut self) {
        for c in &mut self.contas {
            if c.pasta.is_none() {
                c.padrao = true;
                if c.nome == "Pessoal" || c.nome == "Conta do sistema" {
                    c.nome = "Padrão do sistema".into();
                }
            }
        }
        for agente in Agente::TODOS {
            if !self.contas.iter().any(|c| c.agente == agente && c.padrao) {
                self.contas.push(conta_padrao(agente));
            }
            let valida = self
                .ativas
                .get(&agente)
                .is_some_and(|id| self.contas.iter().any(|c| c.id == *id && c.agente == agente));
            if !valida {
                if let Some(c) = self.contas.iter().find(|c| c.agente == agente && c.padrao) {
                    self.ativas.insert(agente, c.id.clone());
                }
            }
        }
    }

    /// Conversa de uma versao antiga vira um oficio com ela dentro. Todo projeto tem um orquestrador.
    pub fn garantir_oficios(&mut self) {
        for t in &mut self.threads {
            if t.oficio.is_empty() {
                t.oficio = format!("o{}", t.id);
                t.batizada = true;
                self.oficios.push(Oficio {
                    id: t.oficio.clone(),
                    projeto: t.projeto.clone(),
                    nome: t.nome.clone(),
                    agente: t.agente,
                    papel: t.papel.clone(),
                    gato: t.gato,
                    orquestra: false,
                });
            }
        }
        for p in &self.projetos {
            if !self.oficios.iter().any(|o| o.projeto == p.id && o.orquestra) {
                self.oficios.push(Oficio {
                    id: format!("orq{}", p.id),
                    projeto: p.id.clone(),
                    nome: if p.geral { "Agente geral" } else { "Orquestrador" }.into(),
                    agente: Agente::Claude,
                    papel: String::new(),
                    gato: 0,
                    orquestra: true,
                });
            }
        }
    }

    /// Escreve ao lado e troca, para uma queda de energia nao deixar meio arquivo.
    pub fn guardar(&self, raiz: &Path) -> Result<(), String> {
        let novo = raiz.join("estado.json.novo");
        fs::write(&novo, serde_json::to_vec_pretty(self).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
        fs::rename(novo, raiz.join("estado.json")).map_err(|e| e.to_string())
    }

    /// A conta que a pessoa fixou na conversa; sem isso, a ativa do provedor, ou a primeira livre se ela acabou.
    pub fn conta(&self, t: &Thread, agora: i64) -> Option<&Conta> {
        let ativa = || self.ativas.get(&t.agente).and_then(|id| self.contas.iter().find(|c| c.id == *id));
        self.contas
            .iter()
            .find(|c| t.fixa && Some(&c.id) == t.conta.as_ref() && c.agente == t.agente)
            .or_else(|| ativa().filter(|c| !self.trocar || c.serve(agora)))
            .or_else(|| self.livre(t.agente, "", agora))
            .or_else(ativa)
            .or_else(|| self.contas.iter().find(|c| c.agente == t.agente))
    }

    pub fn livre(&self, a: Agente, menos: &str, agora: i64) -> Option<&Conta> {
        self.contas
            .iter()
            .find(|c| c.agente == a && c.id != menos && c.conectada && c.serve(agora))
            .or_else(|| self.contas.iter().find(|c| c.agente == a && c.id != menos && c.serve(agora)))
    }
}

fn arquivo(raiz: &Path, thread: &str) -> PathBuf {
    raiz.join("conversas").join(format!("{thread}.jsonl"))
}
pub fn anotar(raiz: &Path, thread: &str, linha: &Value) {
    let p = arquivo(raiz, thread);
    if let Some(d) = p.parent() {
        let _ = fs::create_dir_all(d);
    }
    if let Ok(mut f) = fs::OpenOptions::new().create(true).append(true).open(p) {
        let _ = writeln!(f, "{linha}");
    }
}
pub fn conversa(raiz: &Path, thread: &str) -> Vec<Value> {
    fs::read_to_string(arquivo(raiz, thread))
        .unwrap_or_default()
        .lines()
        .filter_map(|l| serde_json::from_str(l).ok())
        .collect()
}

/// Os arquivos onde o agente guardou essa conversa.
pub fn procura_sessao(sessao: &str, de: &Path) -> Vec<PathBuf> {
    fn procura(d: &Path, s: &str, fundo: u8, achados: &mut Vec<PathBuf>) {
        for e in fs::read_dir(d).into_iter().flatten().flatten() {
            let p = e.path();
            if p.is_dir() {
                if fundo > 0 {
                    procura(&p, s, fundo - 1, achados);
                }
            } else if p.file_name().is_some_and(|n| {
                let n = n.to_string_lossy();
                n.contains(s) && n.ends_with(".jsonl")
            }) {
                achados.push(p);
            }
        }
    }
    let mut a = vec![];
    if sessao.len() < 8 {
        return a;
    }
    for sub in ["projects", "sessions"] {
        procura(&de.join(sub), sessao, 4, &mut a);
    }
    a
}
/// Copia a sessao de uma conta para a outra, no mesmo lugar, para a conversa continuar de onde parou.
pub fn levar_sessao(sessao: &str, de: &Path, para: &Path) -> bool {
    let mut foi = false;
    for p in procura_sessao(sessao, de) {
        let Ok(r) = p.strip_prefix(de) else { continue };
        let alvo = para.join(r);
        if let Some(d) = alvo.parent() {
            let _ = fs::create_dir_all(d);
        }
        foi |= fs::copy(&p, alvo).is_ok();
    }
    foi
}

#[cfg(test)]
mod testes {
    use super::*;
    fn pasta(n: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("concat-{n}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }
    #[test]
    fn guarda_le_e_nao_perde_arquivo_estragado() {
        let d = pasta("estado");
        let mut e = Estado::ler(&d);
        e.trocar = false;
        e.guardar(&d).unwrap();
        assert!(!Estado::ler(&d).trocar);
        fs::write(d.join("estado.json"), "{meio").unwrap();
        assert!(Estado::ler(&d).trocar);
        assert!(d.join("estado-estragado.json").exists());
    }
    #[test]
    fn conversa_antiga_ganha_oficio() {
        let mut e: Estado = serde_json::from_value(serde_json::json!({ "projetos": [{ "id": "p", "nome": "P", "pasta": "/p" }], "threads": [{ "id": "t", "projeto": "p", "agente": "codex", "nome": "Back-end", "papel": "x", "gato": 3 }], "contas": [] })).unwrap();
        e.garantir_oficios();
        e.garantir_oficios();
        assert_eq!(e.oficios.len(), 2);
        assert_eq!(
            (e.oficios[0].nome.as_str(), e.oficios[0].gato, e.threads[0].oficio.as_str()),
            ("Back-end", 3, "ot")
        );
        assert!(e.oficios[1].orquestra);
    }
    #[test]
    fn escolhe_conta_fora_do_limite() {
        let mut e = Estado::default();
        e.contas.push(Conta {
            id: "b".into(),
            agente: Agente::Claude,
            nome: "Trabalho".into(),
            email: None,
            organizacao: None,
            plano: None,
            padrao: false,
            conectada: true,
            pasta: None,
            volta: None,
            usado: None,
            janelas: vec![],
            sem_plano: false,
        });
        e.contas[0].volta = Some(100);
        assert_eq!(e.livre(Agente::Claude, "", 50).unwrap().id, "b");
        assert_eq!(e.livre(Agente::Claude, "", 101).unwrap().id, "b");
        assert!(e.livre(Agente::Codex, "codex", 0).is_none());
    }
    #[test]
    fn conta_ativa_vale_para_conversa_que_nao_fixou() {
        let mut e = Estado::default();
        e.contas.push(Conta {
            id: "b".into(),
            conectada: true,
            ..conta_padrao(Agente::Claude)
        });
        e.ativas.insert(Agente::Claude, "b".into());
        let mut t = Thread {
            conta: Some("claude".into()),
            ..Default::default()
        };
        assert_eq!(e.conta(&t, 0).unwrap().id, "b");
        t.fixa = true;
        assert_eq!(e.conta(&t, 0).unwrap().id, "claude");
        t.fixa = false;
        e.contas.iter_mut().find(|c| c.id == "b").unwrap().sem_plano = true;
        assert_ne!(e.conta(&t, 0).unwrap().id, "b", "conta sem plano nao e usada");
    }
    #[test]
    fn modo_antigo_e_lido_e_o_geral_nasce_uma_vez() {
        let d = pasta("modo");
        fs::write(
            d.join("estado.json"),
            r#"{"projetos":[],"contas":[],"threads":[{"id":"t","projeto":"p","agente":"claude","nome":"n","solto":true}]}"#,
        )
        .unwrap();
        let e = Estado::ler(&d);
        assert_eq!(e.threads[0].modo, Modo::Edicoes);
        e.guardar(&d).unwrap();
        assert_eq!(Estado::ler(&d).projetos.iter().filter(|p| p.geral).count(), 1);
    }
    #[test]
    fn sessao_vai_junto() {
        let (a, b) = (pasta("a"), pasta("b"));
        fs::create_dir_all(a.join("projects/p")).unwrap();
        fs::write(a.join("projects/p/sessao-123.jsonl"), "x").unwrap();
        fs::write(a.join(".credentials.json"), "segredo").unwrap();
        assert!(levar_sessao("sessao-123", &a, &b));
        assert!(b.join("projects/p/sessao-123.jsonl").exists());
        assert!(!b.join(".credentials.json").exists(), "login nunca e copiado");
    }
}
