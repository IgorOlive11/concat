# Arquitetura

| Parte | Com o quê |
|---|---|
| Janela | Tauri 2, com o WebView2 que o Windows já tem |
| Telas | SolidJS, TypeScript e Vite |
| Núcleo | Rust |
| Agentes | Claude Code, Codex, Gemini CLI, Antigravity e OpenCode oficiais, instalados na máquina da pessoa |
| Dados | Arquivos na máquina. Quadro, conversas, contas, agendados e a memória do agente geral ficam na pasta de dados do app; especificações, na pasta do projeto (`.concat/`) |
| Terminal | xterm.js na tela, portable-pty no núcleo |
| Git e GitHub | git e gh da pessoa |
| Editores | Monaco (código) e Tiptap (Markdown). Planilha, vídeo, documento, slides, imagem e PDF são as nossas telas, em `app/src/editores/`, sobre motores abertos em Rust: GridCraft, FilmCraft, WordCraft, DeckCraft, PhotoCraft e PdfCraft, cada um em `nucleo/` |
| Ver | three.js (modelo 3D). Página, foto, som e fonte são do próprio WebView |
| Exportar | Cada motor grava o próprio formato e os vizinhos. MP4 com WebCodecs e Mediabunny. Markdown vira DOCX com fflate e PDF pelo Chrome ou Edge da máquina |
| Navegador do agente | Chrome ou Edge sem janela, pelo protocolo de depuração |
| Fundos | Paper Shaders |
| Instalador | NSIS, com a tela em `app/src-tauri/instalador/` |
| Atualização | tauri-plugin-updater, lendo a última release do GitHub |

## Como as partes se falam

```
telas (SolidJS) ── comandos e eventos do Tauri ── núcleo (Rust)
                                                   ├─ motor ── claude (stream-json) · codex (app-server) · acp (gemini, antigravity, opencode)
                                                   ├─ projeto   arquivos, busca, git, gh e testes, aqui ou por SSH
                                                   ├─ spec      requisitos, desenho, tarefas em ondas
                                                   └─ tarefas   quadro, prazo escrito como se fala

agente ── MCP (stdio) ── concat --ferramentas ── TCP local com senha ── núcleo
```

## Decisões

- **Sem o Orca por baixo.** Ele carrega o Electron, e por dentro fala direto com os programas oficiais. O núcleo faz o mesmo em Rust. O Orca (MIT) serve de referência do protocolo.
- **Cada conta é uma pasta.** `CLAUDE_CONFIG_DIR`, `CODEX_HOME`, `GEMINI_CLI_HOME` e pastas isoladas por conta separam os logins. O Concat nunca vê a senha nem o token.
- **Sem chave de API.** O núcleo tira do ambiente as variáveis que fariam o Claude cobrar por uso.
- **O vigia não se acorda sozinho.** Ler o Git usa `--no-optional-locks`, e mudança na própria pasta `.git` não conta (`vigia.rs`).
- **O Concat ao vivo é outro app.** `ferramentas/ao-vivo.mjs` junta a tela da branch com um programa feito em `ao-vivo.yml`, com identidade e dados separados do instalado.
- **A tela não guarda verdade.** Ela mostra o que o núcleo diz. Fechar e abrir volta ao mesmo lugar.
- **Editor carrega só quando abre.**
- **A planilha tem um motor só.** A pessoa e o agente mandam no mesmo arquivo aberto, em `app/src-tauri/src/planilha.rs`. O motor fala inglês; `nomes.rs` e `molde.rs` traduzem fórmula e formato na entrada e na saída.
- **Abrir não é mudar.** Documento e planilha só gravam o pedaço que a pessoa mexeu. Se um Markdown não voltaria igual, aquele trecho fica travado no editor de documento e muda no de código. Editor de foto e de vídeo só cria arquivo na primeira mudança. Um caminho que o agente manda para um motor precisa estar dentro do projeto.
- **A conta que o Concat não sabe fazer mostra o valor que o Excel deixou** e não é regravada com erro.
- **Quem estava trabalhando quando o app fechou diz isso** ao abrir, e a pessoa manda continuar.
- **Todo agente trabalha com permissão.** O que ele quer fazer aparece na tela e espera, menos o que a pessoa já liberou.
- **Um lugar, dois endereços.** `Lugar` é uma pasta daqui ou de uma VPS. Quem chama arquivos, Git ou testes não sabe a diferença. A VPS usa a chave SSH da pessoa, por uma conexão só.
- **Na VPS o agente não depende da tela.** Ele roda solto, escreve em `~/.concat/conversas/<id>` e a tela lê de onde parou. Fechar o Concat não para o trabalho.
- **O agente usa o Concat por ferramentas.** Perguntar, propor agentes, ver tarefas e navegar passam por um servidor MCP do próprio app. Propor não cria: a pessoa decide. Página de fora da máquina pede licença.
- **Documento, slides, imagem e PDF passam pela mesma mesa.** Cada um tem um motor aberto em Rust, em `nucleo/`, e todos atendem o mesmo contrato (`Oficio`, em `app/src-tauri/src/oficina.rs`): estado, passos, gesto, pergunta, desenho e disco. A tela mostra o que o motor desenhou, então o que se vê é o que sai. A pessoa e o agente mexem no mesmo arquivo aberto, e um pedido é um desfazer só. Na tela, `usaOficina` cuida da fila, do desenho e de gravar; cada editor só põe os controles.
- **Gesto é prévia até a mão soltar.** Na imagem, arrastar manda o mesmo comando várias vezes e o núcleo desfaz a tentativa anterior: sobra uma mudança.
- **O original não é tocado.** Mexer numa foto cria um `.psd` ao lado, e num formato antigo do Office, um novo. Vídeo mora no `.video.json`. No Excel, só as células mudadas são regravadas.
- **Banco abre só para ler.** Mudar dados é uma escolha por banco, e cada mudança pergunta.
- **A versão mora num lugar só.** É a do `package.json` da raiz, que o release-please sobe.
- **Versão nova só entra assinada.** O app confere a assinatura e o número da versão antes de instalar. Baixa sozinho, espera a pessoa reiniciar ou fechar, e avisa se um agente estiver trabalhando.
- **O instalador é provado antes de sair.** No Windows do CI ele é aberto, clicado, fotografado e comparado com o desenho; depois o app recebe uma versão, reinicia, fecha e desinstala.
