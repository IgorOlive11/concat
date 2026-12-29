//! Tudo que a tela pede sobre a pasta do projeto passa por aqui, com um pedido de cada tipo.
use crate::{App, R};
use base64::{Engine, engine::general_purpose::STANDARD as B64};
use concat_projeto::{Lugar, arquivos as a, git, github as gh, provas};
use serde::Deserialize;
use serde_json::{Value, json};
use std::time::Instant;
use tauri::State;

#[derive(Deserialize)]
#[serde(tag = "faz", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum Pedido {
    Listar {
        dir: String,
    },
    Todos,
    Ler {
        caminho: String,
    },
    Bytes {
        caminho: String,
    },
    Gravar {
        caminho: String,
        texto: String,
        antes: Option<String>,
    },
    GravarBytes {
        caminho: String,
        dados: String,
    },
    Criar {
        caminho: String,
        pasta: bool,
    },
    Renomear {
        de: String,
        para: String,
    },
    Apagar {
        caminho: String,
    },
    Buscar {
        texto: String,
        expressao: bool,
        caixa: bool,
        so: String,
    },
    Situacao,
    Comecar,
    Escolher {
        caminhos: Vec<String>,
    },
    Soltar {
        caminhos: Vec<String>,
    },
    Descartar {
        caminhos: Vec<String>,
    },
    Trecho {
        remendo: String,
        indice: bool,
        contrario: bool,
    },
    Salvar {
        mensagem: String,
        emendar: bool,
    },
    Quem,
    Sou {
        nome: String,
        email: String,
    },
    DesfazerUltima,
    Lados {
        caminho: String,
        de: Option<String>,
        lado: String,
    },
    Conflito {
        caminho: String,
    },
    Terminar {
        desistir: bool,
    },
    Historico {
        quantas: u32,
        pula: u32,
        arquivo: Option<String>,
        tudo: bool,
    },
    ArquivosDa {
        versao: String,
    },
    Voltar {
        versao: String,
        arquivo: Option<String>,
    },
    Reverter {
        versao: String,
    },
    Trazer {
        versao: String,
    },
    Ramos,
    Ir {
        ramo: String,
        novo: bool,
        de: Option<String>,
    },
    Juntar {
        ramo: String,
    },
    TirarRamo {
        ramo: String,
        forcar: bool,
    },
    RenomearRamo {
        nome: String,
    },
    BuscarRemoto,
    Puxar,
    Enviar,
    EnviarPara {
        remoto: String,
    },
    Sincronizar,
    Guardar {
        nome: String,
    },
    Guardados,
    Recuperar {
        qual: usize,
    },
    Autoria {
        caminho: String,
    },
    GhConta,
    GhPedidos {
        estado: String,
    },
    GhPedido {
        numero: u64,
    },
    GhDaBranch {
        ramo: String,
    },
    GhDiferenca {
        numero: u64,
    },
    GhLinhas {
        numero: u64,
    },
    GhCriar {
        titulo: String,
        corpo: String,
        base: String,
        rascunho: bool,
    },
    GhComentar {
        numero: u64,
        texto: String,
    },
    GhRevisar {
        numero: u64,
        como: String,
        texto: String,
    },
    GhComentarLinha {
        numero: u64,
        arquivo: String,
        linha: u64,
        texto: String,
    },
    GhJuntar {
        numero: u64,
        jeito: String,
        quando_passar: bool,
    },
    GhAbrirAqui {
        numero: u64,
    },
    GhFechar {
        numero: u64,
    },
    GhQuestoes,
    GhResponder {
        numero: u64,
        texto: String,
        fechar: bool,
    },
    GhExecucoes,
    GhRegistro {
        id: u64,
    },
    GhPublicar {
        nome: String,
        privado: bool,
    },
    Provas,
    RodarProvas {
        id: String,
        so: Option<String>,
    },
    Rodar {
        comando: String,
    },
    Especificacoes,
    Especificacao {
        nome: String,
    },
}

fn v<T: serde::Serialize>(r: R<T>) -> R<Value> {
    r.and_then(|x| serde_json::to_value(x).map_err(|e| e.to_string()))
}

/// Uma linha de comando escrita pela pessoa ou por ela aceita, no `sh` ou no PowerShell do lugar.
pub fn rodar(l: &Lugar, comando: &str) -> R<(i32, String, u128)> {
    let t = Instant::now();
    let s = if l.eh_local() && cfg!(windows) {
        l.roda(
            "powershell",
            &[
                "-NoLogo",
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                &format!("[Console]::OutputEncoding=[Text.Encoding]::UTF8; {comando}; exit $LASTEXITCODE"),
            ],
            b"",
        )?
    } else {
        l.roda("sh", &["-c", comando], b"")?
    };
    Ok((s.codigo, format!("{}{}", s.texto(), s.erro), t.elapsed().as_millis()))
}

const SPECS: &str = ".concat/specs";
fn le_spec(l: &Lugar, nome: &str) -> R<Value> {
    let le = |f: &str| a::ler(l, &format!("{SPECS}/{nome}/{f}.md")).ok().and_then(|x| x.texto);
    let (r, d, t) = (le("requisitos"), le("desenho"), le("tarefas"));
    let (c, ts) = (
        r.as_deref().map(concat_spec::criterios).unwrap_or_default(),
        t.as_deref().map(concat_spec::tarefas).unwrap_or_default(),
    );
    let problemas = if t.is_some() { concat_spec::problemas(&c, &ts) } else { vec![] };
    let estado: Value = a::ler(l, &format!("{SPECS}/{nome}/estado.json"))
        .ok()
        .and_then(|x| x.texto)
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or(json!({}));
    Ok(
        json!({ "nome": nome, "requisitos": r, "desenho": d, "tarefasMd": t, "criterios": c, "tarefas": ts, "ondas": concat_spec::ondas(&ts), "problemas": problemas, "estado": estado }),
    )
}

pub fn atende(l: &Lugar, p: Pedido) -> R<Value> {
    use Pedido::*;
    match p {
        Listar { dir } => v(a::listar(l, &dir)),
        Todos => v(a::todos(l)),
        Ler { caminho } => v(a::ler(l, &caminho)),
        Bytes { caminho } => v(a::bytes(l, &caminho).map(|b| B64.encode(b))),
        Gravar { caminho, texto, antes } => v(a::escrever(l, &caminho, &texto, antes.as_deref())),
        GravarBytes { caminho, dados } => v(B64
            .decode(dados)
            .map_err(|e| e.to_string())
            .and_then(|b| a::gravar(l, &caminho, &b, None))),
        Criar { caminho, pasta } => v(a::criar(l, &caminho, pasta)),
        Renomear { de, para } => v(a::renomear(l, &de, &para)),
        Apagar { caminho } => v(a::apagar(l, &caminho)),
        Buscar {
            texto,
            expressao,
            caixa,
            so,
        } => v(a::buscar(l, &texto, expressao, caixa, &so)),
        Situacao => v(git::situacao(l)),
        Comecar => v(git::comecar(l)),
        Escolher { caminhos } => v(git::escolher(l, &caminhos)),
        Soltar { caminhos } => v(git::soltar(l, &caminhos)),
        Descartar { caminhos } => v(git::descartar(l, &caminhos)),
        Trecho {
            remendo,
            indice,
            contrario,
        } => v(git::trecho(l, &remendo, indice, contrario)),
        Salvar { mensagem, emendar } => v(git::salvar(l, &mensagem, emendar)),
        Quem => {
            let (n, e) = git::quem(l);
            Ok(json!({ "nome": n, "email": e }))
        }
        Sou { nome, email } => v(git::sou(l, &nome, &email)),
        DesfazerUltima => v(git::desfazer_ultima(l)),
        Lados { caminho, de, lado } => v(git::lados(l, &caminho, de.as_deref(), &lado)),
        Conflito { caminho } => v(git::conflito(l, &caminho)),
        Terminar { desistir } => v(git::terminar(l, desistir)),
        Historico {
            quantas,
            pula,
            arquivo,
            tudo,
        } => v(git::historico(l, quantas, pula, arquivo.as_deref(), tudo)),
        ArquivosDa { versao } => v(git::arquivos_da(l, &versao)),
        Voltar { versao, arquivo } => v(git::voltar(l, &versao, arquivo.as_deref())),
        Reverter { versao } => v(git::reverter(l, &versao)),
        Trazer { versao } => v(git::trazer(l, &versao)),
        Ramos => v(git::ramos(l)),
        Ir { ramo, novo, de } => v(git::ir(l, &ramo, novo, de.as_deref())),
        Juntar { ramo } => v(git::juntar(l, &ramo)),
        TirarRamo { ramo, forcar } => v(git::tirar_ramo(l, &ramo, forcar)),
        RenomearRamo { nome } => v(git::renomear_ramo(l, &nome)),
        BuscarRemoto => v(git::buscar(l)),
        Puxar => v(git::puxar(l)),
        Enviar => v(git::enviar(l)),
        EnviarPara { remoto } => v(git::enviar_para(l, &remoto)),
        Sincronizar => v(git::sincronizar(l)),
        Guardar { nome } => v(git::guardar(l, &nome)),
        Guardados => v(git::guardados(l)),
        Recuperar { qual } => v(git::recuperar(l, qual)),
        Autoria { caminho } => v(git::autoria(l, &caminho)),
        GhConta => v(gh::conta(l)),
        GhPedidos { estado } => v(gh::pedidos(l, &estado)),
        GhPedido { numero } => v(gh::pedido(l, numero)),
        GhDaBranch { ramo } => v(gh::da_branch(l, &ramo)),
        GhDiferenca { numero } => v(gh::diferenca(l, numero)),
        GhLinhas { numero } => v(gh::comentarios_de_linha(l, numero)),
        GhCriar {
            titulo,
            corpo,
            base,
            rascunho,
        } => v(gh::criar(l, &titulo, &corpo, &base, rascunho)),
        GhComentar { numero, texto } => v(gh::comentar(l, numero, &texto)),
        GhRevisar { numero, como, texto } => v(gh::revisar(l, numero, &como, &texto)),
        GhComentarLinha {
            numero,
            arquivo,
            linha,
            texto,
        } => v(gh::comentar_linha(l, numero, &arquivo, linha, &texto)),
        GhJuntar {
            numero,
            jeito,
            quando_passar,
        } => v(gh::juntar(l, numero, &jeito, quando_passar)),
        GhAbrirAqui { numero } => v(gh::abrir_aqui(l, numero)),
        GhFechar { numero } => v(gh::fechar(l, numero)),
        GhQuestoes => v(gh::questoes(l)),
        GhResponder { numero, texto, fechar } => v(gh::responder_questao(l, numero, &texto, fechar)),
        GhExecucoes => v(gh::execucoes(l)),
        GhRegistro { id } => v(gh::registro(l, id)),
        GhPublicar { nome, privado } => v(gh::publicar_repo(l, &nome, privado)),
        Provas => v(provas::jeitos(l)),
        RodarProvas { id, so } => {
            let j = provas::jeitos(l)?
                .into_iter()
                .find(|j| j.id == id)
                .ok_or("Esse jeito de testar sumiu do projeto")?;
            let c = match so {
                Some(s) if !s.is_empty() => format!(
                    "{} {}",
                    j.comando,
                    if l.eh_local() && cfg!(windows) {
                        format!("'{}'", s.replace('\'', "''"))
                    } else {
                        concat_projeto::lugar::aspas(&s)
                    }
                ),
                _ => j.comando,
            };
            let (codigo, saida, ms) = rodar(l, &c)?;
            Ok(
                json!({ "codigo": codigo, "ms": ms, "provas": provas::ler(&id, &saida), "saida": saida.chars().take(200_000).collect::<String>() }),
            )
        }
        Rodar { comando } => {
            let (codigo, saida, ms) = rodar(l, &comando)?;
            Ok(json!({ "codigo": codigo, "saida": saida, "ms": ms }))
        }
        Especificacoes => Ok(Value::Array(
            a::listar(l, SPECS)
                .unwrap_or_default()
                .into_iter()
                .filter(|e| e.pasta)
                .filter_map(|e| le_spec(l, &e.nome).ok())
                .collect(),
        )),
        Especificacao { nome } => le_spec(l, &a::limpa(&nome)?),
    }
}

/// `projeto` ou `projeto~conversa`, quando a tela mostra a copia de uma conversa.
pub fn lugar(s: &App, projeto: &str) -> R<Lugar> {
    let e = s.estado.lock().unwrap();
    if let Some((_, t)) = projeto.split_once('~') {
        return e
            .threads
            .iter()
            .find(|x| x.id == t)
            .and_then(|x| x.copia.as_ref())
            .map(|c| c.lugar())
            .ok_or_else(|| "Essa copia nao existe mais".into());
    }
    e.projetos
        .iter()
        .find(|p| p.id == projeto)
        .map(|p| p.lugar())
        .ok_or_else(|| "Esse projeto nao existe mais".into())
}
#[tauri::command(async)]
pub fn projeto(s: State<App>, projeto: String, pedido: Pedido) -> R<Value> {
    atende(&lugar(&s, &projeto)?, pedido)
}
