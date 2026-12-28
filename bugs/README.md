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
| 012 | 0,125 virava 125 na planilha | "0.125" parecia um número com ponto de milhar | `formula.test`, números escritos dos dois jeitos |
| 013 | Compilava no Linux e não no Windows | `Specs.tsx` e `specs.ts` na mesma pasta | `nomes.test` |
| 014 | Trecho do Git recusado e arquivo inteiro marcado como mudado no Windows | O Git guarda LF e a pasta tem CRLF | `git.rs`, teste com `core.autocrlf` ligado, e `diferenca.test` |

Vieram de projetos anteriores e já nascem barrados por regra: conta refeita a cada leitura (11 s para abrir), imagem com sorteio na geração que nunca ficava guardada, imagem baixada duas vezes, componente desmontado a cada clique e arquivo de nome fixo com um ano de cache.
