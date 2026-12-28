# Especificações

O método vem do [Kiro](https://kiro.dev/docs/specs): combinar o que se quer, depois como, depois quem faz. Cada trabalho tem uma pasta `NNNN-nome/`.

| Fase | Arquivo | Responde | Passa quando |
|---|---|---|---|
| 1 | `requisitos.md` | O que tem de acontecer | A pessoa aprova |
| 2 | `desenho.md` | Como, o que não muda, o que pode dar errado | A pessoa aprova |
| 3 | `tarefas.md` | Passos pequenos, cada um ligado a critérios | Todo critério tem tarefa |

**Critério** é uma frase que dá para testar:

> - 1.1 QUANDO a conta chega ao limite, O SISTEMA DEVE continuar na próxima conta em até 5 segundos

**Tarefa** cita os critérios: `- [ ] T3 Trocar de conta (1.1, 1.2)`. Ela só é marcada como feita quando existe um teste com o número no nome: `0001/1.1 continua na próxima conta`.

`npm run specs` confere formato, ordem das fases, cobertura e testes. Quem muda `Estado` para `aprovado` é a pessoa, nunca o agente.

**Conserto de bug** usa o mesmo formato, com três partes em `requisitos.md`: o que acontece hoje, o que devia acontecer e o que não pode mudar.

**Pequeno não precisa.** Texto, cor do tema ou conserto de uma linha vai direto.

Para começar, copie `specs/modelo/`.
