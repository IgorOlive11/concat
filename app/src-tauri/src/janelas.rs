//! As janelas de fora da principal: o widget, sempre por cima, e o gato na bandeja do Windows.
use crate::App;
use serde_json::{Value, json};
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder};

const LARGURA: f64 = 316.0;
const ALTURA: f64 = 440.0;

fn gosto(app: &AppHandle, k: &str) -> Value {
    app.state::<App>().estado.lock().unwrap().gosto[k].clone()
}
/// Guarda um ajuste que so as janelas usam, sem apagar os outros.
fn guarda(app: &AppHandle, k: &str, v: Value) {
    let _ = app.state::<App>().muda(|e| {
        if !e.gosto.is_object() {
            e.gosto = json!({});
        }
        e.gosto[k] = v;
        Ok(())
    });
    let _ = app.emit("estado", ());
}
/// Abre o widget onde a pessoa deixou. Se aquele monitor nao esta mais ligado, volta para o canto do principal.
fn abre(app: &AppHandle) -> tauri::Result<()> {
    if let Some(j) = app.get_webview_window("widget") {
        j.show()?;
        return j.set_focus();
    }
    let w = gosto(app, "widget");
    let n = |k: &str| w[k].as_f64();
    let monitores: Vec<(f64, f64, f64, f64)> = app
        .available_monitors()?
        .iter()
        .map(|m| {
            let (p, t, k) = (m.position(), m.size(), m.scale_factor());
            (
                f64::from(p.x) / k,
                f64::from(p.y) / k,
                f64::from(t.width) / k,
                f64::from(t.height) / k,
            )
        })
        .collect();
    let (lar, alt) = (
        n("w").unwrap_or(LARGURA).clamp(260.0, 640.0),
        n("h").unwrap_or(ALTURA).clamp(180.0, 1200.0),
    );
    let cabe = |x: f64, y: f64| {
        monitores
            .iter()
            .any(|&(a, b, l, h)| x + lar > a + 60.0 && x < a + l - 60.0 && y >= b - 4.0 && y < b + h - 60.0)
    };
    let canto = monitores
        .first()
        .map_or((40.0, 40.0), |&(a, b, l, h)| (a + l - lar - 24.0, b + h - alt - 72.0));
    let (x, y) = match (n("x"), n("y")) {
        (Some(x), Some(y)) if cabe(x, y) => (x, y),
        _ => canto,
    };
    WebviewWindowBuilder::new(app, "widget", WebviewUrl::App("index.html#widget".into()))
        .title("Concat, agora")
        .inner_size(lar, alt)
        .min_inner_size(260.0, 180.0)
        .position(x, y)
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(false)
        .browser_accelerator_keys(false)
        .build()?;
    Ok(())
}
pub fn ao_abrir(app: &AppHandle) {
    if gosto(app, "widget")["aberto"] == true {
        let _ = abre(app);
    }
    #[cfg(windows)]
    if let Err(e) = bandeja(app) {
        eprintln!("{e}");
    }
}
#[tauri::command(async)]
pub fn widget(app: AppHandle, aberto: bool) -> Result<(), String> {
    if aberto {
        abre(&app).map_err(|e| e.to_string())?;
    } else if let Some(j) = app.get_webview_window("widget") {
        lembra_lugar(&app, &j);
        j.close().map_err(|e| e.to_string())?;
    }
    let mut w = gosto(&app, "widget");
    if !w.is_object() {
        w = json!({});
    }
    w["aberto"] = json!(aberto);
    guarda(&app, "widget", w);
    Ok(())
}
fn lembra_lugar(app: &AppHandle, j: &tauri::WebviewWindow) {
    let (Ok(p), Ok(t), Ok(k)) = (j.outer_position(), j.inner_size(), j.scale_factor()) else {
        return;
    };
    let mut w = gosto(app, "widget");
    if !w.is_object() {
        w = json!({});
    }
    for (c, v) in [
        ("x", f64::from(p.x)),
        ("y", f64::from(p.y)),
        ("w", f64::from(t.width)),
        ("h", f64::from(t.height)),
    ] {
        w[c] = json!((v / k).round());
    }
    if w != gosto(app, "widget") {
        guarda(app, "widget", w);
    }
}
/// A janela do widget perdeu o foco: a pessoa acabou de arrastar ou de mudar o tamanho.
pub fn soltou(app: &AppHandle) {
    if let Some(j) = app.get_webview_window("widget") {
        lembra_lugar(app, &j);
    }
}
/// Traz o Concat para a frente e, se pediram, abre a conversa ou a tarefa.
#[tauri::command]
pub fn mostrar(app: AppHandle, thread: Option<String>, tela: Option<String>, tarefa: Option<String>) {
    if let Some(j) = app.get_webview_window("main") {
        let _ = j.show();
        let _ = j.unminimize();
        let _ = j.set_focus();
        let _ = app.emit_to("main", "ir", json!({ "thread": thread, "tela": tela, "tarefa": tarefa }));
    }
}
/// Fechar a principal esconde ou sai? Com o widget a vista, com o ajuste ligado ou com agente trabalhando, fica.
pub fn fica(app: &AppHandle) -> bool {
    let widget = app.get_webview_window("widget").is_some();
    // Sem bandeja so da para voltar pelo widget.
    widget || (cfg!(windows) && (gosto(app, "bandeja") == true || !app.state::<App>().ocupadas.lock().unwrap().is_empty()))
}
#[cfg(windows)]
fn bandeja(app: &AppHandle) -> tauri::Result<()> {
    use tauri::{
        menu::{Menu, MenuItem, PredefinedMenuItem},
        tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    };
    let i = |id: &str, t: &str| MenuItem::with_id(app, id, t, true, None::<&str>);
    let menu = Menu::with_items(
        app,
        &[
            &i("abrir", "Abrir o Concat")?,
            &i("anotar", "Anotar")?,
            &i("widget", "Mostrar o widget")?,
            &PredefinedMenuItem::separator(app)?,
            &i("sair", "Sair")?,
        ],
    )?;
    let mut t = TrayIconBuilder::with_id("concat")
        .tooltip("Concat")
        .menu(&menu)
        .show_menu_on_left_click(false);
    if let Some(x) = app.default_window_icon() {
        t = t.icon(x.clone());
    }
    t.on_menu_event(|app, e| match e.id().as_ref() {
        "abrir" => mostrar(app.clone(), None, None, None),
        "anotar" => {
            let _ = crate::captura(app);
        }
        "widget" => {
            let app = app.clone();
            std::thread::spawn(move || {
                let _ = widget(app, true);
            });
        }
        "sair" => app.exit(0),
        _ => {}
    })
    .on_tray_icon_event(|t, e| {
        if let TrayIconEvent::Click {
            button: MouseButton::Left,
            button_state: MouseButtonState::Up,
            ..
        } = e
        {
            mostrar(t.app_handle().clone(), None, None, None);
        }
    })
    .build(app)?;
    Ok(())
}
#[tauri::command]
pub fn sair(app: AppHandle) {
    app.exit(0);
}
/// Quem esta trabalhando agora e se espera a pessoa, para uma janela que acabou de abrir.
#[tauri::command]
pub fn trabalhando(s: State<App>) -> Vec<(String, bool)> {
    let espera = s.esperam.lock().unwrap();
    s.ocupadas.lock().unwrap().iter().map(|t| (t.clone(), espera.contains(t))).collect()
}
