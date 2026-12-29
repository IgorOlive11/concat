//! Videos abertos. A tela e o agente mexem no mesmo filme. Tocar e desenhar acontecem num retrato dele, entao mexer
//! nunca espera o quadro.
use crate::{App, R, projeto::lugar};
use base64::{Engine as _, engine::general_purpose::STANDARD as B64};
use concat_filme::{Filme, Retrato};
use concat_motor::Modo;
use concat_projeto::lugar::Lugar;
use serde::Deserialize;
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::{
        Arc, Mutex, MutexGuard, RwLock,
        atomic::{AtomicBool, AtomicI64, Ordering::Relaxed},
    },
    time::{Duration, Instant},
};
use tauri::{
    AppHandle, Emitter, Manager, State,
    ipc::{Channel, InvokeResponseBody, Response},
};

pub struct Aberto {
    filme: Mutex<Filme>,
    /// O que se ve e se ouve agora. Troca depois de cada mudanca.
    retrato: RwLock<Retrato>,
    /// Ligado enquanto toca. Cada vez que toca de novo ganha o seu, e o anterior para.
    toca: Mutex<Arc<AtomicBool>>,
}
impl Aberto {
    fn filme(&self) -> MutexGuard<'_, Filme> {
        self.filme.lock().unwrap_or_else(|e| e.into_inner())
    }
    fn retrato(&self) -> Retrato {
        self.retrato.read().unwrap_or_else(|e| e.into_inner()).clone()
    }
    fn renova(&self, f: &Filme) -> R<()> {
        *self.retrato.write().unwrap_or_else(|e| e.into_inner()) = f.retrato()?;
        Ok(())
    }
    fn cala(&self) -> Arc<AtomicBool> {
        let mut t = self.toca.lock().unwrap_or_else(|e| e.into_inner());
        t.store(false, Relaxed);
        *t = Arc::new(AtomicBool::new(true));
        t.clone()
    }
}
#[derive(Default)]
pub struct Filmes(Mutex<HashMap<(String, String), Arc<Aberto>>>);

#[derive(Deserialize)]
#[serde(tag = "faz", rename_all = "camelCase")]
pub enum Pedido {
    Abrir {
        #[serde(default, rename = "deNovo")]
        de_novo: bool,
    },
    Fechar,
    Comando {
        comando: String,
        #[serde(default)]
        params: Value,
    },
    /// Varios comandos com um desfazer so.
    Passos {
        passos: Vec<Passo>,
    },
    /// Arquivos que a pessoa escolheu no computador.
    Traz {
        arquivos: Vec<String>,
    },
    /// O arquivo mudou de lugar: aponta a midia para onde ele esta agora.
    Religa {
        midia: u64,
        arquivo: String,
    },
    /// Legendas prontas, de um arquivo que a pessoa escolheu.
    Legenda {
        arquivo: String,
    },
    Clipe {
        id: u64,
        quadro: i64,
    },
    Tira {
        midia: u64,
        segundos: Vec<f64>,
        alto: u32,
    },
    Onda {
        midia: u64,
        #[serde(rename = "porSegundo")]
        por_segundo: u32,
    },
    Salvar,
    /// Comeca a gravar o filme pronto. `Anda` diz em que parte esta.
    Gravar {
        destino: String,
        #[serde(default)]
        ajustes: Value,
    },
    Anda {
        trabalho: u64,
    },
    Para {
        trabalho: u64,
    },
    /// O quadro na tela, em JPEG do tamanho cheio.
    Foto {
        quadro: i64,
    },
}
#[derive(Deserialize)]
pub struct Passo {
    comando: String,
    #[serde(default)]
    params: Value,
}

fn chave(projeto: &str, caminho: &str) -> (String, String) {
    (projeto.into(), caminho.into())
}
fn pasta(app: &AppHandle, projeto: &str) -> R<PathBuf> {
    match lugar(&app.state::<App>(), projeto)? {
        Lugar::Local { pasta } => Ok(pasta),
        Lugar::Ssh { .. } => Err("O editor de vídeo só abre projetos deste computador. O arquivo da VPS precisa vir para cá".into()),
    }
}
/// O projeto do corte mora ao lado do video que lhe deu origem.
fn do_video(caminho: &str) -> String {
    if caminho.to_lowercase().ends_with(".json") {
        return caminho.into();
    }
    let fim = caminho.rfind('.').unwrap_or(caminho.len());
    format!("{}.video.json", &caminho[..fim])
}
fn abre(app: &AppHandle, projeto: &str, caminho: &str, de_novo: bool) -> R<Arc<Aberto>> {
    let abertos = app.state::<Filmes>();
    if !de_novo && let Some(x) = abertos.0.lock().unwrap().get(&chave(projeto, caminho)) {
        return Ok(x.clone());
    }
    let raiz = pasta(app, projeto)?;
    let corte = do_video(caminho);
    if corte.split(['/', '\\']).any(|x| x == "..") || Path::new(&corte).is_absolute() {
        return Err("Esse arquivo não é do projeto".into());
    }
    let arquivo = raiz.join(&corte);
    let f = if arquivo.exists() {
        Filme::abrir(&arquivo, &raiz)?
    } else if caminho.to_lowercase().ends_with(".json") {
        Filme::novo(&arquivo, &raiz, 1080, 1920, 30.0)?
    } else {
        // Abrir um video cru comeca um corte com ele dentro. O arquivo so nasce na primeira mudanca.
        Filme::do_video(&arquivo, &raiz, caminho)?
    };
    let x = Arc::new(Aberto {
        retrato: RwLock::new(f.retrato()?),
        filme: Mutex::new(f),
        toca: Mutex::default(),
    });
    let velho = abertos.0.lock().unwrap().insert(chave(projeto, caminho), x.clone());
    if let Some(v) = velho {
        v.cala().store(false, Relaxed);
    }
    Ok(x)
}
fn estado(f: &Filme, resposta: Value) -> R<Value> {
    let mut e = f.estado()?;
    e["resposta"] = resposta;
    Ok(e)
}

#[tauri::command(async)]
pub fn filme(app: AppHandle, f: State<Filmes>, projeto: String, caminho: String, pedido: Pedido) -> R<Value> {
    if let Pedido::Fechar = pedido {
        if let Some(x) = f.0.lock().unwrap().remove(&chave(&projeto, &caminho)) {
            x.cala().store(false, Relaxed);
        }
        return Ok(Value::Null);
    }
    let x = abre(&app, &projeto, &caminho, matches!(pedido, Pedido::Abrir { de_novo: true }))?;
    Ok(match pedido {
        Pedido::Fechar => Value::Null,
        // Miniatura e onda demoram: saem do retrato, sem segurar quem edita.
        Pedido::Tira { midia, segundos, alto } => {
            json!(
                x.retrato()
                    .tira(midia, &segundos, alto)
                    .iter()
                    .map(|b| B64.encode(b))
                    .collect::<Vec<_>>()
            )
        }
        Pedido::Onda { midia, por_segundo } => json!(B64.encode(x.retrato().onda(midia, por_segundo))),
        Pedido::Foto { quadro } => {
            let r = x.retrato();
            let (w, h, px) = r.quadro(quadro, 1.0).ok_or("Não consegui desenhar esse quadro")?;
            json!(B64.encode(concat_filme::jpeg(w, h, &px, 95).ok_or("Não consegui gravar a imagem")?))
        }
        Pedido::Abrir { .. } => estado(&x.filme(), Value::Null)?,
        Pedido::Clipe { id, quadro } => x.filme().clipe_inteiro(id, quadro)?,
        Pedido::Anda { trabalho } => {
            let mut f = x.filme();
            let r = f.anda(trabalho);
            x.renova(&f)?;
            r
        }
        Pedido::Para { trabalho } => {
            x.filme().para(trabalho);
            Value::Null
        }
        Pedido::Gravar { destino, ajustes } => json!(x.filme().grava(Path::new(&destino), ajustes)?),
        Pedido::Salvar => {
            let mut f = x.filme();
            f.salvar()?;
            estado(&f, Value::Null)?
        }
        Pedido::Comando { comando, params } => {
            let mut f = x.filme();
            let r = f.faz(&comando, params)?;
            x.renova(&f)?;
            estado(&f, r)?
        }
        Pedido::Passos { passos } => {
            let mut f = x.filme();
            let r = f.passos(passos.into_iter().map(|p| (p.comando, p.params)).collect())?;
            x.renova(&f)?;
            estado(&f, json!(r))?
        }
        Pedido::Religa { midia, arquivo } => {
            let mut f = x.filme();
            f.religa(midia, &arquivo)?;
            x.renova(&f)?;
            estado(&f, Value::Null)?
        }
        Pedido::Legenda { arquivo } => {
            let mut f = x.filme();
            f.legenda(&arquivo)?;
            x.renova(&f)?;
            estado(&f, Value::Null)?
        }
        Pedido::Traz { arquivos } => {
            let mut f = x.filme();
            let r = f.traz(&arquivos)?;
            x.renova(&f)?;
            estado(&f, r)?
        }
    })
}
/// Efeitos e trocas que o motor sabe fazer.
#[tauri::command]
pub fn filme_efeitos() -> Value {
    Filme::efeitos()
}

/// Um quadro ou um pedaco de som: tipo, tres numeros e os dados.
fn pacote(tipo: u32, a: u32, b: u32, c: u32, dados: &[u8]) -> Vec<u8> {
    let mut v = Vec::with_capacity(16 + dados.len());
    for n in [tipo, a, b, c] {
        v.extend(n.to_le_bytes());
    }
    v.extend_from_slice(dados);
    v
}
#[tauri::command(async)]
pub fn filme_quadro(app: AppHandle, projeto: String, caminho: String, quadro: i64, escala: f32) -> R<Response> {
    let r = abre(&app, &projeto, &caminho, false)?.retrato();
    let (w, h, px) = r
        .quadro(quadro, escala.clamp(0.05, 1.0))
        .ok_or("Não consegui desenhar esse quadro")?;
    Ok(Response::new(pacote(1, quadro as u32, w, h, &px)))
}

/// Quanto o som e a imagem saem na frente do relogio.
const FOLGA_SOM: f64 = 0.7;
const FOLGA_IMAGEM: i64 = 5;
/// Toca a partir de `de`. O som e a imagem vao pelo canal, um pouco adiantados, e quem marca o tempo e a placa de som da
/// tela. Se desenhar demora mais que um quadro, os do meio ficam de fora e o som nao para.
#[tauri::command(async)]
pub fn filme_toca(app: AppHandle, projeto: String, caminho: String, de: i64, escala: f32, canal: Channel<InvokeResponseBody>) -> R<()> {
    let x = abre(&app, &projeto, &caminho, false)?;
    let vivo = x.cala();
    let r0 = x.retrato();
    let (taxa, sr) = (r0.taxa, r0.amostras());
    let comeco = (de as f64 / taxa * f64::from(sr)) as i64;
    let inicio = Instant::now();
    let proximo = Arc::new(AtomicI64::new(de));
    let (xs, vs, cs) = (x.clone(), vivo.clone(), canal.clone());
    std::thread::spawn(move || {
        let bloco = (sr / 10) as usize;
        let mut feito = 0i64;
        while vs.load(Relaxed) {
            let r = xs.retrato();
            let fim = (r.dura as f64 / r.taxa * f64::from(sr)) as i64;
            let agora = comeco + feito;
            if agora >= fim {
                let _ = cs.send(InvokeResponseBody::Raw(pacote(3, r.dura as u32, 0, 0, &[])));
                break;
            }
            let na_frente = feito as f64 / f64::from(sr) - inicio.elapsed().as_secs_f64();
            if na_frente > FOLGA_SOM {
                std::thread::sleep(Duration::from_millis(30));
                continue;
            }
            let b: Vec<u8> = r.som(agora, bloco).iter().flat_map(|s| s.to_le_bytes()).collect();
            if cs
                .send(InvokeResponseBody::Raw(pacote(2, feito as u32, sr, bloco as u32, &b)))
                .is_err()
            {
                vs.store(false, Relaxed);
                break;
            }
            feito += bloco as i64;
        }
    });
    std::thread::spawn(move || {
        while vivo.load(Relaxed) {
            let r = x.retrato();
            let relogio = de + (inicio.elapsed().as_secs_f64() * r.taxa) as i64;
            let q = proximo.load(Relaxed).max(relogio);
            if q >= r.dura {
                break;
            }
            if q - relogio > FOLGA_IMAGEM {
                std::thread::sleep(Duration::from_millis(6));
                continue;
            }
            proximo.store(q + 1, Relaxed);
            let Some((w, h, px)) = r.quadro(q, escala.clamp(0.05, 1.0)) else {
                continue;
            };
            if !vivo.load(Relaxed) || canal.send(InvokeResponseBody::Raw(pacote(1, q as u32, w, h, &px))).is_err() {
                vivo.store(false, Relaxed);
                break;
            }
        }
    });
    Ok(())
}
#[tauri::command]
pub fn filme_para(f: State<Filmes>, projeto: String, caminho: String) {
    if let Some(x) = f.0.lock().unwrap().get(&chave(&projeto, &caminho)) {
        x.cala().store(false, Relaxed);
    }
}

/// As ferramentas do agente. No modo de perguntar, o que ele faz fica na tela sem salvar.
pub fn agente(app: &AppHandle, projeto: &str, modo: Modo, faz: &str, p: &Value) -> R<Value> {
    if faz == "comandos" {
        return Ok(json!(Filme::comandos(p["busca"].as_str().unwrap_or(""))));
    }
    if faz == "efeitos" {
        return Ok(Filme::efeitos());
    }
    let caminho = p["arquivo"].as_str().unwrap_or("").replace('\\', "/");
    let caminho = caminho.trim_start_matches("./");
    if caminho.is_empty() {
        return Err("Falta o arquivo".into());
    }
    let ja = app.state::<Filmes>().0.lock().unwrap().contains_key(&chave(projeto, caminho));
    let x = abre(app, projeto, caminho, false)?;
    let mut f = x.filme();
    let r = match faz {
        "ler" => match p["clipe"].as_u64() {
            Some(id) => f.clipe(id, p["quadro"].as_i64().unwrap_or(0)),
            None => f.estado(),
        },
        "ver" => {
            // O agente enxerga o quadro, para conferir o que fez.
            let q = p["quadro"].as_i64().unwrap_or(0);
            let r = f.retrato()?;
            let escala = (720.0 / r.largura.max(r.altura) as f32).min(1.0);
            let (w, h, px) = r.quadro(q, escala).ok_or("Nao consegui desenhar esse quadro")?;
            Ok(json!({ "imagem": B64.encode(concat_filme::jpeg(w, h, &px, 80).ok_or("Nao consegui gravar a imagem")?), "quadro": q }))
        }
        "fazer" if modo == Modo::Planejar => Err("Agora e so planejar. Diga o que faria no video".into()),
        "fazer" => {
            let v: Vec<Passo> = serde_json::from_value(p["passos"].clone()).map_err(|_| "Mande passos: [{ comando, params }]")?;
            let r = f.passos(v.into_iter().map(|p| (p.comando, p.params)).collect())?;
            x.renova(&f)?;
            let grava = matches!(modo, Modo::Edicoes | Modo::Automatico);
            if grava {
                f.salvar()?;
            }
            let _ = app.emit("filme", json!({ "projeto": projeto, "caminho": caminho }));
            Ok(
                json!({ "resultados": r, "salvo": grava, "aviso": if grava { "Salvo no arquivo." } else { "Esta na tela da pessoa, sem salvar. Ela confere e salva." } }),
            )
        }
        _ => Err("Nao conheco esse pedido".into()),
    };
    let sujo = f.sujo();
    drop(f);
    if !ja && !sujo {
        app.state::<Filmes>().0.lock().unwrap().remove(&chave(projeto, caminho));
    }
    r
}
