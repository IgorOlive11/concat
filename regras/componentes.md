# Componentes

1. **Uma peça, um lugar.** Botão, campo, cartão e gato são definidos uma vez. Se a tela pede uma variação, ela vira opção da peça.
2. **Toda peça mostra todos os estados:** normal, foco, desligada, carregando, vazia e com erro. Sem isso, não entra.
3. **O gato vem de `gato()`**, com resultado guardado. Ninguém redesenha o SVG à mão nem monta outro.
4. **Dado que falta não some calado.** Lista vazia tem o seu desenho; campo indefinido é erro no teste.
5. **Teste olha o conteúdo.** Cada tela declara textos que precisam aparecer. Tabela vazia não dá erro no console.
6. **No protótipo, tabela com laço usa `x-table`, `x-tr`, `x-td`.** O navegador arranca o laço de dentro das tabelas comuns.
