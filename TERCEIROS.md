# Código de outros

## Dentro do repositório

| O quê | Onde | Licença |
|---|---|---|
| React e React DOM 18 | `prototipo/vendor/react*.js` | MIT, Copyright (c) Facebook, Inc. and its affiliates |
| Paper Shaders 0.0.84 | `prototipo/vendor/fundo.js` | Apache 2.0, Copyright 2026 Paper. Texto em `prototipo/vendor/PAPER-SHADERS-LICENSE.txt` |
| Duas peças do GridCraft 0.20.0 (`core` e `numfmt`), sem os testes | `nucleo/gridcraft/`, com mudanças marcadas "Concat:" para o texto sair em português | MIT ou Apache 2.0. Textos na mesma pasta |
| Desenho de gráfico em SVG, do GridCraft 0.20.0 | `nucleo/planilha/src/desenho.rs`, adaptado | MIT ou Apache 2.0 |
| Roteiro do instalador, do tauri-bundler 2.11.1 | `app/src-tauri/instalador/instalador.nsi`, com mudanças marcadas "Concat:" | MIT ou Apache 2.0, Copyright 2019-2024 Tauri Programme within The Commons Conservancy |

As letras (Archivo, Geist, IBM Plex Sans, JetBrains Mono) vêm do Google Fonts, todas com licença OFL.

## No app

Vêm do npm e do crates.io, com versão presa no arquivo de trava.

| Parte | Projeto | Licença |
|---|---|---|
| Janela, instalador e atualização | Tauri e seus plugins | MIT ou Apache 2.0 |
| Telas | SolidJS | MIT |
| Código | Monaco | MIT |
| Terminal | xterm.js, portable-pty | MIT |
| Nota em Markdown | Tiptap | MIT |
| Ler Markdown | marked | MIT |
| Modelo 3D | three.js | MIT |
| Planilha | GridCraft (motor, gráficos e PDF) e craft-libs, sem a tela deles | MIT ou Apache 2.0 |
| Documento (Word, OpenDocument, RTF) | WordCraft (motor, desenho e formatos), revisão `835203a` | MIT ou Apache 2.0, usado sem mudança |
| Apresentação (PowerPoint) | DeckCraft (motor, desenho e formatos), revisão `4daa5f9` | MIT ou Apache 2.0, usado sem mudança |
| Imagem (PSD, foto, SVG) | PhotoCraft (motor, pincel, ajuste, filtro e formatos), revisão `3550f44` | MIT ou Apache 2.0, usado sem mudança |
| PDF | PdfCraft (motor, comentário, formulário e proteção), revisão `244fae6` | MIT ou Apache 2.0, usado sem mudança |
| Nota em Markdown para Word | fflate, para o zip | MIT |
| Vídeo | FilmCraft (motor de corte, efeitos, texto e gravação), revisão `ac0624e` | MIT ou Apache 2.0, usado sem mudança |
| Ouvir os sons do vídeo | Symphonia | MPL 2.0, usado sem mudança |
| Conferir assinatura em PDF | A metade pública do `rsa` (RustCrypto), em `nucleo/rsa` | MIT |
| Banco | rusqlite, rust-postgres | MIT |
| Navegador do agente | tungstenite | MIT ou Apache 2.0 |
| Senha do banco | keyring | MIT ou Apache 2.0 |
| Agentes | Claude Code, Codex, Gemini CLI, Antigravity e OpenCode, instalados pela pessoa | dos seus donos |

O Orca (MIT) serviu de referência do protocolo dos agentes e da troca de contas.

Antes de trazer algo novo, confira a licença no repositório de origem e acrescente a linha aqui. GPL e "Commons Clause" não entram: as duas mudariam o que outras pessoas podem fazer com o Concat.
