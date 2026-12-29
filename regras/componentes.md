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

Ações lado a lado: no máximo duas com contorno, e uma principal. A conferência `telas` reprova três botões de contorno em seguida e grupo com mais de cinco opções só em texto. No app, `capturas.mjs` reprova a fileira com ou sem ícone e a barra que quebra em duas linhas.

## Barra de ferramentas

1. **Ícone solto, sem moldura nem fundo.** O fundo aparece no que está ligado ou embaixo do mouse. Todo ícone tem nome.
2. **Nunca passa de uma linha.** O que não cabe vai para o menu `⋯`.
3. **Uma ação principal por tela,** e só quando a tela existe para ela. Exportar, desfazer e trocar de vista são ícones na linha do arquivo.
4. **Arquivo aberto:** em cima, uma linha com o caminho e poucos ícones. Embaixo, a `Pilula` com o que mais se usa e o agente. Painel lateral começa fechado.
5. **Arquivo abre no editor dele.** Outro jeito de abrir fica em "Reabrir com", no menu e na aba.
6. **Busca aparece com Ctrl+F,** e some depois. Campo sempre à vista só em tela que é uma lista.
7. **Lista é linha, não caixa.** Ações da linha aparecem no mouse e no foco. Use as peças `.ferr`.
8. **A aba já diz o nome.** Tela dentro de aba não repete o título em letra grande.

## Sem contorno

Nada tem linha fina em volta. Uma coisa se separa da outra pelo tom do fundo e pelo espaço:

| Tom | Para |
|---|---|
| `--s1` | Cartão e caixa de mensagem |
| `--s2` | Campo, botão, bloco de código, etiqueta |
| `--fl` com `--sombra` | O que flutua: menu, caixa de diálogo, pílula, aviso |
| `rgba(var(--ar), var(--as))` | O que está escolhido ou embaixo do mouse |

Linha só entre linhas de uma lista (`--fio`) e em grade de dados (`--grade`). Área vizinha não tem risco no meio, e item escolhido não tem barrinha do lado. A conferência `codigo` reprova `border: 1px solid var(--l…)`.

## Antes de desenhar uma tela nova

Escolha o app que faz melhor aquilo (Photoshop, Excel, CapCut, VS Code, Docs) e olhe como ele resolve. Mostre a imagem para a pessoa antes de repetir o desenho em outras telas.
