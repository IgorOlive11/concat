//! Protocolo ACP (Agent Client Protocol): JSON-RPC 2.0 por linha sobre stdio.
//! Usado por Gemini CLI (`gemini --acp`), Antigravity (`agy acp --stdio`) e OpenCode (`opencode acp`).
use crate::{Anexo, Evento, Modo, Mudanca, Passo, Pedido, Protocolo, alvo, opcoes, texto};
use serde_json::{Value, json};
use std::collections::HashMap;

const INICIO: i64 = 0;
const ABRIR: i64 = 1;
const ABRIR_NOVA: i64 = 2;

struct EscolhaPermissao {
    req_id: Value,
    sim: Option<String>,
    sempre: Option<String>,
    nao: Option<String>,
}

pub struct Acp {
    p: Pedido,
    proximo: i64,
    sessao: Option<String>,
    turno: Option<i64>,
    acumulado: String,
    fila: Vec<String>,
    mandou_papel: bool,
    pedidos: HashMap<String, EscolhaPermissao>,
}

impl Acp {
    pub fn novo(p: Pedido) -> Self {
        Acp {
            p,
            proximo: 10,
            sessao: None,
            turno: None,
            acumulado: String::new(),
            fila: vec![],
            mandou_papel: false,
            pedidos: HashMap::new(),
        }
    }

    fn pedir(&mut self, metodo: &str, params: Value) -> (i64, Value) {
        self.proximo += 1;
        let id = self.proximo;
        (id, json!({ "jsonrpc": "2.0", "id": id, "method": metodo, "params": params }))
    }

    /// Cada agente da nomes proprios aos modos; so usa um que ele mesmo ofereceu.
    fn modo_pedido(&mut self, l: &Value) -> Option<Value> {
        let quer: &[&str] = match self.p.modo {
            Modo::Edicoes | Modo::Automatico => &["autoedit", "auto_edit", "acceptedits", "accept-edits"],
            Modo::Planejar => &["plan"],
            Modo::Perguntar => return None,
        };
        let id = l
            .pointer("/result/modes/availableModes")?
            .as_array()?
            .iter()
            .map(|m| texto(m, "/id"))
            .find(|m| quer.contains(&m.to_lowercase().as_str()))?;
        let s = self.sessao.clone();
        Some(self.pedir("session/set_mode", json!({ "sessionId": s, "modeId": id })).1)
    }

    fn abrir_sessao(&self, id: i64, tentar_retomar: bool) -> Value {
        if tentar_retomar {
            if let Some(s) = &self.p.retomar {
                return json!({
                    "jsonrpc": "2.0",
                    "id": id,
                    "method": "session/load",
                    "params": { "sessionId": s, "cwd": self.p.pasta, "mcpServers": self.servidores() }
                });
            }
        }
        json!({
            "jsonrpc": "2.0",
            "id": id,
            "method": "session/new",
            "params": { "cwd": self.p.pasta, "mcpServers": self.servidores() }
        })
    }

    fn servidores(&self) -> Value {
        match (&self.p.ferramentas, &self.p.remoto) {
            (Some(f), None) => {
                json!([{ "name": "concat", "command": f.comando, "args": f.args, "env": f.ambiente.iter().map(|(n, v)| json!({ "name": n, "value": v })).collect::<Vec<_>>() }])
            }
            _ => json!([]),
        }
    }

    fn enviar_turno(&mut self, t: &str) -> Value {
        let s = self.sessao.clone().unwrap_or_default();
        let corpo = if !self.mandou_papel {
            self.mandou_papel = true;
            match self.p.papel.as_deref() {
                Some(papel) if !papel.trim().is_empty() => format!("[Papel do agente]\n{papel}\n\n{t}"),
                _ => t.to_string(),
            }
        } else {
            t.to_string()
        };
        self.acumulado.clear();
        let (id, msg) = self.pedir(
            "session/prompt",
            json!({ "sessionId": s, "prompt": [{ "type": "text", "text": corpo }] }),
        );
        self.turno = Some(id);
        msg
    }

    fn parece_limite(msg: &str) -> bool {
        let m = msg.to_lowercase();
        m.contains("rate limit")
            || m.contains("quota")
            || m.contains("usage limit")
            || m.contains("limit exceeded")
            || m.contains("resource_exhausted")
            || m.contains("429")
    }
}

fn mudancas(tc: &Value) -> Vec<Mudanca> {
    tc["content"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|c| c["type"] == "diff")
        .map(|c| {
            let (arquivo, novo) = (texto(c, "/path"), texto(c, "/newText"));
            match c["oldText"].as_str() {
                Some(velho) => Mudanca {
                    arquivo,
                    trocas: vec![(velho.into(), novo)],
                    ..Default::default()
                },
                None => Mudanca {
                    arquivo,
                    inteiro: Some(novo),
                    ..Default::default()
                },
            }
        })
        .collect()
}

impl Protocolo for Acp {
    fn inicio(&mut self) -> Vec<Value> {
        vec![json!({
            "jsonrpc": "2.0",
            "id": INICIO,
            "method": "initialize",
            "params": {
                "protocolVersion": 1,
                "clientCapabilities": {},
                "clientInfo": { "name": "concat", "title": "Concat", "version": env!("CARGO_PKG_VERSION") }
            }
        })]
    }

    fn ler(&mut self, l: &Value) -> Passo {
        let Some(m) = l["method"].as_str() else {
            let id = l["id"].as_i64();
            if id == Some(INICIO) {
                if let Some(e) = l.get("error") {
                    return vec![Evento::Fim { erro: Some(erro_texto(e)) }].into();
                }
                return Passo {
                    eventos: vec![],
                    mandar: vec![self.abrir_sessao(ABRIR, true)],
                };
            }
            if id == Some(ABRIR) || id == Some(ABRIR_NOVA) {
                if let Some(e) = l.get("error") {
                    if id == Some(ABRIR) && self.p.retomar.is_some() {
                        self.p.retomar = None;
                        return Passo {
                            eventos: vec![],
                            mandar: vec![self.abrir_sessao(ABRIR_NOVA, false)],
                        };
                    }
                    return vec![Evento::Fim { erro: Some(erro_texto(e)) }].into();
                }
                let s = {
                    let novo = texto(l, "/result/sessionId");
                    if novo.is_empty() {
                        self.p.retomar.clone().unwrap_or_else(|| "acp".into())
                    } else {
                        novo
                    }
                };
                self.sessao = Some(s.clone());
                let fila = std::mem::take(&mut self.fila);
                let mut mandar: Vec<Value> = self.modo_pedido(l).into_iter().collect();
                mandar.extend(fila.iter().map(|t| self.enviar_turno(t)));
                let modelos = opcoes(&l["result"]["models"]["availableModels"], "/modelId", "/name", "/description");
                let mut eventos = vec![Evento::Pronto { sessao: s }];
                if !modelos.is_empty() {
                    eventos.push(Evento::Sabe { comandos: vec![], modelos });
                }
                return Passo { eventos, mandar };
            }
            if id.is_some() && id == self.turno {
                self.turno = None;
                let mut eventos = vec![];
                let texto_final = std::mem::take(&mut self.acumulado);
                if !texto_final.trim().is_empty() {
                    eventos.push(Evento::Mensagem {
                        id: format!("acp-{}", id.unwrap_or(0)),
                        texto: texto_final,
                    });
                }
                if let Some(e) = l.get("error") {
                    let msg = erro_texto(e);
                    if Self::parece_limite(&msg) {
                        eventos.push(Evento::Limite { volta: None });
                        eventos.push(Evento::Fim { erro: None });
                    } else {
                        eventos.push(Evento::Fim { erro: Some(msg) });
                    }
                } else {
                    eventos.push(Evento::Fim { erro: None });
                }
                return eventos.into();
            }
            if let Some(e) = l.get("error") {
                return vec![Evento::Fim { erro: Some(erro_texto(e)) }].into();
            }
            return Passo::default();
        };

        let p = &l["params"];
        if !l["id"].is_null() {
            if m != "session/request_permission" {
                return Passo {
                    eventos: vec![],
                    mandar: vec![json!({
                        "jsonrpc": "2.0",
                        "id": l["id"],
                        "error": { "code": -32601, "message": "O Concat nao atende este pedido" }
                    })],
                };
            }
            let opcoes = p["options"].as_array().cloned().unwrap_or_default();
            let acha = |prefixo: &str| {
                opcoes.iter().find_map(|o| {
                    let k = o["kind"].as_str().unwrap_or_default();
                    k.starts_with(prefixo).then(|| texto(o, "/optionId")).filter(|s| !s.is_empty())
                })
            };
            let sempre = acha("allow_always");
            let sim = acha("allow_once")
                .or_else(|| acha("allow"))
                .or_else(|| opcoes.first().map(|o| texto(o, "/optionId")).filter(|s| !s.is_empty()));
            let nao = acha("reject").or_else(|| opcoes.last().map(|o| texto(o, "/optionId")).filter(|s| !s.is_empty()));
            let req_key = format!("acp-{}", l["id"]);
            self.pedidos.insert(
                req_key.clone(),
                EscolhaPermissao {
                    req_id: l["id"].clone(),
                    sim,
                    sempre: sempre.clone(),
                    nao,
                },
            );
            let tc = &p["toolCall"];
            let nome = {
                let k = texto(tc, "/kind");
                if k.is_empty() {
                    let t = texto(tc, "/title");
                    if t.is_empty() { "Ferramenta".into() } else { t }
                } else {
                    normaliza_ferramenta(&k)
                }
            };
            let alvo_txt = {
                let a = alvo(&tc["rawInput"]);
                if a.is_empty() { texto(tc, "/title") } else { a }
            };
            return vec![Evento::Permissao {
                id: req_key,
                nome,
                alvo: alvo_txt,
                motivo: String::new(),
                mudancas: mudancas(tc),
                sempre: sempre.is_some(),
            }]
            .into();
        }

        if m == "session/update" {
            let u = &p["update"];
            let tipo = u["sessionUpdate"].as_str().or_else(|| u["type"].as_str()).unwrap_or_default();
            match tipo {
                "agent_message_chunk" | "agentMessage" => {
                    let pedaco = extrai_texto_conteudo(u);
                    if pedaco.is_empty() {
                        return Passo::default();
                    }
                    self.acumulado.push_str(&pedaco);
                    let id = format!("acp-{}", self.turno.unwrap_or(0));
                    return vec![Evento::Pedaco { id, texto: pedaco }].into();
                }
                "available_commands_update" => {
                    return vec![Evento::Sabe {
                        comandos: opcoes(&u["availableCommands"], "/name", "/input/hint", "/description"),
                        modelos: vec![],
                    }]
                    .into();
                }
                "tool_call" | "toolCall" => {
                    let id = texto(u, "/toolCallId");
                    let nome = {
                        let k = texto(u, "/kind");
                        if k.is_empty() {
                            texto(u, "/title")
                        } else {
                            normaliza_ferramenta(&k)
                        }
                    };
                    let alvo_txt = {
                        let a = alvo(&u["rawInput"]);
                        if a.is_empty() { texto(u, "/title") } else { a }
                    };
                    return vec![Evento::Acao { id, nome, alvo: alvo_txt }].into();
                }
                "tool_call_update" | "toolCallUpdate" => {
                    let st = texto(u, "/status");
                    if st == "completed" || st == "failed" {
                        return vec![Evento::AcaoFim {
                            id: texto(u, "/toolCallId"),
                            ok: st == "completed",
                        }]
                        .into();
                    }
                }
                _ => {}
            }
        }
        Passo::default()
    }

    fn dizer(&mut self, t: &str, _: &[Anexo]) -> Vec<Value> {
        if self.sessao.is_some() {
            vec![self.enviar_turno(t)]
        } else {
            self.fila.push(t.into());
            vec![]
        }
    }

    fn lembrar(&mut self, l: &Value) {
        if l.get("method").is_none() {
            self.pedidos.retain(|_, p| p.req_id != l["id"]);
        } else if let Some(n) = l["id"].as_i64() {
            self.proximo = self.proximo.max(n);
            if l["method"] == "session/prompt" {
                self.turno = Some(n);
                self.mandou_papel = true;
            }
        }
    }

    fn espera(&self, id: &str) -> bool {
        self.pedidos.contains_key(id)
    }

    fn responder(&mut self, id: &str, sim: bool, sempre: bool) -> Vec<Value> {
        let Some(p) = self.pedidos.remove(id) else { return vec![] };
        let escolhido = match (sim, sempre) {
            (true, true) => p.sempre.or(p.sim),
            (true, false) => p.sim,
            _ => p.nao,
        };
        let outcome = match escolhido {
            Some(opt) => json!({ "outcome": "selected", "optionId": opt }),
            None => json!({ "outcome": "cancelled" }),
        };
        vec![json!({ "jsonrpc": "2.0", "id": p.req_id, "result": { "outcome": outcome } })]
    }

    fn parar(&mut self) -> Vec<Value> {
        let Some(s) = self.sessao.clone() else { return vec![] };
        vec![json!({ "jsonrpc": "2.0", "method": "session/cancel", "params": { "sessionId": s } })]
    }
}

fn erro_texto(e: &Value) -> String {
    let m = texto(e, "/message");
    if !m.is_empty() {
        return m;
    }
    e.as_str().unwrap_or("Erro no agente").to_string()
}

fn extrai_texto_conteudo(u: &Value) -> String {
    if let Some(s) = u.pointer("/content/text").and_then(Value::as_str) {
        return s.into();
    }
    if let Some(s) = u.get("content").and_then(Value::as_str) {
        return s.into();
    }
    if let Some(s) = u.get("text").and_then(Value::as_str) {
        return s.into();
    }
    String::new()
}

fn normaliza_ferramenta(kind: &str) -> String {
    match kind {
        "execute" | "terminal" => "Bash".into(),
        "read" => "Read".into(),
        "edit" | "delete" | "move" => "Edit".into(),
        "search" => "Grep".into(),
        "fetch" => "WebFetch".into(),
        outro => outro.into(),
    }
}

#[cfg(test)]
mod testes {
    use super::*;
    use crate::Agente;

    fn novo() -> Acp {
        Acp::novo(Pedido {
            agente: Agente::Gemini,
            pasta: "/p".into(),
            conta: None,
            modelo: None,
            retomar: None,
            papel: None,
            modo: Modo::Perguntar,
            anexos: None,
            ferramentas: None,
            remoto: None,
        })
    }

    #[test]
    fn abre_sessao_e_envia_fila() {
        let mut a = novo();
        assert_eq!(a.inicio()[0]["method"], "initialize");
        assert!(a.dizer("oi", &[]).is_empty());
        let p1 = a.ler(&json!({"jsonrpc":"2.0","id":0,"result":{"protocolVersion":1}}));
        assert_eq!(p1.mandar[0]["method"], "session/new");
        let p2 = a.ler(&json!({"jsonrpc":"2.0","id":1,"result":{"sessionId":"s1"}}));
        assert_eq!(p2.eventos, [Evento::Pronto { sessao: "s1".into() }]);
        assert_eq!(p2.mandar[0]["method"], "session/prompt");
        assert_eq!(p2.mandar[0]["params"]["sessionId"], "s1");
    }

    #[test]
    fn acumula_pedacos_e_fecha_mensagem_no_fim() {
        let mut a = novo();
        a.ler(&json!({"id":0,"result":{}}));
        a.ler(&json!({"id":1,"result":{"sessionId":"s1"}}));
        let req = a.dizer("ola", &[]);
        let turno_id = req[0]["id"].as_i64().unwrap();
        let e1 = a.ler(&json!({"method":"session/update","params":{"sessionId":"s1","update":{"sessionUpdate":"agent_message_chunk","content":{"type":"text","text":"Oi "}}}})).eventos;
        let e2 = a.ler(&json!({"method":"session/update","params":{"sessionId":"s1","update":{"sessionUpdate":"agent_message_chunk","content":{"type":"text","text":"mundo"}}}})).eventos;
        assert_eq!(
            e1,
            [Evento::Pedaco {
                id: format!("acp-{turno_id}"),
                texto: "Oi ".into()
            }]
        );
        assert_eq!(
            e2,
            [Evento::Pedaco {
                id: format!("acp-{turno_id}"),
                texto: "mundo".into()
            }]
        );
        let fim = a.ler(&json!({"id":turno_id,"result":{"stopReason":"end_turn"}})).eventos;
        assert_eq!(
            fim,
            [
                Evento::Mensagem {
                    id: format!("acp-{turno_id}"),
                    texto: "Oi mundo".into()
                },
                Evento::Fim { erro: None }
            ]
        );
    }

    #[test]
    fn permissao_escolhe_opcao_certa() {
        let mut a = novo();
        let ev = a
            .ler(&json!({
                "jsonrpc":"2.0","id":9,"method":"session/request_permission",
                "params":{
                    "toolCall":{"toolCallId":"t1","title":"npm test","kind":"execute"},
                    "options":[{"optionId":"allow_once","kind":"allow_once"},{"optionId":"reject_once","kind":"reject_once"}]
                }
            }))
            .eventos;
        let Evento::Permissao { id, nome, alvo, .. } = &ev[0] else {
            panic!()
        };
        assert_eq!(nome, "Bash");
        assert_eq!(alvo, "npm test");
        let resp = a.responder(id, true, false);
        assert_eq!(resp[0]["id"], 9);
        assert_eq!(resp[0]["result"]["outcome"]["optionId"], "allow_once");
    }

    #[test]
    fn erro_de_cota_vira_limite() {
        let mut a = novo();
        a.ler(&json!({"id":0,"result":{}}));
        a.ler(&json!({"id":1,"result":{"sessionId":"s1"}}));
        let turno_id = a.dizer("teste", &[])[0]["id"].as_i64().unwrap();
        let ev = a
            .ler(&json!({"id":turno_id,"error":{"code":429,"message":"Quota limit exceeded"}}))
            .eventos;
        assert_eq!(ev, [Evento::Limite { volta: None }, Evento::Fim { erro: None }]);
    }
}
