//! Avisa a tela quando algo muda na pasta aberta. O sistema chama; ninguem fica perguntando.
use crate::{App, R};
use concat_projeto::Lugar;
use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use std::{
    collections::BTreeSet,
    sync::{Mutex, mpsc},
    time::Duration,
};
use tauri::{AppHandle, Emitter, State};

#[derive(Default)]
pub struct Vigia(Mutex<Option<(String, RecommendedWatcher)>>);
const CALADAS: [&str; 5] = ["node_modules", "target", "dist", ".next", "__pycache__"];

#[tauri::command(async)]
pub fn vigiar(app: AppHandle, s: State<App>, v: State<Vigia>, projeto: String) -> R<()> {
    let mut atual = v.0.lock().unwrap();
    if atual.as_ref().is_some_and(|(p, _)| *p == projeto) {
        return Ok(());
    }
    *atual = None;
    let Lugar::Local { pasta } = crate::projeto::lugar(&s, &projeto)? else {
        return Ok(());
    };
    let (tx, rx) = mpsc::channel::<notify::Result<notify::Event>>();
    let mut w = notify::recommended_watcher(tx).map_err(|e| e.to_string())?;
    w.watch(&pasta, RecursiveMode::Recursive).map_err(|e| e.to_string())?;
    let p = projeto.clone();
    std::thread::spawn(move || {
        while let Ok(primeiro) = rx.recv() {
            // Junta a rajada: um `npm install` ou um troca de branch vira um aviso so.
            let mut mudou = BTreeSet::new();
            let mut git = false;
            let mut junta = |e: notify::Result<notify::Event>| {
                if let Ok(e) = e {
                    if e.kind.is_access() {
                        return;
                    }
                    for c in e.paths {
                        let Ok(r) = c.strip_prefix(&pasta) else { continue };
                        let r = r.to_string_lossy().replace('\\', "/");
                        if r.starts_with(".git/") {
                            git |= !r.ends_with(".lock") && !r.starts_with(".git/objects");
                        } else if !r.split('/').any(|x| CALADAS.contains(&x)) && mudou.len() < 500 {
                            mudou.insert(r);
                        }
                    }
                }
            };
            junta(primeiro);
            let fim = std::time::Instant::now() + Duration::from_millis(1200);
            while let Ok(e) = rx.recv_timeout(Duration::from_millis(180)) {
                junta(e);
                if std::time::Instant::now() > fim {
                    break;
                }
            }
            if git || !mudou.is_empty() {
                let _ = app.emit("arquivos", serde_json::json!({ "projeto": p, "caminhos": mudou, "git": git }));
            }
        }
    });
    *atual = Some((projeto, w));
    Ok(())
}
