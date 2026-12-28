//! Claude Code em `stream-json`. As permissoes chegam por `control_request`.
use crate::{Evento, Mudanca, Passo, Pedido, Protocolo, alvo, texto};
use serde_json::{Value, json};
use std::collections::HashMap;

pub fn argumentos(p: &Pedido) -> Vec<String> {
    let mut a: Vec<String> = [
        "-p",
        "--input-format",
        "stream-json",
        "--output-format",
        "stream-json",
        "--verbose",
        "--include-partial-messages",
        "--permission-prompt-tool",
        "stdio",
        "--permission-mode",
        if p.solto { "acceptEdits" } else { "default" },
    ]
    .map(String::from)
    .to_vec();
    // A senha das ferramentas fica num arquivo da pessoa, nunca na linha de comando.
    if let (Some(f), None) = (&p.ferramentas, &p.remoto) {
        a.extend([
            "--mcp-config".into(),
            f.guarda.to_string_lossy().into(),
            "--allowedTools".into(),
            "mcp__concat".into(),
        ]);
    }
    for (k, v) in [
        ("--model", &p.modelo),
        ("--resume", &p.retomar),
        ("--append-system-prompt", &p.papel),
    ] {
        if let Some(v) = v {
            a.push(k.into());
            a.push(v.clone());
        }
    }
    a
}

#[derive(Default)]
pub struct Claude {
    atual: String,
    pedidos: HashMap<String, Value>,
    contador: u32,
    avisou: bool,
}

impl Protocolo for Claude {
    fn inicio(&mut self) -> Vec<Value> {
        vec![json!({ "type": "control_request", "request_id": "inicio", "request": { "subtype": "initialize" } })]
    }

    fn ler(&mut self, l: &Value) -> Passo {
        // Conversa de um agente dentro do agente: nao entra na tela principal.
        if l.get("parent_tool_use_id").is_some_and(|v| !v.is_null()) {
            return Passo::default();
        }
        match l["type"].as_str().unwrap_or_default() {
            "system" if l["subtype"] == "init" => vec![Evento::Pronto {
                sessao: texto(l, "/session_id"),
            }]
            .into(),
            "stream_event" => match l.pointer("/event/type").and_then(Value::as_str) {
                Some("message_start") => {
                    self.atual = texto(l, "/event/message/id");
                    Passo::default()
                }
                Some("content_block_delta") if l.pointer("/event/delta/type").is_some_and(|t| t == "text_delta") => vec![Evento::Pedaco {
                    id: self.atual.clone(),
                    texto: texto(l, "/event/delta/text"),
                }]
                .into(),
                _ => Passo::default(),
            },
            "assistant" => {
                let id = texto(l, "/message/id");
                let mut e = vec![];
                for b in l.pointer("/message/content").and_then(Value::as_array).into_iter().flatten() {
                    match b["type"].as_str() {
                        Some("text") => e.push(Evento::Mensagem {
                            id: id.clone(),
                            texto: texto(b, "/text"),
                        }),
                        Some("tool_use") => e.push(Evento::Acao {
                            id: texto(b, "/id"),
                            nome: texto(b, "/name"),
                            alvo: alvo(&b["input"]),
                        }),
                        _ => {}
                    }
                }
                e.into()
            }
            "user" => l
                .pointer("/message/content")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .filter(|b| b["type"] == "tool_result")
                .map(|b| Evento::AcaoFim {
                    id: texto(b, "/tool_use_id"),
                    ok: b["is_error"] != true,
                })
                .collect::<Vec<_>>()
                .into(),
            "rate_limit_event" => {
                let i = &l["rate_limit_info"];
                let volta = i["resetsAt"].as_i64();
                if i["status"] == "rejected" {
                    self.avisou = true;
                    return vec![Evento::Limite { volta }].into();
                }
                match i["utilization"].as_f64() {
                    Some(u) => vec![Evento::Uso {
                        usado: (u * 100.0).round().clamp(0.0, 100.0) as u8,
                        volta,
                    }]
                    .into(),
                    None => Passo::default(),
                }
            }
            "control_request" => self.controle(l),
            "result" => {
                let ruim = l["is_error"] == true;
                let limite = std::mem::take(&mut self.avisou);
                let erro = (ruim && !limite).then(|| {
                    let r = texto(l, "/result");
                    if r.is_empty() { texto(l, "/subtype") } else { r }
                });
                vec![Evento::Fim { erro }].into()
            }
            _ => Passo::default(),
        }
    }

    fn dizer(&mut self, t: &str) -> Vec<Value> {
        vec![json!({ "type": "user", "message": { "role": "user", "content": [{ "type": "text", "text": t }] } })]
    }

    fn responder(&mut self, id: &str, sim: bool) -> Vec<Value> {
        let Some(entrada) = self.pedidos.remove(id) else { return vec![] };
        let r = if sim {
            json!({ "behavior": "allow", "updatedInput": entrada })
        } else {
            json!({ "behavior": "deny", "message": "A pessoa recusou." })
        };
        vec![resposta(id, r)]
    }

    fn lembrar(&mut self, l: &Value) {
        if let Some(id) = l.pointer("/response/request_id").and_then(Value::as_str) {
            self.pedidos.remove(id);
        }
    }
    fn espera(&self, id: &str) -> bool {
        self.pedidos.contains_key(id)
    }
    fn parar(&mut self) -> Vec<Value> {
        self.contador += 1;
        vec![json!({ "type": "control_request", "request_id": format!("parar-{}", self.contador), "request": { "subtype": "interrupt" } })]
    }
}

impl Claude {
    fn controle(&mut self, l: &Value) -> Passo {
        let (id, r) = (texto(l, "/request_id"), &l["request"]);
        if r["subtype"] != "can_use_tool" {
            // Pedido que nao conhecemos: responder erro, senao o Claude Code espera para sempre.
            return Passo {
                eventos: vec![],
                mandar: vec![
                    json!({ "type": "control_response", "response": { "subtype": "error", "request_id": id, "error": "O Concat nao atende este pedido" } }),
                ],
            };
        }
        self.pedidos.insert(id.clone(), r["input"].clone());
        vec![Evento::Permissao {
            id,
            nome: texto(r, "/tool_name"),
            alvo: alvo(&r["input"]),
            motivo: texto(r, "/decision_reason"),
            mudancas: mudancas(&r["input"]),
        }]
        .into()
    }
}
fn mudancas(e: &Value) -> Vec<Mudanca> {
    let arquivo = texto(e, "/file_path");
    if arquivo.is_empty() {
        return vec![];
    }
    let troca = |v: &Value| (texto(v, "/old_string"), texto(v, "/new_string"));
    if let Some(c) = e["content"].as_str() {
        return vec![Mudanca {
            arquivo,
            inteiro: Some(c.into()),
            ..Default::default()
        }];
    }
    let trocas = match e["edits"].as_array() {
        Some(v) => v.iter().map(troca).collect(),
        None if e["old_string"].is_string() => vec![troca(e)],
        None => return vec![],
    };
    vec![Mudanca {
        arquivo,
        trocas,
        ..Default::default()
    }]
}
fn resposta(id: &str, r: Value) -> Value {
    json!({ "type": "control_response", "response": { "subtype": "success", "request_id": id, "response": r } })
}

#[cfg(test)]
mod testes {
    use super::*;
    fn ev(c: &mut Claude, v: Value) -> Vec<Evento> {
        c.ler(&v).eventos
    }
    #[test]
    fn texto_chega_aos_pedacos_e_inteiro() {
        let mut c = Claude::default();
        ev(
            &mut c,
            json!({"type":"stream_event","event":{"type":"message_start","message":{"id":"m1"}}}),
        );
        assert_eq!(
            ev(
                &mut c,
                json!({"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"Oi"}}})
            ),
            [Evento::Pedaco {
                id: "m1".into(),
                texto: "Oi".into()
            }]
        );
        assert_eq!(
            ev(
                &mut c,
                json!({"type":"assistant","message":{"id":"m1","content":[{"type":"text","text":"Oi."},{"type":"tool_use","id":"t1","name":"Bash","input":{"command":"ls"}}]}})
            ),
            [
                Evento::Mensagem {
                    id: "m1".into(),
                    texto: "Oi.".into()
                },
                Evento::Acao {
                    id: "t1".into(),
                    nome: "Bash".into(),
                    alvo: "ls".into()
                }
            ]
        );
    }
    #[test]
    fn permissao_espera_e_devolve_a_entrada_original() {
        let mut c = Claude::default();
        assert!(
            matches!(&ev(&mut c, json!({"type":"control_request","request_id":"r1","request":{"subtype":"can_use_tool","tool_name":"Bash","input":{"command":"rm x","timeout":5}}}))[..], [Evento::Permissao { alvo, .. }] if alvo == "rm x")
        );
        let r = c.responder("r1", true);
        assert_eq!(r[0]["response"]["response"]["updatedInput"]["timeout"], 5);
        assert!(c.responder("r1", true).is_empty(), "uma resposta so por pedido");
    }
    #[test]
    fn mostra_o_que_vai_mudar_antes() {
        let mut c = Claude::default();
        let e = ev(
            &mut c,
            json!({"type":"control_request","request_id":"r","request":{"subtype":"can_use_tool","tool_name":"Edit","input":{"file_path":"/p/a.ts","old_string":"um","new_string":"dois"}}}),
        );
        assert!(matches!(&e[0], Evento::Permissao { mudancas, .. } if mudancas[0].trocas == [("um".to_string(), "dois".to_string())]));
        assert!(c.espera("r"));
        c.lembrar(&resposta("r", json!({})));
        assert!(!c.espera("r"));
    }
    #[test]
    fn pedido_desconhecido_nao_trava() {
        assert_eq!(
            Claude::default()
                .ler(&json!({"type":"control_request","request_id":"z","request":{"subtype":"novo"}}))
                .mandar[0]["response"]["subtype"],
            "error"
        );
    }
    #[test]
    fn limite_nao_vira_erro() {
        let mut c = Claude::default();
        assert_eq!(
            ev(
                &mut c,
                json!({"type":"rate_limit_event","rate_limit_info":{"status":"rejected","resetsAt":99}})
            ),
            [Evento::Limite { volta: Some(99) }]
        );
        assert_eq!(
            ev(&mut c, json!({"type":"result","is_error":true,"result":"limit"})),
            [Evento::Fim { erro: None }]
        );
        assert_eq!(
            ev(&mut c, json!({"type":"result","is_error":true,"result":"quebrou"})),
            [Evento::Fim {
                erro: Some("quebrou".into())
            }]
        );
    }
}
