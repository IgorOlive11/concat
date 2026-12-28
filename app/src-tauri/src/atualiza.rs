//! Versao nova do Concat: procura na release do GitHub, baixa, confere a assinatura e instala.
//! A chave publica entra no build da release. Copia sem ela, como a de desenvolvimento, nunca procura.
use crate::{App, R, encerrar};
use serde::Serialize;
use std::{sync::Mutex, time::Duration};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_updater::{Error, Update, UpdaterBuilder, UpdaterExt};

#[derive(Default)]
pub struct Atualiza {
    /// Um pedido por vez: dois cliques nao baixam duas vezes.
    vez: tauri::async_runtime::Mutex<()>,
    /// A versao ja baixada e conferida, esperando a hora de instalar.
    pronta: Mutex<Option<(Update, Vec<u8>)>>,
}

#[derive(Serialize)]
pub struct Nova {
    versao: String,
    pronta: bool,
}

fn tem_chave(app: &AppHandle) -> bool {
    app.config()
        .plugins
        .0
        .get("updater")
        .and_then(|c| c["pubkey"].as_str())
        .is_some_and(|k| !k.trim().is_empty())
}
fn procurador(app: &AppHandle) -> UpdaterBuilder {
    let h = app.clone();
    app.updater_builder()
        .timeout(Duration::from_secs(20))
        // No Windows o instalador encerra o processo por conta propria, sem passar pelo fim normal do app.
        .on_before_exit(move || encerrar(&h))
}

/// Procura e, com `baixar`, ja deixa pronta para instalar. Nenhuma versao nova devolve vazio.
#[tauri::command]
pub async fn versao_nova(app: AppHandle, baixar: bool) -> R<Option<Nova>> {
    if !tem_chave(&app) {
        return Err("Esta copia nao se atualiza".into());
    }
    let s = app.state::<Atualiza>();
    let _vez = s.vez.lock().await;
    let achada = match procurador(&app).build().map_err(sem_conexao)?.check().await {
        // Nenhuma release publicada, ou a ultima ainda recebendo o instalador.
        Err(Error::ReleaseNotFound) => None,
        r => r.map_err(sem_conexao)?,
    };
    let Some(mut u) = achada else { return Ok(None) };
    let versao = u.version.clone();
    if s.pronta.lock().unwrap().as_ref().is_some_and(|(p, _)| p.version == versao) {
        return Ok(Some(Nova { versao, pronta: true }));
    }
    if !baixar {
        return Ok(Some(Nova { versao, pronta: false }));
    }
    u.timeout = None;
    let (mut lidos, mut dito) = (0u64, 0u64);
    let bytes = u
        .download(
            |n, total| {
                lidos += n as u64;
                let parte = total.filter(|t| *t > 0).map_or(0, |t| (lidos * 100 / t).min(100));
                if parte >= dito + 5 {
                    dito = parte;
                    let _ = app.emit("baixando-versao", parte);
                }
            },
            || {},
        )
        .await
        .map_err(|e| match e {
            Error::Reqwest(_) | Error::Network(_) | Error::Io(_) => sem_conexao(e),
            e => {
                eprintln!("versao nova recusada: {e}");
                "O arquivo da versao nova nao passou na conferencia".into()
            }
        })?;
    *s.pronta.lock().unwrap() = Some((u, bytes));
    Ok(Some(Nova { versao, pronta: true }))
}
fn sem_conexao(e: Error) -> String {
    eprintln!("versao nova: {e}");
    "Sem conexao".into()
}

/// Fecha, instala e abre de novo. No Windows quem reabre e o instalador.
#[tauri::command]
pub async fn instalar_versao(app: AppHandle) -> R<()> {
    let s = app.state::<Atualiza>();
    let Some((u, bytes)) = s.pronta.lock().unwrap().take() else {
        return Err("Nenhuma versao nova pronta".into());
    };
    if let Err(e) = u.install(&bytes) {
        eprintln!("versao nova: {e}");
        *s.pronta.lock().unwrap() = Some((u, bytes));
        return Err("Nao deu para instalar a versao nova".into());
    }
    app.restart()
}

/// A pessoa fechou o app com uma versao pronta: instala sem janela e sem reabrir.
pub fn ao_sair(app: &AppHandle) {
    let desligada = app.state::<App>().estado.lock().unwrap().gosto["atualiza"] == "nunca";
    let Some((u, bytes)) = app.state::<Atualiza>().pronta.lock().unwrap().take() else {
        return;
    };
    if desligada {
        return;
    }
    let r = app
        .updater_builder()
        .installer_arg("/S")
        .restart_after_install(false)
        .build()
        .and_then(|p| p.restore_update(u.raw_json))
        .and_then(|u| u.map_or(Ok(()), |u| u.install(&bytes)));
    if let Err(e) = r {
        eprintln!("versao nova: {e}");
    }
}
