//! O que sai do Concat para fora: salvar um arquivo onde a pessoa escolher, gerar PDF e servir midia do projeto para a tela.
use crate::{App, R, navegador};
use concat_projeto::{arquivos, lugar::sem_janela};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};
use tauri::http::{Request, Response, StatusCode, header};
use tauri::ipc::{InvokeBody, Request as Pedido, Response as Resposta};
use tauri::{AppHandle, Manager, Runtime, UriSchemeContext, UriSchemeResponder};
use tauri_plugin_dialog::DialogExt;

/// Os `%20` viram espaco. Escrito aqui porque e a unica parte de URL que o app precisa.
pub fn decifra(t: &str) -> String {
    let b = t.as_bytes();
    let (mut r, mut i) = (Vec::with_capacity(b.len()), 0);
    while i < b.len() {
        let h = if b[i] == b'%' {
            b.get(i + 1..i + 3)
                .and_then(|x| std::str::from_utf8(x).ok())
                .and_then(|x| u8::from_str_radix(x, 16).ok())
        } else {
            None
        };
        if let Some(x) = h {
            r.push(x);
            i += 3;
        } else {
            r.push(b[i]);
            i += 1;
        }
    }
    String::from_utf8_lossy(&r).into_owned()
}

/// Abre a janela de salvar do sistema e grava. Devolve o nome do lugar escolhido, ou nada se a pessoa desistiu.
#[tauri::command(async)]
pub fn exportar(app: AppHandle, pedido: Pedido<'_>) -> R<Option<String>> {
    let InvokeBody::Raw(dados) = pedido.body() else {
        return Err("Faltou o arquivo".into());
    };
    let nome = decifra(pedido.headers().get("nome").and_then(|n| n.to_str().ok()).unwrap_or("arquivo"));
    let fim = nome.rsplit('.').next().unwrap_or("").to_string();
    let escolha = match std::env::var_os("CONCAT_SAIDA") {
        Some(p) => Some(std::path::PathBuf::from(p).join(&nome)),
        None => app
            .dialog()
            .file()
            .set_file_name(&nome)
            .add_filter(fim.to_uppercase(), &[&fim])
            .blocking_save_file()
            .and_then(|p| p.into_path().ok()),
    };
    let Some(p) = escolha else { return Ok(None) };
    std::fs::write(&p, dados).map_err(|e| format!("Nao consegui salvar: {e}"))?;
    Ok(Some(p.file_name().map_or(nome, |n| n.to_string_lossy().into_owned())))
}

/// So escolhe o lugar. Serve para o que demora a ficar pronto, como um video.
#[tauri::command(async)]
pub fn onde_salvar(app: AppHandle, nome: String) -> Option<String> {
    let fim = nome.rsplit('.').next().unwrap_or("").to_string();
    let p = match std::env::var_os("CONCAT_SAIDA") {
        Some(p) => Some(std::path::PathBuf::from(p).join(&nome)),
        None => app
            .dialog()
            .file()
            .set_file_name(&nome)
            .add_filter(fim.to_uppercase(), &[&fim])
            .blocking_save_file()
            .and_then(|p| p.into_path().ok()),
    };
    p.map(|p| p.to_string_lossy().into_owned())
}

/// PDF com texto de verdade, feito pelo Chrome ou Edge que ja esta na maquina.
#[tauri::command(async)]
pub fn fazer_pdf(app: AppHandle, html: String) -> R<Resposta> {
    let programa = navegador::programa().ok_or("Instale o Chrome ou o Edge para gerar PDF")?;
    let pasta = app.state::<App>().raiz.join("pdf").join(crate::id());
    std::fs::create_dir_all(&pasta).map_err(|e| e.to_string())?;
    let r = imprime(&programa, &pasta, &html);
    let _ = std::fs::remove_dir_all(&pasta);
    r.map(Resposta::new)
}
fn imprime(programa: &std::path::Path, pasta: &std::path::Path, html: &str) -> R<Vec<u8>> {
    let (entra, sai) = (pasta.join("pagina.html"), pasta.join("pagina.pdf"));
    std::fs::write(&entra, html).map_err(|e| e.to_string())?;
    let mut c = Command::new(programa);
    c.args([
        "--headless=new",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-extensions",
        "--disable-sync",
        "--no-pdf-header-footer",
        "--virtual-time-budget=4000",
    ]);
    // A pagina ja vem com tudo dentro: ela nao precisa de rede, nem deve ter.
    c.arg("--host-resolver-rules=MAP * ~NOTFOUND");
    if std::env::var_os("CONCAT_NAVEGADOR_SOLTO").is_some() {
        c.arg("--no-sandbox");
    }
    c.arg(format!("--user-data-dir={}", pasta.join("perfil").display()))
        .arg(format!("--print-to-pdf={}", sai.display()))
        .arg(&entra);
    let mut f = sem_janela(&mut c)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| e.to_string())?;
    let fim = Instant::now() + Duration::from_secs(90);
    loop {
        if f.try_wait().map_err(|e| e.to_string())?.is_some() {
            break;
        }
        if Instant::now() > fim {
            let _ = f.kill();
            let _ = f.wait();
            return Err("O PDF demorou demais".into());
        }
        std::thread::sleep(Duration::from_millis(50));
    }
    // No Windows o Edge as vezes entrega o trabalho a outro processo e sai antes de o arquivo existir.
    let mut tamanho = 0;
    while Instant::now() < fim {
        let n = std::fs::metadata(&sai).map(|m| m.len()).unwrap_or(0);
        if n > 0 && n == tamanho {
            return std::fs::read(&sai).map_err(|e| e.to_string());
        }
        tamanho = n;
        std::thread::sleep(Duration::from_millis(80));
        if n == 0 && fim.saturating_duration_since(Instant::now()) < Duration::from_secs(75) {
            break;
        }
    }
    Err("O navegador nao gerou o PDF".into())
}

/// Abre com o programa padrao. So arquivo de um projeto aberto, e nunca um que o sistema executaria.
#[tauri::command(async)]
pub fn abrir_no_sistema(app: AppHandle, caminho: std::path::PathBuf) -> R<()> {
    use tauri_plugin_opener::OpenerExt;
    const RODA: [&str; 21] = [
        "exe",
        "com",
        "bat",
        "cmd",
        "ps1",
        "psm1",
        "msi",
        "msix",
        "scr",
        "pif",
        "vbs",
        "vbe",
        "js",
        "jse",
        "wsf",
        "hta",
        "lnk",
        "reg",
        "jar",
        "sh",
        "appref-ms",
    ];
    let fim = caminho.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
    if RODA.contains(&fim.as_str()) {
        return Err("Isso e um programa. Abra pela pasta, se confiar nele".into());
    }
    let real = caminho.canonicalize().map_err(|_| "Nao achei esse arquivo")?;
    let dentro = {
        let s = app.state::<App>();
        let e = s.estado.lock().unwrap();
        let meus = e.projetos.iter().filter(|p| p.maquina.is_none()).map(|p| p.pasta.clone());
        let copias = e
            .threads
            .iter()
            .filter_map(|t| t.copia.as_ref().filter(|c| c.maquina.is_none()))
            .map(|c| std::path::PathBuf::from(&c.pasta));
        meus.chain(copias).any(|p| p.canonicalize().is_ok_and(|r| real.starts_with(r)))
    };
    if !dentro {
        return Err("Esse arquivo nao e de um projeto aberto".into());
    }
    app.opener()
        .open_path(caminho.to_string_lossy(), None::<&str>)
        .map_err(|e| e.to_string())
}
/// Chama o ditado do proprio Windows (tecla do Windows + H), que escreve onde o cursor esta.
#[tauri::command]
pub fn ditar() -> R<()> {
    #[cfg(windows)]
    {
        #[link(name = "user32")]
        unsafe extern "system" {
            fn keybd_event(tecla: u8, desenho: u8, sinais: u32, extra: usize);
        }
        const WIN: u8 = 0x5B;
        const H: u8 = 0x48;
        const SOLTA: u32 = 2;
        // SAFETY: so aperta e solta duas teclas; nao le nem escreve memoria nossa.
        unsafe {
            for (t, s) in [(WIN, 0), (H, 0), (H, SOLTA), (WIN, SOLTA)] {
                keybd_event(t, 0, s, 0);
            }
        }
        Ok(())
    }
    #[cfg(not(windows))]
    Err("O ditado usa o do Windows. Neste sistema ainda nao da".into())
}

fn tipo(c: &str) -> &'static str {
    match c.rsplit('.').next().unwrap_or("").to_ascii_lowercase().as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "bmp" => "image/bmp",
        "svg" => "image/svg+xml",
        "mp4" | "m4v" => "video/mp4",
        "webm" => "video/webm",
        "mov" => "video/quicktime",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "m4a" => "audio/mp4",
        "ogg" => "audio/ogg",
        "flac" => "audio/flac",
        "avif" => "image/avif",
        "ico" => "image/x-icon",
        "pdf" => "application/pdf",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "glb" => "model/gltf-binary",
        "gltf" => "model/gltf+json",
        "obj" | "mtl" | "stl" => "application/octet-stream",
        // Para ver uma pagina do projeto com o estilo e o codigo dela.
        "html" | "htm" => "text/html; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "json" | "webmanifest" => "application/json; charset=utf-8",
        "wasm" => "application/wasm",
        _ => "",
    }
}
/// `bytes=10-20`, `bytes=10-` ou `bytes=-5`. Devolve o comeco e quanto ler.
pub fn trecho(h: &str, total: u64) -> Option<(u64, u64)> {
    let (a, b) = h.strip_prefix("bytes=")?.split(',').next()?.split_once('-')?;
    let (de, ate) = match (a.trim().parse::<u64>().ok(), b.trim().parse::<u64>().ok()) {
        (Some(a), b) => (a, b.unwrap_or(total.saturating_sub(1))),
        (None, Some(n)) => (total.saturating_sub(n), total.saturating_sub(1)),
        _ => return None,
    };
    (de < total && ate >= de).then(|| (de, ate.min(total - 1) - de + 1))
}
/// Cada resposta leva no maximo isto. O tocador pede o resto quando precisa.
const PEDACO: u64 = 4 << 20;
/// `arquivo://projeto/caminho`: so o que se ve ou toca, e so de dentro da pasta de um projeto aberto. `.env` e parecidos nao tem tipo e nao saem.
pub fn arquivo<Rt: Runtime>(ctx: UriSchemeContext<'_, Rt>, pedido: Request<Vec<u8>>, responde: UriSchemeResponder) {
    let app = ctx.app_handle().clone();
    std::thread::spawn(move || {
        let r = serve(&app, &pedido).unwrap_or_else(|s| {
            Response::builder()
                .status(s)
                .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
                .body(vec![])
                .unwrap_or_default()
        });
        responde.respond(r);
    });
}
fn serve<Rt: Runtime>(app: &AppHandle<Rt>, pedido: &Request<Vec<u8>>) -> Result<Response<Vec<u8>>, StatusCode> {
    let inteiro = decifra(pedido.uri().path().trim_start_matches('/'));
    let (projeto, caminho) = inteiro.split_once('/').ok_or(StatusCode::NOT_FOUND)?;
    let t = tipo(caminho);
    if t.is_empty() {
        return Err(StatusCode::FORBIDDEN);
    }
    let lugar = crate::projeto::lugar(&app.state::<App>(), projeto).map_err(|_| StatusCode::NOT_FOUND)?;
    let faixa = pedido.headers().get(header::RANGE).and_then(|v| v.to_str().ok());
    let base = Response::builder()
        .header(header::CONTENT_TYPE, t)
        .header(header::ACCEPT_RANGES, "bytes")
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .header(
            header::ACCESS_CONTROL_EXPOSE_HEADERS,
            "content-range, content-length, accept-ranges",
        )
        .header(header::CACHE_CONTROL, "no-cache");
    let ruim = |_| StatusCode::NOT_FOUND;
    if let Some(h) = faixa {
        let (_, total) = arquivos::pedaco(&lugar, caminho, 0, 0).map_err(ruim)?;
        let (de, n) = trecho(h, total).ok_or(StatusCode::RANGE_NOT_SATISFIABLE)?;
        let (b, _) = arquivos::pedaco(&lugar, caminho, de, n.min(PEDACO)).map_err(ruim)?;
        return base
            .status(StatusCode::PARTIAL_CONTENT)
            .header(header::CONTENT_RANGE, format!("bytes {de}-{}/{total}", de + b.len() as u64 - 1))
            .header(header::CONTENT_LENGTH, b.len())
            .body(b)
            .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR);
    }
    let b = arquivos::bytes(&lugar, caminho).map_err(ruim)?;
    base.header(header::CONTENT_LENGTH, b.len())
        .body(b)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn le_o_trecho_pedido() {
        assert_eq!(trecho("bytes=0-9", 100), Some((0, 10)));
        assert_eq!(trecho("bytes=90-", 100), Some((90, 10)));
        assert_eq!(trecho("bytes=-5", 100), Some((95, 5)));
        assert_eq!(trecho("bytes=0-999", 100), Some((0, 100)));
        assert_eq!(trecho("bytes=100-", 100), None);
        assert_eq!(trecho("bytes=x", 100), None);
    }
    #[test]
    fn decifra_o_caminho() {
        assert_eq!(decifra("p1%2Fmidia%2Fa%20b.png"), "p1/midia/a b.png");
        assert_eq!(decifra("100%"), "100%");
        assert_eq!(decifra("a%C3%A7%C3%A3o"), "ação");
    }
    #[test]
    fn gera_pdf_de_verdade() {
        let Some(p) = navegador::programa() else { return };
        let d = std::env::temp_dir().join(format!("concat-pdf-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        let b = imprime(
            &p,
            &d,
            "<meta charset=utf-8><style>@page{size:1280px 720px;margin:0}</style><h1>Olá, preço</h1>",
        )
        .unwrap();
        assert!(b.starts_with(b"%PDF"));
        let _ = std::fs::remove_dir_all(&d);
    }
}
