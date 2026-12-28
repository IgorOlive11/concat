//! O que fica guardado: projetos, threads, contas e tema num arquivo, e uma conversa por arquivo.
use concat_motor::Agente;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{collections::HashMap, fs, io::Write, path::{Path, PathBuf}};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Projeto { pub id: String, pub nome: String, pub pasta: PathBuf }

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Thread {
    pub id: String, pub projeto: String, pub agente: Agente, pub nome: String,
    #[serde(default)] pub papel: String, #[serde(default)] pub gato: usize,
    #[serde(default)] pub modelo: Option<String>, #[serde(default)] pub sessao: Option<String>, #[serde(default)] pub conta: Option<String>,
}

/// `pasta` vazia e o login padrao da maquina. `volta`: segundos desde 1970 em que o limite acaba.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Conta {
    pub id: String,
    pub agente: Agente,
    pub nome: String,
    #[serde(default)] pub email: Option<String>,
    #[serde(default)] pub organizacao: Option<String>,
    #[serde(default)] pub plano: Option<String>,
    #[serde(default)] pub padrao: bool,
    #[serde(default)] pub conectada: bool,
    #[serde(default)] pub pasta: Option<PathBuf>,
    #[serde(default)] pub volta: Option<i64>,
    #[serde(default)] pub usado: Option<u8>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Estado {
    pub projetos: Vec<Projeto>,
    pub threads: Vec<Thread>,
    pub contas: Vec<Conta>,
    #[serde(default)] pub ativas: HashMap<Agente, String>,
    #[serde(default)] pub tema: Value,
    #[serde(default = "sim")] pub trocar: bool,
}
fn sim() -> bool { true }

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
            contas: Agente::TODOS.into_iter().map(conta_padrao).collect(),
            ativas,
            tema: Value::Null,
            trocar: true,
        }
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
        estado.garantir_padroes();
        estado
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
            let valida = self.ativas.get(&agente).is_some_and(|id| self.contas.iter().any(|c| c.id == *id && c.agente == agente));
            if !valida {
                if let Some(c) = self.contas.iter().find(|c| c.agente == agente && c.padrao) {
                    self.ativas.insert(agente, c.id.clone());
                }
            }
        }
    }

    /// Escreve ao lado e troca, para uma queda de energia nao deixar meio arquivo.
    pub fn guardar(&self, raiz: &Path) -> Result<(), String> {
        let novo = raiz.join("estado.json.novo");
        fs::write(&novo, serde_json::to_vec_pretty(self).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
        fs::rename(novo, raiz.join("estado.json")).map_err(|e| e.to_string())
    }

    /// A conta da thread; sem escolha, a conta ativa do provedor se livre, ou a primeira livre.
    pub fn conta(&self, t: &Thread, agora: i64) -> Option<&Conta> {
        self.contas
            .iter()
            .find(|c| Some(&c.id) == t.conta.as_ref())
            .or_else(|| {
                self.ativas
                    .get(&t.agente)
                    .and_then(|id| self.contas.iter().find(|c| c.id == *id && c.volta.is_none_or(|v| v <= agora)))
            })
            .or_else(|| self.livre(t.agente, "", agora))
            .or_else(|| self.contas.iter().find(|c| c.agente == t.agente))
    }

    pub fn livre(&self, a: Agente, menos: &str, agora: i64) -> Option<&Conta> {
        self.contas
            .iter()
            .find(|c| c.agente == a && c.id != menos && c.conectada && c.volta.is_none_or(|v| v <= agora))
            .or_else(|| self.contas.iter().find(|c| c.agente == a && c.id != menos && c.volta.is_none_or(|v| v <= agora)))
    }
}

fn arquivo(raiz: &Path, thread: &str) -> PathBuf { raiz.join("conversas").join(format!("{thread}.jsonl")) }
pub fn anotar(raiz: &Path, thread: &str, linha: &Value) { let p = arquivo(raiz, thread); if let Some(d) = p.parent() { let _ = fs::create_dir_all(d); } if let Ok(mut f) = fs::OpenOptions::new().create(true).append(true).open(p) { let _ = writeln!(f, "{linha}"); } }
pub fn conversa(raiz: &Path, thread: &str) -> Vec<Value> { fs::read_to_string(arquivo(raiz, thread)).unwrap_or_default().lines().filter_map(|l| serde_json::from_str(l).ok()).collect() }

/// Copia a sessao de uma conta para a outra, no mesmo lugar, para a conversa continuar de onde parou.
pub fn levar_sessao(sessao: &str, de: &Path, para: &Path) -> bool {
    fn procura(d: &Path, s: &str, fundo: u8, achados: &mut Vec<PathBuf>) {
        for e in fs::read_dir(d).into_iter().flatten().flatten() { let p = e.path(); if p.is_dir() { if fundo > 0 { procura(&p, s, fundo - 1, achados); } } else if p.file_name().is_some_and(|n| { let n = n.to_string_lossy(); n.contains(s) && n.ends_with(".jsonl") }) { achados.push(p); } }
    }
    if sessao.len() < 8 { return false; }
    let mut a = vec![]; for sub in ["projects", "sessions"] { procura(&de.join(sub), sessao, 4, &mut a); }
    let mut foi = false;
    for p in a { let Ok(r) = p.strip_prefix(de) else { continue }; let alvo = para.join(r); if let Some(d) = alvo.parent() { let _ = fs::create_dir_all(d); } foi |= fs::copy(&p, alvo).is_ok(); }
    foi
}

#[cfg(test)]
mod testes {
    use super::*;
    fn pasta(n: &str) -> PathBuf { let d = std::env::temp_dir().join(format!("concat-{n}-{}", std::process::id())); let _ = fs::remove_dir_all(&d); fs::create_dir_all(&d).unwrap(); d }
    #[test] fn guarda_le_e_nao_perde_arquivo_estragado() {
        let d = pasta("estado"); let mut e = Estado::ler(&d); e.trocar = false; e.guardar(&d).unwrap(); assert!(!Estado::ler(&d).trocar);
        fs::write(d.join("estado.json"), "{meio").unwrap(); assert!(Estado::ler(&d).trocar); assert!(d.join("estado-estragado.json").exists());
    }
    #[test] fn escolhe_conta_fora_do_limite() {
        let mut e = Estado::default();
        e.contas.push(Conta { id: "b".into(), agente: Agente::Claude, nome: "Trabalho".into(), email: None, organizacao: None, plano: None, padrao: false, conectada: true, pasta: None, volta: None, usado: None });
        e.contas[0].volta = Some(100);
        assert_eq!(e.livre(Agente::Claude, "", 50).unwrap().id, "b");
        assert_eq!(e.livre(Agente::Claude, "", 101).unwrap().id, "b");
        assert!(e.livre(Agente::Codex, "codex", 0).is_none());
    }
    #[test] fn sessao_vai_junto() {
        let (a, b) = (pasta("a"), pasta("b")); fs::create_dir_all(a.join("projects/p")).unwrap(); fs::write(a.join("projects/p/sessao-123.jsonl"), "x").unwrap(); fs::write(a.join(".credentials.json"), "segredo").unwrap();
        assert!(levar_sessao("sessao-123", &a, &b)); assert!(b.join("projects/p/sessao-123.jsonl").exists()); assert!(!b.join(".credentials.json").exists(), "login nunca e copiado");
    }
}
