//! Passar trabalho a um agente que ja existe. A pessoa ve o cartao, troca o destino se quiser e decide.
//! Daqui nunca nasce agente: o destino e sempre um que esta na lista.
use crate::estado::{Oficio, Thread};
use crate::ferramentas::{projeto_pedido, textos_de};
use crate::{App, R, conta, dizer_a, nova_conversa, quadro};
use concat_projeto::copia::apelido;
use serde_json::{Value, json};
use tauri::{AppHandle, Emitter, State};

/// Todo projeto tem um, mesmo que a pessoa tenha mudado o nome dele.
fn chama_orquestrador(nome: &str) -> bool {
    apelido(nome) == "orquestrador"
}
/// Quem recebe, pelo id ou pelo nome, sem ligar para acento e maiuscula. Se nao existe, o erro diz quem existe.
fn destino<'a>(oficios: &'a [Oficio], projeto: &str, nome: &str) -> R<&'a Oficio> {
    let daqui: Vec<&Oficio> = oficios.iter().filter(|o| o.projeto == projeto).collect();
    (daqui.iter().find(|o| o.id == nome))
        .or_else(|| daqui.iter().find(|o| o.orquestra && chama_orquestrador(nome)))
        .or_else(|| daqui.iter().find(|o| apelido(&o.nome) == apelido(nome)))
        .copied()
        .ok_or_else(|| {
            let nomes: Vec<&str> = daqui.iter().map(|o| o.nome.as_str()).collect();
            format!("Nao existe {nome} nesse projeto. Quem existe: {}", nomes.join(", "))
        })
}
/// Propor um agente com o nome do orquestrador criaria um segundo, sem as funcoes dele.
pub fn e_o_orquestrador(oficios: &[Oficio], projeto: &str, nome: &str) -> bool {
    chama_orquestrador(nome)
        || oficios
            .iter()
            .any(|o| o.projeto == projeto && o.orquestra && apelido(&o.nome) == apelido(nome))
}
/// A mensagem que chega: o pedido e as tarefas, com o id para quem recebe poder mover cada uma.
fn recado(pedido: &str, tarefas: &[(String, String)]) -> String {
    if tarefas.is_empty() {
        return pedido.into();
    }
    let v: Vec<String> = tarefas.iter().map(|(id, titulo)| format!("- {titulo} ({id})")).collect();
    format!("{pedido}\n\nTarefas do quadro:\n{}", v.join("\n"))
}

/// O agente pediu para encaminhar: confere tudo e poe o cartao na conversa dele. Nada sai antes do sim.
pub fn propor(app: &AppHandle, s: &App, t: &Thread, p: &Value) -> R<Value> {
    let txt = |k: &str| p[k].as_str().unwrap_or("").trim().to_string();
    for k in ["agente", "titulo", "pedido"] {
        if txt(k).is_empty() {
            return Err(format!("Falta {k}"));
        }
    }
    let projeto = projeto_pedido(s, t, &txt("projeto"))?;
    let conversa = Some(txt("conversa")).filter(|c| !c.is_empty());
    let para = {
        let e = s.estado.lock().unwrap();
        let o = destino(&e.oficios, &projeto, &txt("agente"))?;
        if o.id == t.oficio {
            return Err("Esse agente e voce. Diga o projeto e o agente de quem vai receber".into());
        }
        if let Some(c) = &conversa
            && !e.threads.iter().any(|x| x.id == *c && x.oficio == o.id)
        {
            return Err("Essa conversa nao e desse agente. Veja os ids em ver_projeto".into());
        }
        o.id.clone()
    };
    let tarefas = {
        let q = s.quadro.lock().unwrap();
        textos_de(p, "tarefas")?
            .iter()
            .map(|id| {
                q.cartoes
                    .iter()
                    .find(|c| c.id == *id)
                    .map(|c| json!({ "id": c.id, "titulo": c.titulo }))
                    .ok_or_else(|| format!("Nao achei a tarefa {id}. Veja os ids em ver_tarefas"))
            })
            .collect::<R<Vec<Value>>>()?
    };
    conta(
        app,
        &t.id,
        json!({ "de": "encaminha", "id": crate::id(), "encaminha": { "oficio": para, "conversa": conversa, "titulo": txt("titulo"), "pedido": txt("pedido"), "tarefas": tarefas } }),
    );
    Ok(json!("Proposto. A pessoa confere o destino e decide. Nao espere por isso."))
}

/// A pessoa decidiu. No sim, o pedido vai para o agente e a conversa que ela escolheu, e as tarefas ficam ligadas la.
#[tauri::command(async)]
pub fn decidir_encaminhamento(
    app: AppHandle,
    s: State<App>,
    thread: String,
    id: String,
    sim: bool,
    oficio: String,
    conversa: Option<String>,
) -> R<Option<String>> {
    let linhas = crate::conversa(&s.raiz, &thread);
    if linhas.iter().any(|l| l["de"] == "encaminhaFim" && l["id"] == id.as_str()) {
        return Err("Voce ja decidiu essa".into());
    }
    let p = linhas
        .iter()
        .find(|l| l["de"] == "encaminha" && l["id"] == id.as_str())
        .map(|l| l["encaminha"].clone())
        .ok_or("Essa proposta sumiu")?;
    if !sim {
        conta(&app, &thread, json!({ "de": "encaminhaFim", "id": id, "sim": false }));
        return Ok(None);
    }
    let o = s.estado.lock().unwrap().oficios.iter().find(|o| o.id == oficio).cloned();
    let o = o.ok_or("Esse agente nao existe mais. Escolha outro")?;
    let nasce = conversa.is_none();
    let para = match conversa {
        Some(c) if c == thread => return Err("Escolha outra conversa".into()),
        Some(c) if s.thread(&c)?.oficio != o.id => return Err("Essa conversa nao e desse agente".into()),
        Some(c) => c,
        None => nova_conversa(&s, &o.projeto, Some(&o.id), None, p["titulo"].as_str(), Some(thread.clone()))?.id,
    };
    // Tarefa apagada depois da proposta fica de fora, sem erro.
    let tarefas: Vec<(String, String)> = {
        let q = s.quadro.lock().unwrap();
        (p["tarefas"].as_array().into_iter().flatten())
            .filter_map(|x| q.cartoes.iter().find(|c| x["id"] == c.id.as_str()))
            .map(|c| (c.id.clone(), c.titulo.clone()))
            .collect()
    };
    if let Err(m) = dizer_a(&app, &para, &recado(p["pedido"].as_str().unwrap_or(""), &tarefas), &[]) {
        // Nao saiu: a conversa que nasceu so para isto vai embora, e o cartao continua aberto.
        if nasce {
            let _ = crate::tirar_thread(app.clone(), s, para);
        }
        return Err(m);
    }
    let ids: Vec<String> = tarefas.into_iter().map(|(id, _)| id).collect();
    if !ids.is_empty()
        && let Err(m) = quadro::muda(&app, |q| {
            q.ligar(&ids, &para, &o.projeto);
            Ok(())
        })
    {
        conta(&app, &thread, json!({ "de": "aviso", "texto": m, "erro": true }));
    }
    conta(
        &app,
        &thread,
        json!({ "de": "encaminhaFim", "id": id, "sim": true, "conversa": para, "nome": o.nome }),
    );
    let _ = app.emit("estado", ());
    Ok(Some(para))
}

#[cfg(test)]
mod testes {
    use super::*;
    use concat_motor::Agente;
    fn gente() -> Vec<Oficio> {
        let o = |id: &str, projeto: &str, nome: &str, orquestra| Oficio {
            id: id.into(),
            projeto: projeto.into(),
            nome: nome.into(),
            agente: Agente::Claude,
            papel: String::new(),
            gato: 0,
            orquestra,
        };
        vec![
            // Um agente comum com o nome do orquestrador, como os que nasciam por engano.
            o("falso", "loja", "Orquestrador", false),
            o("orq", "loja", "Maestro", true),
            o("doc", "loja", "Documentação", false),
            o("outro", "blog", "Testes", false),
        ]
    }
    #[test]
    fn acha_quem_existe_e_nunca_inventa() {
        let v = gente();
        let id = |n: &str| destino(&v, "loja", n).map(|o| o.id.as_str());
        assert_eq!(id("orquestrador"), Ok("orq"));
        assert_eq!(id("Maestro"), Ok("orq"));
        assert_eq!(id("DOCUMENTACAO"), Ok("doc"));
        assert_eq!(id("falso"), Ok("falso"));
        let erro = id("Testes").unwrap_err();
        assert!(erro.contains("Maestro") && erro.contains("Documentação"), "{erro}");
    }
    #[test]
    fn o_nome_do_orquestrador_nao_vira_agente_novo() {
        let v = gente();
        assert!(e_o_orquestrador(&v, "loja", "Orquestrador") && e_o_orquestrador(&v, "loja", "maestro"));
        assert!(!e_o_orquestrador(&v, "loja", "Testes") && !e_o_orquestrador(&v, "blog", "Maestro"));
    }
    #[test]
    fn o_recado_leva_as_tarefas() {
        assert_eq!(recado("Faça", &[]), "Faça");
        let v = [("t1".to_string(), "Abrir JSON".to_string())];
        assert_eq!(recado("Faça", &v), "Faça\n\nTarefas do quadro:\n- Abrir JSON (t1)");
    }
}
