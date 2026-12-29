//! Levar uma conversa para outro lugar e trazer de volta: uma copia separada neste computador, ou uma VPS, onde o agente
//! segue com o PC desligado. Vao o ramo, o que ainda nao foi salvo e a memoria da conversa. O Git e o SSH sao os da pessoa.
use crate::{App, R, agora, conta, contas, estado::procura_sessao, fecha_conversas, manda, religar_se_viva};
use concat_motor::{Agente, Modo};
use concat_projeto::{
    Lugar,
    copia::{Copia, Origem, Volta, envia, recebe},
    lugar::{aspas, remoto},
};
use serde_json::{Value, json};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter, Manager, State};

fn passo(app: &AppHandle, thread: &str, diz: &str) {
    let _ = app.emit("copia", json!({ "thread": thread, "passo": diz }));
}
pub fn origem(s: &App, projeto: &str) -> R<(Origem, bool)> {
    let p = {
        let e = s.estado.lock().unwrap();
        e.projetos
            .iter()
            .find(|p| p.id == projeto)
            .cloned()
            .ok_or("Esse projeto nao existe mais")?
    };
    if p.geral {
        return Err("O agente geral cuida deste computador e fica aqui".into());
    }
    if p.maquina.is_some() {
        return Err("Este projeto ja mora na VPS".into());
    }
    let o = Origem::nova(&p.pasta, &s.raiz.join("sombras").join(format!("{}.git", p.id)))?;
    let com_git = o.sombra.is_none();
    Ok((o, com_git))
}
/// O Claude Code guarda cada conversa numa pasta com o nome do lugar onde ela roda.
fn nome_da_pasta(p: &str) -> String {
    p.chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '-' }).collect()
}
fn da_conta(s: &App, t: &crate::Thread) -> PathBuf {
    let e = s.estado.lock().unwrap();
    e.contas
        .iter()
        .find(|c| Some(&c.id) == t.conta.as_ref() && c.agente == t.agente)
        .and_then(|c| c.pasta.clone())
        .unwrap_or_else(|| crate::casa(t.agente))
}
/// Onde o arquivo da conversa mora, dentro da pasta do agente, quando ela roda em `pasta`.
fn lugar_da_sessao(agente: Agente, sessao: &str, pasta: &str, atual: Option<&Path>) -> Option<String> {
    match agente {
        Agente::Claude => Some(format!("projects/{}/{sessao}.jsonl", nome_da_pasta(pasta))),
        Agente::Codex => atual.map(|a| a.to_string_lossy().replace('\\', "/")),
        _ => None,
    }
}
fn casa_de_la(agente: Agente) -> &'static str {
    if agente == Agente::Codex { ".codex" } else { ".claude" }
}
/// A memoria do agente vai para o lugar novo. Falso: ele recomeca com o resumo da conversa.
fn leva_sessao(s: &App, t: &crate::Thread, para: &Lugar) -> bool {
    let Some(x) = &t.sessao else { return false };
    let dir = da_conta(s, t);
    let Some(arq) = procura_sessao(x, &dir).into_iter().next() else {
        return false;
    };
    let Some(r) = lugar_da_sessao(t.agente, x, &para.raiz(), arq.strip_prefix(&dir).ok()) else {
        return false;
    };
    match para {
        Lugar::Local { .. } => {
            let alvo = dir.join(r);
            alvo == arq || (alvo.parent().is_some_and(|d| std::fs::create_dir_all(d).is_ok()) && std::fs::copy(&arq, alvo).is_ok())
        }
        Lugar::Ssh { maquina, .. } => {
            std::fs::read(&arq).is_ok_and(|b| envia(maquina, &format!("~/{}/{r}", casa_de_la(t.agente)), &b).is_ok())
        }
    }
}
fn traz_sessao(s: &App, t: &crate::Thread, c: &Copia, para: &Path) -> bool {
    let Some(x) = &t.sessao else { return false };
    let dir = da_conta(s, t);
    let Some(m) = &c.maquina else {
        return leva_sessao(s, t, &Lugar::local(para));
    };
    let achou = remoto(
        m,
        &format!(
            "find \"$HOME/{0}/projects\" \"$HOME/{0}/sessions\" -name {1} 2>/dev/null | head -1",
            casa_de_la(t.agente),
            aspas(&format!("*{x}*.jsonl"))
        ),
        b"",
    )
    .map(|r| r.texto().trim().to_string())
    .unwrap_or_default();
    if achou.is_empty() {
        return false;
    }
    let depois = achou.split_once(&format!("/{}/", casa_de_la(t.agente))).map(|p| PathBuf::from(p.1));
    let (Ok(b), Some(r)) = (
        recebe(m, &achou),
        lugar_da_sessao(t.agente, x, &para.to_string_lossy(), depois.as_deref()),
    ) else {
        return false;
    };
    let alvo = dir.join(r);
    alvo.parent().is_some_and(|d| std::fs::create_dir_all(d).is_ok()) && std::fs::write(alvo, b).is_ok()
}

/// Se a VPS tem o que precisa: so olha, nao instala nada.
#[tauri::command(async)]
pub fn vps_ver(maquina: String, agente: Agente) -> R<Value> {
    let (programa, credencial) = match agente {
        Agente::Claude => ("claude", ".claude/.credentials.json"),
        Agente::Codex => ("codex", ".codex/auth.json"),
        Agente::Gemini => ("gemini", ".gemini/oauth_creds.json"),
        Agente::Antigravity => ("agy", ".gemini/antigravity"),
        Agente::Opencode => ("opencode", ".local/share/opencode/auth.json"),
    };
    // So confere se o arquivo do login existe. Ninguem le o que tem dentro.
    let t = remoto(
        &maquina,
        &format!(
            "{}; command -v git >/dev/null && echo git; command -v {programa} >/dev/null && echo agente; command -v npm >/dev/null && echo npm; [ -e \"$HOME/{credencial}\" ] && echo login; [ \"$(id -u)\" = 0 ] && echo root; echo livre $(df -Pm \"$HOME\" | awk 'NR==2{{print $4}}')",
            concat_motor::caminho_de_la()
        ),
        b"",
    )?
    .certa()?;
    let tem = |x: &str| t.lines().any(|l| l == x);
    let instala = match agente {
        Agente::Claude => Some("curl -fsSL https://claude.ai/install.sh | bash"),
        Agente::Opencode => Some("curl -fsSL https://opencode.ai/install | bash"),
        Agente::Codex if tem("npm") => Some("npm install -g @openai/codex --prefix \"$HOME/.npm-global\""),
        Agente::Gemini if tem("npm") => Some("npm install -g @google/gemini-cli --prefix \"$HOME/.npm-global\""),
        _ => None,
    };
    let sudo = if tem("root") { "" } else { "sudo " };
    Ok(json!({
        "git": tem("git"), "agente": tem("agente"), "login": tem("login"),
        "livre": t.lines().find_map(|l| l.strip_prefix("livre ")).and_then(|x| x.trim().parse::<u64>().ok()),
        "instalaGit": format!("{sudo}apt-get update && {sudo}apt-get install -y git || {sudo}dnf install -y git"),
        "instalaAgente": instala,
        "entra": format!("{}; {}", concat_motor::caminho_de_la(), contas::comando_de_login(agente).join(" ")),
    }))
}
/// O que ficaria para tras: configuracao que o Git ignora, para a pessoa decidir.
#[tauri::command(async)]
pub fn copia_ver(s: State<App>, projeto: String) -> R<Value> {
    let (o, com_git) = origem(&s, &projeto)?;
    Ok(json!({ "ignorados": o.ignorados(), "ramo": o.ramo(), "comGit": com_git, "salvou": o.cabeca().is_some() }))
}

/// Leva a conversa. `maquina` vazia: copia separada aqui. Se o agente estava no meio, ele continua de la.
#[tauri::command(async)]
pub fn copia_levar(
    app: AppHandle,
    s: State<App>,
    thread: String,
    maquina: Option<String>,
    junto: Vec<String>,
    modo: Option<Modo>,
) -> R<()> {
    let t = s.thread(&thread)?;
    if t.copia.is_some() {
        return Err("Esta conversa ja esta numa copia. Traga de volta antes.".into());
    }
    let maquina = maquina.map(|m| m.trim().to_string()).filter(|m| !m.is_empty());
    let trabalhava = s.ocupadas.lock().unwrap().contains(&thread);
    passo(&app, &thread, "Preparando a pasta");
    fecha_conversas(&app, &s, std::slice::from_ref(&thread));
    let r = (|| {
        let (o, _) = origem(&s, &t.projeto)?;
        let c = if let Some(m) = &maquina {
            passo(&app, &thread, "Enviando o projeto");
            o.leva(&t.projeto, &thread, m, &junto)?
        } else {
            let e = contas::home_usuario()
                .join(".concat")
                .join("copias")
                .join(concat_projeto::copia::apelido(
                    &o.pasta.file_name().unwrap_or_default().to_string_lossy(),
                ));
            o.separa(&thread, &t.nome, &e)?
        };
        passo(&app, &thread, "Levando a conversa");
        let levou = leva_sessao(&s, &t, &c.lugar());
        s.muda(|e| {
            if let Some(x) = e.threads.iter_mut().find(|x| x.id == thread) {
                x.copia = Some(c.clone());
                if !levou {
                    x.sessao = None;
                }
                if let Some(m) = modo {
                    x.modo_daqui = Some(std::mem::replace(&mut x.modo, m));
                }
                x.mexida = agora();
            }
            Ok(())
        })?;
        Ok(c)
    })();
    passo(&app, &thread, "");
    let _ = app.emit("estado", ());
    match r {
        Ok(c) => {
            conta(
                &app,
                &thread,
                json!({ "de": "lugar", "maquina": c.maquina, "ramo": c.ramo, "foi": true }),
            );
            if trabalhava {
                crate::ligar(&app, &thread)?;
                manda(&app, &thread, "Continue de onde parou.", &[])?;
            }
            Ok(())
        }
        Err(e) => {
            // Nao foi: o agente volta a trabalhar aqui, e a pessoa ve o motivo.
            if trabalhava {
                let _ = crate::ligar(&app, &thread).and_then(|()| manda(&app, &thread, "Continue de onde parou.", &[]));
            }
            Err(e)
        }
    }
}

/// Traz as mudancas e a conversa. A copia so sai depois que tudo chegou.
#[tauri::command(async)]
pub fn copia_trazer(app: AppHandle, s: State<App>, thread: String) -> R<Volta> {
    let t = s.thread(&thread)?;
    let c = t.copia.clone().ok_or("Esta conversa nao esta numa copia")?;
    let trabalhava = s.ocupadas.lock().unwrap().contains(&thread);
    let r = (|| {
        let (o, _) = origem(&s, &t.projeto)?;
        passo(&app, &thread, "Fechando o agente de la");
        crate::encerra(&app, &s, &thread, true)?;
        passo(&app, &thread, "Trazendo as mudanças");
        let v = o.traz(&thread, &c)?;
        passo(&app, &thread, "Trazendo a conversa");
        let trouxe = traz_sessao(&s, &t, &c, &o.pasta);
        s.muda(|e| {
            if let Some(x) = e.threads.iter_mut().find(|x| x.id == thread) {
                x.copia = None;
                if !trouxe {
                    x.sessao = None;
                }
                if let Some(m) = x.modo_daqui.take() {
                    x.modo = m;
                }
                x.mexida = agora();
            }
            Ok(())
        })?;
        let _ = o.larga(&thread, &c);
        Ok(v)
    })();
    passo(&app, &thread, "");
    let _ = app.emit("estado", ());
    match r {
        Ok(v) => {
            conta(
                &app,
                &thread,
                json!({ "de": "lugar", "maquina": c.maquina, "foi": false, "arquivos": v.arquivos.len(), "conflitos": v.conflitos, "commits": v.commits, "ramo": v.ramo }),
            );
            if trabalhava {
                crate::ligar(&app, &thread)?;
                manda(&app, &thread, "Continue de onde parou.", &[])?;
            }
            Ok(v)
        }
        Err(e) => {
            religar_se_viva(&app, &thread);
            Err(e)
        }
    }
}
/// Joga a copia fora sem trazer nada. A conversa fica.
#[tauri::command(async)]
pub fn copia_largar(app: AppHandle, s: State<App>, thread: String) -> R<()> {
    let t = s.thread(&thread)?;
    let c = t.copia.clone().ok_or("Esta conversa nao esta numa copia")?;
    let (o, _) = origem(&s, &t.projeto)?;
    crate::encerra(&app, &s, &thread, false)?;
    let trouxe = traz_sessao(&s, &t, &c, &o.pasta);
    o.larga(&thread, &c)?;
    s.muda(|e| {
        if let Some(x) = e.threads.iter_mut().find(|x| x.id == thread) {
            x.copia = None;
            if !trouxe {
                x.sessao = None;
            }
            if let Some(m) = x.modo_daqui.take() {
                x.modo = m;
            }
        }
        Ok(())
    })?;
    conta(
        &app,
        &thread,
        json!({ "de": "lugar", "maquina": c.maquina, "foi": false, "largou": true }),
    );
    let _ = app.emit("estado", ());
    Ok(())
}
/// Quem foi apagado leva a copia junto; a da VPS sai quando der.
pub fn esquece(app: &AppHandle, t: &crate::Thread) {
    let Some(c) = t.copia.clone() else { return };
    let (app, t) = (app.clone(), t.clone());
    std::thread::spawn(move || {
        let s = app.state::<App>();
        if let Ok((o, _)) = origem(&s, &t.projeto) {
            let _ = o.larga(&t.id, &c);
        }
    });
}

#[cfg(test)]
mod testes {
    use super::*;
    #[test]
    fn a_sessao_vai_para_a_pasta_certa() {
        assert_eq!(nome_da_pasta("/home/runner/.concat/copias/t1"), "-home-runner--concat-copias-t1");
        assert_eq!(nome_da_pasta(r"D:\obra\site"), "D--obra-site");
        assert_eq!(
            lugar_da_sessao(Agente::Codex, "x", "/p", Some(Path::new("sessions/2026/12/a-x.jsonl"))).as_deref(),
            Some("sessions/2026/12/a-x.jsonl")
        );
        assert_eq!(lugar_da_sessao(Agente::Gemini, "x", "/p", None), None);
    }
}
