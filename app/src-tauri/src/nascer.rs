//! Projeto novo: a pessoa diz o nome e o Concat cuida da pasta.
use crate::estado::Projeto;
use crate::{App, R, contas, id};
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter, State};

/// O nome da pasta: sem acento, espaco ou letra que algum sistema recuse.
fn da_pasta(nome: &str) -> String {
    let mut s = String::new();
    for c in nome.to_lowercase().chars() {
        let c = match c {
            'á' | 'à' | 'â' | 'ã' | 'ä' => 'a',
            'é' | 'è' | 'ê' | 'ë' => 'e',
            'í' | 'ì' | 'î' | 'ï' => 'i',
            'ó' | 'ò' | 'ô' | 'õ' | 'ö' => 'o',
            'ú' | 'ù' | 'û' | 'ü' => 'u',
            'ç' => 'c',
            'ñ' => 'n',
            c if c.is_ascii_alphanumeric() => c,
            _ => '-',
        };
        if c != '-' || !(s.is_empty() || s.ends_with('-')) {
            s.push(c);
        }
    }
    s.truncate(60);
    let s = s.trim_end_matches('-').to_string();
    let presa = matches!(s.as_str(), "con" | "prn" | "aux" | "nul")
        || (s.len() == 4 && (s.starts_with("com") || s.starts_with("lpt")) && s.ends_with(|c: char| c.is_ascii_digit()));
    match s.as_str() {
        "" => "projeto".into(),
        _ if presa => format!("projeto-{s}"),
        _ => s,
    }
}
/// O primeiro nome livre: `site`, `site-2`, `site-3`. Nunca entra numa pasta que ja existe.
fn livre(dentro: &Path, nome: &str, termina: &str) -> PathBuf {
    (1..)
        .map(|n| {
            dentro.join(if n == 1 {
                format!("{nome}{termina}")
            } else {
                format!("{nome}-{n}{termina}")
            })
        })
        .find(|p| !p.exists())
        .unwrap()
}
fn enche(pasta: &Path, instrucoes: &str, arquivos: &[PathBuf]) -> R<()> {
    for a in arquivos {
        let nome = a.file_stem().unwrap_or_default().to_string_lossy();
        let termina = a.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
        fs::copy(a, livre(pasta, &nome, &termina)).map_err(|e| format!("Nao consegui copiar {}: {e}", a.display()))?;
    }
    // Se a pessoa trouxe o proprio AGENTS.md, ele vale.
    for (nome, texto) in [("AGENTS.md", instrucoes), ("CLAUDE.md", "@AGENTS.md\n")] {
        if !instrucoes.is_empty() && !pasta.join(nome).exists() {
            fs::write(pasta.join(nome), texto).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}
fn aqui(dentro: &Path, nome: &str, instrucoes: &str, arquivos: &[PathBuf]) -> R<PathBuf> {
    let nao = |e: std::io::Error| format!("Nao consegui criar a pasta em {}: {e}", dentro.display());
    fs::create_dir_all(dentro).map_err(nao)?;
    let pasta = livre(dentro, &da_pasta(nome), "");
    fs::create_dir(&pasta).map_err(nao)?;
    if let Err(e) = enche(&pasta, instrucoes, arquivos) {
        // A pasta nasceu agora e so tem copias: nao fica pela metade.
        let _ = fs::remove_dir_all(&pasta);
        return Err(e);
    }
    Ok(pasta)
}
fn na_vps(maquina: &str, nome: &str, instrucoes: &str) -> R<PathBuf> {
    // O nome ja so tem letra, numero e traco.
    let n = da_pasta(nome);
    let poe = if instrucoes.is_empty() {
        ""
    } else {
        " && cat > AGENTS.md && printf '@AGENTS.md\\n' > CLAUDE.md"
    };
    let r = concat_projeto::lugar::remoto(
        maquina,
        &format!("d=\"$HOME/Projetos/{n}\"; i=2; while [ -e \"$d\" ]; do d=\"$HOME/Projetos/{n}-$i\"; i=$((i+1)); done; mkdir -p \"$d\" && cd \"$d\" && pwd{poe}"),
        instrucoes.as_bytes(),
    )?
    .certa()?;
    Ok(PathBuf::from(r.trim()))
}

/// Onde os projetos novos ficam, quando a pessoa nao escolhe outro lugar.
#[tauri::command]
pub fn onde_nasce() -> PathBuf {
    contas::home_usuario().join("Projetos")
}
#[tauri::command(async)]
pub fn novo_projeto(
    app: AppHandle,
    s: State<App>,
    nome: String,
    instrucoes: String,
    arquivos: Vec<PathBuf>,
    dentro: Option<PathBuf>,
    maquina: Option<String>,
) -> R<Projeto> {
    let nome = nome.trim();
    if nome.is_empty() {
        return Err("Escreva um nome".into());
    }
    let instrucoes = match instrucoes.trim() {
        "" => String::new(),
        t => format!("# {nome}\n\n{t}\n"),
    };
    let maquina = maquina.filter(|m| !m.trim().is_empty());
    let pasta = match &maquina {
        Some(m) => na_vps(m, nome, &instrucoes)?,
        None => aqui(&dentro.unwrap_or_else(onde_nasce), nome, &instrucoes, &arquivos)?,
    };
    let p = s.muda(|e| Ok(e.junta_projeto(Projeto::novo(id(), pasta, maquina, Some(nome.into())))))?;
    let _ = app.emit("estado", ());
    Ok(p)
}

#[cfg(test)]
mod testes {
    use super::*;
    #[test]
    fn o_nome_vira_pasta_que_todo_sistema_aceita() {
        for (a, b) in [
            ("Frete Grátis", "frete-gratis"),
            ("  Vídeo: ação/2027?  ", "video-acao-2027"),
            ("../../fora", "fora"),
            ("CON", "projeto-con"),
            ("com1", "projeto-com1"),
            ("日本", "projeto"),
        ] {
            assert_eq!(da_pasta(a), b);
        }
    }
    #[test]
    fn nasce_com_instrucoes_e_arquivos_sem_tocar_no_que_existe() {
        let base = std::env::temp_dir().join(format!("concat-nasce-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let foto = base.join("fora").join("foto.png");
        fs::create_dir_all(foto.parent().unwrap()).unwrap();
        fs::write(&foto, "x").unwrap();
        let em = base.join("Projetos");
        let a = aqui(&em, "Site da loja", "# Site\n", &[foto.clone(), foto.clone()]).unwrap();
        assert_eq!(a, em.join("site-da-loja"));
        for n in ["foto.png", "foto-2.png", "AGENTS.md", "CLAUDE.md"] {
            assert!(a.join(n).is_file(), "{n}");
        }
        let b = aqui(&em, "Site da loja", "", &[]).unwrap();
        assert_eq!(b, em.join("site-da-loja-2"));
        assert_eq!(fs::read_dir(&b).unwrap().count(), 0);
        // Arquivo que sumiu: diz o erro e nao deixa pasta pela metade.
        assert!(aqui(&em, "Outro", "", &[base.join("nada.txt")]).is_err());
        assert!(!em.join("outro").exists() && foto.exists());
        let _ = fs::remove_dir_all(&base);
    }
}
