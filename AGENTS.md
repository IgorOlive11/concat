# Instruções para agentes

O Concat é um app de mesa para trabalhar com agentes de IA. Repositório **aberto**: tudo que entra aqui é público.

## Antes de mexer

1. Leia `contexto/produto.md`.
2. Coisa nova pede especificação aprovada em `specs/`. Sem ela, escreva os requisitos e pare para a pessoa aprovar. Não aprove por ela.
3. Vai mexer na tela? Leia `regras/tema.md` e `regras/componentes.md`. Vai animar? `regras/movimento.md`.
4. Vai consertar um bug? Veja `bugs/README.md`; ele pode já ter acontecido.

## Ao terminar

Rode `npm run conferir` e conte o resultado real. Mexeu em tela: rode também `npm run telas` completo e **olhe a imagem** num tema claro e num escuro. "Sem erro no console" não prova que a tela está certa.

## Sempre

- Cor, camada e espaço vêm do tema. Nunca literal.
- Uma peça de interface existe uma vez só. Procure antes de criar.
- Nada roda parado: sem laço, sem temporizador, sem quadro de animação quando ninguém está vendo.
- Número de `ferramentas/divida.json` só cai. Subir um limite ou a dívida é decisão da pessoa.
- Domínio em português, sem acento no código. Texto curto na interface, sem explicar o que a tela já mostra.

## Nunca

- Segredo, dado de pessoa real, nome de cliente ou caminho do seu computador, nem em teste ou exemplo.
- `push`, pull request, merge ou publicação sem a pessoa mandar.
- Pôr a etiqueta `libera-trava` ou mudar as proteções do repositório. Isso é da pessoa.
- Copiar código sem conferir a licença e registrar em `TERCEIROS.md`.
- Dizer que testou o que não testou.
