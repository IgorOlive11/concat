# Arquitetura

Estado: proposta. Só o protótipo existe.

```
janela (Tauri 2) ── SolidJS: telas, tema, gatos
      │ comandos com tipo
núcleo (Rust) ───── tarefas e lembretes (SQLite), git (gitoxide), cofre do sistema
      │ RPC local
motor de agentes ── `orca serve`, versão fixa, sem janela
```

- **Orca como motor, não como fork.** Usamos sessões de agente, terminais e contas dele por RPC. As telas dele ficam de fora. Risco: o RPC é interno e pode mudar, por isso a versão é fixa e só um módulo do Rust fala com ele.
- **Custo conhecido:** `orca serve` ainda carrega o Electron. É a parte mais pesada, e a especificação 0001 mede isso antes de qualquer outra tela.
- **A tela não guarda verdade.** Ela mostra o que o núcleo diz. Fechar e abrir volta ao mesmo lugar.
- **Editor é módulo carregado ao abrir.** Monaco, Tiptap, Univer e os outros nunca entram na abertura do app.
- **Segredo fica no cofre do sistema.** A tela nunca recebe chave.
