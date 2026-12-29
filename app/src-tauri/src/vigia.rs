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

#[derive(Debug, PartialEq)]
enum Conta {
    Git,
    Arquivo,
    Nada,
}
/// O que um caminho mexido quer dizer. O Windows avisa tambem da propria pasta `.git`, a cada trava que o Git cria e apaga:
/// contar isso como mudanca fazia a tela perguntar ao Git, que criava outra trava, sem fim.
fn conta(r: &str) -> Conta {
    if let Some(d) = r.strip_prefix(".git/") {
        return if d.ends_with(".lock") || d == "objects" || d.starts_with("objects/") {
            Conta::Nada
        } else {
            Conta::Git
        };
    }
    if r.is_empty() || r == ".git" || r.split('/').any(|x| CALADAS.contains(&x)) {
        Conta::Nada
    } else {
        Conta::Arquivo
    }
}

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
                        match conta(&r) {
                            Conta::Git => git = true,
                            Conta::Arquivo if mudou.len() < 500 => drop(mudou.insert(r)),
                            _ => {}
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

#[cfg(test)]
mod testes {
    use super::*;
    #[test]
    fn trava_do_git_nao_conta_como_mudanca() {
        for r in [
            "",
            ".git",
            ".git/index.lock",
            ".git/refs/heads/main.lock",
            ".git/objects",
            ".git/objects/ab/cd",
            "node_modules/a.js",
        ] {
            assert_eq!(conta(r), Conta::Nada, "{r}");
        }
        for r in [".git/HEAD", ".git/index", ".git/refs/heads/main"] {
            assert_eq!(conta(r), Conta::Git, "{r}");
        }
        for r in ["src/main.rs", ".gitignore", ".github/workflows/a.yml"] {
            assert_eq!(conta(r), Conta::Arquivo, "{r}");
        }
    }
    /// O ciclo inteiro, no sistema em que roda: perguntar a situacao ao Git nao pode acordar o vigia.
    #[test]
    fn perguntar_ao_git_nao_acorda_o_vigia() {
        let d = std::env::temp_dir().join(format!("concat-vigia-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        let pasta = d.canonicalize().unwrap();
        let l = Lugar::Local { pasta: pasta.clone() };
        l.roda("git", &["init", "-q"], b"").unwrap();
        std::fs::write(pasta.join("a.txt"), "um").unwrap();
        l.roda("git", &["add", "a.txt"], b"").unwrap();
        std::thread::sleep(Duration::from_millis(400));
        let (tx, rx) = mpsc::channel::<notify::Result<notify::Event>>();
        let mut w = notify::recommended_watcher(tx).unwrap();
        w.watch(&pasta, RecursiveMode::Recursive).unwrap();
        std::thread::sleep(Duration::from_millis(400));
        while rx.try_recv().is_ok() {}
        for _ in 0..3 {
            concat_projeto::git::situacao(&l).unwrap();
        }
        let mut acordou = vec![];
        while let Ok(e) = rx.recv_timeout(Duration::from_millis(600)) {
            let e = e.unwrap();
            if e.kind.is_access() {
                continue;
            }
            for c in e.paths {
                let r = c.strip_prefix(&pasta).unwrap().to_string_lossy().replace('\\', "/");
                if conta(&r) != Conta::Nada {
                    acordou.push(r);
                }
            }
        }
        drop(w);
        let _ = std::fs::remove_dir_all(&d);
        assert!(acordou.is_empty(), "{acordou:?}");
    }
}
