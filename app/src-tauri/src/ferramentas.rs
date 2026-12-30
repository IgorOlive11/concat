//! As ferramentas que o Concat da aos agentes (MCP). O agente abre este mesmo programa com `--ferramentas`,
//! que so liga a entrada dele a uma porta local protegida por senha. Quem atende e o app aberto.
use crate::estado::Thread;
use crate::{App, R, conta, dizer_a, encaminhar, navegador, nova_conversa};
use concat_motor::{Agente, Ferramentas};
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    io::{BufRead, BufReader, Write, copy, stdin, stdout},
    net::{TcpListener, TcpStream},
    path::Path,
    sync::{
        Arc, Mutex,
        mpsc::{Sender, channel},
    },
};
use tauri::{AppHandle, Emitter, Manager, State};

pub struct Porta {
    porta: u16,
    senha: String,
}
/// Perguntas abertas na tela: a resposta destrava o agente que esperava.
#[derive(Default)]
pub struct Perguntas(Mutex<HashMap<String, (String, Sender<Option<String>>)>>);

/// O lado do agente: copia a entrada e a saida para a porta do app e mais nada.
pub fn ponte() -> std::io::Result<()> {
    let v = |n: &str| std::env::var(n).map_err(std::io::Error::other);
    let mut s = TcpStream::connect(("127.0.0.1", v("CONCAT_PORTA")?.parse::<u16>().map_err(std::io::Error::other)?))?;
    writeln!(s, "{} {}", v("CONCAT_SENHA")?, v("CONCAT_CONVERSA")?)?;
    let mut volta = s.try_clone()?;
    std::thread::spawn(move || {
        let _ = copy(&mut stdin(), &mut s);
        let _ = s.shutdown(std::net::Shutdown::Write);
    });
    let mut o = stdout();
    let mut b = [0u8; 8192];
    use std::io::Read;
    loop {
        let n = volta.read(&mut b)?;
        if n == 0 {
            return Ok(());
        }
        o.write_all(&b[..n])?;
        o.flush()?;
    }
}
fn sorteio() -> R<String> {
    use std::hash::{BuildHasher, Hasher, RandomState};
    Ok((0..4)
        .map(|i| {
            let mut h = RandomState::new().build_hasher();
            h.write_u8(i);
            format!("{:016x}", h.finish())
        })
        .collect())
}
pub fn atender(app: &AppHandle) -> R<()> {
    let l = TcpListener::bind(("127.0.0.1", 0)).map_err(|e| e.to_string())?;
    app.manage(Porta {
        porta: l.local_addr().map_err(|e| e.to_string())?.port(),
        senha: sorteio()?,
    });
    let a = app.clone();
    std::thread::spawn(move || {
        for s in l.incoming().flatten() {
            let a = a.clone();
            std::thread::spawn(move || {
                let _ = conversa(&a, s);
            });
        }
    });
    Ok(())
}
/// O que vai para o motor ao abrir uma conversa.
pub fn para(app: &AppHandle, thread: &str, raiz: &Path) -> Option<Ferramentas> {
    let p = app.state::<Porta>();
    let d = raiz.join("ferramentas");
    std::fs::create_dir_all(&d).ok()?;
    Some(Ferramentas {
        comando: std::env::current_exe().ok()?,
        args: vec!["--ferramentas".into()],
        ambiente: vec![
            ("CONCAT_PORTA".into(), p.porta.to_string()),
            ("CONCAT_SENHA".into(), p.senha.clone()),
            ("CONCAT_CONVERSA".into(), thread.into()),
        ],
        guarda: d.join(format!("{thread}.json")),
    })
}

fn conversa(app: &AppHandle, s: TcpStream) -> std::io::Result<()> {
    let mut le = BufReader::new(s.try_clone()?);
    let mut l = String::new();
    le.read_line(&mut l)?;
    let Some((senha, thread)) = l.trim().split_once(' ') else {
        return Ok(());
    };
    if senha != app.state::<Porta>().senha || app.state::<App>().thread(thread).is_err() {
        return Ok(());
    }
    let thread = thread.to_string();
    let escreve = Arc::new(Mutex::new(s));
    for l in le.lines() {
        let Ok(v) = serde_json::from_str::<Value>(&l?) else { continue };
        if v["id"].is_null() {
            continue;
        }
        // Uma pergunta a pessoa pode demorar: cada pedido anda sozinho.
        let (app, thread, escreve) = (app.clone(), thread.clone(), escreve.clone());
        std::thread::spawn(move || {
            let r = match v["method"].as_str().unwrap_or("") {
                "initialize" => {
                    json!({ "result": { "protocolVersion": v["params"]["protocolVersion"].as_str().unwrap_or("2025-06-18"), "capabilities": { "tools": {} }, "serverInfo": { "name": "concat", "version": env!("CARGO_PKG_VERSION") } } })
                }
                "ping" => json!({ "result": {} }),
                "tools/list" => json!({ "result": { "tools": lista() } }),
                "tools/call" => {
                    let (t, erro) = match usa(&app, &thread, v["params"]["name"].as_str().unwrap_or(""), &v["params"]["arguments"]) {
                        Ok(x) => (x, false),
                        Err(e) => (Value::from(e), true),
                    };
                    let c = if let Some(i) = t["imagem"].as_str() {
                        json!({ "type": "image", "data": i, "mimeType": "image/jpeg" })
                    } else {
                        json!({ "type": "text", "text": t.as_str().map(String::from).unwrap_or_else(|| t.to_string()) })
                    };
                    json!({ "result": { "content": [c], "isError": erro } })
                }
                _ => json!({ "error": { "code": -32601, "message": "Nao conheco esse pedido" } }),
            };
            let mut r = r;
            r["jsonrpc"] = json!("2.0");
            r["id"] = v["id"].clone();
            let mut e = escreve.lock().unwrap();
            let _ = writeln!(e, "{r}").and_then(|()| e.flush());
        });
    }
    Ok(())
}

fn lista() -> Value {
    let f = |n: &str, d: &str, p: Value, precisa: &[&str], le: bool| json!({ "name": n, "description": d, "inputSchema": { "type": "object", "properties": p, "required": precisa }, "annotations": { "readOnlyHint": le, "destructiveHint": false, "openWorldHint": false } });
    let t = |d: &str| json!({ "type": "string", "description": d });
    let textos = |d: &str| json!({ "type": "array", "items": { "type": "string" }, "description": d });
    let n = |d: &str| json!({ "type": "integer", "description": d });
    let diz = t("Frase curta, em portugues, que aparece no balao ao lado do ponteiro. Ex.: Entrando com a conta de teste");
    json!([
        f(
            "perguntar",
            "Faz uma pergunta a pessoa e espera a resposta. Use quando falta uma decisao que muda o resultado. Uma pergunta por vez, com opcoes prontas e a sua sugestao primeiro.",
            json!({ "pergunta": t("A pergunta, curta"), "opcoes": { "type": "array", "items": { "type": "string" }, "maxItems": 4 } }),
            &["pergunta"],
            true
        ),
        f(
            "ver_projeto",
            "Lista os agentes do projeto, as conversas de cada um e o que disseram por ultimo.",
            json!({ "projeto": t("Nome de outro projeto. So o agente geral usa") }),
            &[],
            true
        ),
        f(
            "propor_agentes",
            "Propoe agentes novos ou conversas novas. A pessoa ve cada proposta e aceita ou recusa; nada comeca antes disso. Um agente com o mesmo nome de um que existe ganha uma conversa nova. Para passar trabalho a quem ja existe, use encaminhar.",
            json!({ "agentes": { "type": "array", "minItems": 1, "maxItems": 8, "items": { "type": "object", "required": ["nome", "papel", "titulo", "pedido"], "properties": { "nome": t("O oficio. Ex.: Back-end, Testes, Documentacao"), "papel": t("O que ele faz, em uma frase"), "titulo": t("Nome curto da conversa. Ex.: Frete gratis nao aplica"), "pedido": t("A primeira mensagem para ele, completa e sem depender desta conversa"), "programa": { "type": "string", "enum": Agente::TODOS.map(|a| a.chave()) }, "projeto": t("Nome do projeto onde ele trabalha. So o agente geral usa") } } } }),
            &["agentes"],
            false
        ),
        f(
            "encaminhar",
            "Passa um pedido, com ou sem tarefas do quadro, a um agente que ja existe. A pessoa ve o destino, pode trocar e decide; nada sai antes disso. Nunca cria agente. Veja quem existe em ver_projeto.",
            json!({ "agente": t("Nome do agente que recebe. Ex.: Orquestrador"), "projeto": t("Nome do projeto dele. Vazio: este"), "conversa": t("id de uma conversa dele, para seguir nela. Vazio: conversa nova"), "titulo": t("Nome curto da conversa"), "pedido": t("O pedido, completo e sem depender desta conversa"), "tarefas": textos("ids das tarefas do quadro, de ver_tarefas") }),
            &["agente", "titulo", "pedido"],
            false
        ),
        f(
            "falar_com_agente",
            "Manda uma mensagem para uma conversa que ja existe. Use o id de ver_projeto.",
            json!({ "conversa": t("id da conversa"), "mensagem": t("O pedido, completo") }),
            &["conversa", "mensagem"],
            false
        ),
        f(
            "planilha_ler",
            "Le uma planilha do projeto (xlsx, csv, tsv, ods, xls): o que cada celula mostra e o conteudo, com as formulas.",
            json!({ "arquivo": t("Caminho dentro do projeto"), "folha": t("Nome da folha. Vazio: a atual"), "faixa": t("Ex.: A1:F40. Vazio: tudo que tem conteudo") }),
            &["arquivo"],
            true
        ),
        f(
            "planilha_comandos",
            "Procura os comandos da planilha e o que cada um recebe: formato, grafico, filtro, tabela, tabela dinamica, condicional, validacao, congelar, linhas e colunas. Busque em ingles. Ex.: chart, conditional, pivot, sort.",
            json!({ "busca": t("Uma ou duas palavras em ingles") }),
            &["busca"],
            true
        ),
        f(
            "planilha_fazer",
            "Muda uma planilha do projeto, em passos. Mantem formato, graficos e o resto do arquivo. A pessoa ve na hora e pode desfazer. Prefira isto a escrever o xlsx por programa. Ex.: { comando: 'range.setValues', params: { range: 'A1', values: [['Mes','Total'],['jan',10]] } }, { comando: 'cell.set', params: { cell: 'B4', input: '=SUM(B2:B3)' } }.",
            json!({ "arquivo": t("Caminho dentro do projeto"), "passos": { "type": "array", "minItems": 1, "maxItems": 60, "items": { "type": "object", "required": ["comando"], "properties": { "comando": t("O id, de planilha_comandos"), "params": { "type": "object" } } } } }),
            &["arquivo", "passos"],
            false
        ),
        f(
            "video_ler",
            "Le um corte de video do projeto (nome.video.json, ou o proprio mp4): trilhas, clipes, midias, legendas. Tempos em quadros. Com `clipe`, traz os efeitos e os parametros dele.",
            json!({ "arquivo": t("Caminho dentro do projeto"), "clipe": { "type": "integer" }, "quadro": { "type": "integer" } }),
            &["arquivo"],
            true
        ),
        f(
            "video_ver",
            "Mostra um quadro do video pronto, como imagem. Use para conferir o que voce fez antes de dizer que terminou.",
            json!({ "arquivo": t("Caminho dentro do projeto"), "quadro": { "type": "integer" } }),
            &["arquivo", "quadro"],
            true
        ),
        f(
            "video_comandos",
            "Procura os comandos do editor de video e o que cada um recebe: cortar, mover, aparar, texto, legenda, efeito, transicao, cor, velocidade, mascara e rastreio, som. Busque em ingles. Ex.: razor, place, newText, setParam, transition, captions, speed, track.",
            json!({ "busca": t("Uma palavra em ingles") }),
            &["busca"],
            true
        ),
        f(
            "video_efeitos",
            "Lista os efeitos e as transicoes que o editor de video tem.",
            json!({}),
            &[],
            true
        ),
        f(
            "video_fazer",
            "Monta ou muda um video do projeto, em passos, com um desfazer so. Arquivo que nao existe nasce em pe, 1080 x 1920. Tempo: { q: 45 } e o quadro 45, { s: 1.5 } e o segundo 1,5. '$0.items.0' usa a resposta do passo 0. Midia vem pelo caminho no projeto. Ex.: { comando: 'file.import', params: { paths: ['midia/cena.mp4'] } }, { comando: 'timeline.place', params: { item: '$0.items.0', track: 'V1', time: { s: 0 } } }, { comando: 'graphics.newText', params: { text: 'Hoje, 20h', size: 120, position: [540, 400], seconds: 3, time: { s: 0 }, newClip: true } }. Confira com video_ver.",
            json!({ "arquivo": t("nome.video.json, dentro do projeto"), "passos": { "type": "array", "minItems": 1, "maxItems": 200, "items": { "type": "object", "required": ["comando"], "properties": { "comando": t("O id, de video_comandos"), "params": { "type": "object" } } } } }),
            &["arquivo", "passos"],
            false
        ),
        f(
            "slides_ler",
            "Le uma apresentacao do projeto (pptx): slides, objetos com id, posicao em pontos e texto do slide atual. `pergunta` detalha: slide.inspect { index }, document.inspect, shape.inspect { id }, design.themes, animation.list, format.state.",
            json!({ "arquivo": t("Caminho dentro do projeto"), "pergunta": t("Opcional"), "params": { "type": "object" } }),
            &["arquivo"],
            true
        ),
        f(
            "slides_ver",
            "Mostra um slide como imagem. Use em cada slide que voce mudou, antes de dizer que terminou: texto cortado, sobreposto ou pequeno demais so aparece aqui.",
            json!({ "arquivo": t("Caminho dentro do projeto"), "slide": n("O primeiro e 0") }),
            &["arquivo", "slide"],
            true
        ),
        f(
            "slides_comandos",
            "Procura os comandos do editor de slides e o que cada um recebe. Busque em ingles. Ex.: slide.new, insert.textBox, shape, chart, table, smartArt, picture, theme, transition, animation, arrange.",
            json!({ "busca": t("Uma palavra em ingles") }),
            &["busca"],
            true
        ),
        f(
            "slides_fazer",
            "Monta ou muda uma apresentacao do projeto, em passos, com um desfazer so. Arquivo que nao existe nasce. Prefira isto a gerar o pptx por programa. A pagina tem 960 x 540 pontos. Os comandos agem no slide atual (slide.go { index }) e no que esta escolhido, ou em `ids`. Imagem vem pelo caminho no projeto. Ex.: { comando: 'design.theme', params: { name: 'Nocturne' } }, { comando: 'slide.new', params: { layout: 'titleAndContent', title: 'Resultado', body: 'Vendas 12% acima' } }, { comando: 'insert.chart', params: { type: 'column', rect: [520,150,380,300], categories: ['jan','fev'], series: [{ name: 'Vendas', values: [10,12] }] } }. Uma apresentacao nova nasce sem slide: comece com slide.new. Confira com slides_ver.",
            json!({ "arquivo": t("nome.pptx, dentro do projeto"), "passos": { "type": "array", "minItems": 1, "maxItems": 200, "items": { "type": "object", "required": ["comando"], "properties": { "comando": t("O id, de slides_comandos"), "params": { "type": "object" } } } } }),
            &["arquivo", "passos"],
            false
        ),
        f(
            "documento_ler",
            "Le um documento do projeto (docx, odt, rtf): paginas, titulos, estilos, formato no cursor e palavras. `pergunta` detalha: document.text, document.inspect, document.paragraph, document.layout, review.comments, review.changes, styles.list.",
            json!({ "arquivo": t("Caminho dentro do projeto"), "pergunta": t("Opcional"), "params": { "type": "object" } }),
            &["arquivo"],
            true
        ),
        f(
            "documento_ver",
            "Mostra uma pagina do documento como imagem. Use em cada pagina que voce mudou, antes de dizer que terminou.",
            json!({ "arquivo": t("Caminho dentro do projeto"), "pagina": n("A primeira e 0") }),
            &["arquivo", "pagina"],
            true
        ),
        f(
            "documento_comandos",
            "Procura os comandos do editor de documentos e o que cada um recebe. Busque em ingles. Ex.: text.insert, styles.apply, select, insert.table, insert.picture, insert.chart, edit.replaceAll, caret, comment, header, toc, layout.",
            json!({ "busca": t("Uma palavra em ingles") }),
            &["busca"],
            true
        ),
        f(
            "documento_fazer",
            "Escreve ou muda um documento do projeto, em passos, com um desfazer so. Arquivo que nao existe nasce. Prefira isto a gerar o docx por programa. Os comandos agem no cursor ou no trecho escolhido (select.text, caret.docEnd). Ex.: { comando: 'styles.apply', params: { style: 'Heading1' } }, { comando: 'text.insert', params: { text: 'Resultado' } }, { comando: 'text.newParagraph' }. Para nota simples use .md. Confira com documento_ver.",
            json!({ "arquivo": t("nome.docx, dentro do projeto"), "passos": { "type": "array", "minItems": 1, "maxItems": 200, "items": { "type": "object", "required": ["comando"], "properties": { "comando": t("O id, de documento_comandos"), "params": { "type": "object" } } } } }),
            &["arquivo", "passos"],
            false
        ),
        f(
            "pdf_ler",
            "Le um PDF do projeto: paginas, indice, campos de formulario e comentarios. `pergunta` detalha: text_extract { pages }, text_find { query }, text_paragraphs { page }, form_fields, comment_list, sign_list. A primeira pagina e 1.",
            json!({ "arquivo": t("Caminho dentro do projeto"), "pergunta": t("Opcional"), "params": { "type": "object" } }),
            &["arquivo"],
            true
        ),
        f(
            "pdf_ver",
            "Mostra uma pagina do PDF como imagem.",
            json!({ "arquivo": t("Caminho dentro do projeto"), "pagina": n("A primeira e 1") }),
            &["arquivo", "pagina"],
            true
        ),
        f(
            "pdf_comandos",
            "Procura os comandos do editor de PDF e o que cada um recebe. Busque em ingles. Ex.: text_edit, page_move, comment_add, form_fill, redact, watermark, insert.",
            json!({ "busca": t("Uma palavra em ingles") }),
            &["busca"],
            true
        ),
        f(
            "pdf_fazer",
            "Muda um PDF do projeto, em passos: trocar texto, comentar, preencher campos, mexer nas paginas, proteger. Pontos contados do canto de cima da pagina. Confira com pdf_ver.",
            json!({ "arquivo": t("nome.pdf, dentro do projeto"), "passos": { "type": "array", "minItems": 1, "maxItems": 200, "items": { "type": "object", "required": ["comando"], "properties": { "comando": t("O id, de pdf_comandos"), "params": { "type": "object" } } } } }),
            &["arquivo", "passos"],
            false
        ),
        f(
            "imagem_ler",
            "Le uma imagem do projeto (psd, png, jpg): tamanho, camadas com id, tipo e lugar, e a camada ativa. `pergunta` detalha: layer.list, type.info { layer }, shape.info { layer }, document.sampleColor { x, y }.",
            json!({ "arquivo": t("Caminho dentro do projeto"), "pergunta": t("Opcional"), "params": { "type": "object" } }),
            &["arquivo"],
            true
        ),
        f(
            "imagem_ver",
            "Mostra a imagem como esta agora. Use antes de dizer que terminou: texto cortado, sobreposto ou sem contraste so aparece aqui.",
            json!({ "arquivo": t("Caminho dentro do projeto") }),
            &["arquivo"],
            true
        ),
        f(
            "imagem_comandos",
            "Procura os comandos do editor de imagem e o que cada um recebe. Busque em ingles. Ex.: shape.create, type.create, insert.picture, newAdjustmentLayer, layerStyle, gradient, select, mask, removeBackground, transform, crop, blur.",
            json!({ "busca": t("Uma palavra em ingles") }),
            &["busca"],
            true
        ),
        f(
            "imagem_fazer",
            "Monta ou muda uma imagem em camadas, em passos, com um desfazer so. Arquivo que nao existe nasce como psd, 1080 x 1350. Mexer numa foto cria um psd ao lado e a foto fica igual. Medidas em pontos da imagem. Ex.: { comando: 'insert.picture', params: { path: 'fotos/show.jpg' } }, { comando: 'type.create', params: { x: 80, y: 300, text: 'HOJE', size: 160, font: 'Archivo', weight: 900, color: '#ffffff' } }, { comando: 'layer.layerStyle.dropShadow', params: { size: 30 } }. Confira com imagem_ver.",
            json!({ "arquivo": t("nome.psd, dentro do projeto"), "passos": { "type": "array", "minItems": 1, "maxItems": 200, "items": { "type": "object", "required": ["comando"], "properties": { "comando": t("O id, de imagem_comandos"), "params": { "type": "object" } } } } }),
            &["arquivo", "passos"],
            false
        ),
        f(
            "ver_projetos",
            "Lista todos os projetos do Concat, com os agentes, a pasta, a branch, quantas mudancas ainda nao foram salvas e as ultimas conversas.",
            json!({}),
            &[],
            true
        ),
        f("ver_tarefas", "Mostra o quadro de tarefas da pessoa.", json!({}), &[], true),
        f(
            "mover_tarefa",
            "Passa uma tarefa para outra coluna do quadro. Para concluir, mova para a coluna do tipo feito.",
            json!({ "tarefa": t("id da tarefa, de ver_tarefas"), "coluna": t("id ou nome da coluna") }),
            &["tarefa", "coluna"],
            false
        ),
        f(
            "mudar_tarefa",
            "Muda o texto, a nota, o prazo, o projeto ou as etiquetas de uma tarefa. Mande so o que muda. Prazo vazio tira o prazo. As etiquetas que voce nao citar ficam como estao.",
            json!({ "tarefa": t("id da tarefa"), "titulo": t("Texto novo"), "nota": t("Detalhes"), "prazo": t("AAAA-MM-DD"), "hora": t("HH:MM"), "projeto": t("Nome do projeto"), "por_etiquetas": textos("Etiquetas para juntar"), "tirar_etiquetas": textos("Etiquetas para tirar") }),
            &["tarefa"],
            false
        ),
        f(
            "lembrar",
            "Guarda algo que vale para toda conversa daqui para frente, em qualquer projeto. So quando a pessoa pedir.",
            json!({ "texto": t("Uma frase") }),
            &["texto"],
            false
        ),
        f(
            "agendar",
            "Marca um trabalho para repetir numa hora. A pessoa confirma antes.",
            json!({ "nome": t("Nome curto"), "pedido": t("O que fazer, completo e sem depender desta conversa"), "hora": t("HH:MM"), "dias": { "type": "array", "items": { "type": "integer", "minimum": 0, "maximum": 6 }, "description": "0 domingo a 6 sabado. Vazio: todo dia" }, "projeto": t("Nome do projeto. Vazio: este") }),
            &["nome", "pedido", "hora"],
            false
        ),
        f(
            "anotar_tarefa",
            "Cria tarefas no quadro, ja completas. Aceita prazo como se fala: 'Revisar contrato sexta 15h'. Etiquetas, projeto e nota valem para todas as linhas; se mudam de uma para outra, chame uma vez para cada.",
            json!({ "texto": t("Uma tarefa por linha"), "etiquetas": textos("Sem #. Somam as que estiverem na frase"), "projeto": t("Nome do projeto. Vazio: este; no agente geral, nenhum"), "nota": t("Detalhes") }),
            &["texto"],
            false
        ),
        f(
            "formatos",
            "Explica os arquivos de slide, imagem, video, planilha e painel que o Concat abre em editores visuais. Leia antes de criar um deles.",
            json!({}),
            &[],
            true
        ),
        f(
            "navegador_abrir",
            "Abre uma pagina no navegador do Concat e devolve o que ha nela. A pessoa ve tudo ao vivo. Paginas de fora desta maquina pedem licenca a ela.",
            json!({ "url": t("Endereco"), "diz": diz }),
            &["url"],
            false
        ),
        f(
            "navegador_ver",
            "Le de novo a pagina aberta. Cada item que da para usar vem com um numero entre colchetes.",
            json!({}),
            &[],
            true
        ),
        f(
            "navegador_clicar",
            "Clica num item.",
            json!({ "item": n("Numero do item"), "diz": diz }),
            &["item", "diz"],
            false
        ),
        f(
            "navegador_escrever",
            "Escreve num campo, trocando o que havia.",
            json!({ "item": n("Numero do campo"), "texto": t("O texto"), "enter": { "type": "boolean" }, "diz": diz }),
            &["item", "texto", "diz"],
            false
        ),
        f(
            "navegador_escolher",
            "Escolhe uma opcao numa lista.",
            json!({ "item": n("Numero da lista"), "opcao": t("Texto da opcao"), "diz": diz }),
            &["item", "opcao", "diz"],
            false
        ),
        f(
            "navegador_tecla",
            "Aperta uma tecla: Enter, Tab, Escape, setas, PageDown.",
            json!({ "tecla": t("A tecla"), "diz": diz }),
            &["tecla"],
            false
        ),
        f(
            "navegador_rolar",
            "Rola a pagina.",
            json!({ "para": { "type": "string", "enum": ["baixo", "cima"] }, "diz": diz }),
            &["para"],
            false
        ),
        f(
            "navegador_conferir",
            "Confere se um texto aparece na pagina. Espera ate 5 segundos. Vira a conferencia do teste gravado.",
            json!({ "texto": t("O texto esperado"), "diz": diz }),
            &["texto"],
            true
        ),
        f(
            "navegador_foto",
            "Tira uma foto da pagina, para ver o desenho.",
            json!({}),
            &[],
            true
        )
    ])
}

/// O que vale para toda conversa. Mora na pasta do agente geral, onde a pessoa abre e edita.
pub fn memoria(raiz: &Path) -> std::path::PathBuf {
    raiz.join("geral").join("memoria.md")
}
/// Acha um projeto pelo id ou pelo nome, sem ligar para maiuscula.
fn projeto_de(s: &App, n: &str) -> R<String> {
    let n = n.trim();
    s.estado
        .lock()
        .unwrap()
        .projetos
        .iter()
        .find(|p| p.id == n || p.nome.to_lowercase() == n.to_lowercase())
        .map(|p| p.id.clone())
        .ok_or_else(|| format!("Nao achei o projeto {n}"))
}

/// O projeto que o agente pediu; vazio e o dele. So o agente geral enxerga os outros.
pub fn projeto_pedido(s: &App, t: &Thread, nome: &str) -> R<String> {
    if nome.is_empty() {
        return Ok(t.projeto.clone());
    }
    let onde = projeto_de(s, nome)?;
    let geral = s.estado.lock().unwrap().projetos.iter().any(|p| p.id == t.projeto && p.geral);
    if onde != t.projeto && !geral {
        return Err("So o agente geral ve e passa trabalho para outro projeto".into());
    }
    Ok(onde)
}
/// Uma lista de textos que pode faltar. Outra coisa no lugar dela e erro, para o agente nao achar que valeu.
pub fn textos_de(p: &Value, k: &str) -> R<Vec<String>> {
    let erro = || format!("{k} precisa ser uma lista de textos");
    match &p[k] {
        Value::Null => Ok(vec![]),
        Value::Array(v) => v.iter().map(|x| x.as_str().map(String::from).ok_or_else(erro)).collect(),
        _ => Err(erro()),
    }
}

/// O arquivo que o agente montou aparece na conversa, uma vez por pedido da pessoa, para abrir dali.
fn feito(app: &AppHandle, thread: &str, faz: &str, p: &Value, r: R<Value>) -> R<Value> {
    if let (true, Ok(x)) = (faz == "fazer", &r)
        && let Some(a) = x["arquivo"].as_str().or(p["arquivo"].as_str())
    {
        let l = crate::estado::conversa(&app.state::<App>().raiz, thread);
        let ja = l
            .iter()
            .rev()
            .take_while(|x| x["de"] != "voce")
            .any(|x| x["de"] == "arquivo" && x["texto"] == a);
        if !ja {
            crate::conta(app, thread, json!({ "de": "arquivo", "texto": a }));
        }
    }
    r
}
/// Poe a pergunta na conversa e espera.
pub fn pergunta(app: &AppHandle, thread: &str, texto: &str, opcoes: Vec<String>) -> R<String> {
    let id = crate::id();
    let (tx, rx) = channel();
    app.state::<Perguntas>().0.lock().unwrap().insert(id.clone(), (thread.into(), tx));
    let _ = app.emit(
        "evento",
        json!({ "thread": thread, "evento": { "tipo": "pergunta", "id": id, "texto": texto, "opcoes": opcoes } }),
    );
    crate::avisa(app, thread, "Tem uma pergunta");
    let r = rx.recv().ok().flatten();
    let _ = app.emit("evento", json!({ "thread": thread, "evento": { "tipo": "perguntaFim", "id": id } }));
    r.ok_or_else(|| "A pessoa nao respondeu".into())
}
/// A conversa fechou: ninguem mais espera por ela.
pub fn soltar(app: &AppHandle, thread: &str) {
    app.state::<Perguntas>().0.lock().unwrap().retain(|_, (t, tx)| {
        let e = t == thread;
        if e {
            let _ = tx.send(None);
        }
        !e
    });
}
#[tauri::command]
pub fn responder_pergunta(app: AppHandle, p: State<Perguntas>, id: String, texto: String, pergunta: String) -> R<()> {
    let (t, tx) = p.0.lock().unwrap().remove(&id).ok_or("Essa pergunta ja foi respondida")?;
    conta(&app, &t, json!({ "de": "escolha", "nome": pergunta, "texto": texto }));
    tx.send(Some(texto)).map_err(|_| "O agente ja saiu".into())
}

fn usa(app: &AppHandle, thread: &str, nome: &str, p: &Value) -> R<Value> {
    let s = app.state::<App>();
    let t = s.thread(thread)?;
    let geral = s.estado.lock().unwrap().projetos.iter().any(|p| p.id == t.projeto && p.geral);
    let txt = |k: &str| p[k].as_str().unwrap_or("").trim().to_string();
    if let Some(faz) = nome.strip_prefix("navegador_") {
        let quem = s
            .estado
            .lock()
            .unwrap()
            .oficios
            .iter()
            .find(|o| o.id == t.oficio)
            .map(|o| o.id.clone())
            .unwrap_or_default();
        if faz == "abrir" {
            let u = txt("url");
            if navegador::precisa_licenca(app, &t.onde(), &u) {
                let m = navegador::maquina(&u);
                if pergunta(
                    app,
                    thread,
                    &format!("Posso abrir {m} no navegador?"),
                    vec!["Pode".into(), "Nao".into()],
                )? != "Pode"
                {
                    return Err(format!("A pessoa nao deixou abrir {m}"));
                }
                navegador::liberar(app, &t.onde(), &u)?;
            }
        }
        let r = navegador::agente(app, &t.onde(), &quem, faz, p);
        // Um clique pode levar para outro site: la a licenca e pedida de novo na proxima abertura.
        return r;
    }
    if let Some(faz) = nome.strip_prefix("video_") {
        return feito(app, thread, faz, p, crate::filme::agente(app, &t.onde(), t.modo, faz, p));
    }
    if let Some((tipo @ ("slides" | "documento" | "pdf" | "imagem"), faz)) = nome.split_once('_') {
        let mut p = p.clone();
        if faz == "ver" {
            let folha = p["slide"].as_u64().or(p["pagina"].as_u64()).unwrap_or(0);
            p["params"] = match tipo {
                "slides" => json!({ "n": folha, "escala": 1.0, "como": "mini" }),
                "pdf" => json!({ "n": folha.max(1) - 1, "escala": 1.4 }),
                "imagem" => json!({ "lado": 1280 }),
                _ => json!({ "n": folha, "escala": 1.4 }),
            };
        }
        return feito(app, thread, faz, &p, crate::oficina::agente(app, &t.onde(), t.modo, tipo, faz, &p));
    }
    if let Some(faz) = nome.strip_prefix("planilha_") {
        return feito(app, thread, faz, p, crate::planilha::agente(app, &t.onde(), t.modo, faz, p));
    }
    match nome {
        "perguntar" => {
            let q = txt("pergunta");
            if q.is_empty() {
                return Err("Falta a pergunta".into());
            }
            pergunta(
                app,
                thread,
                &q,
                p["opcoes"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter_map(|o| o.as_str().map(String::from))
                    .take(4)
                    .collect(),
            )
            .map(Value::from)
        }
        "formatos" => Ok(json!(include_str!("formatos.md"))),
        "ver_projeto" => {
            let onde = projeto_pedido(&s, &t, &txt("projeto"))?;
            let e = s.estado.lock().unwrap();
            let abertas = s.abertas.lock().unwrap();
            Ok(json!(e.oficios.iter().filter(|o| o.projeto == onde).map(|o| json!({ "agente": o.nome, "papel": o.papel, "programa": o.agente, "conversas": e.threads.iter().filter(|x| x.oficio == o.id).map(|x| json!({ "id": x.id, "titulo": x.nome, "aberta": abertas.contains_key(&x.id), "disse": crate::conversa(&s.raiz, &x.id).iter().rev().find(|l| l["de"] == "agente").and_then(|l| l["texto"].as_str()).map(|x| x.chars().take(600).collect::<String>()) })).collect::<Vec<_>>() })).collect::<Vec<_>>()))
        }
        "propor_agentes" => {
            let v = p["agentes"]
                .as_array()
                .filter(|v| !v.is_empty() && v.len() <= 8)
                .ok_or("Mande de 1 a 8 agentes")?;
            for a in v {
                for k in ["nome", "papel", "titulo", "pedido"] {
                    if a[k].as_str().is_none_or(|x| x.trim().is_empty()) {
                        return Err(format!("Falta {k} numa proposta"));
                    }
                }
                let onde = projeto_pedido(&s, &t, a["projeto"].as_str().unwrap_or("").trim())?;
                if encaminhar::e_o_orquestrador(&s.estado.lock().unwrap().oficios, &onde, a["nome"].as_str().unwrap_or("")) {
                    return Err("O orquestrador desse projeto ja existe. Passe o trabalho a ele com encaminhar".into());
                }
            }
            for a in v {
                conta(app, thread, json!({ "de": "proposta", "id": crate::id(), "proposta": a }));
            }
            Ok(json!(
                "Proposto. A pessoa decide cada um; quem ela aceitar comeca sozinho. Nao espere por isso."
            ))
        }
        "encaminhar" => encaminhar::propor(app, &s, &t, p),
        "falar_com_agente" => {
            let c = txt("conversa");
            let alvo = s.thread(&c)?;
            if (alvo.projeto != t.projeto && !geral) || c == thread {
                return Err("Essa conversa nao e deste projeto".into());
            }
            dizer_a(app, &c, &txt("mensagem"), &[])?;
            conta(
                app,
                thread,
                json!({ "de": "mandou", "id": c, "nome": alvo.nome, "texto": txt("mensagem") }),
            );
            Ok(json!("Mandado."))
        }
        "ver_tarefas" => serde_json::to_value(crate::quadro::quadro(app.state())).map_err(|e| e.to_string()),
        "anotar_tarefa" => {
            // Tudo se confere antes: um pedido errado nao cria nada.
            let dono = match txt("projeto") {
                n if n.is_empty() => (!geral).then(|| t.projeto.clone()),
                n => Some(projeto_de(&s, &n)?),
            };
            let etiquetas = textos_de(p, "etiquetas")?;
            let nota = txt("nota");
            crate::quadro::muda(app, |q| {
                let v = q.anotar(&txt("texto"), None, None);
                if v.is_empty() {
                    return Err("Escreva a tarefa".into());
                }
                for c in q.cartoes.iter_mut().filter(|c| v.iter().any(|x| x.id == c.id)) {
                    c.projeto.clone_from(&dono);
                    c.nota.clone_from(&nota);
                    c.por_etiquetas(&etiquetas);
                }
                Ok(json!(
                    v.iter().map(|c| json!({ "id": c.id, "titulo": c.titulo })).collect::<Vec<_>>()
                ))
            })
        }
        "mover_tarefa" => crate::quadro::muda(app, |q| {
            let quer = txt("coluna");
            let col = q
                .colunas
                .iter()
                .find(|c| c.id == quer || c.nome.to_lowercase() == quer.to_lowercase())
                .cloned()
                .ok_or("Essa coluna nao existe. Veja os nomes em ver_tarefas")?;
            q.mover(&txt("tarefa"), &col.id, None)?;
            Ok(json!(format!("Em {}.", col.nome)))
        }),
        "mudar_tarefa" => {
            let dono = p["projeto"].as_str().map(|n| projeto_de(&s, n)).transpose()?;
            let (por, tirar) = (textos_de(p, "por_etiquetas")?, textos_de(p, "tirar_etiquetas")?);
            let mut c = s
                .quadro
                .lock()
                .unwrap()
                .cartoes
                .iter()
                .find(|c| c.id == txt("tarefa"))
                .cloned()
                .ok_or("Essa tarefa nao existe mais")?;
            if p["titulo"].is_string() {
                c.titulo = txt("titulo");
            }
            if p["nota"].is_string() {
                c.nota = txt("nota");
            }
            for (k, vazio) in [("prazo", txt("prazo").is_empty()), ("hora", txt("hora").is_empty())] {
                if !p[k].is_string() {
                    continue;
                }
                let v = if vazio { Value::Null } else { json!(txt(k)) };
                let erro = |_| format!("Nao entendi {k}");
                if k == "prazo" {
                    c.prazo = serde_json::from_value(v).map_err(erro)?;
                } else {
                    c.hora = serde_json::from_value(v).map_err(erro)?;
                }
            }
            if dono.is_some() {
                c.projeto = dono;
            }
            c.tirar_etiquetas(&tirar);
            c.por_etiquetas(&por);
            crate::quadro::quadro_mudar(app.clone(), c).map(|()| json!("Mudada."))
        }
        "ver_projetos" => {
            let v = s.estado.lock().unwrap().clone();
            let mut r = vec![];
            for x in v.projetos.iter().filter(|x| !x.geral) {
                let g = concat_projeto::git::situacao(&x.lugar()).unwrap_or_default();
                let mut c: Vec<_> = v.threads.iter().filter(|y| y.projeto == x.id && !y.arquivada).collect();
                c.sort_by_key(|y| -y.mexida);
                r.push(json!({ "nome": x.nome, "pasta": x.pasta, "maquina": x.maquina, "branch": g.branch, "sem_salvar": g.mudancas.len(), "para_enviar": g.na_frente, "agentes": v.oficios.iter().filter(|o| o.projeto == x.id).map(|o| json!({ "nome": o.nome, "papel": o.papel })).collect::<Vec<_>>(), "conversas": c.iter().take(5).map(|y| json!({ "id": y.id, "titulo": y.nome, "mexida": y.mexida })).collect::<Vec<_>>() }));
            }
            Ok(json!(r))
        }
        "lembrar" => {
            let x = txt("texto").replace('\n', " ");
            if x.is_empty() {
                return Err("Falta o texto".into());
            }
            let c = memoria(&s.raiz);
            let mut m = std::fs::read_to_string(&c).unwrap_or_default();
            if !m.is_empty() && !m.ends_with('\n') {
                m.push('\n');
            }
            m.push_str(&format!("- {x}\n"));
            std::fs::write(&c, m).map_err(|e| e.to_string())?;
            Ok(json!("Guardado."))
        }
        "agendar" => {
            let dono = match txt("projeto") {
                n if n.is_empty() => t.projeto.clone(),
                n => projeto_de(&s, &n)?,
            };
            let r: crate::rotinas::Rotina = serde_json::from_value(
                json!({ "nome": txt("nome"), "projeto": dono, "pedido": txt("pedido"), "hora": txt("hora"), "dias": p["dias"].as_array().cloned().unwrap_or_default() }),
            )
            .map_err(|e| e.to_string())?;
            let dias = if r.dias.is_empty() {
                "todo dia".to_string()
            } else {
                r.dias
                    .iter()
                    .filter_map(|d| ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"].get(*d as usize))
                    .copied()
                    .collect::<Vec<_>>()
                    .join(", ")
            };
            let q = format!("Posso agendar “{}” para {dias}, às {}?", r.nome, r.hora);
            if pergunta(app, thread, &q, vec!["Pode".into(), "Nao".into()])? != "Pode" {
                return Err("A pessoa nao quis agendar".into());
            }
            crate::rotinas::guarda(app, r).map(|_| json!("Agendado."))
        }
        _ => Err("Nao conheco essa ferramenta".into()),
    }
}

/// A pessoa decidiu uma proposta. Aceita: nasce o agente, se faltar, e a conversa comeca.
/// `oficio`: ela preferiu um que ja existe.
#[tauri::command(async)]
pub fn decidir_proposta(
    app: AppHandle,
    s: State<App>,
    thread: String,
    id: String,
    sim: bool,
    gato: usize,
    oficio: Option<String>,
) -> R<Option<String>> {
    let t = s.thread(&thread)?;
    let linhas = crate::conversa(&s.raiz, &thread);
    if linhas.iter().any(|l| l["de"] == "propostaFim" && l["id"] == id.as_str()) {
        return Err("Voce ja decidiu essa".into());
    }
    let p = linhas
        .iter()
        .find(|l| l["de"] == "proposta" && l["id"] == id.as_str())
        .map(|l| l["proposta"].clone())
        .ok_or("Essa proposta sumiu")?;
    let x = |k: &str| p[k].as_str().unwrap_or("").to_string();
    let nova = if sim {
        let programa = serde_json::from_value::<Agente>(p["programa"].clone())
            .ok()
            .filter(|a| concat_motor::achar(*a).is_some())
            .unwrap_or(t.agente);
        let usa = match &oficio {
            Some(o) => {
                let e = s.estado.lock().unwrap();
                let achou = e.oficios.iter().find(|x| x.id == *o).map(|x| x.projeto.clone());
                Some(achou.ok_or("Esse agente nao existe mais")?)
            }
            None => None,
        };
        let onde = match (usa, x("projeto")) {
            (Some(p), _) => p,
            (None, n) if n.trim().is_empty() => t.projeto.clone(),
            (None, n) => projeto_de(&s, &n)?,
        };
        let (nome, papel) = (x("nome"), x("papel"));
        let novo = oficio.is_none().then_some((nome.as_str(), papel.as_str(), gato, programa));
        let n = nova_conversa(&s, &onde, oficio.as_deref(), novo, Some(&x("titulo")), Some(thread.clone()))?;
        Some(n.id)
    } else {
        None
    };
    conta(
        &app,
        &thread,
        json!({ "de": "propostaFim", "id": id, "sim": sim, "conversa": nova }),
    );
    let _ = app.emit("estado", ());
    if let Some(n) = &nova {
        dizer_a(&app, n, &x("pedido"), &[])?;
    }
    Ok(nova)
}

#[cfg(test)]
mod testes {
    use super::*;
    #[test]
    fn lista_de_textos_pode_faltar_mas_nao_pode_ser_outra_coisa() {
        let p = json!({ "boa": ["casa", "loja"], "texto": "casa, loja", "mista": ["casa", 1] });
        assert_eq!(textos_de(&p, "boa").unwrap(), ["casa", "loja"]);
        assert!(textos_de(&p, "falta").unwrap().is_empty());
        assert!(textos_de(&p, "texto").is_err() && textos_de(&p, "mista").is_err());
    }
}
