# Como ajudar

1. **Bug:** abra uma issue com o modelo de bug. Conserto pequeno pode vir direto em pull request.
2. **Coisa nova:** começa por uma especificação em `specs/`. Mande só os requisitos primeiro; o desenho vem depois do acordo. Isso evita você programar algo que não vai entrar.
3. **Antes do pull request:** `npm run conferir`.

## Conserto de bug

1. Escreva o teste ou a regra que falha por causa do bug.
2. Conserte.
3. Se ele podia ter sido evitado, acrescente a linha em `bugs/README.md`.

## Commits

`tipo(escopo): descrição`, em português. Tipos: `feat`, `fix`, `docs`, `test`, `chore`, `perf`.

## Como entra no main

Só por pull request, com `pronto` e `pedido` verdes. Clique em **Enable auto-merge** e ele entra sozinho quando passar.

- **Afrouxar uma trava reprova:** subir limite ou dívida, tirar tela da conferência, mexer em workflow, verificador ou regra. Se for de propósito, quem mantém o projeto põe a etiqueta `libera-trava`.
- **Atualização pequena de dependência** entra sozinha. Versão grande espera uma pessoa.
- **Versão:** o pull request `chore: lançar x.y.z` se mantém sozinho. Entrar com ele lança.

## Usando IA

Pode. Os agentes leem o `AGENTS.md`. Quem abre o pull request responde pelo código e diz o que não testou.
