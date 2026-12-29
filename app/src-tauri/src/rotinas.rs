//! Trabalho com hora marcada: na hora, o Concat abre uma conversa e manda o pedido. So roda com o app aberto;
//! o que venceu com ele fechado roda uma vez quando ele volta.
use crate::{App, R, dizer_a, id, nova_conversa};
use chrono::{Datelike, Local, NaiveDateTime, NaiveTime, TimeZone};
use serde::{Deserialize, Serialize};
use std::{fs, path::Path, sync::Mutex, time::Duration};
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Rotina {
    #[serde(default)]
    pub id: String,
    pub nome: String,
    pub projeto: String,
    pub pedido: String,
    /// `HH:MM`
    pub hora: String,
    /// 0 domingo a 6 sabado. Vazio: todo dia.
    #[serde(default)]
    pub dias: Vec<u32>,
    #[serde(default)]
    pub parada: bool,
    #[serde(default)]
    pub proxima: Option<i64>,
    /// A conversa da ultima vez.
    #[serde(default)]
    pub thread: Option<String>,
}
#[derive(Default)]
pub struct Rotinas(Mutex<Vec<Rotina>>);

fn proxima(r: &Rotina, agora: NaiveDateTime) -> Option<i64> {
    let h = NaiveTime::parse_from_str(&r.hora, "%H:%M").ok()?;
    (0..8)
        .map(|n| (agora.date() + chrono::Duration::days(n)).and_time(h))
        .find(|d| *d > agora && (r.dias.is_empty() || r.dias.contains(&d.weekday().num_days_from_sunday())))
        .and_then(|d| Local.from_local_datetime(&d).earliest())
        .map(|d| d.timestamp())
}
impl Rotinas {
    pub fn ler(raiz: &Path) -> Self {
        Rotinas(Mutex::new(
            fs::read_to_string(raiz.join("rotinas.json"))
                .ok()
                .and_then(|t| serde_json::from_str(&t).ok())
                .unwrap_or_default(),
        ))
    }
    fn muda<T>(&self, app: &AppHandle, f: impl FnOnce(&mut Vec<Rotina>) -> R<T>) -> R<T> {
        let mut v = self.0.lock().unwrap();
        let r = f(&mut v)?;
        let raiz = &app.state::<App>().raiz;
        let novo = raiz.join("rotinas.json.novo");
        fs::write(&novo, serde_json::to_vec_pretty(&*v).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
        fs::rename(novo, raiz.join("rotinas.json")).map_err(|e| e.to_string())?;
        drop(v);
        let _ = app.emit("rotinas", ());
        Ok(r)
    }
}
pub fn vigiar(app: AppHandle) {
    std::thread::spawn(move || {
        loop {
            let agora = Local::now();
            let venceu: Vec<Rotina> = {
                let s = app.state::<Rotinas>();
                let v = s.0.lock().unwrap();
                v.iter()
                    .filter(|r| !r.parada && r.proxima.is_some_and(|p| p <= agora.timestamp()))
                    .cloned()
                    .collect()
            };
            for r in venceu {
                let t = roda(&app, &r);
                let _ = app.state::<Rotinas>().muda(&app, |v| {
                    if let Some(x) = v.iter_mut().find(|x| x.id == r.id) {
                        x.proxima = proxima(x, agora.naive_local());
                        x.thread = t.or(x.thread.take());
                    }
                    Ok(())
                });
            }
            std::thread::sleep(Duration::from_secs(30));
        }
    });
}
fn roda(app: &AppHandle, r: &Rotina) -> Option<String> {
    let s = app.state::<App>();
    let o = {
        let e = s.estado.lock().unwrap();
        e.oficios.iter().find(|o| o.projeto == r.projeto && o.orquestra)?.id.clone()
    };
    let t = nova_conversa(&s, &r.projeto, Some(&o), None, Some(&r.nome), None).ok()?;
    let _ = app.emit("estado", ());
    if let Err(m) = dizer_a(app, &t.id, &r.pedido, &[]) {
        crate::conta(app, &t.id, serde_json::json!({ "de": "aviso", "texto": m }));
    }
    Some(t.id)
}
#[tauri::command]
pub fn rotinas(s: State<Rotinas>) -> Vec<Rotina> {
    s.0.lock().unwrap().clone()
}
pub fn guarda(app: &AppHandle, mut r: Rotina) -> R<Rotina> {
    if r.nome.trim().is_empty() || r.pedido.trim().is_empty() {
        return Err("Escreva o nome e o pedido".into());
    }
    r.dias.retain(|d| *d < 7);
    r.proxima = Some(proxima(&r, Local::now().naive_local()).ok_or("Escreva a hora como 08:30")?);
    app.state::<Rotinas>().muda(app, |v| {
        if let Some(x) = v.iter_mut().find(|x| !r.id.is_empty() && x.id == r.id) {
            *x = r.clone();
        } else {
            r.id = id();
            v.push(r.clone());
        }
        Ok(r)
    })
}
#[tauri::command]
pub fn rotina_guardar(app: AppHandle, rotina: Rotina) -> R<Rotina> {
    guarda(&app, rotina)
}
#[tauri::command]
pub fn rotina_tirar(app: AppHandle, s: State<Rotinas>, id: String) -> R<()> {
    s.muda(&app, |v| {
        v.retain(|r| r.id != id);
        Ok(())
    })
}

#[cfg(test)]
mod testes {
    use super::*;
    #[test]
    fn acha_a_proxima_vez() {
        let mut r = Rotina {
            id: "r".into(),
            nome: "n".into(),
            projeto: "p".into(),
            pedido: "x".into(),
            hora: "08:30".into(),
            dias: vec![],
            parada: false,
            proxima: None,
            thread: None,
        };
        // 28 de dezembro de 2026 e uma segunda.
        let agora = NaiveDateTime::parse_from_str("2026-12-28 09:00", "%Y-%m-%d %H:%M").unwrap();
        let dia = |r: &Rotina| {
            Local
                .timestamp_opt(proxima(r, agora).unwrap(), 0)
                .unwrap()
                .format("%d %H:%M")
                .to_string()
        };
        assert_eq!(dia(&r), "29 08:30");
        r.dias = vec![1];
        assert_eq!(dia(&r), "04 08:30");
        r.hora = "10:00".into();
        assert_eq!(dia(&r), "28 10:00");
        r.hora = "25:00".into();
        assert!(proxima(&r, agora).is_none());
    }
}
