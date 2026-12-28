//! As ferramentas que o Concat da aos agentes (MCP). O agente abre este mesmo programa com `--ferramentas`,
//! que so liga a entrada dele a uma porta local protegida por senha. Quem atende e o app aberto.
use crate::{App, R, conta, dizer_a, navegador, nova_conversa};
use concat_motor::{Agente, Ferramentas};
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    io::{BufRead, BufReader, Write, copy, stdin, stdout},
    net::{TcpListener, TcpStream},
    path::Path,
    sync::{
        Arc, Mutex,
        mpsc::{Sender, channel},
    },
};
use tauri::{AppHandle, Emitter, Manager, State};

pub struct Porta {
    porta: u16,
    senha: String,
}
/// Perguntas abertas na tela: a resposta destrava o agente que esperava.
#[derive(Default)]
pub struct Perguntas(Mutex<HashMap<String, (String, Sender<Option<String>>)>>);

/// O lado do agente: copia a entrada e a saida para a porta do app e mais nada.
pub fn ponte() -> std::io::Result<()> {
    let v = |n: &str| std::env::var(n).map_err(std::io::Error::other);
    let mut s = TcpStream::connect(("127.0.0.1", v("CONCAT_PORTA")?.parse::<u16>().map_err(std::io::Error::other)?))?;
    writeln!(s, "{} {}", v("CONCAT_SENHA")?, v("CONCAT_CONVERSA")?)?;
    let mut volta = s.try_clone()?;
    std::thread::spawn(move || {
        let _ = copy(&mut stdin(), &mut s);
        let _ = s.shutdown(std::net::Shutdown::Write);
    });
    let mut o = stdout();
    let mut b = [0u8; 8192];
    use std::io::Read;
    loop {
        let n = volta.read(&mut b)?;
        if n == 0 {
            return Ok(());
        }
        o.write_all(&b[..n])?;
        o.flush()?;
    }
}
fn sorteio() -> R<String> {
    use std::hash::{BuildHasher, Hasher, RandomState};
    Ok((0..4)
        .map(|i| {
            let mut h = RandomState::new().build_hasher();
            h.write_u8(i);
            format!("{:016x}", h.finish())
        })
        .collect())
}
pub fn atender(app: &AppHandle) -> R<()> {
    let l = TcpListener::bind(("127.0.0.1", 0)).map_err(|e| e.to_string())?;
    app.manage(Porta {
        porta: l.local_addr().map_err(|e| e.to_string())?.port(),
        senha: sorteio()?,
    });
    let a = app.clone();
    std::thread::spawn(move || {
        for s in l.incoming().flatten() {
            let a = a.clone();
            std::thread::spawn(move || {
                let _ = conversa(&a, s);
            });
        }
    });
    Ok(())
}
/// O que vai para o motor ao abrir uma conversa.
pub fn para(app: &AppHandle, thread: &str, raiz: &Path) -> Option<Ferramentas> {
    let p = app.state::<Porta>();
    let d = raiz.join("ferramentas");
    std::fs::create_dir_all(&d).ok()?;
    Some(Ferramentas {
        comando: std::env::current_exe().ok()?,
        args: vec!["--ferramentas".into()],
        ambiente: vec![
            ("CONCAT_PORTA".into(), p.porta.to_string()),
            ("CONCAT_SENHA".into(), p.senha.clone()),
            ("CONCAT_CONVERSA".into(), thread.into()),
        ],
        guarda: d.join(format!("{thread}.json")),
    })
}

fn conversa(app: &AppHandle, s: TcpStream) -> std::io::Result<()> {
    let mut le = BufReader::new(s.try_clone()?);
    let mut l = String::new();
    le.read_line(&mut l)?;
    let Some((senha, thread)) = l.trim().split_once(' ') else {
        return Ok(());
    };
    if senha != app.state::<Porta>().senha || app.state::<App>().thread(thread).is_err() {
        return Ok(());
    }
    let thread = thread.to_string();
    let escreve = Arc::new(Mutex::new(s));
    for l in le.lines() {
        let Ok(v) = serde_json::from_str::<Value>(&l?) else { continue };
        if v["id"].is_null() {
            continue;
        }
        // Uma pergunta a pessoa pode demorar: cada pedido anda sozinho.
        let (app, thread, escreve) = (app.clone(), thread.clone(), escreve.clone());
        std::thread::spawn(move || {
            let r = match v["method"].as_str().unwrap_or("") {
                "initialize" => {
                    json!({ "result": { "protocolVersion": v["params"]["protocolVersion"].as_str().unwrap_or("2025-06-18"), "capabilities": { "tools": {} }, "serverInfo": { "name": "concat", "version": env!("CARGO_PKG_VERSION") } } })
                }
                "ping" => json!({ "result": {} }),
                "tools/list" => json!({ "result": { "tools": lista() } }),
                "tools/call" => {
                    let (t, erro) = match usa(&app, &thread, v["params"]["name"].as_str().unwrap_or(""), &v["params"]["arguments"]) {
                        Ok(x) => (x, false),
                        Err(e) => (Value::from(e), true),
                    };
                    let c = if let Some(i) = t["imagem"].as_str() {
                        json!({ "type": "image", "data": i, "mimeType": "image/jpeg" })
                    } else {
                        json!({ "type": "text", "text": t.as_str().map(String::from).unwrap_or_else(|| t.to_string()) })
                    };
                    json!({ "result": { "content": [c], "isError": erro } })
                }
                _ => json!({ "error": { "code": -32601, "message": "Nao conheco esse pedido" } }),
            };
            let mut r = r;
            r["jsonrpc"] = json!("2.0");
            r["id"] = v["id"].clone();
            let mut e = escreve.lock().unwrap();
            let _ = writeln!(e, "{r}").and_then(|()| e.flush());
        });
    }
    Ok(())
}

fn lista() -> Value {
    let f = |n: &str, d: &str, p: Value, precisa: &[&str], le: bool| json!({ "name": n, "description": d, "inputSchema": { "type": "object", "properties": p, "required": precisa }, "annotations": { "readOnlyHint": le, "destructiveHint": false, "openWorldHint": false } });
    let t = |d: &str| json!({ "type": "string", "description": d });
    let n = |d: &str| json!({ "type": "integer", "description": d });
    let diz = t("Frase curta, em portugues, que aparece no balao ao lado do ponteiro. Ex.: Entrando com a conta de teste");
    json!([
        f(
            "perguntar",
            "Faz uma pergunta a pessoa e espera a resposta. Use quando falta uma decisao que muda o resultado. Uma pergunta por vez, com opcoes prontas e a sua sugestao primeiro.",
            json!({ "pergunta": t("A pergunta, curta"), "opcoes": { "type": "array", "items": { "type": "string" }, "maxItems": 4 } }),
            &["pergunta"],
            true
        ),
        f(
            "ver_projeto",
            "Lista os agentes do projeto, as conversas de cada um e o que disseram por ultimo.",
            json!({}),
            &[],
            true
        ),
        f(
            "propor_agentes",
            "Propoe agentes novos ou conversas novas. A pessoa ve cada proposta e aceita ou recusa; nada comeca antes disso. Um agente com o mesmo nome de um que existe ganha uma conversa nova.",
            json!({ "agentes": { "type": "array", "minItems": 1, "maxItems": 8, "items": { "type": "object", "required": ["nome", "papel", "titulo", "pedido"], "properties": { "nome": t("O oficio. Ex.: Back-end, Testes, Documentacao"), "papel": t("O que ele faz, em uma frase"), "titulo": t("Nome curto da conversa. Ex.: Frete gratis nao aplica"), "pedido": t("A primeira mensagem para ele, completa e sem depender desta conversa"), "programa": { "type": "string", "enum": Agente::TODOS.map(|a| a.chave()) } } } } }),
            &["agentes"],
            false
        ),
        f(
            "falar_com_agente",
            "Manda uma mensagem para uma conversa que ja existe. Use o id de ver_projeto.",
            json!({ "conversa": t("id da conversa"), "mensagem": t("O pedido, completo") }),
            &["conversa", "mensagem"],
            false
        ),
        f("ver_tarefas", "Mostra o quadro de tarefas da pessoa.", json!({}), &[], true),
        f(
            "anotar_tarefa",
            "Cria tarefas no quadro. Aceita prazo como se fala: 'Revisar contrato sexta 15h'.",
            json!({ "texto": t("Uma tarefa por linha") }),
            &["texto"],
            false
        ),
        f(
            "formatos",
            "Explica os arquivos de slide, imagem, video, planilha e painel que o Concat abre em editores visuais. Leia antes de criar um deles.",
            json!({}),
            &[],
            true
        ),
        f(
            "navegador_abrir",
            "Abre uma pagina no navegador do Concat e devolve o que ha nela. A pessoa ve tudo ao vivo. Paginas de fora desta maquina pedem licenca a ela.",
            json!({ "url": t("Endereco"), "diz": diz }),
            &["url"],
            false
        ),
        f(
            "navegador_ver",
            "Le de novo a pagina aberta. Cada item que da para usar vem com um numero entre colchetes.",
            json!({}),
            &[],
            true
        ),
        f(
            "navegador_clicar",
            "Clica num item.",
            json!({ "item": n("Numero do item"), "diz": diz }),
            &["item", "diz"],
            false
        ),
        f(
            "navegador_escrever",
            "Escreve num campo, trocando o que havia.",
            json!({ "item": n("Numero do campo"), "texto": t("O texto"), "enter": { "type": "boolean" }, "diz": diz }),
            &["item", "texto", "diz"],
            false
        ),
        f(
            "navegador_escolher",
            "Escolhe uma opcao numa lista.",
            json!({ "item": n("Numero da lista"), "opcao": t("Texto da opcao"), "diz": diz }),
            &["item", "opcao", "diz"],
            false
        ),
        f(
            "navegador_tecla",
            "Aperta uma tecla: Enter, Tab, Escape, setas, PageDown.",
            json!({ "tecla": t("A tecla"), "diz": diz }),
            &["tecla"],
            false
        ),
        f(
            "navegador_rolar",
            "Rola a pagina.",
            json!({ "para": { "type": "string", "enum": ["baixo", "cima"] }, "diz": diz }),
            &["para"],
            false
        ),
        f(
            "navegador_conferir",
            "Confere se um texto aparece na pagina. Espera ate 5 segundos. Vira a conferencia do teste gravado.",
            json!({ "texto": t("O texto esperado"), "diz": diz }),
            &["texto"],
            true
        ),
        f(
            "navegador_foto",
            "Tira uma foto da pagina, para ver o desenho.",
            json!({}),
            &[],
            true
        )
    ])
}

/// Poe a pergunta na conversa e espera.
pub fn pergunta(app: &AppHandle, thread: &str, texto: &str, opcoes: Vec<String>) -> R<String> {
    let id = crate::id();
    let (tx, rx) = channel();
    app.state::<Perguntas>().0.lock().unwrap().insert(id.clone(), (thread.into(), tx));
    let _ = app.emit(
        "evento",
        json!({ "thread": thread, "evento": { "tipo": "pergunta", "id": id, "texto": texto, "opcoes": opcoes } }),
    );
    crate::avisa(app, thread, "Tem uma pergunta");
    let r = rx.recv().ok().flatten();
    let _ = app.emit("evento", json!({ "thread": thread, "evento": { "tipo": "perguntaFim", "id": id } }));
    r.ok_or_else(|| "A pessoa nao respondeu".into())
}
/// A conversa fechou: ninguem mais espera por ela.
pub fn soltar(app: &AppHandle, thread: &str) {
    app.state::<Perguntas>().0.lock().unwrap().retain(|_, (t, tx)| {
        let e = t == thread;
        if e {
            let _ = tx.send(None);
        }
        !e
    });
}
#[tauri::command]
pub fn responder_pergunta(app: AppHandle, p: State<Perguntas>, id: String, texto: String, pergunta: String) -> R<()> {
    let (t, tx) = p.0.lock().unwrap().remove(&id).ok_or("Essa pergunta ja foi respondida")?;
    conta(&app, &t, json!({ "de": "escolha", "nome": pergunta, "texto": texto }));
    tx.send(Some(texto)).map_err(|_| "O agente ja saiu".into())
}

fn usa(app: &AppHandle, thread: &str, nome: &str, p: &Value) -> R<Value> {
    let s = app.state::<App>();
    let t = s.thread(thread)?;
    let txt = |k: &str| p[k].as_str().unwrap_or("").trim().to_string();
    if let Some(faz) = nome.strip_prefix("navegador_") {
        let quem = s
            .estado
            .lock()
            .unwrap()
            .oficios
            .iter()
            .find(|o| o.id == t.oficio)
            .map(|o| o.id.clone())
            .unwrap_or_default();
        if faz == "abrir" {
            let u = txt("url");
            if navegador::precisa_licenca(app, &t.projeto, &u) {
                let m = navegador::maquina(&u);
                if pergunta(
                    app,
                    thread,
                    &format!("Posso abrir {m} no navegador?"),
                    vec!["Pode".into(), "Nao".into()],
                )? != "Pode"
                {
                    return Err(format!("A pessoa nao deixou abrir {m}"));
                }
                navegador::liberar(app, &t.projeto, &u)?;
            }
        }
        let r = navegador::agente(app, &t.projeto, &quem, faz, p);
        // Um clique pode levar para outro site: la a licenca e pedida de novo na proxima abertura.
        return r;
    }
    match nome {
        "perguntar" => {
            let q = txt("pergunta");
            if q.is_empty() {
                return Err("Falta a pergunta".into());
            }
            pergunta(
                app,
                thread,
                &q,
                p["opcoes"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter_map(|o| o.as_str().map(String::from))
                    .take(4)
                    .collect(),
            )
            .map(Value::from)
        }
        "formatos" => Ok(json!(include_str!("formatos.md"))),
        "ver_projeto" => {
            let e = s.estado.lock().unwrap();
            let abertas = s.abertas.lock().unwrap();
            Ok(json!(e.oficios.iter().filter(|o| o.projeto == t.projeto).map(|o| json!({ "agente": o.nome, "papel": o.papel, "programa": o.agente, "conversas": e.threads.iter().filter(|x| x.oficio == o.id).map(|x| json!({ "id": x.id, "titulo": x.nome, "aberta": abertas.contains_key(&x.id), "disse": crate::conversa(&s.raiz, &x.id).iter().rev().find(|l| l["de"] == "agente").and_then(|l| l["texto"].as_str()).map(|x| x.chars().take(600).collect::<String>()) })).collect::<Vec<_>>() })).collect::<Vec<_>>()))
        }
        "propor_agentes" => {
            let v = p["agentes"]
                .as_array()
                .filter(|v| !v.is_empty() && v.len() <= 8)
                .ok_or("Mande de 1 a 8 agentes")?;
            for a in v {
                for k in ["nome", "papel", "titulo", "pedido"] {
                    if a[k].as_str().is_none_or(|x| x.trim().is_empty()) {
                        return Err(format!("Falta {k} numa proposta"));
                    }
                }
                conta(app, thread, json!({ "de": "proposta", "id": crate::id(), "proposta": a }));
            }
            Ok(json!(
                "Proposto. A pessoa decide cada um; quem ela aceitar comeca sozinho. Nao espere por isso."
            ))
        }
        "falar_com_agente" => {
            let c = txt("conversa");
            let alvo = s.thread(&c)?;
            if alvo.projeto != t.projeto || c == thread {
                return Err("Essa conversa nao e deste projeto".into());
            }
            dizer_a(app, &c, &txt("mensagem"))?;
            conta(
                app,
                thread,
                json!({ "de": "mandou", "id": c, "nome": alvo.nome, "texto": txt("mensagem") }),
            );
            Ok(json!("Mandado."))
        }
        "ver_tarefas" => serde_json::to_value(crate::quadro::quadro(app.state())).map_err(|e| e.to_string()),
        "anotar_tarefa" => {
            crate::quadro::quadro_anotar(app.clone(), txt("texto"), None, None).map(|v| json!(format!("{} no quadro", v.len())))
        }
        _ => Err("Nao conheco essa ferramenta".into()),
    }
}

/// A pessoa decidiu uma proposta. Aceita: nasce o agente, se faltar, e a conversa comeca.
#[tauri::command(async)]
pub fn decidir_proposta(app: AppHandle, s: State<App>, thread: String, id: String, sim: bool, gato: usize) -> R<Option<String>> {
    let t = s.thread(&thread)?;
    let linhas = crate::conversa(&s.raiz, &thread);
    if linhas.iter().any(|l| l["de"] == "propostaFim" && l["id"] == id.as_str()) {
        return Err("Voce ja decidiu essa".into());
    }
    let p = linhas
        .iter()
        .find(|l| l["de"] == "proposta" && l["id"] == id.as_str())
        .map(|l| l["proposta"].clone())
        .ok_or("Essa proposta sumiu")?;
    let x = |k: &str| p[k].as_str().unwrap_or("").to_string();
    let nova = if sim {
        let programa = serde_json::from_value::<Agente>(p["programa"].clone())
            .ok()
            .filter(|a| concat_motor::achar(*a).is_some())
            .unwrap_or(t.agente);
        let n = nova_conversa(
            &s,
            &t.projeto,
            None,
            Some((&x("nome"), &x("papel"), gato, programa)),
            Some(&x("titulo")),
            Some(thread.clone()),
        )?;
        Some(n.id)
    } else {
        None
    };
    conta(
        &app,
        &thread,
        json!({ "de": "propostaFim", "id": id, "sim": sim, "conversa": nova }),
    );
    let _ = app.emit("estado", ());
    if let Some(n) = &nova {
        dizer_a(&app, n, &x("pedido"))?;
    }
    Ok(nova)
}
