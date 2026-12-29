//! Claude Code em `stream-json`. As permissoes chegam por `control_request`.
use crate::{Anexo, Evento, Janela, Modo, Mudanca, Passo, Pedido, Protocolo, Uso, alvo, opcoes, texto};
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    time::{Duration, Instant},
};

const fn nome_do_modo(m: Modo) -> &'static str {
    match m {
        Modo::Perguntar => "default",
        Modo::Edicoes => "acceptEdits",
        Modo::Planejar => "plan",
        Modo::Automatico => "auto",
    }
}
fn modo_de(n: &str) -> Option<Modo> {
    Some(match n {
        "default" | "manual" => Modo::Perguntar,
        "acceptEdits" => Modo::Edicoes,
        "plan" => Modo::Planejar,
        "auto" => Modo::Automatico,
        _ => return None,
    })
}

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
        nome_do_modo(p.modo),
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
            // Quem pergunta e a ferramenta do Concat, que aparece na conversa.
            "--disallowedTools".into(),
            "AskUserQuestion".into(),
        ]);
    }
    for (k, v) in [
        ("--model", &p.modelo),
        ("--resume", &p.retomar),
        ("--append-system-prompt", &p.papel),
        ("--add-dir", &p.anexos),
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
    pedidos: HashMap<String, (Value, Value)>,
    contador: u32,
    avisou: bool,
    /// Aviso que o proprio Claude Code escreveu no lugar da resposta, em ingles.
    aviso: String,
    mediu: Option<Instant>,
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
            "system" if l["subtype"] == "init" => {
                let mut e = vec![Evento::Pronto {
                    sessao: texto(l, "/session_id"),
                }];
                e.extend(modo_de(&texto(l, "/permissionMode")).map(|modo| Evento::Modo { modo }));
                e.into()
            }
            "control_response" => {
                let r = &l["response"]["response"];
                match texto(l, "/response/request_id").split('-').next() {
                    Some("inicio") => {
                        let mut comandos = opcoes(&r["commands"], "/name", "/argumentHint", "/description");
                        // Os que so fazem sentido no terminal do Claude Code.
                        comandos.retain(|c| {
                            !matches!(
                                c.id.as_str(),
                                "clear" | "exit" | "login" | "logout" | "help" | "config" | "status" | "doctor"
                            )
                        });
                        vec![Evento::Sabe {
                            comandos,
                            modelos: opcoes(&r["models"], "/value", "/displayName", "/description"),
                        }]
                        .into()
                    }
                    Some("uso") if l["response"]["subtype"] == "success" => vec![Evento::Janelas(uso_de(r))].into(),
                    Some("modo") => modo_de(&texto(r, "/mode"))
                        .map(|modo| Evento::Modo { modo })
                        .into_iter()
                        .collect::<Vec<_>>()
                        .into(),
                    _ => Passo::default(),
                }
            }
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
                if l.pointer("/message/model").is_some_and(|m| m == "<synthetic>") {
                    self.aviso = texto(l, "/message/content/0/text");
                    return Passo::default();
                }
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
                let aviso = std::mem::take(&mut self.aviso);
                let mut eventos = vec![];
                let erro = (ruim && !limite).then(|| {
                    let r = texto(l, "/result");
                    let r = [r, aviso.clone(), texto(l, "/subtype")]
                        .into_iter()
                        .find(|x| !x.is_empty())
                        .unwrap_or_default();
                    let (t, sem_plano) = em_portugues(&r);
                    if sem_plano {
                        eventos.push(Evento::SemPlano);
                    }
                    t
                });
                if erro.is_none() && !limite && !aviso.is_empty() && aviso != "No response requested." {
                    eventos.push(Evento::Mensagem {
                        id: "aviso".into(),
                        texto: aviso,
                    });
                }
                eventos.push(Evento::Fim { erro });
                // A barra de uso acompanha o trabalho sem perguntar a cada instante.
                let mandar = if self.mediu.is_none_or(|q| q.elapsed() > Duration::from_secs(60)) {
                    self.mediu = Some(Instant::now());
                    self.contador += 1;
                    vec![pede_uso(&format!("uso-{}", self.contador))]
                } else {
                    vec![]
                };
                Passo { eventos, mandar }
            }
            _ => Passo::default(),
        }
    }

    fn dizer(&mut self, t: &str, anexos: &[Anexo]) -> Vec<Value> {
        let mut c: Vec<Value> = anexos
            .iter()
            .filter_map(|a| {
                let d = a.dados.as_ref()?;
                Some(json!({ "type": "image", "source": { "type": "base64", "media_type": a.tipo, "data": d } }))
            })
            .collect();
        c.push(json!({ "type": "text", "text": t }));
        vec![json!({ "type": "user", "message": { "role": "user", "content": c } })]
    }
    fn mudar_modo(&mut self, m: Modo) -> Option<Vec<Value>> {
        self.contador += 1;
        Some(vec![
            json!({ "type": "control_request", "request_id": format!("modo-{}", self.contador), "request": { "subtype": "set_permission_mode", "mode": nome_do_modo(m) } }),
        ])
    }

    fn responder(&mut self, id: &str, sim: bool, sempre: bool) -> Vec<Value> {
        let Some((entrada, regras)) = self.pedidos.remove(id) else {
            return vec![];
        };
        let r = if sim && sempre {
            json!({ "behavior": "allow", "updatedInput": entrada, "updatedPermissions": regras })
        } else if sim {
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
        // A regra vale so ate a conversa fechar: nada fica escrito nas configuracoes da pessoa.
        let regras: Vec<Value> = r["permission_suggestions"]
            .as_array()
            .filter(|_| r["suppress_always_allow_rule"] != true)
            .into_iter()
            .flatten()
            .filter(|s| s["type"] == "addRules" || s["type"] == "addDirectories")
            .cloned()
            .map(|mut s| {
                s["destination"] = json!("session");
                s
            })
            .collect();
        let sempre = !regras.is_empty();
        self.pedidos.insert(id.clone(), (r["input"].clone(), regras.into()));
        vec![Evento::Permissao {
            id,
            nome: texto(r, "/tool_name"),
            // O plano inteiro, para a pessoa ler antes de aprovar.
            alvo: r["input"]["plan"].as_str().map_or_else(|| alvo(&r["input"]), String::from),
            motivo: match r["decision_reason_type"].as_str() {
                Some("workingDir") => "Fica fora da pasta do projeto",
                Some("sandboxOverride") => "Precisa sair da área isolada",
                Some("safetyCheck") => "Mexe num lugar protegido",
                Some("classifier") => "Pareceu arriscado para fazer sozinho",
                Some("hook") => "Uma regra do projeto pediu para confirmar",
                _ => "",
            }
            .into(),
            mudancas: mudancas(&r["input"]),
            sempre,
        }]
        .into()
    }
}
/// O uso do plano, pelo mesmo caminho do `/usage`. O token nunca passa por aqui.
pub(crate) fn pede_uso(id: &str) -> Value {
    json!({ "type": "control_request", "request_id": id, "request": { "subtype": "get_usage", "skip_behaviors": true } })
}
pub(crate) fn uso_de(r: &Value) -> Uso {
    let l = &r["rate_limits"];
    let mut janelas: Vec<Janela> = [
        ("five_hour", "5 horas"),
        ("seven_day", "Semana"),
        ("seven_day_opus", "Semana, Opus"),
        ("seven_day_sonnet", "Semana, Sonnet"),
    ]
    .into_iter()
    .filter_map(|(k, nome)| {
        Some(Janela {
            nome: nome.into(),
            usado: l[k]["utilization"].as_f64()?.round().clamp(0.0, 100.0) as u8,
            volta: hora(&l[k]["resets_at"]),
        })
    })
    .collect();
    janelas.dedup_by(|a, b| a.nome == b.nome);
    Uso {
        plano: r["subscription_type"].as_str().map(String::from),
        janelas,
    }
}
fn hora(v: &Value) -> Option<i64> {
    chrono::DateTime::parse_from_rfc3339(v.as_str()?).ok().map(|d| d.timestamp())
}
/// Os avisos que o Claude Code escreve em ingles. O segundo valor diz se a conta nao tem plano.
fn em_portugues(t: &str) -> (String, bool) {
    let b = t.to_lowercase();
    let tem = |v: &[&str]| v.iter().any(|x| b.contains(x));
    if tem(&[
        "does not have access to claude",
        "subscription",
        "disabled organization",
        "no active plan",
    ]) {
        return (
            "Esta conta não tem um plano que sirva para o Claude Code. Escolha outra conta.".into(),
            true,
        );
    }
    let r = if tem(&["/login", "oauth token", "invalid api key", "authentication_error", "401"]) {
        "O login desta conta venceu. Entre de novo em Contas."
    } else if tem(&["overloaded", "529"]) {
        "O Claude está sobrecarregado agora. Tente de novo em instantes."
    } else if tem(&[
        "connection error",
        "enotfound",
        "econnrefused",
        "etimedout",
        "fetch failed",
        "network",
    ]) {
        "Sem conexão com o Claude. Confira a internet e tente de novo."
    } else if tem(&["prompt is too long", "context window"]) {
        "A conversa ficou longa demais. Comece uma nova para seguir."
    } else if tem(&["error_during_execution"]) {
        "Parou no meio do trabalho."
    } else if tem(&["error_max_turns"]) {
        "Chegou ao máximo de passos de uma vez."
    } else {
        t
    };
    (r.into(), false)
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
        let r = c.responder("r1", true, false);
        assert_eq!(r[0]["response"]["response"]["updatedInput"]["timeout"], 5);
        assert!(c.responder("r1", true, false).is_empty(), "uma resposta so por pedido");
    }
    #[test]
    fn sempre_vale_so_nesta_conversa() {
        let mut c = Claude::default();
        let e = ev(
            &mut c,
            json!({"type":"control_request","request_id":"r","request":{"subtype":"can_use_tool","tool_name":"Bash","decision_reason":"This command requires approval","input":{"command":"npm test"},"permission_suggestions":[{"type":"addRules","destination":"localSettings","behavior":"allow","rules":[]},{"type":"setMode","mode":"acceptEdits","destination":"session"}]}}),
        );
        assert!(
            matches!(&e[0], Evento::Permissao { sempre: true, motivo, .. } if motivo.is_empty()),
            "motivo em ingles nao aparece"
        );
        let r = &c.responder("r", true, true)[0]["response"]["response"]["updatedPermissions"];
        assert_eq!((r.as_array().unwrap().len(), &r[0]["destination"]), (1, &json!("session")));
    }
    #[test]
    fn aviso_em_ingles_vira_um_so_em_portugues() {
        let mut c = Claude::default();
        assert!(ev(&mut c, json!({"type":"assistant","message":{"id":"x","model":"<synthetic>","content":[{"type":"text","text":"Your account does not have access to Claude Code."}]}})).is_empty());
        let e = ev(
            &mut c,
            json!({"type":"result","is_error":true,"result":"Your account does not have access to Claude Code."}),
        );
        assert_eq!(e[0], Evento::SemPlano);
        assert!(matches!(&e[1], Evento::Fim { erro: Some(t) } if t.starts_with("Esta conta")));
    }
    #[test]
    fn le_o_uso_do_plano() {
        let u = uso_de(
            &json!({"subscription_type":"max","rate_limits":{"five_hour":{"utilization":42.4,"resets_at":"2026-01-01T00:00:00+00:00"},"seven_day":{"utilization":null,"resets_at":null}}}),
        );
        assert_eq!(
            u.janelas,
            [Janela {
                nome: "5 horas".into(),
                usado: 42,
                volta: Some(1_767_225_600)
            }]
        );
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
