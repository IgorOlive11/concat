//! Planilhas abertas. A tela e o agente mexem na mesma, entao o que um faz o outro ve na hora.
use crate::{App, R, projeto::lugar};
use base64::{Engine as _, engine::general_purpose::STANDARD as B64};
use concat_motor::Modo;
use concat_planilha::{Faixa, Janela, Planilha};
use concat_projeto::arquivos;
use serde::Deserialize;
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
};
use tauri::{AppHandle, Emitter, Manager, State};

type Aberta = Arc<Mutex<Planilha>>;
#[derive(Default)]
pub struct Planilhas(Mutex<HashMap<(String, String), Aberta>>);

#[derive(Deserialize)]
#[serde(tag = "faz", rename_all = "camelCase")]
pub enum Pedido {
    /// `de_novo` le do disco e esquece o que nao foi salvo.
    Abrir {
        #[serde(default, rename = "deNovo")]
        de_novo: bool,
    },
    Fechar,
    Ver {
        janela: Janela,
    },
    Celula {
        l: u32,
        c: u32,
    },
    Escreve {
        l: u32,
        c: u32,
        texto: String,
    },
    Cola {
        l: u32,
        c: u32,
        quadro: Vec<Vec<String>>,
    },
    Comando {
        comando: String,
        #[serde(default)]
        params: Value,
        em: Option<Faixa>,
    },
    Textos {
        em: Faixa,
    },
    Pula {
        l: u32,
        c: u32,
        dl: i32,
        dc: i32,
    },
    Filtro {
        l: u32,
        c: u32,
    },
    /// Uma planilha em branco no lugar de um arquivo que ainda nao existe.
    Nova,
    Funcoes,
    Resumo {
        em: Faixa,
    },
    Salvar,
    Exportar {
        nome: String,
    },
}

fn chave(projeto: &str, caminho: &str) -> (String, String) {
    (projeto.into(), caminho.into())
}
fn abre(app: &AppHandle, projeto: &str, caminho: &str, de_novo: bool) -> R<Aberta> {
    let p = app.state::<Planilhas>();
    if !de_novo && let Some(x) = p.0.lock().unwrap().get(&chave(projeto, caminho)) {
        return Ok(x.clone());
    }
    let b = arquivos::bytes(&lugar(&app.state::<App>(), projeto)?, caminho)?;
    let x = Arc::new(Mutex::new(Planilha::abrir(caminho, &b)?));
    p.0.lock().unwrap().insert(chave(projeto, caminho), x.clone());
    Ok(x)
}
fn salva(app: &AppHandle, projeto: &str, caminho: &str, x: &mut Planilha) -> R<()> {
    if x.so_le() {
        return Err("Este formato antigo só abre. Exporte como Excel para continuar".into());
    }
    let b = x.bytes(caminho)?;
    arquivos::gravar(&lugar(&app.state::<App>(), projeto)?, caminho, &b, None)?;
    x.salvou(&b);
    Ok(())
}

#[tauri::command(async)]
pub fn planilha(app: AppHandle, p: State<Planilhas>, projeto: String, caminho: String, pedido: Pedido) -> R<Value> {
    if let Pedido::Fechar = pedido {
        p.0.lock().unwrap().remove(&chave(&projeto, &caminho));
        return Ok(Value::Null);
    }
    if let Pedido::Funcoes = pedido {
        return Ok(json!(concat_planilha::nomes::todos().map(|x| x.0).collect::<Vec<_>>()));
    }
    if let Pedido::Nova = pedido {
        let l = lugar(&app.state::<App>(), &projeto)?;
        if arquivos::bytes(&l, &caminho).is_ok() {
            return Err("Já existe um arquivo com esse nome".into());
        }
        arquivos::gravar(&l, &caminho, &Planilha::nova()?, None)?;
        return Ok(Value::Null);
    }
    let de_novo = matches!(pedido, Pedido::Abrir { de_novo: true });
    let x = abre(&app, &projeto, &caminho, de_novo)?;
    let mut x = x.lock().unwrap_or_else(|e| e.into_inner());
    Ok(match pedido {
        Pedido::Abrir { .. } | Pedido::Fechar | Pedido::Nova | Pedido::Funcoes => x.estado(),
        Pedido::Pula { l, c, dl, dc } => json!(x.pula(l, c, dl, dc)?),
        Pedido::Filtro { l, c } => x.filtro(l, c)?,
        Pedido::Ver { janela } => x.ver(janela),
        Pedido::Celula { l, c } => x.celula(l, c),
        Pedido::Escreve { l, c, texto } => {
            x.escreve(l, c, &texto)?;
            x.estado()
        }
        Pedido::Cola { l, c, quadro } => {
            x.cola(l, c, &quadro)?;
            x.estado()
        }
        Pedido::Comando { comando, params, em } => {
            let r = x.faz(&comando, params, em)?;
            let mut e = x.estado();
            e["resposta"] = r;
            e
        }
        Pedido::Textos { em } => json!(x.textos(em)),
        Pedido::Resumo { em } => x.resumo(em),
        Pedido::Salvar => {
            salva(&app, &projeto, &caminho, &mut x)?;
            x.estado()
        }
        Pedido::Exportar { nome } => json!(B64.encode(x.bytes(&nome)?)),
    })
}

#[derive(Deserialize)]
struct Passo {
    comando: String,
    #[serde(default)]
    params: Value,
}
/// As ferramentas do agente. No modo de perguntar, o que ele faz fica na tela sem salvar: a pessoa ve, desfaz ou salva.
pub fn agente(app: &AppHandle, projeto: &str, modo: Modo, faz: &str, p: &Value) -> R<Value> {
    if faz == "comandos" {
        return Ok(json!(Planilha::comandos(p["busca"].as_str().unwrap_or(""))));
    }
    let caminho = p["arquivo"].as_str().unwrap_or("").replace('\\', "/");
    let caminho = caminho.trim_start_matches("./");
    if caminho.is_empty() {
        return Err("Falta o arquivo".into());
    }
    let abertas = || app.state::<Planilhas>();
    let ja = abertas().0.lock().unwrap().contains_key(&chave(projeto, caminho));
    let x = abre(app, projeto, caminho, false)?;
    let mut x = x.lock().unwrap_or_else(|e| e.into_inner());
    let r = match faz {
        "ler" => x.le(p["faixa"].as_str(), p["folha"].as_str()),
        "fazer" if modo == Modo::Planejar => Err("Agora e so planejar. Diga o que faria na planilha".into()),
        "fazer" => {
            let v: Vec<Passo> = serde_json::from_value(p["passos"].clone()).map_err(|_| "Mande passos: [{ comando, params }]")?;
            let mut r = vec![];
            for (i, k) in v.into_iter().enumerate() {
                match x.faz(&k.comando, k.params, None) {
                    Ok(y) => r.push(y),
                    Err(e) => {
                        let _ = app.emit("planilha", json!({ "projeto": projeto, "caminho": caminho }));
                        return Err(format!(
                            "O passo {} ({}) nao deu certo: {e}. Os anteriores ja estao na planilha; use edit.undo para voltar.",
                            i + 1,
                            k.comando
                        ));
                    }
                }
            }
            let grava = matches!(modo, Modo::Edicoes | Modo::Automatico);
            if grava {
                salva(app, projeto, caminho, &mut x)?;
            }
            let _ = app.emit("planilha", json!({ "projeto": projeto, "caminho": caminho }));
            Ok(
                json!({ "resultados": r, "salvo": grava, "aviso": if grava { "Salvo no arquivo." } else { "Esta na tela da pessoa, sem salvar. Ela confere e salva." } }),
            )
        }
        _ => Err("Nao conheco esse pedido".into()),
    };
    // Aberta so para o agente ler: nao fica ocupando memoria.
    if !ja && !x.sujo() {
        abertas().0.lock().unwrap().remove(&chave(projeto, caminho));
    }
    r
}
