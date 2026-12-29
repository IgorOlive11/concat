//! Codex em `app-server`: JSON-RPC por linha, sem o campo `jsonrpc`.
use crate::{Anexo, Evento, Janela, Modo, Mudanca, Passo, Pedido, Protocolo, Uso, opcoes, texto};
use serde_json::{Value, json};
use std::collections::HashMap;

pub struct Codex {
    p: Pedido,
    proximo: i64,
    conversa: Option<String>,
    turno: Option<String>,
    fila: Vec<(String, Vec<Anexo>)>,
    pedidos: HashMap<String, Value>,
    mudancas: HashMap<String, Vec<Mudanca>>,
}
const ABRIR: i64 = 1;
const MODELOS: i64 = 2;

impl Codex {
    pub fn novo(p: Pedido) -> Self {
        Codex {
            p,
            proximo: 10,
            conversa: None,
            turno: None,
            fila: vec![],
            pedidos: HashMap::new(),
            mudancas: HashMap::new(),
        }
    }
    fn pedir(&mut self, metodo: &str, params: Value) -> Value {
        self.proximo += 1;
        json!({ "id": self.proximo, "method": metodo, "params": params })
    }
    fn turno(&mut self, t: &str, anexos: &[Anexo]) -> Value {
        let c = self.conversa.clone();
        let mut e = vec![json!({ "type": "text", "text": t })];
        e.extend(
            anexos
                .iter()
                .filter(|a| a.dados.is_some())
                .map(|a| json!({ "type": "localImage", "path": a.caminho })),
        );
        self.pedir("turn/start", json!({ "threadId": c, "input": e }))
    }
}

impl Protocolo for Codex {
    fn inicio(&mut self) -> Vec<Value> {
        let (pergunta, area) = match self.p.modo {
            Modo::Perguntar => ("untrusted", "workspace-write"),
            Modo::Edicoes => ("on-request", "workspace-write"),
            Modo::Planejar => ("on-request", "read-only"),
            Modo::Automatico => ("never", "workspace-write"),
        };
        let mut params = json!({ "cwd": self.p.pasta, "approvalPolicy": pergunta, "sandbox": area });
        if let Some(m) = &self.p.modelo {
            params["model"] = json!(m);
        }
        if let Some(i) = &self.p.papel {
            params["developerInstructions"] = json!(i);
        }
        let metodo = if let Some(s) = &self.p.retomar {
            params["threadId"] = json!(s);
            "thread/resume"
        } else {
            "thread/start"
        };
        vec![
            json!({ "id": 0, "method": "initialize", "params": { "clientInfo": { "name": "concat", "title": "Concat", "version": env!("CARGO_PKG_VERSION") } } }),
            json!({ "method": "initialized" }),
            json!({ "id": ABRIR, "method": metodo, "params": params }),
            json!({ "id": MODELOS, "method": "model/list", "params": {} }),
        ]
    }

    fn ler(&mut self, l: &Value) -> Passo {
        let Some(m) = l["method"].as_str() else {
            if l["id"] == MODELOS {
                let modelos = opcoes(&l["result"]["data"], "/model", "/displayName", "/description");
                return if modelos.is_empty() {
                    Passo::default()
                } else {
                    vec![Evento::Sabe { comandos: vec![], modelos }].into()
                };
            }
            if let Some(e) = l.get("error") {
                return vec![Evento::Fim {
                    erro: Some(texto(e, "/message")),
                }]
                .into();
            }
            if l["id"] == ABRIR {
                let s = texto(l, "/result/thread/id");
                self.conversa = Some(s.clone());
                let mandar = std::mem::take(&mut self.fila).iter().map(|(t, a)| self.turno(t, a)).collect();
                return Passo {
                    eventos: vec![Evento::Pronto { sessao: s }],
                    mandar,
                };
            }
            return Passo::default();
        };
        let p = &l["params"];
        if !l["id"].is_null() {
            let comando = m == "item/commandExecution/requestApproval";
            if !comando && m != "item/fileChange/requestApproval" {
                return Passo {
                    eventos: vec![],
                    mandar: vec![json!({ "id": l["id"], "error": { "code": -32601, "message": "O Concat nao atende este pedido" } })],
                };
            }
            let id = format!("codex-{}", l["id"]);
            self.pedidos.insert(id.clone(), l["id"].clone());
            // O pedido so cita o item; o que muda chegou antes, quando o item comecou.
            let mudancas = self.mudancas.remove(&texto(p, "/itemId")).unwrap_or_default();
            return vec![Evento::Permissao {
                id,
                nome: if comando { "Bash" } else { "Edit" }.into(),
                alvo: if comando {
                    texto(p, "/command")
                } else {
                    mudancas.iter().map(|m| m.arquivo.clone()).collect::<Vec<_>>().join(", ")
                },
                motivo: texto(p, "/reason"),
                mudancas,
                sempre: true,
            }]
            .into();
        }
        match m {
            "turn/started" => {
                self.turno = Some(texto(p, "/turn/id"));
                Passo::default()
            }
            "item/agentMessage/delta" => vec![Evento::Pedaco {
                id: texto(p, "/itemId"),
                texto: texto(p, "/delta"),
            }]
            .into(),
            "item/started" | "item/completed" => {
                let (i, fim) = (&p["item"], m == "item/completed");
                let id = texto(i, "/id");
                let ok = !matches!(i["status"].as_str(), Some("failed" | "declined"));
                let acao = |nome: &str, alvo: String| {
                    if fim {
                        Evento::AcaoFim { id: id.clone(), ok }
                    } else {
                        Evento::Acao {
                            id: id.clone(),
                            nome: nome.into(),
                            alvo,
                        }
                    }
                };
                match i["type"].as_str().unwrap_or_default() {
                    "agentMessage" if fim => vec![Evento::Mensagem {
                        id,
                        texto: texto(i, "/text"),
                    }]
                    .into(),
                    "commandExecution" => vec![acao("Bash", texto(i, "/command"))].into(),
                    "fileChange" => {
                        if !fim {
                            self.mudancas.insert(
                                id.clone(),
                                i["changes"]
                                    .as_array()
                                    .into_iter()
                                    .flatten()
                                    .map(|c| {
                                        let (arquivo, d) = (texto(c, "/path"), texto(c, "/diff"));
                                        if c.pointer("/kind/type").is_some_and(|k| k == "add") {
                                            Mudanca {
                                                arquivo,
                                                inteiro: Some(d),
                                                ..Default::default()
                                            }
                                        } else {
                                            Mudanca {
                                                arquivo,
                                                remendo: Some(d),
                                                ..Default::default()
                                            }
                                        }
                                    })
                                    .collect(),
                            );
                        }
                        vec![acao(
                            "Edit",
                            i["changes"]
                                .as_array()
                                .into_iter()
                                .flatten()
                                .map(|c| texto(c, "/path"))
                                .collect::<Vec<_>>()
                                .join(", "),
                        )]
                        .into()
                    }
                    "mcpToolCall" => vec![acao(&texto(i, "/tool"), texto(i, "/server"))].into(),
                    "webSearch" => vec![acao("WebSearch", texto(i, "/query"))].into(),
                    _ => Passo::default(),
                }
            }
            "account/rateLimits/updated" => {
                let u = uso_de(p);
                if u.janelas.is_empty() {
                    Passo::default()
                } else {
                    vec![Evento::Janelas(u)].into()
                }
            }
            "turn/completed" => {
                self.turno = None;
                let e = &p["turn"]["error"];
                if e["codexErrorInfo"] == "usageLimitExceeded" {
                    return vec![Evento::Limite { volta: None }, Evento::Fim { erro: None }].into();
                }
                vec![Evento::Fim {
                    erro: (!e.is_null()).then(|| texto(e, "/message")),
                }]
                .into()
            }
            _ => Passo::default(),
        }
    }

    fn dizer(&mut self, t: &str, anexos: &[Anexo]) -> Vec<Value> {
        if self.conversa.is_some() {
            vec![self.turno(t, anexos)]
        } else {
            self.fila.push((t.into(), anexos.to_vec()));
            vec![]
        }
    }
    fn responder(&mut self, id: &str, sim: bool, sempre: bool) -> Vec<Value> {
        self.pedidos
            .remove(id)
            .map(|n| json!({ "id": n, "result": { "decision": if sim && sempre { "acceptForSession" } else if sim { "accept" } else { "decline" } } }))
            .into_iter()
            .collect()
    }
    fn lembrar(&mut self, l: &Value) {
        if l.get("method").is_none() {
            self.pedidos.retain(|_, n| *n != l["id"]);
        } else if let Some(n) = l["id"].as_i64() {
            self.proximo = self.proximo.max(n);
        }
    }
    fn espera(&self, id: &str) -> bool {
        self.pedidos.contains_key(id)
    }
    fn parar(&mut self) -> Vec<Value> {
        let (Some(c), Some(t)) = (self.conversa.clone(), self.turno.clone()) else {
            return vec![];
        };
        vec![self.pedir("turn/interrupt", json!({ "threadId": c, "turnId": t }))]
    }
}

pub(crate) fn uso_de(p: &Value) -> Uso {
    let r = &p["rateLimits"];
    Uso {
        plano: r["planType"].as_str().map(String::from),
        janelas: ["primary", "secondary"]
            .into_iter()
            .filter_map(|k| {
                let w = &r[k];
                Some(Janela {
                    usado: w["usedPercent"].as_f64()?.round().clamp(0.0, 100.0) as u8,
                    nome: match w["windowDurationMins"].as_i64() {
                        Some(m) if m >= 7 * 1440 => "Semana".into(),
                        Some(m) if m >= 1440 => format!("{} dias", m / 1440),
                        Some(m) => format!("{} horas", (m / 60).max(1)),
                        None if k == "primary" => "Agora".into(),
                        None => "Semana".into(),
                    },
                    volta: w["resetsAt"].as_i64(),
                })
            })
            .collect(),
    }
}

#[cfg(test)]
mod testes {
    use super::*;
    use crate::Agente;
    fn novo() -> Codex {
        Codex::novo(Pedido {
            agente: Agente::Codex,
            pasta: "/p".into(),
            conta: None,
            modelo: None,
            retomar: None,
            papel: None,
            modo: Modo::Edicoes,
            anexos: None,
            ferramentas: None,
            remoto: None,
        })
    }
    #[test]
    fn mensagem_antes_de_abrir_espera_na_fila() {
        let mut c = novo();
        c.inicio();
        assert!(c.dizer("oi", &[]).is_empty());
        let p = c.ler(&json!({"id":1,"result":{"thread":{"id":"c1"}}}));
        assert_eq!(p.eventos, [Evento::Pronto { sessao: "c1".into() }]);
        assert_eq!(p.mandar[0]["method"], "turn/start");
        assert_eq!(p.mandar[0]["params"]["threadId"], "c1");
    }
    #[test]
    fn permissao_responde_com_o_mesmo_id() {
        let mut c = novo();
        let e = c
            .ler(&json!({"id":7,"method":"item/commandExecution/requestApproval","params":{"command":"npm test"}}))
            .eventos;
        let Evento::Permissao { id, alvo, .. } = &e[0] else { panic!() };
        assert_eq!(alvo, "npm test");
        assert_eq!(c.responder(id, false, false)[0], json!({"id":7,"result":{"decision":"decline"}}));
    }
    #[test]
    fn limite_vira_limite() {
        assert_eq!(
            novo()
                .ler(&json!({"method":"turn/completed","params":{"turn":{"error":{"message":"x","codexErrorInfo":"usageLimitExceeded"}}}}))
                .eventos[0],
            Evento::Limite { volta: None }
        );
    }
}
