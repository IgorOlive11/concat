//! Slides, documento, imagem e PDF abertos. Cada um tem o seu motor; a mesa e uma so. A tela e o agente mexem no mesmo
//! arquivo, e desenhar acontece num retrato dele, para quem edita nunca esperar.
use crate::{App, R, projeto::lugar};
use base64::{Engine as _, engine::general_purpose::STANDARD as B64};
use concat_documento::Texto;
use concat_imagem::Foto;
use concat_motor::Modo;
use concat_pdf::Pdf;
use concat_projeto::{arquivos, lugar::Lugar};
use concat_slides::Deck;
use serde::Deserialize;
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    path::{Component, Path},
    sync::{
        Arc, Mutex, MutexGuard, RwLock,
        atomic::{AtomicBool, Ordering},
    },
};
use tauri::{AppHandle, Emitter, Manager, State, ipc::Response};

pub type Quadro = (u32, u32, Vec<u8>);
/// O que cada editor sabe fazer. Os numeros e os nomes de comando sao os do motor dele.
pub trait Oficio: Send {
    fn estado(&mut self) -> R<Value>;
    fn passos(&mut self, v: Vec<(String, Value)>) -> R<Vec<Value>>;
    /// Ponteiro, tecla e texto. Devolve o que a tela precisa saber.
    fn gesto(&mut self, g: Value) -> R<Value>;
    /// Pergunta que nao muda nada.
    fn pergunta(&mut self, qual: &str, p: Value) -> R<Value>;
    /// O nome com que grava: o que veio de um formato antigo muda de nome.
    fn nome(&self) -> String;
    /// Ja havia um arquivo com o nome novo: grava ao lado, com outro.
    fn muda_nome(&mut self, _nome: &str) {}
    fn bytes(&mut self) -> R<Vec<u8>>;
    fn salvou(&mut self);
    fn sujo(&self) -> bool;
    fn exporta(&mut self, destino: &Path, p: Value) -> R<Value>;
    fn retrato(&mut self) -> R<Arc<dyn Pinta>>;
}
pub trait Pinta: Send + Sync {
    fn pinta(&self, p: &Value) -> R<Quadro>;
}

fn n(p: &Value, k: &str) -> f64 {
    p[k].as_f64().unwrap_or(0.0)
}
fn le<T: serde::de::DeserializeOwned>(v: Value) -> R<T> {
    serde_json::from_value(v).map_err(|e| format!("Pedido estranho: {e}"))
}

impl Oficio for Deck {
    fn estado(&mut self) -> R<Value> {
        Deck::estado(self)
    }
    fn passos(&mut self, v: Vec<(String, Value)>) -> R<Vec<Value>> {
        Deck::passos(self, v)
    }
    fn gesto(&mut self, g: Value) -> R<Value> {
        let t = |k: &str| g[k].as_str().unwrap_or_default().to_string();
        match g["g"].as_str().unwrap_or_default() {
            "ponteiro" => self.ponteiro(le(g)?),
            "tecla" => self.tecla(&le(g)?).map(|x| json!(x)),
            "texto" => self.escreve(&t("texto")).map(|()| Value::Null),
            "compoe" => self.compoe(&t("texto"), g["pronto"] == true).map(|()| Value::Null),
            "larga" => {
                self.larga();
                Ok(Value::Null)
            }
            "ferramenta" => {
                self.ferramenta(&t("qual"), g["cor"].as_str(), g["largura"].as_f64());
                Ok(Value::Null)
            }
            _ => Err("Nao conheco esse gesto".into()),
        }
    }
    fn pergunta(&mut self, qual: &str, p: Value) -> R<Value> {
        match qual {
            "roteiro" => Ok(Deck::retrato(self)?.roteiro(n(&p, "n") as usize)),
            "fontes" => Ok(json!(Deck::fontes())),
            "galeria" => {
                let v: Vec<String> = le(p["formas"].clone())?;
                Ok(Deck::galeria(&v.iter().map(String::as_str).collect::<Vec<_>>()))
            }
            c => Deck::pergunta(self, c, p),
        }
    }
    fn nome(&self) -> String {
        Deck::nome(self).into()
    }
    fn muda_nome(&mut self, nome: &str) {
        Deck::muda_nome(self, nome);
    }
    fn bytes(&mut self) -> R<Vec<u8>> {
        Deck::bytes(self)
    }
    fn salvou(&mut self) {
        Deck::salvou(self);
    }
    fn sujo(&self) -> bool {
        Deck::sujo(self)
    }
    fn exporta(&mut self, destino: &Path, p: Value) -> R<Value> {
        Deck::exporta(self, destino, p)
    }
    fn retrato(&mut self) -> R<Arc<dyn Pinta>> {
        Ok(Arc::new(Deck::retrato(self)?))
    }
}
impl Pinta for concat_slides::Retrato {
    fn pinta(&self, p: &Value) -> R<Quadro> {
        let (k, largo) = (n(p, "n") as usize, n(p, "largura") as u32);
        match p["como"].as_str().unwrap_or_default() {
            "mostra" => self.mostra(k, n(p, "passo") as usize, n(p, "t"), largo),
            "troca" => self.troca(k, n(p, "t"), largo),
            "mini" => self.pinta(k, n(p, "escala"), false),
            _ => self.pinta(k, n(p, "escala"), true),
        }
        .ok_or_else(|| "Esse slide não existe mais".into())
    }
}

impl Oficio for Texto {
    fn estado(&mut self) -> R<Value> {
        Texto::estado(self)
    }
    fn passos(&mut self, v: Vec<(String, Value)>) -> R<Vec<Value>> {
        Texto::passos(self, v)
    }
    fn gesto(&mut self, g: Value) -> R<Value> {
        match g["g"].as_str().unwrap_or_default() {
            "ponteiro" => self.ponteiro(le(g)?).map(|()| Value::Null),
            "tecla" => self.tecla(&le(g)?).map(|x| json!(x)),
            "texto" => self.escreve(g["texto"].as_str().unwrap_or_default()).map(|()| Value::Null),
            _ => Err("Nao conheco esse gesto".into()),
        }
    }
    fn pergunta(&mut self, qual: &str, p: Value) -> R<Value> {
        match qual {
            "fontes" => Ok(Texto::pergunta(self, "font.list", json!({ "all": true }))?["families"].take()),
            c => Texto::pergunta(self, c, p),
        }
    }
    fn nome(&self) -> String {
        Texto::nome(self).into()
    }
    fn muda_nome(&mut self, nome: &str) {
        Texto::muda_nome(self, nome);
    }
    fn bytes(&mut self) -> R<Vec<u8>> {
        Texto::bytes(self)
    }
    fn salvou(&mut self) {
        Texto::salvou(self);
    }
    fn sujo(&self) -> bool {
        Texto::sujo(self)
    }
    fn exporta(&mut self, destino: &Path, _: Value) -> R<Value> {
        let b = self.em(&destino.to_string_lossy())?;
        std::fs::write(destino, b).map_err(|e| format!("Não consegui gravar: {e}"))?;
        Ok(Value::Null)
    }
    fn retrato(&mut self) -> R<Arc<dyn Pinta>> {
        Ok(Arc::new(Texto::retrato(self)))
    }
}
impl Pinta for concat_documento::Retrato {
    fn pinta(&self, p: &Value) -> R<Quadro> {
        self.pinta(n(p, "n") as usize, n(p, "escala") as f32)
            .ok_or_else(|| "Essa página não existe mais".into())
    }
}

impl Oficio for Pdf {
    fn estado(&mut self) -> R<Value> {
        Pdf::estado(self)
    }
    fn passos(&mut self, v: Vec<(String, Value)>) -> R<Vec<Value>> {
        Pdf::passos(self, v)
    }
    fn gesto(&mut self, _: Value) -> R<Value> {
        Err("Nao conheco esse gesto".into())
    }
    fn pergunta(&mut self, qual: &str, p: Value) -> R<Value> {
        Pdf::pergunta(self, qual, p)
    }
    fn nome(&self) -> String {
        Pdf::nome(self).into()
    }
    fn bytes(&mut self) -> R<Vec<u8>> {
        Pdf::bytes(self)
    }
    fn salvou(&mut self) {
        Pdf::salvou(self);
    }
    fn sujo(&self) -> bool {
        Pdf::sujo(self)
    }
    fn exporta(&mut self, destino: &Path, p: Value) -> R<Value> {
        Pdf::exporta(self, destino, &p)
    }
    fn retrato(&mut self) -> R<Arc<dyn Pinta>> {
        Ok(Arc::new(Pdf::retrato(self)))
    }
}
impl Pinta for concat_pdf::Retrato {
    fn pinta(&self, p: &Value) -> R<Quadro> {
        self.pinta(n(p, "n") as usize, n(p, "escala") as f32)
    }
}

impl Oficio for Foto {
    fn estado(&mut self) -> R<Value> {
        Foto::estado(self)
    }
    fn passos(&mut self, v: Vec<(String, Value)>) -> R<Vec<Value>> {
        Foto::passos(self, v)
    }
    fn gesto(&mut self, g: Value) -> R<Value> {
        let t = |k: &str| g[k].as_str().unwrap_or_default().to_string();
        let ponto = || (!g["x"].is_null()).then(|| [n(&g, "x"), n(&g, "y")]);
        match g["g"].as_str().unwrap_or_default() {
            "previa" => {
                let v: Vec<Passo> = le(g["passos"].clone())?;
                return self.previa(v.into_iter().map(|p| (p.comando, p.params)).collect());
            }
            "firma" => self.firma(),
            "larga" => self.larga_previa(),
            "escrever" => self.escrever(g["camada"].as_u64().unwrap_or(0), ponto())?,
            "ponteiro" => self.aponta(&t("faz"), [n(&g, "x"), n(&g, "y")], g["shift"] == true)?,
            "tecla" => return self.tecla(&le(g)?).map(|x| json!(x)),
            "texto" => self.digita(&t("texto"))?,
            "sai" => self.para_de_escrever(),
            _ => return Err("Nao conheco esse gesto".into()),
        }
        Ok(Value::Null)
    }
    fn pergunta(&mut self, qual: &str, p: Value) -> R<Value> {
        Foto::pergunta(self, qual, p)
    }
    fn nome(&self) -> String {
        Foto::nome(self).into()
    }
    fn muda_nome(&mut self, nome: &str) {
        Foto::muda_nome(self, nome);
    }
    fn bytes(&mut self) -> R<Vec<u8>> {
        Foto::bytes(self)
    }
    fn salvou(&mut self) {
        Foto::salvou(self);
    }
    fn sujo(&self) -> bool {
        Foto::sujo(self)
    }
    fn exporta(&mut self, destino: &Path, p: Value) -> R<Value> {
        let b = self.em(&destino.to_string_lossy(), p["qualidade"].as_u64().map(|q| q.min(100) as u8))?;
        std::fs::write(destino, b).map_err(|e| format!("Não consegui gravar: {e}"))?;
        Ok(Value::Null)
    }
    fn retrato(&mut self) -> R<Arc<dyn Pinta>> {
        Ok(Arc::new(Foto::retrato(self)?))
    }
}
impl Pinta for concat_imagem::Retrato {
    fn pinta(&self, p: &Value) -> R<Quadro> {
        let i = |k: &str| n(p, k) as i32;
        match p["lado"].as_u64() {
            Some(l) => self.mini(p["camada"].as_u64(), l.clamp(8, 2048) as u32),
            None => self.pinta([i("x"), i("y"), i("w"), i("h")], i("por").max(1) as u32),
        }
        .ok_or_else(|| "Essa camada não existe mais".into())
    }
}

struct Aberto {
    oficio: Mutex<Box<dyn Oficio>>,
    retrato: RwLock<Arc<dyn Pinta>>,
    /// Se ja gravou com o nome novo, o de um formato que o editor so le.
    gravou: AtomicBool,
}
impl Aberto {
    fn oficio(&self) -> MutexGuard<'_, Box<dyn Oficio>> {
        self.oficio.lock().unwrap_or_else(|e| e.into_inner())
    }
    fn renova(&self, o: &mut dyn Oficio) -> R<()> {
        *self.retrato.write().unwrap_or_else(|e| e.into_inner()) = o.retrato()?;
        Ok(())
    }
}
#[derive(Default)]
pub struct Oficinas(Mutex<HashMap<(String, String), Arc<Aberto>>>);

#[derive(Deserialize)]
pub struct Passo {
    comando: String,
    #[serde(default)]
    params: Value,
}
#[derive(Deserialize)]
#[serde(tag = "faz", rename_all = "camelCase")]
pub enum Pedido {
    Abrir {
        #[serde(default, rename = "deNovo")]
        de_novo: bool,
    },
    Fechar,
    Passos {
        passos: Vec<Passo>,
    },
    /// Varios gestos de uma vez: o que a pessoa fez enquanto o anterior corria.
    Gestos {
        gestos: Vec<Value>,
    },
    Pergunta {
        qual: String,
        #[serde(default)]
        params: Value,
    },
    Salvar,
    /// Um arquivo novo, em branco. Nao passa por cima do que ja existe.
    Novo,
    Exportar {
        destino: String,
        #[serde(default)]
        params: Value,
    },
}

fn chave(projeto: &str, caminho: &str) -> (String, String) {
    (projeto.into(), caminho.into())
}
fn fim(caminho: &str) -> String {
    let c = caminho.to_lowercase();
    match () {
        _ if c.ends_with(".slides.json") => "slides".into(),
        _ if c.ends_with(".imagem.json") => "imagem".into(),
        _ => c.rsplit('.').next().unwrap_or_default().into(),
    }
}
fn le_arquivo(l: &Lugar, caminho: &str) -> R<Box<dyn Oficio>> {
    let raiz = match l {
        Lugar::Local { pasta } => Some(pasta.as_path()),
        Lugar::Ssh { .. } => None,
    };
    let b = arquivos::bytes(l, caminho)?;
    Ok(match fim(caminho).as_str() {
        "pptx" | "potx" | "ppsx" | "ppt" | "pps" | "slides" => Box::new(Deck::abrir(caminho, &b, raiz)?),
        "docx" | "docm" | "dotx" | "doc" | "odt" | "rtf" => Box::new(Texto::abrir(caminho, &b)?),
        "pdf" => Box::new(Pdf::abrir(caminho, &b, None)?),
        "psd" | "psb" | "pcraft" | "imagem" | "png" | "jpg" | "jpeg" | "webp" | "avif" | "gif" | "bmp" | "tif" | "tiff" | "heic"
        | "svg" | "ora" | "xcf" | "kra" | "tga" | "dng" | "cr2" | "nef" | "arw" => Box::new(Foto::abrir(caminho, &b, raiz)?),
        _ => return Err("O Concat não edita esse tipo de arquivo".into()),
    })
}
fn novo(caminho: &str) -> R<Box<dyn Oficio>> {
    Ok(match fim(caminho).as_str() {
        "pptx" => Box::new(Deck::novo(caminho)?),
        "docx" | "odt" | "rtf" => Box::new(Texto::novo(caminho)?),
        "pdf" => Box::new(Pdf::novo(caminho)?),
        "psd" => Box::new(Foto::novo(caminho, 1080, 1350)?),
        _ => return Err("O Concat não cria esse tipo de arquivo".into()),
    })
}
fn abre(app: &AppHandle, projeto: &str, caminho: &str, de_novo: bool, cria: bool) -> R<Arc<Aberto>> {
    let abertas = app.state::<Oficinas>();
    if !de_novo && let Some(x) = abertas.0.lock().unwrap().get(&chave(projeto, caminho)) {
        return Ok(x.clone());
    }
    let l = lugar(&app.state::<App>(), projeto)?;
    let mut o = match le_arquivo(&l, caminho) {
        Err(_) if cria && !arquivos::existe(&l, caminho) && fim(caminho) == "pptx" => Box::new(Deck::vazio(caminho)?),
        Err(_) if cria && !arquivos::existe(&l, caminho) => novo(caminho)?,
        x => x?,
    };
    let x = Arc::new(Aberto {
        retrato: RwLock::new(o.retrato()?),
        oficio: Mutex::new(o),
        gravou: AtomicBool::new(false),
    });
    abertas.0.lock().unwrap().insert(chave(projeto, caminho), x.clone());
    Ok(x)
}
fn salva(app: &AppHandle, projeto: &str, caminho: &str, x: &Arc<Aberto>, o: &mut dyn Oficio) -> R<()> {
    let l = lugar(&app.state::<App>(), projeto)?;
    let muda = o.nome() != caminho;
    if muda && !x.gravou.load(Ordering::Relaxed) {
        // O arquivo que ja estava ali com esse nome e de outra coisa.
        let nome = o.nome();
        let (base, fim) = nome.rsplit_once('.').unwrap_or((&nome, ""));
        let livre = (1..100).map(|i| if i == 1 { nome.clone() } else { format!("{base}-{i}.{fim}") });
        let livre = livre
            .into_iter()
            .find(|c| !arquivos::existe(&l, c))
            .ok_or("Já há arquivos demais com esse nome")?;
        o.muda_nome(&livre);
    }
    let b = o.bytes()?;
    arquivos::gravar(&l, &o.nome(), &b, None)?;
    o.salvou();
    if muda {
        x.gravou.store(true, Ordering::Relaxed);
        // A aba passa a ser a do arquivo novo, com o mesmo desfazer.
        app.state::<Oficinas>()
            .0
            .lock()
            .unwrap()
            .insert(chave(projeto, &o.nome()), x.clone());
    }
    Ok(())
}
fn estado(x: &Aberto, caminho: &str, o: &mut dyn Oficio, resposta: Value) -> R<Value> {
    let mut e = o.estado()?;
    e["resposta"] = resposta;
    e["arquivo"] = if x.gravou.load(Ordering::Relaxed) {
        json!(o.nome())
    } else {
        json!(caminho)
    };
    Ok(e)
}

#[tauri::command(async)]
pub fn oficina(app: AppHandle, s: State<Oficinas>, projeto: String, caminho: String, pedido: Pedido) -> R<Value> {
    match pedido {
        Pedido::Fechar => {
            let mut v = s.0.lock().unwrap();
            // O mesmo arquivo pode estar com dois nomes: o que abriu e o que passou a gravar.
            if let Some(x) = v.remove(&chave(&projeto, &caminho)) {
                v.retain(|_, y| !Arc::ptr_eq(&x, y));
            }
            return Ok(Value::Null);
        }
        Pedido::Novo => {
            let l = lugar(&app.state::<App>(), &projeto)?;
            if arquivos::existe(&l, &caminho) {
                return Err("Já existe um arquivo com esse nome".into());
            }
            arquivos::gravar(&l, &caminho, &novo(&caminho)?.bytes()?, None)?;
            return Ok(Value::Null);
        }
        _ => {}
    }
    let x = abre(&app, &projeto, &caminho, matches!(pedido, Pedido::Abrir { de_novo: true }), false)?;
    let mut o = x.oficio();
    let o = o.as_mut();
    match pedido {
        Pedido::Abrir { .. } | Pedido::Fechar | Pedido::Novo => estado(&x, &caminho, o, Value::Null),
        Pedido::Pergunta { qual, params } => o.pergunta(&qual, params),
        Pedido::Passos { passos } => {
            let r = o.passos(passos.into_iter().map(|p| (p.comando, p.params)).collect())?;
            x.renova(o)?;
            estado(&x, &caminho, o, json!(r))
        }
        Pedido::Gestos { gestos } => {
            let mut r = vec![];
            for g in gestos {
                r.push(o.gesto(g)?);
            }
            x.renova(o)?;
            estado(&x, &caminho, o, json!(r))
        }
        Pedido::Salvar => {
            salva(&app, &projeto, &caminho, &x, o)?;
            estado(&x, &caminho, o, Value::Null)
        }
        Pedido::Exportar { destino, params } => o.exporta(Path::new(&destino), params),
    }
}
/// O desenho: largura e altura, depois os pontos em RGBA.
#[tauri::command(async)]
pub fn oficina_pinta(app: AppHandle, projeto: String, caminho: String, pedido: Value) -> R<Response> {
    let x = abre(&app, &projeto, &caminho, false, false)?;
    let r = x.retrato.read().unwrap_or_else(|e| e.into_inner()).clone();
    let (w, h, px) = r.pinta(&pedido)?;
    let mut v = Vec::with_capacity(8 + px.len());
    v.extend(w.to_le_bytes());
    v.extend(h.to_le_bytes());
    v.extend_from_slice(&px);
    Ok(Response::new(v))
}

/// O agente so le e poe no arquivo o que esta dentro do projeto.
fn so_do_projeto(v: &mut Value, raiz: Option<&Path>) -> R<()> {
    let confere = |t: &str| -> R<Value> {
        let p = Path::new(t);
        let raiz = raiz.ok_or("Na VPS o arquivo precisa vir em base64")?;
        let fora = p.is_absolute() || p.components().any(|c| !matches!(c, Component::Normal(_) | Component::CurDir));
        let cheio = raiz.join(p);
        let mora = cheio
            .canonicalize()
            .ok()
            .zip(raiz.canonicalize().ok())
            .is_some_and(|(a, b)| a.starts_with(b));
        if fora || !mora {
            Err(format!("{t} nao esta no projeto"))
        } else {
            Ok(json!(cheio.to_string_lossy()))
        }
    };
    match v {
        Value::Object(m) => {
            for (k, x) in m.iter_mut() {
                let arquivo = matches!(
                    k.as_str(),
                    "path" | "paths" | "file" | "files" | "folder" | "out" | "out_dir" | "image"
                );
                match x {
                    Value::String(t) if arquivo => *x = confere(t)?,
                    Value::Array(a) if arquivo && a.iter().all(Value::is_string) => {
                        for y in a.iter_mut() {
                            *y = confere(y.as_str().unwrap_or_default())?;
                        }
                    }
                    x => so_do_projeto(x, raiz)?,
                }
            }
        }
        Value::Array(a) => a.iter_mut().try_for_each(|x| so_do_projeto(x, raiz))?,
        _ => {}
    }
    Ok(())
}
/// As ferramentas do agente. No modo de perguntar, o que ele faz fica na tela sem salvar.
pub fn agente(app: &AppHandle, projeto: &str, modo: Modo, tipo: &str, faz: &str, p: &Value) -> R<Value> {
    if faz == "comandos" {
        let b = p["busca"].as_str().unwrap_or("");
        return Ok(match tipo {
            "slides" => json!(Deck::comandos(b)),
            "documento" => json!(Texto::comandos(b)),
            "pdf" => json!(Pdf::comandos(b)),
            "imagem" => json!(Foto::comandos(b)),
            _ => return Err("Nao conheco esse editor".into()),
        });
    }
    let caminho = p["arquivo"].as_str().unwrap_or("").replace('\\', "/");
    let caminho = caminho.trim_start_matches("./");
    if caminho.is_empty() || caminho.split('/').any(|x| x == "..") || Path::new(caminho).is_absolute() {
        return Err("Diga o arquivo, dentro do projeto".into());
    }
    let ja = app.state::<Oficinas>().0.lock().unwrap().contains_key(&chave(projeto, caminho));
    let x = abre(app, projeto, caminho, false, faz == "fazer" && modo != Modo::Planejar)?;
    let mut o = x.oficio();
    let o = o.as_mut();
    let r = match faz {
        "ler" => match p["pergunta"].as_str() {
            Some(q) => {
                let mut k = p["params"].clone();
                so_do_projeto(&mut k, None)?;
                o.pergunta(q, k)
            }
            None => o.estado(),
        },
        "ver" => {
            let (w, h, px) = o.retrato()?.pinta(&p["params"])?;
            let j = concat_filme::jpeg(w, h, &px, 82).ok_or("Nao consegui gravar a imagem")?;
            Ok(json!({ "imagem": B64.encode(j) }))
        }
        "fazer" if modo == Modo::Planejar => Err("Agora e so planejar. Diga o que faria no arquivo".into()),
        "fazer" => {
            let v: Vec<Passo> = le(p["passos"].clone()).map_err(|_| "Mande passos: [{ comando, params }]")?;
            let l = lugar(&app.state::<App>(), projeto)?;
            let raiz = match &l {
                Lugar::Local { pasta } => Some(pasta.as_path()),
                Lugar::Ssh { .. } => None,
            };
            let mut v: Vec<(String, Value)> = v.into_iter().map(|p| (p.comando, p.params)).collect();
            v.iter_mut().try_for_each(|(_, p)| so_do_projeto(p, raiz))?;
            let r = o.passos(v)?;
            x.renova(o)?;
            let grava = matches!(modo, Modo::Edicoes | Modo::Automatico);
            if grava {
                salva(app, projeto, caminho, &x, o)?;
            }
            let _ = app.emit("oficina", json!({ "projeto": projeto, "caminho": caminho }));
            Ok(json!({
                "resultados": r, "salvo": grava, "arquivo": o.nome(),
                "aviso": if grava { "Salvo no arquivo." } else { "Esta na tela da pessoa, sem salvar. Ela confere e salva." }
            }))
        }
        _ => Err("Nao conheco esse pedido".into()),
    };
    if !ja && !o.sujo() {
        app.state::<Oficinas>().0.lock().unwrap().remove(&chave(projeto, caminho));
    }
    r
}

#[cfg(test)]
mod testes {
    use super::*;
    #[test]
    fn o_agente_nao_sai_do_projeto() {
        let raiz = std::env::temp_dir().join(format!("concat-oficina-{}", std::process::id()));
        std::fs::create_dir_all(raiz.join("fotos")).unwrap();
        std::fs::write(raiz.join("fotos/a.png"), "x").unwrap();
        let mut ok = json!({ "pictures": [{ "path": "fotos/a.png" }] });
        so_do_projeto(&mut ok, Some(&raiz)).unwrap();
        assert!(ok["pictures"][0]["path"].as_str().unwrap().ends_with("a.png"));
        for ruim in ["../segredo", "/etc/passwd", "fotos/../../x", "fotos/nao-existe.png"] {
            assert!(so_do_projeto(&mut json!({ "path": ruim }), Some(&raiz)).is_err(), "{ruim}");
            assert!(
                so_do_projeto(&mut json!({ "paths": ["fotos/a.png", ruim] }), Some(&raiz)).is_err(),
                "{ruim}"
            );
            assert!(so_do_projeto(&mut json!({ "out": ruim }), Some(&raiz)).is_err(), "{ruim}");
        }
        std::fs::remove_dir_all(raiz).unwrap();
    }
}
