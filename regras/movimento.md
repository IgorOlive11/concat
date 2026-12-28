# Movimento

1. **Animar é mover o que já existe.** Nunca recriar o elemento, trocar o `src` ou redesenhar a tela a cada quadro.
2. **Mouse só guarda a posição.** Um laço único lê a posição e mexe em `transform`. Nada de estado da tela dentro de `pointermove` ou `scroll`.
3. **Só `transform` e `opacity`.** Largura, altura, sombra e desfoque refazem a página.
4. **Um laço para todos os gatos**, e ele para quando nenhum se mexe.
5. **Para quando ninguém vê:** aba escondida, fora da tela, atrás de um editor ou com "reduzir movimento" ligado.
6. **Diga o que anima.** `transition: all` é proibido.
7. **Curto:** 120 a 240 ms para interface. Nada pula nem pisca.

Conferido por `desempenho`: com a tela parada, zero quadros e zero trocas no HTML; com o mouse andando, zero trocas.
