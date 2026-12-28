# Arquitetura

| Parte | Com o quê |
|---|---|
| Janela | Tauri 2, com o WebView2 que o Windows já tem |
| Telas | SolidJS, TypeScript e Vite |
| Núcleo | Rust |
| Agentes | Claude Code, Codex, Gemini CLI, Antigravity e OpenCode oficiais, instalados na máquina da pessoa |
| Dados | Arquivos na máquina; SQLite quando o quadro entrar |
| Terminal | xterm.js na tela, portable-pty no núcleo |
| Git e GitHub | git e gh da pessoa |
| Editores | Monaco, Tiptap, Univer, miniPaint, OpenCut |
| Fundos | Paper Shaders |

## Como as partes se falam

```
telas (SolidJS) ── comandos e eventos do Tauri ── núcleo (Rust)
                                                   ├─ motor ── claude (stream-json) · codex (app-server) · acp (gemini, antigravity, opencode)
                                                   ├─ spec      requisitos, desenho, tarefas em ondas
                                                   └─ tarefas   quadro, prazo escrito como se fala
```

## Decisões

- **Sem o Orca por baixo.** Ele carrega o Electron, e por dentro fala direto com os programas oficiais. O núcleo faz o mesmo em Rust. O Orca (MIT) serve de referência do protocolo.
- **Cada conta é uma pasta.** `CLAUDE_CONFIG_DIR`, `CODEX_HOME`, `GEMINI_CLI_HOME` e pastas isoladas por conta separam os logins. O Concat nunca vê a senha nem o token.
- **Sem chave de API.** O núcleo tira do ambiente as variáveis que fariam o Claude cobrar por uso.
- **A tela não guarda verdade.** Ela mostra o que o núcleo diz. Fechar e abrir volta ao mesmo lugar.
- **Editor carrega só quando abre.**
- **Todo agente trabalha com permissão.** O que ele quer fazer aparece na tela e espera, menos o que a pessoa já liberou.
