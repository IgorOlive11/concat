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

## Usando IA

Pode. Os agentes leem o `AGENTS.md`. Quem abre o pull request responde pelo código e diz o que não testou.
