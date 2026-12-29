//! O navegador do agente: um Chrome ou Edge sem janela, visto dentro do Concat. Agente e pessoa mexem na mesma pagina.
use crate::{App, R};
use base64::{Engine, engine::general_purpose::STANDARD as B64};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    net::TcpStream,
    path::PathBuf,
    process::{Child, Command, Stdio},
    sync::{
        Arc, Mutex,
        atomic::{AtomicU64, Ordering::Relaxed},
        mpsc::{Sender, channel},
    },
    time::{Duration, Instant},
};
use tauri::{
    AppHandle, Emitter, Manager, State,
    ipc::{Channel, InvokeResponseBody},
};
use tungstenite::{Message, WebSocket, protocol::Role};

/// Um passo, do jeito que o teste vai repetir.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct Passo {
    pub faz: String,
    #[serde(default)]
    pub papel: String,
    #[serde(default)]
    pub nome: String,
    #[serde(default)]
    pub valor: String,
    #[serde(default)]
    pub diz: String,
}
type Esperas = Arc<Mutex<HashMap<u64, Sender<Value>>>>;
struct Aba {
    filho: Mutex<Child>,
    escreve: Mutex<WebSocket<TcpStream>>,
    esperas: Esperas,
    conta: AtomicU64,
    sessao: String,
    carregou: Arc<Mutex<Instant>>,
    avisos: Arc<Mutex<Vec<String>>>,
    passos: Mutex<Vec<Passo>>,
    liberados: Mutex<Vec<String>>,
    tamanho: Mutex<(u32, u32)>,
}
impl Drop for Aba {
    fn drop(&mut self) {
        if let Ok(mut f) = self.filho.lock() {
            let _ = f.kill();
            let _ = f.wait();
        }
    }
}
#[derive(Default)]
pub struct Navegadores {
    abas: Mutex<HashMap<String, Arc<Aba>>>,
    telas: Arc<Mutex<HashMap<String, Channel<InvokeResponseBody>>>>,
}
const LARGURA: u32 = 1280;
const ALTURA: u32 = 800;

pub fn programa() -> Option<PathBuf> {
    if let Some(p) = std::env::var_os("CONCAT_NAVEGADOR") {
        return Some(p.into());
    }
    if cfg!(windows) {
        for v in ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"] {
            if let Some(b) = std::env::var_os(v) {
                for c in [
                    r"Google\Chrome\Application\chrome.exe",
                    r"Microsoft\Edge\Application\msedge.exe",
                    r"BraveSoftware\Brave-Browser\Application\brave.exe",
                ] {
                    let p = PathBuf::from(&b).join(c);
                    if p.is_file() {
                        return Some(p);
                    }
                }
            }
        }
    }
    if cfg!(target_os = "macos") {
        for c in [
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
        ] {
            let p = PathBuf::from(c);
            if p.is_file() {
                return Some(p);
            }
        }
    }
    [
        "google-chrome",
        "google-chrome-stable",
        "chromium",
        "chromium-browser",
        "microsoft-edge",
        "brave-browser",
    ]
    .iter()
    .find_map(|n| concat_projeto::lugar::achar(n))
}

/// Endereco da propria maquina. Outro site pede licenca antes.
pub fn e_local(url: &str) -> bool {
    let h = maquina(url);
    h == "localhost" || h.ends_with(".localhost") || h == "127.0.0.1" || h == "[::1]"
}
pub fn maquina(url: &str) -> String {
    let r = url.split_once("://").map_or(url, |(_, r)| r);
    let r = r.split(['/', '?', '#']).next().unwrap_or("");
    let r = r.rsplit('@').next().unwrap_or("");
    if r.starts_with('[') {
        r.split_inclusive(']').next().unwrap_or("").to_lowercase()
    } else {
        r.split(':').next().unwrap_or("").to_lowercase()
    }
}

impl Aba {
    /// Se o perfil ficou preso num navegador que sobrou de um fechamento ruim, abre com um perfil limpo.
    fn abrir(app: &AppHandle, projeto: &str) -> R<Self> {
        let raiz = app.state::<App>().raiz.join("navegador");
        if let Ok(v) = std::fs::read_dir(&raiz) {
            for x in v.flatten().filter(|x| x.file_name().to_string_lossy().starts_with("limpo-")) {
                let _ = std::fs::remove_dir_all(x.path());
            }
        }
        Self::abrir_em(app, projeto, raiz.join(projeto), 8)
            .or_else(|_| Self::abrir_em(app, projeto, raiz.join(format!("limpo-{}", crate::id())), 20))
    }
    fn abrir_em(app: &AppHandle, projeto: &str, dir: PathBuf, espera: u64) -> R<Self> {
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let porta = dir.join("DevToolsActivePort");
        let _ = std::fs::remove_file(&porta);
        let mut c = Command::new(programa().ok_or("Instale o Chrome ou o Edge para o agente navegar")?);
        c.args([
            "--headless=new",
            "--remote-debugging-port=0",
            "--no-first-run",
            "--no-default-browser-check",
            "--disable-extensions",
            "--disable-sync",
            "--mute-audio",
            "--hide-scrollbars",
            "--lang=pt-BR",
        ])
        .arg(format!("--window-size={LARGURA},{ALTURA}"))
        .arg(format!("--user-data-dir={}", dir.display()));
        if std::env::var_os("CONCAT_NAVEGADOR_SOLTO").is_some() {
            c.arg("--no-sandbox");
        }
        let mut filho = concat_projeto::lugar::sem_janela(c.arg("about:blank"))
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|e| e.to_string())?;
        let fim = Instant::now() + Duration::from_secs(espera);
        let (p, caminho) = loop {
            if let Some((p, c)) = std::fs::read_to_string(&porta).ok().and_then(|t| {
                let mut l = t.lines();
                Some((l.next()?.parse::<u16>().ok()?, l.next()?.to_string()))
            }) {
                break (p, c);
            }
            if Instant::now() > fim || filho.try_wait().ok().flatten().is_some() {
                let _ = filho.kill();
                return Err("O navegador nao abriu".into());
            }
            std::thread::sleep(Duration::from_millis(60));
        };
        let rede = TcpStream::connect(("127.0.0.1", p)).map_err(|e| e.to_string())?;
        let _ = rede.set_nodelay(true);
        let (ws, _) = tungstenite::client(format!("ws://127.0.0.1:{p}{caminho}"), rede).map_err(|e| e.to_string())?;
        let rede = ws.into_inner();
        let conf = Some(
            tungstenite::protocol::WebSocketConfig::default()
                .max_message_size(Some(64 << 20))
                .max_frame_size(Some(64 << 20)),
        );
        let mut le = WebSocket::from_raw_socket(rede.try_clone().map_err(|e| e.to_string())?, Role::Client, conf);
        let escreve = Mutex::new(WebSocket::from_raw_socket(rede, Role::Client, conf));
        let (esperas, carregou, avisos) = (
            Esperas::default(),
            Arc::new(Mutex::new(Instant::now())),
            Arc::new(Mutex::new(vec![])),
        );
        let telas = app.state::<Navegadores>().telas.clone();
        let mut aba = Aba {
            filho: Mutex::new(filho),
            escreve,
            esperas: esperas.clone(),
            conta: AtomicU64::new(1),
            sessao: String::new(),
            carregou: carregou.clone(),
            avisos: avisos.clone(),
            passos: Mutex::default(),
            liberados: Mutex::default(),
            tamanho: Mutex::new((LARGURA, ALTURA)),
        };
        let (a, proj, quadros) = (app.clone(), projeto.to_string(), channel::<Value>());
        let manda_quadro = quadros.0;
        std::thread::spawn(move || {
            while let Ok(m) = le.read() {
                let Message::Text(t) = m else { continue };
                let Ok(v) = serde_json::from_str::<Value>(t.as_str()) else {
                    continue;
                };
                if let Some(i) = v["id"].as_u64() {
                    if let Some(e) = esperas.lock().unwrap().remove(&i) {
                        let _ = e.send(v);
                    }
                    continue;
                }
                let anota = |t: String| {
                    let mut a = avisos.lock().unwrap();
                    if a.len() < 100 {
                        a.push(t.chars().take(400).collect());
                    }
                };
                match v["method"].as_str().unwrap_or("") {
                    "Page.screencastFrame" => {
                        if let Some(c) = telas.lock().unwrap().get(&proj) {
                            if let Ok(b) = B64.decode(v["params"]["data"].as_str().unwrap_or("")) {
                                let _ = c.send(InvokeResponseBody::Raw(b));
                            }
                        }
                        let _ = manda_quadro.send(v["params"]["sessionId"].clone());
                    }
                    "Page.loadEventFired" | "Page.frameStoppedLoading" => *carregou.lock().unwrap() = Instant::now(),
                    "Page.frameNavigated" if v["params"]["frame"]["parentId"].is_null() => {
                        let _ = a.emit(
                            "navegador",
                            json!({ "projeto": proj, "tipo": "foi", "url": v["params"]["frame"]["url"] }),
                        );
                    }
                    "Runtime.exceptionThrown" => anota(format!(
                        "Erro na pagina: {}",
                        v["params"]["exceptionDetails"]["exception"]["description"]
                            .as_str()
                            .or(v["params"]["exceptionDetails"]["text"].as_str())
                            .unwrap_or("")
                    )),
                    "Log.entryAdded" if v["params"]["entry"]["level"] == "error" => anota(format!(
                        "{} {}",
                        v["params"]["entry"]["text"].as_str().unwrap_or(""),
                        v["params"]["entry"]["url"].as_str().unwrap_or("")
                    )),
                    // Caixa de alerta trava a pagina: aceita e conta o que ela dizia.
                    "Page.javascriptDialogOpening" => {
                        anota(format!("Caixa de aviso: {}", v["params"]["message"].as_str().unwrap_or("")));
                        let _ = manda_quadro.send(json!({ "caixa": true }));
                    }
                    _ => {}
                }
            }
            app_fechou(&a, &proj);
        });
        let alvo = aba.pede("Target.createTarget", json!({ "url": "about:blank" }))?;
        aba.sessao = aba.pede("Target.attachToTarget", json!({ "targetId": alvo["targetId"], "flatten": true }))?["sessionId"]
            .as_str()
            .unwrap_or("")
            .into();
        for d in ["Page.enable", "Runtime.enable", "Log.enable"] {
            aba.pede(d, json!({}))?;
        }
        aba.pede(
            "Emulation.setDeviceMetricsOverride",
            json!({ "width": LARGURA, "height": ALTURA, "deviceScaleFactor": 1, "mobile": false }),
        )?;
        let _ = aba.pede("Browser.setDownloadBehavior", json!({ "behavior": "deny" }));
        let (ap, proj) = (app.clone(), projeto.to_string());
        std::thread::spawn(move || {
            for q in quadros.1 {
                let Some(a) = ap.state::<Navegadores>().abas.lock().unwrap().get(&proj).cloned() else {
                    continue;
                };
                if q.get("caixa").is_some() {
                    a.solta("Page.handleJavaScriptDialog", json!({ "accept": true }));
                } else {
                    a.solta("Page.screencastFrameAck", json!({ "sessionId": q }));
                }
            }
        });
        Ok(aba)
    }
    fn manda(&self, metodo: &str, params: Value) -> R<u64> {
        let i = self.conta.fetch_add(1, Relaxed);
        let mut m = json!({ "id": i, "method": metodo, "params": params });
        if !self.sessao.is_empty() && !metodo.starts_with("Target.") && !metodo.starts_with("Browser.") {
            m["sessionId"] = json!(self.sessao);
        }
        self.escreve
            .lock()
            .unwrap()
            .send(Message::text(m.to_string()))
            .map_err(|_| "O navegador fechou".to_string())?;
        Ok(i)
    }
    fn solta(&self, metodo: &str, params: Value) {
        let _ = self.manda(metodo, params);
    }
    fn pede(&self, metodo: &str, params: Value) -> R<Value> {
        // A espera entra antes do envio: a resposta pode chegar no meio.
        let (tx, rx) = channel();
        let i = self.conta.load(Relaxed);
        let mut e = self.esperas.lock().unwrap();
        e.insert(i, tx);
        let j = self.manda(metodo, params);
        if let Ok(j) = j {
            if j != i {
                if let Some(t) = e.remove(&i) {
                    e.insert(j, t);
                }
            }
        }
        drop(e);
        j?;
        let v = rx
            .recv_timeout(Duration::from_secs(30))
            .map_err(|_| "O navegador nao respondeu".to_string())?;
        if let Some(e) = v.get("error") {
            return Err(e["message"].as_str().unwrap_or("O navegador recusou").into());
        }
        Ok(v["result"].clone())
    }
    fn roda(&self, js: &str) -> R<Value> {
        let r = self.pede(
            "Runtime.evaluate",
            json!({ "expression": js, "returnByValue": true, "awaitPromise": true }),
        )?;
        if let Some(e) = r.get("exceptionDetails") {
            return Err(e["exception"]["description"]
                .as_str()
                .unwrap_or("A pagina deu erro")
                .lines()
                .next()
                .unwrap_or("")
                .into());
        }
        Ok(r["result"]["value"].clone())
    }
    /// Espera a pagina parar de carregar e ficar quieta um instante.
    fn assenta(&self) {
        let fim = Instant::now() + Duration::from_secs(12);
        std::thread::sleep(Duration::from_millis(250));
        while Instant::now() < fim {
            if self.roda("document.readyState").is_ok_and(|v| v == "complete")
                && self.carregou.lock().unwrap().elapsed() > Duration::from_millis(250)
            {
                return;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
    }
}
fn app_fechou(a: &AppHandle, p: &str) {
    a.state::<Navegadores>().abas.lock().unwrap().remove(p);
    let _ = a.emit("navegador", json!({ "projeto": p, "tipo": "fechou" }));
}
fn aba(app: &AppHandle, projeto: &str) -> R<Arc<Aba>> {
    let n = app.state::<Navegadores>();
    if let Some(a) = n.abas.lock().unwrap().get(projeto) {
        return Ok(a.clone());
    }
    let a = Arc::new(Aba::abrir(app, projeto)?);
    n.abas.lock().unwrap().insert(projeto.into(), a.clone());
    let tem_tela = n.telas.lock().unwrap().contains_key(projeto);
    if tem_tela {
        liga_tela(&a);
    }
    let _ = app.emit("navegador", json!({ "projeto": projeto, "tipo": "abriu" }));
    Ok(a)
}
fn liga_tela(a: &Aba) {
    let (l, h) = *a.tamanho.lock().unwrap();
    a.solta(
        "Page.startScreencast",
        json!({ "format": "jpeg", "quality": 72, "maxWidth": l, "maxHeight": h, "everyNthFrame": 1 }),
    );
}

/// Lista o que da para usar na pagina, com uma marca por item. A marca vale ate a proxima leitura.
const VER: &str = r#"(() => { const P = { a: 'link', button: 'button', select: 'combobox', textarea: 'textbox', nav: 'navigation' }, T = { checkbox: 'checkbox', radio: 'radio', submit: 'button', button: 'button', range: 'slider', search: 'searchbox' };
const papel = (e) => e.getAttribute('role') || (e.localName === 'input' ? T[e.type] || 'textbox' : P[e.localName] || (/^h[1-6]$/.test(e.localName) ? 'heading' : e.isContentEditable ? 'textbox' : ''));
const nome = (e) => (e.getAttribute('aria-label') || (e.getAttribute('aria-labelledby') || '').split(' ').map((i) => document.getElementById(i)?.innerText || '').join(' ').trim() || (e.labels?.[0]?.innerText) || e.getAttribute('alt') || e.placeholder || (/^(input|select|textarea)$/.test(e.localName) ? e.name : e.innerText) || e.title || '').replace(/\s+/g, ' ').trim().slice(0, 100);
const ve = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > .05; };
const itens = [], linhas = []; window.__concat = { itens, papel, nome };
const anda = (n) => { for (const e of n.children) { if (/^(script|style|noscript|svg|template)$/.test(e.localName) || !ve(e) && !e.children.length) continue; const p = papel(e), usa = p && !['heading', 'navigation', 'main', 'presentation', 'none', 'img', 'list', 'listitem', 'region', 'banner', 'contentinfo', 'article', 'status', 'log'].includes(p) || e.onclick || e.tabIndex >= 0 && getComputedStyle(e).cursor === 'pointer';
  if (usa && ve(e)) { itens.push(e); const x = [e.disabled && 'desligado', e.checked && 'marcado', e.getAttribute('aria-expanded') === 'true' && 'aberto', e.getAttribute('aria-pressed') === 'true' && 'ligado'].filter(Boolean); linhas.push(`[${itens.length}] ${p || 'item'} "${nome(e)}"${/^(input|textarea|select)$/.test(e.localName) && e.type !== 'password' && e.value ? ` = "${String(e.value).slice(0, 80)}"` : ''}${x.length ? ` (${x.join(', ')})` : ''}`); continue; }
  const t = [...e.childNodes].filter((x) => x.nodeType === 3).map((x) => x.data.trim()).join(' ').trim(); if (t && ve(e)) linhas.push(p === 'heading' ? `# ${t.slice(0, 160)}` : t.slice(0, 300)); if (e.shadowRoot) anda(e.shadowRoot); anda(e); } };
anda(document.body); return { titulo: document.title, url: location.href, texto: linhas.slice(0, 400).join('\n') }; })()"#;
fn achar_item(a: &Aba, marca: u64) -> R<(f64, f64, String, String)> {
    let v = a.roda(&format!("(() => {{ const c = window.__concat, e = c && c.itens[{marca} - 1]; if (!e || !e.isConnected) return null; e.scrollIntoView({{ block: 'center', inline: 'center', behavior: 'instant' }}); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, c.papel(e), c.nome(e)]; }})()"))?;
    if v.is_null() {
        return Err("Esse item sumiu da pagina. Leia a pagina de novo.".into());
    }
    Ok((
        v[0].as_f64().unwrap_or(0.0),
        v[1].as_f64().unwrap_or(0.0),
        v[2].as_str().unwrap_or("").into(),
        v[3].as_str().unwrap_or("").into(),
    ))
}

/// Precisa perguntar a pessoa antes de abrir este endereco?
pub fn precisa_licenca(app: &AppHandle, projeto: &str, url: &str) -> bool {
    !e_local(url)
        && !app
            .state::<Navegadores>()
            .abas
            .lock()
            .unwrap()
            .get(projeto)
            .is_some_and(|a| a.liberados.lock().unwrap().contains(&maquina(url)))
}
pub fn liberar(app: &AppHandle, projeto: &str, url: &str) -> R<()> {
    aba(app, projeto)?.liberados.lock().unwrap().push(maquina(url));
    Ok(())
}

/// Uma acao do agente. `diz` e a frase do balao ao lado do ponteiro.
pub fn agente(app: &AppHandle, projeto: &str, quem: &str, faz: &str, p: &Value) -> R<Value> {
    let a = aba(app, projeto)?;
    let diz = p["diz"].as_str().unwrap_or("").chars().take(140).collect::<String>();
    let t = |k: &str| p[k].as_str().unwrap_or("").to_string();
    let mostra = |x: Option<(f64, f64)>, clica: bool| {
        let _ = app.emit("navegador", json!({ "projeto": projeto, "tipo": "ponteiro", "quem": quem, "x": x.map(|p| p.0), "y": x.map(|p| p.1), "diz": diz, "clica": clica }));
    };
    let passo = |faz: &str, papel: &str, nome: &str, valor: &str| {
        a.passos.lock().unwrap().push(Passo {
            faz: faz.into(),
            papel: papel.into(),
            nome: nome.into(),
            valor: valor.into(),
            diz: diz.clone(),
        });
        let _ = app.emit("navegador", json!({ "projeto": projeto, "tipo": "passos" }));
    };
    let clica = |x: f64, y: f64, vezes: u32| -> R<()> {
        a.pede("Input.dispatchMouseEvent", json!({ "type": "mouseMoved", "x": x, "y": y }))?;
        for t in ["mousePressed", "mouseReleased"] {
            a.pede(
                "Input.dispatchMouseEvent",
                json!({ "type": t, "x": x, "y": y, "button": "left", "clickCount": vezes }),
            )?;
        }
        Ok(())
    };
    // Tempo para o olho seguir o ponteiro ate o alvo.
    let anda = || std::thread::sleep(Duration::from_millis(420));
    let le = || -> R<Value> {
        let v = a.roda(VER)?;
        let avisos: Vec<String> = std::mem::take(&mut *a.avisos.lock().unwrap());
        Ok(json!(format!(
            "{}\n{}\n\n{}{}",
            v["titulo"].as_str().unwrap_or(""),
            v["url"].as_str().unwrap_or(""),
            v["texto"].as_str().unwrap_or(""),
            if avisos.is_empty() {
                String::new()
            } else {
                format!("\n\nAvisos da pagina:\n{}", avisos.join("\n"))
            }
        )))
    };
    match faz {
        "abrir" => {
            let mut u = t("url");
            if !u.contains("://") {
                u = format!("{}{u}", if e_local(&u) { "http://" } else { "https://" });
            }
            if !u.starts_with("http://") && !u.starts_with("https://") {
                return Err("So abro enderecos http e https".into());
            }
            mostra(None, false);
            let r = a.pede("Page.navigate", json!({ "url": u }))?;
            if let Some(e) = r["errorText"].as_str() {
                return Err(format!("A pagina nao abriu: {e}"));
            }
            a.assenta();
            passo("abrir", "", "", &u);
            le()
        }
        "ver" => le(),
        "clicar" => {
            let (x, y, papel, nome) = achar_item(&a, p["item"].as_u64().unwrap_or(0))?;
            mostra(Some((x, y)), true);
            anda();
            clica(x, y, 1)?;
            a.assenta();
            passo("clicar", &papel, &nome, "");
            le()
        }
        "escrever" => {
            let (x, y, papel, nome) = achar_item(&a, p["item"].as_u64().unwrap_or(0))?;
            let texto = t("texto");
            mostra(Some((x, y)), true);
            anda();
            clica(x, y, 3)?;
            a.pede("Input.insertText", json!({ "text": texto }))?;
            passo("escrever", &papel, &nome, &texto);
            if p["enter"] == true {
                tecla(&a, "Enter")?;
                passo("tecla", "", "", "Enter");
            }
            a.assenta();
            le()
        }
        "escolher" => {
            let i = p["item"].as_u64().unwrap_or(0);
            let (x, y, papel, nome) = achar_item(&a, i)?;
            let op = t("opcao");
            mostra(Some((x, y)), true);
            anda();
            let ok = a.roda(&format!("(() => {{ const e = window.__concat.itens[{i} - 1], o = [...(e.options || [])].find((o) => o.text.trim() === {0} || o.value === {0}); if (!o) return false; e.value = o.value; e.dispatchEvent(new Event('input', {{ bubbles: true }})); e.dispatchEvent(new Event('change', {{ bubbles: true }})); return true; }})()", json!(op)))?;
            if ok != true {
                return Err("Essa opcao nao existe".into());
            }
            a.assenta();
            passo("escolher", &papel, &nome, &op);
            le()
        }
        "tecla" => {
            let k = t("tecla");
            mostra(None, false);
            tecla(&a, &k)?;
            a.assenta();
            passo("tecla", "", "", &k);
            le()
        }
        "rolar" => {
            let d = if t("para") == "cima" { -600.0 } else { 600.0 };
            let (l, h) = *a.tamanho.lock().unwrap();
            mostra(None, false);
            a.pede(
                "Input.dispatchMouseEvent",
                json!({ "type": "mouseWheel", "x": l / 2, "y": h / 2, "deltaX": 0, "deltaY": d }),
            )?;
            std::thread::sleep(Duration::from_millis(350));
            le()
        }
        "conferir" => {
            let x = t("texto");
            mostra(None, false);
            let fim = Instant::now() + Duration::from_secs(5);
            loop {
                let tem = a.roda(&format!(
                    "document.body.innerText.toLowerCase().includes({}.toLowerCase())",
                    json!(x)
                ))? == true;
                if tem {
                    passo("conferir", "", "", &x);
                    return Ok(json!("Aparece na pagina."));
                }
                if Instant::now() > fim {
                    return Err(format!("\"{x}\" nao aparece na pagina"));
                }
                std::thread::sleep(Duration::from_millis(200));
            }
        }
        "foto" => Ok(json!({ "imagem": a.pede("Page.captureScreenshot", json!({ "format": "jpeg", "quality": 80 }))?["data"] })),
        _ => Err("Nao conheco essa acao".into()),
    }
}
fn tecla(a: &Aba, k: &str) -> R<()> {
    let (cod, n, texto) = match k {
        "Enter" => ("Enter", 13, "\r"),
        "Tab" => ("Tab", 9, ""),
        "Escape" => ("Escape", 27, ""),
        "Backspace" => ("Backspace", 8, ""),
        "Delete" => ("Delete", 46, ""),
        "ArrowDown" => ("ArrowDown", 40, ""),
        "ArrowUp" => ("ArrowUp", 38, ""),
        "ArrowLeft" => ("ArrowLeft", 37, ""),
        "ArrowRight" => ("ArrowRight", 39, ""),
        "Home" => ("Home", 36, ""),
        "End" => ("End", 35, ""),
        "PageDown" => ("PageDown", 34, ""),
        "PageUp" => ("PageUp", 33, ""),
        " " | "Space" => ("Space", 32, " "),
        _ => return Err("Nao conheco essa tecla".into()),
    };
    let chave = if cod == "Space" { " " } else { cod };
    a.pede("Input.dispatchKeyEvent", json!({ "type": if texto.is_empty() { "rawKeyDown" } else { "keyDown" }, "key": chave, "code": cod, "windowsVirtualKeyCode": n, "text": texto }))?;
    a.pede(
        "Input.dispatchKeyEvent",
        json!({ "type": "keyUp", "key": chave, "code": cod, "windowsVirtualKeyCode": n }),
    )
    .map(|_| ())
}

/// O teste do Playwright que repete os passos.
pub fn como_teste(nome: &str, passos: &[Passo]) -> String {
    let j = |s: &str| serde_json::to_string(s).unwrap_or_default();
    let alvo = |p: &Passo| {
        if p.nome.is_empty() {
            format!(
                "page.locator({}).first()",
                j(&format!("[role={0}], {0}", if p.papel.is_empty() { "button" } else { &p.papel }))
            )
        } else if p.papel.is_empty() || p.papel == "item" {
            format!("page.getByText({}, {{ exact: true }}).first()", j(&p.nome))
        } else {
            format!("page.getByRole({}, {{ name: {} }}).first()", j(&p.papel), j(&p.nome))
        }
    };
    let linhas: Vec<String> = passos
        .iter()
        .map(|p| {
            let l = match p.faz.as_str() {
                "abrir" => format!("await page.goto({});", j(&p.valor)),
                "clicar" => format!("await {}.click();", alvo(p)),
                "escrever" => format!("await {}.fill({});", alvo(p), j(&p.valor)),
                "escolher" => format!("await {}.selectOption({});", alvo(p), j(&p.valor)),
                "tecla" => format!("await page.keyboard.press({});", j(&p.valor)),
                _ => format!(
                    "await expect(page.locator('body')).toContainText({}, {{ ignoreCase: true }});",
                    j(&p.valor)
                ),
            };
            if p.diz.is_empty() {
                format!("  {l}")
            } else {
                format!("  // {}\n  {l}", p.diz.replace(['\n', '\r'], " "))
            }
        })
        .collect();
    format!(
        "import {{ test, expect }} from '@playwright/test';\n\ntest({}, async ({{ page }}) => {{\n{}\n}});\n",
        j(nome),
        linhas.join("\n")
    )
}

// ---- A pessoa ----
#[tauri::command(async)]
pub fn navegador_ver(app: AppHandle, n: State<Navegadores>, projeto: String, tela: Channel<InvokeResponseBody>) -> R<bool> {
    n.telas.lock().unwrap().insert(projeto.clone(), tela);
    let a = n.abas.lock().unwrap().get(&projeto).cloned();
    if let Some(a) = &a {
        a.solta("Page.stopScreencast", json!({}));
        liga_tela(a);
        if let Ok(u) = a.roda("location.href") {
            let _ = app.emit("navegador", json!({ "projeto": projeto, "tipo": "foi", "url": u }));
        }
    }
    Ok(a.is_some())
}
/// A pagina tem o formato do lugar em que aparece, como em qualquer navegador.
#[tauri::command(async)]
pub fn navegador_tamanho(n: State<Navegadores>, projeto: String, largura: u32, altura: u32) -> R<()> {
    let Some(a) = n.abas.lock().unwrap().get(&projeto).cloned() else {
        return Ok(());
    };
    let t = (largura.clamp(320, 2560), altura.clamp(240, 2560));
    if std::mem::replace(&mut *a.tamanho.lock().unwrap(), t) == t {
        return Ok(());
    }
    a.pede(
        "Emulation.setDeviceMetricsOverride",
        json!({ "width": t.0, "height": t.1, "deviceScaleFactor": 1, "mobile": false }),
    )?;
    a.solta("Page.stopScreencast", json!({}));
    liga_tela(&a);
    Ok(())
}
#[tauri::command]
pub fn navegador_largar(n: State<Navegadores>, projeto: String) {
    n.telas.lock().unwrap().remove(&projeto);
    if let Some(a) = n.abas.lock().unwrap().get(&projeto) {
        a.solta("Page.stopScreencast", json!({}));
    }
}
#[tauri::command(async)]
pub fn navegador_ir(app: AppHandle, projeto: String, url: String) -> R<()> {
    let a = aba(&app, &projeto)?;
    match url.as_str() {
        "voltar" | "avancar" => {
            let h = a.pede("Page.getNavigationHistory", json!({}))?;
            let i = h["currentIndex"].as_i64().unwrap_or(0) + if url == "voltar" { -1 } else { 1 };
            if let Some(e) = usize::try_from(i).ok().and_then(|i| h["entries"].get(i)) {
                a.pede("Page.navigateToHistoryEntry", json!({ "entryId": e["id"] }))?;
            }
            Ok(())
        }
        "recarregar" => a.pede("Page.reload", json!({})).map(|_| ()),
        _ => {
            liberar(&app, &projeto, &url)?;
            agente(&app, &projeto, "", "abrir", &json!({ "url": url })).map(|_| ())
        }
    }
}
/// Mouse e teclado da pessoa, repassados. O clique tambem vira passo do teste.
/// O que esta naquele ponto da pagina, para a pessoa mostrar ao agente do que ela fala.
#[tauri::command(async)]
pub fn navegador_apontar(app: AppHandle, projeto: String, x: f64, y: f64) -> R<Value> {
    let a = app
        .state::<Navegadores>()
        .abas
        .lock()
        .unwrap()
        .get(&projeto)
        .cloned()
        .ok_or("O navegador esta fechado")?;
    a.roda(VER)?;
    a.roda(&format!(
        r#"(() => {{
  const e = document.elementFromPoint({x}, {y}); if (!e) return null;
  const c = window.__concat, dele = (e.innerText || e.getAttribute('aria-label') || e.getAttribute('alt') || '').trim().replace(/\s+/g, ' ').slice(0, 40);
  const onde = []; for (let n = e; n && n !== document.body && onde.length < 5; n = n.parentElement) {{
    if (n.id) {{ onde.unshift('#' + n.id); break; }}
    onde.unshift(n.localName + [...n.classList].slice(0, 2).map((k) => '.' + k).join(''));
  }}
  const copia = e.cloneNode(true); for (const i of [copia, ...copia.querySelectorAll('input,textarea')]) {{ i.removeAttribute?.('value'); }}
  const s = getComputedStyle(e), r = e.getBoundingClientRect();
  return {{ nome: (c.papel(e) || e.localName) + (dele ? ' “' + dele + '”' : ''), texto: ['Pagina: ' + location.origin + location.pathname, 'Elemento: ' + onde.join(' > '), 'Tamanho: ' + Math.round(r.width) + ' x ' + Math.round(r.height) + ', letra ' + s.fontSize + ', cor ' + s.color + ', fundo ' + s.backgroundColor, copia.outerHTML.slice(0, 900)].join('\n') }};
}})()"#
    ))
}
#[tauri::command(async)]
pub fn navegador_mao(app: AppHandle, projeto: String, evento: Value) -> R<()> {
    let a = app
        .state::<Navegadores>()
        .abas
        .lock()
        .unwrap()
        .get(&projeto)
        .cloned()
        .ok_or("O navegador esta fechado")?;
    let t = evento["type"].as_str().unwrap_or("").to_string();
    if t == "texto" {
        a.pede("Input.insertText", json!({ "text": evento["text"] }))?;
        let v = a.roda("(() => { const e = document.activeElement, c = window.__concat; return c && e && 'value' in e && e.type !== 'password' ? [c.papel(e), c.nome(e), e.value] : null; })()")?;
        if !v.is_null() {
            let (p, n, x) = (
                v[0].as_str().unwrap_or(""),
                v[1].as_str().unwrap_or(""),
                v[2].as_str().unwrap_or(""),
            );
            let mut ps = a.passos.lock().unwrap();
            if let Some(u) = ps.last_mut().filter(|u| u.faz == "escrever" && u.nome == n) {
                u.valor = x.into();
            } else {
                ps.push(Passo {
                    faz: "escrever".into(),
                    papel: p.into(),
                    nome: n.into(),
                    valor: x.into(),
                    diz: String::new(),
                });
            }
            drop(ps);
            let _ = app.emit("navegador", json!({ "projeto": projeto, "tipo": "passos" }));
        }
        return Ok(());
    }
    if t == "tecla" {
        let k = evento["key"].as_str().unwrap_or("");
        tecla(&a, k)?;
        if k == "Enter" {
            a.passos.lock().unwrap().push(Passo {
                faz: "tecla".into(),
                papel: String::new(),
                nome: String::new(),
                valor: k.into(),
                diz: String::new(),
            });
        }
        return Ok(());
    }
    if !["mousePressed", "mouseReleased", "mouseMoved", "mouseWheel"].contains(&t.as_str()) {
        return Err("Nao conheco esse gesto".into());
    }
    if t == "mousePressed" {
        let v = a.roda(VER).and_then(|_| a.roda(&format!("(() => {{ const c = window.__concat; let e = document.elementFromPoint({}, {}); while (e && !c.itens.includes(e)) e = e.parentElement; return e ? [c.papel(e), c.nome(e)] : null; }})()", evento["x"], evento["y"]))).unwrap_or(Value::Null);
        if !v.is_null() {
            a.passos.lock().unwrap().push(Passo {
                faz: "clicar".into(),
                papel: v[0].as_str().unwrap_or("").into(),
                nome: v[1].as_str().unwrap_or("").into(),
                valor: String::new(),
                diz: String::new(),
            });
            let _ = app.emit("navegador", json!({ "projeto": projeto, "tipo": "passos" }));
        }
    }
    a.pede("Input.dispatchMouseEvent", evento).map(|_| ())
}
#[tauri::command]
pub fn navegador_passos(n: State<Navegadores>, projeto: String, limpa: bool) -> Vec<Passo> {
    let Some(a) = n.abas.lock().unwrap().get(&projeto).cloned() else {
        return vec![];
    };
    let mut p = a.passos.lock().unwrap();
    if limpa {
        p.clear();
    }
    p.clone()
}
#[tauri::command]
pub fn navegador_teste(nome: String, passos: Vec<Passo>) -> String {
    como_teste(&nome, &passos)
}
#[tauri::command(async)]
pub fn navegador_fechar(n: State<Navegadores>, projeto: String) {
    let a = n.abas.lock().unwrap().remove(&projeto);
    drop(a);
}
impl Navegadores {
    pub fn fechar_tudo(&self) {
        self.abas.lock().unwrap().clear();
    }
}

#[cfg(test)]
mod testes {
    use super::*;
    #[test]
    fn sabe_o_que_e_daqui() {
        for u in ["http://localhost:3000/a", "127.0.0.1:80", "http://app.localhost"] {
            assert!(e_local(u), "{u}");
        }
        for u in [
            "https://exemplo.com",
            "http://localhost@exemplo.com",
            "http://localhost.exemplo.com",
            "http://127.0.0.1.exemplo.com",
        ] {
            assert!(!e_local(u), "{u}");
        }
    }
    #[test]
    fn vira_teste_do_playwright() {
        let p = |faz: &str, papel: &str, nome: &str, valor: &str| Passo {
            faz: faz.into(),
            papel: papel.into(),
            nome: nome.into(),
            valor: valor.into(),
            diz: String::new(),
        };
        let t = como_teste(
            "entra \"bem\"",
            &[
                p("abrir", "", "", "http://localhost:3000"),
                p("escrever", "textbox", "E-mail", "a@exemplo.com"),
                p("clicar", "button", "Entrar", ""),
                p("conferir", "", "", "Bem-vinda"),
            ],
        );
        assert!(
            t.contains("test(\"entra \\\"bem\\\"\"")
                && t.contains("page.getByRole(\"button\", { name: \"Entrar\" }).first().click()")
                && t.contains(".fill(\"a@exemplo.com\")")
                && t.contains("toContainText(\"Bem-vinda\"")
        );
    }
}
