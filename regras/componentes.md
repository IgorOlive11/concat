# Componentes

1. **Uma peça, um lugar.** Botão, campo, cartão e gato são definidos uma vez. Se a tela pede uma variação, ela vira opção da peça.
2. **Toda peça mostra todos os estados:** normal, foco, desligada, carregando, vazia e com erro. Sem isso, não entra.
3. **O gato vem de `gato()`**, com resultado guardado. Ninguém redesenha o SVG à mão nem monta outro.
4. **Dado que falta não some calado.** Lista vazia tem o seu desenho; campo indefinido é erro no teste.
5. **Teste olha o conteúdo.** Cada tela declara textos que precisam aparecer. Tabela vazia não dá erro no console.
6. **No protótipo, tabela com laço usa `x-table`, `x-tr`, `x-td`.** O navegador arranca o laço de dentro das tabelas comuns.

## Escolher entre opções

Nunca uma fileira de botões iguais só com contorno. A forma depende do que se escolhe:

| O que é | Forma | Exemplo |
|---|---|---|
| Algo que se vê (tema, fundo, gato, imagem) | Quadro com o resultado, vivo se ele se mexe | Fundos em Personalizar |
| 2 a 4 opções curtas, uma vale | Um controle só, dividido por dentro | Modo claro ou escuro |
| Lugares para ir | Abas sem borda, a atual sublinhada | Áreas do passeio |
| Etapas em ordem | Linha de andamento, com a cor do estado | Fases da especificação |
| Mais de 5 opções só em texto | Lista ou menu | Contas |

Ações lado a lado: no máximo duas com contorno, e uma principal. A conferência `telas` reprova três botões de contorno em seguida e grupo com mais de cinco opções só em texto.
