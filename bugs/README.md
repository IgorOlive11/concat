# Bugs que já aconteceram

Um bug entra aqui quando podia ter sido evitado. A última coluna é a que importa: sem ela, a linha não ajuda ninguém.

| Nº | O que se via | Causa | O que impede de voltar |
|---|---|---|---|
| 001 | Cartão escuro com texto escuro no tema claro | Cor de fundo fixa num cartão | `codigo` cor-solta, `telas` contraste |
| 002 | Olhar dos gatos travado, ícones redesenhados a cada movimento | O mouse refazia a tela inteira | `codigo` redesenho-no-mouse, `desempenho` trocas no mouse |
| 003 | Tabelas vazias, sem erro nenhum | O navegador tirou o laço de dentro da tabela | `codigo` laco-em-tabela, `telas` textos obrigatórios |
| 004 | Letreiro preto no tema escuro | `currentColor` dentro de `<img>` | `codigo` svg-sem-cor |
| 005 | Texto do botão fraco com certos laranjas | Limite de contraste arredondado para baixo | `tema.test`, 400 temas sorteados |
| 006 | Fundo vazio em três das doze opções | Montado antes de a textura carregar | Espera a imagem em `tema/fundo.js`. Falta teste |
| 007 | Título ilegível sobre o fundo | Véu desenhado embaixo do fundo | Olho. Falta teste: o contraste não enxerga o que o canvas pinta |
| 008 | Tela demorava a abrir | Fundo montado junto com ela | `desempenho` abrir |
| 009 | "Testado", mas não estava | O teste só via erro no console | Textos obrigatórios em `telas.json` |
| 010 | Doze botões iguais para escolher algo que se vê | Toda escolha virava botão de contorno | `telas` fileira |
| 011 | Todo código parava de abrir, com "NLS MISSING" | A palavra `constructor` achou o construtor do objeto que servia de dicionário | `monaco-ptbr.test`: dicionário de texto de fora se consulta com `Object.hasOwn` |
| 012 | 0,125 virava 125 na planilha | "0.125" parecia um número com ponto de milhar | `nucleo/planilha`, teste com números escritos dos dois jeitos |
| 013 | Compilava no Linux e não no Windows | `Specs.tsx` e `specs.ts` na mesma pasta | `nomes.test` |
| 014 | Trecho do Git recusado e arquivo inteiro marcado como mudado no Windows | O Git guarda LF e a pasta tem CRLF | `git.rs`, teste com `core.autocrlf` ligado, e `diferenca.test` |
| 015 | Abrir um `.md` reescrevia o arquivo | O editor gravava a própria versão do Markdown ao carregar | `fiel.ts` só troca o trecho mexido e trava o que não voltaria igual |
| 016 | O vídeo ficava preto enquanto tocava | Cada quadro cancelava a pintura pedida pelo anterior | O tocador novo (`video/filme.ts`) não cancela a pintura pedida. Falta teste |
| 017 | Escolher um arquivo no Ctrl+P fechava a caixa e não abria nada | A ação lia uma propriedade da caixa depois de fechá-la | Olho. Falta teste no app de verdade |
| 018 | Planilha do Excel mostrava `#NOME` e gravava isso por cima do número | Função que o Concat não conhece | Motor do GridCraft, com 48 contas em português no teste de `nucleo/planilha` |
| 019 | A conta ativa mudava e a conversa aberta seguia na antiga | A sessão aberta guardava a conta | Conversa parada reabre na conta ativa |
| 020 | Ctrl+B na planilha e no documento fechava a barra lateral em vez de pôr negrito | O atalho geral escuta antes do editor | `comandos.ts` deixa Ctrl+B para quem formata texto. Falta teste |
| 021 | `=TEXTO(A1;"dd/mm/aaaa")` mostrava `28/12/aaaa` | O Excel daqui grava o formato em português e o motor só lia em inglês | `nucleo/planilha`, teste do molde que vai e volta no xlsx |
| 022 | A foto virava PSD no meio do trabalho e o texto sendo escrito se perdia | A aba mudava de nome e o editor era montado de novo | A tela segue presa ao nome com que abriu (`Aba.nasceu`). Falta teste no app de verdade |
| 023 | Clicar no slide e digitar não escrevia nada | O clique tirava o teclado do campo escondido que recebe as letras | `guardaFoco` em `Teclado.tsx`, usado pelos quatro editores |
| 024 | Comparar agentes dava erro e apagava as conversas recém-criadas | A janela fechava antes de o pedido sair e levava os dados junto | O que vem da janela se guarda antes de fechá-la. Falta teste |
| 025 | Clicar fora apagava o texto novo escrito no PDF | O campo era trocado sem avisar que terminou | Clicar fora só termina o que está sendo escrito |
| 026 | Em janela pequena, botão cortado, espremido ou por cima de outro | As três colunas dividiam uma largura que não dava para as três | Com arquivo aberto e pouca largura, a lateral vira gaveta. `capturas.mjs` confere cada tela em 900 x 600 |
| 027 | A árvore e o editor piscavam sem parar no Windows | Perguntar a situação ao Git cria uma trava em `.git`, o Windows avisa da pasta, e o aviso fazia perguntar de novo | `--no-optional-locks` e `conta` em `vigia.rs`, com teste do ciclo inteiro que roda no Windows |
| 028 | A árvore apagava e refazia todas as linhas a cada arquivo gravado | A lista nova vinha com objetos novos, e a tela troca a linha quando o objeto troca | `Arvore.tsx` aproveita a linha de quem continua igual |
| 029 | Um quadro vazio a cada troca de aba de código | O editor só pinta no quadro seguinte à troca do arquivo | `render(true)` logo depois da troca |
| 030 | Botão direito abria o menu do navegador (Voltar, Atualizar, Salvar como) | Só algumas peças tinham menu próprio | `direito.tsx` vale para o app inteiro, e `capturas.mjs` clica em toda tela |
| 031 | Soltar o botão direito num cartão também abria a tarefa | O motor do Linux avisa a soltura como clique comum | `direito.tsx` engole esse clique |
| 032 | O gato do agente proposto mudava ao trocar de aba | O gato era escolhido de novo a cada vez que o cartão aparecia, e o empate depende de quem já está em uso | O gato fica guardado pelo id da proposta (`propostos` em `loja.ts`). Falta teste |
| 033 | Escrever numa célula lá embaixo jogava a planilha para o topo | O nome da folha vinha do estado, novo a cada mudança, e parecia troca de folha | `folha` em `Grade.tsx` só avisa quando o nome muda. Falta teste |
| 034 | Com linha e coluna congeladas, o canto saía do lugar ao rolar | A classe `canto` da grade pegava também o estilo do canto dos outros editores | A grade usa `canto-pl`. Falta teste |

Vieram de projetos anteriores e já nascem barrados por regra: conta refeita a cada leitura (11 s para abrir), imagem com sorteio na geração que nunca ficava guardada, imagem baixada duas vezes, componente desmontado a cada clique e arquivo de nome fixo com um ano de cache.
