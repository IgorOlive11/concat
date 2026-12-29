//! Trabalho com hora marcada: na hora, o Concat abre uma conversa e manda o pedido. Neste computador so roda com o app
//! aberto; o que venceu com ele fechado roda uma vez quando ele volta. Na VPS quem chama e o cron de la, com uma copia do
//! projeto, e o Concat busca as conversas prontas quando abre.
use crate::{App, R, dizer_a, id, nova_conversa};
use chrono::{Datelike, Local, NaiveDateTime, NaiveTime, TimeZone};
use concat_motor::{Modo, Pedido, caminho_de_la, ler_saida, pedido_solto};
use concat_projeto::{
    copia::{Copia, envia, recebe},
    lugar::{aspas, remoto},
};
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
    /// VPS onde roda. Vazio: neste computador.
    #[serde(default)]
    pub maquina: Option<String>,
    /// A copia do projeto que cada vez usa de molde.
    #[serde(default)]
    pub copia: Option<Copia>,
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
    let la = app.clone();
    std::thread::spawn(move || {
        // O molde de cada uma recebe o projeto como esta hoje, e o fuso de hoje.
        let v = la.state::<Rotinas>().0.lock().unwrap().clone();
        for r in v.into_iter().filter(|r| r.maquina.is_some() && !r.parada) {
            if let Ok(c) = agenda_la(&la, &r) {
                let _ = la.state::<Rotinas>().muda(&la, |v| {
                    if let Some(x) = v.iter_mut().find(|x| x.id == r.id) {
                        x.copia = Some(c);
                    }
                    Ok(())
                });
            }
        }
        loop {
            colhe(&la);
            std::thread::sleep(Duration::from_secs(600));
        }
    });
    std::thread::spawn(move || {
        loop {
            let agora = Local::now();
            let venceu: Vec<Rotina> = {
                let s = app.state::<Rotinas>();
                let v = s.0.lock().unwrap();
                v.iter()
                    .filter(|r| !r.parada && r.maquina.is_none() && r.proxima.is_some_and(|p| p <= agora.timestamp()))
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

/// O fuso daqui no jeito que qualquer `date` entende, mesmo numa VPS sem a lista de cidades.
fn fuso(segundos: i32) -> String {
    let (h, m) = (segundos.abs() / 3600, segundos.abs() / 60 % 60);
    let nome = format!(
        "<{}{h:02}{}>",
        if segundos < 0 { "-" } else { "+" },
        if m > 0 { format!("{m:02}") } else { String::new() }
    );
    // No POSIX o sinal e ao contrario: a oeste e positivo.
    format!(
        "{nome}{}{h}{}",
        if segundos < 0 { "" } else { "-" },
        if m > 0 { format!(":{m:02}") } else { String::new() }
    )
}
/// O programa que o cron da VPS chama. O cron passa todo hora no minuto certo; quem confere hora e dia, no fuso da
/// pessoa, e ele.
fn roteiro(r: &Rotina, comando: &str, desvio: i32) -> String {
    let (id, tz) = (&r.id, aspas(&fuso(desvio)));
    let dias = r.dias.iter().map(u32::to_string).collect::<Vec<_>>().join(" ");
    let dia = if dias.is_empty() {
        String::new()
    } else {
        format!("case \" {dias} \" in *\" $(TZ={tz} date +%w) \"*) ;; *) exit 0;; esac\n")
    };
    format!(
        "#!/bin/sh
if [ \"$1\" != ja ]; then
[ \"$(TZ={tz} date +%H:%M)\" = {hora} ] || exit 0
{dia}fi
{CAMINHO}
unset ANTHROPIC_API_KEY ANTHROPIC_AUTH_TOKEN
h=\"$HOME/.concat/rotinas/{id}\"; n=\"r{id}x$(date +%s)\"; d=\"$HOME/.concat/copias/$n\"
mkdir -p \"$h/feitas\"; cp -a \"$HOME/.concat/copias/r{id}\" \"$d\" && cd \"$d\" || exit 1
{comando} < /dev/null > \"$h/feitas/$n.saida\" 2> \"$h/feitas/$n.erro\"
mv \"$h/feitas/$n.saida\" \"$h/feitas/$n.pronta\"
",
        hora = aspas(&r.hora),
        CAMINHO = caminho_de_la(),
    )
}
/// Manda o molde e o roteiro para a VPS e poe a linha no cron dela. Rodar de novo so atualiza.
fn agenda_la(app: &AppHandle, r: &Rotina) -> R<Copia> {
    let m = r.maquina.as_deref().ok_or("Sem maquina")?;
    let s = app.state::<App>();
    let (o, papel) = {
        let e = s.estado.lock().unwrap();
        let o = e
            .oficios
            .iter()
            .find(|o| o.projeto == r.projeto && o.orquestra)
            .ok_or("Esse projeto nao tem agente")?;
        (o.agente, crate::LONGE.to_string())
    };
    let comando = pedido_solto(
        &Pedido {
            agente: o,
            pasta: ".".into(),
            conta: None,
            modelo: None,
            retomar: None,
            papel: Some(papel),
            modo: Modo::Automatico,
            anexos: None,
            ferramentas: None,
            remoto: None,
        },
        &r.pedido,
    )?;
    let c = crate::copia::origem(&s, &r.projeto)?
        .0
        .leva(&r.projeto, &format!("r{}", r.id), m, &[])?;
    let desvio = Local::now().offset().local_minus_utc();
    let arquivo = format!(".concat/rotinas/{}/roda", r.id);
    envia(m, &format!("~/{arquivo}"), roteiro(r, &comando, desvio).as_bytes())?;
    let minuto = r.hora.split_once(':').and_then(|x| x.1.parse::<i32>().ok()).unwrap_or(0);
    let minuto = (minuto - desvio / 60).rem_euclid(60);
    remoto(
        m,
        &format!(
            "command -v crontab >/dev/null || {{ echo 'A VPS nao tem o cron. Instale o pacote cron nela.' >&2; exit 1; }}
chmod 700 \"$HOME/{arquivo}\"; {{ crontab -l 2>/dev/null | grep -v '# concat:{0}$'; echo \"{minuto} * * * * $HOME/{arquivo} # concat:{0}\"; }} | crontab -",
            r.id
        ),
        b"",
    )?
    .certa()?;
    Ok(c)
}
fn tira_la(r: &Rotina) -> R<()> {
    let Some(m) = &r.maquina else { return Ok(()) };
    remoto(
        m,
        &format!(
            "crontab -l 2>/dev/null | grep -v '# concat:{0}$' | crontab -; rm -rf \"$HOME/.concat/copias/r{0}\" \"$HOME/.concat/rotinas/{0}\"",
            r.id
        ),
        b"",
    )?
    .certa()
    .map(|_| ())
}
/// Busca o que rodou na VPS enquanto a pessoa estava longe. Cada vez vira uma conversa, na copia em que trabalhou.
fn colhe(app: &AppHandle) {
    let v = app.state::<Rotinas>().0.lock().unwrap().clone();
    for r in v {
        let (Some(m), Some(molde)) = (&r.maquina, &r.copia) else { continue };
        let Ok(l) = remoto(
            m,
            &format!(
                "cd \"$HOME/.concat/rotinas/{}/feitas\" 2>/dev/null && pwd && ls -1 | grep '[.]pronta$' | sort; true",
                r.id
            ),
            b"",
        ) else {
            continue;
        };
        let l = l.texto();
        let mut l = l.lines();
        let Some(pasta) = l.next() else { continue };
        for n in l.filter_map(|x| x.strip_suffix(".pronta")) {
            if !n.chars().all(|c| c.is_ascii_alphanumeric()) {
                continue;
            }
            let Ok(saida) = recebe(m, &format!("{pasta}/{n}.pronta")) else {
                continue;
            };
            let erro = recebe(m, &format!("{pasta}/{n}.erro")).unwrap_or_default();
            if chega(app, &r, n, molde, &String::from_utf8_lossy(&saida), &String::from_utf8_lossy(&erro)).is_ok() {
                let _ = remoto(m, &format!("rm -f \"$HOME/.concat/rotinas/{}/feitas/{n}\".*", r.id), b"");
            }
        }
    }
}
fn chega(app: &AppHandle, r: &Rotina, n: &str, molde: &Copia, saida: &str, erro: &str) -> R<()> {
    let s = app.state::<App>();
    if s.thread(n).is_ok() {
        return Ok(());
    }
    let quando: i64 = n.rsplit('x').next().and_then(|x| x.parse().ok()).unwrap_or_else(crate::agora);
    let copia = Copia {
        pasta: molde.pasta.replace(&format!("/copias/r{}", r.id), &format!("/copias/{n}")),
        ..molde.clone()
    };
    s.muda(|e| {
        let o = e
            .oficios
            .iter()
            .find(|o| o.projeto == r.projeto && o.orquestra)
            .ok_or("Esse projeto nao tem agente")?;
        e.threads.push(crate::Thread {
            id: n.into(),
            projeto: r.projeto.clone(),
            agente: o.agente,
            oficio: o.id.clone(),
            nome: r.nome.clone(),
            batizada: true,
            mexida: quando,
            modo: Modo::Automatico,
            copia: Some(copia),
            ..Default::default()
        });
        Ok(())
    })?;
    crate::conta(app, n, serde_json::json!({ "de": "voce", "texto": r.pedido }));
    let v = ler_saida(saida);
    let acabou = v.iter().any(|e| matches!(e, concat_motor::Evento::Fim { .. }));
    for e in v {
        crate::chegou(app, n, 0, e);
    }
    if !acabou {
        let m = erro
            .lines()
            .rev()
            .find(|l| !l.trim().is_empty())
            .unwrap_or("Parou antes de terminar");
        crate::conta(app, n, serde_json::json!({ "de": "aviso", "texto": m, "erro": true }));
    }
    let _ = app.emit("estado", ());
    app.state::<Rotinas>().muda(app, |v| {
        if let Some(x) = v.iter_mut().find(|x| x.id == r.id) {
            x.thread = Some(n.into());
        }
        Ok(())
    })
}
/// Roda agora, sem esperar a hora.
#[tauri::command(async)]
pub fn rotina_ja(app: AppHandle, s: State<Rotinas>, id: String) -> R<Option<String>> {
    let r =
        s.0.lock()
            .unwrap()
            .iter()
            .find(|r| r.id == id)
            .cloned()
            .ok_or("Esse agendado nao existe mais")?;
    if let Some(m) = &r.maquina {
        remoto(
            m,
            &format!(
                "nohup setsid \"$HOME/.concat/rotinas/{}/roda\" ja >/dev/null 2>&1 </dev/null & true",
                r.id
            ),
            b"",
        )?
        .certa()?;
        return Ok(None);
    }
    let t = roda(&app, &r);
    s.muda(&app, |v| {
        if let Some(x) = v.iter_mut().find(|x| x.id == id) {
            x.thread = t.clone().or(x.thread.take());
        }
        Ok(())
    })?;
    Ok(t)
}
/// Olha agora se a VPS tem conversa pronta.
#[tauri::command(async)]
pub fn rotinas_buscar(app: AppHandle) {
    colhe(&app);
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
    r.maquina = r.maquina.map(|m| m.trim().to_string()).filter(|m| !m.is_empty());
    if r.id.is_empty() {
        r.id = id();
    }
    let velha = app.state::<Rotinas>().0.lock().unwrap().iter().find(|x| x.id == r.id).cloned();
    if let Some(v) = velha.filter(|v| v.maquina.is_some() && (v.maquina != r.maquina || r.parada)) {
        // Se a maquina de antes sumiu, nao ha o que tirar de la.
        let _ = tira_la(&v);
    }
    r.copia = if r.maquina.is_some() && !r.parada {
        Some(agenda_la(app, &r)?)
    } else {
        None
    };
    app.state::<Rotinas>().muda(app, |v| {
        if let Some(x) = v.iter_mut().find(|x| x.id == r.id) {
            *x = r.clone();
        } else {
            v.push(r.clone());
        }
        Ok(r)
    })
}
#[tauri::command(async)]
pub fn rotina_guardar(app: AppHandle, rotina: Rotina) -> R<Rotina> {
    guarda(&app, rotina)
}
#[tauri::command(async)]
pub fn rotina_tirar(app: AppHandle, s: State<Rotinas>, id: String) -> R<()> {
    let r = s.0.lock().unwrap().iter().find(|r| r.id == id).cloned();
    if let Some(r) = r {
        tira_la(&r)?;
    }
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
            maquina: None,
            copia: None,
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
    #[test]
    fn o_fuso_vai_no_jeito_da_vps() {
        assert_eq!(fuso(-3 * 3600), "<-03>3");
        assert_eq!(fuso(0), "<+00>-0");
        assert_eq!(fuso(5 * 3600 + 1800), "<+0530>-5:30");
    }
}
