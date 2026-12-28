import test from 'node:test'; import assert from 'node:assert/strict'; import { confere } from './specs.mjs';
const R = 'Estado: aprovado\n- 1.1 QUANDO a conta acaba, O SISTEMA DEVE usar a proxima', D = 'Estado: aprovado', T = (x) => `Estado: aprovado\n- [${x}] T1 Trocar de conta (1.1)`;
test('especificacao certa passa', () => assert.deepEqual(confere({ requisitos: R, desenho: D, tarefas: T(' ') }, '', '0009'), []));
test('criterio fora do formato', () => assert.match(confere({ requisitos: 'Estado: rascunho\n- 1.1 Trocar de conta' }, '', '0009').join(), /1\.1: escreva/));
test('criterio sem tarefa', () => assert.match(confere({ requisitos: R + '\n- 1.2 QUANDO volta, O SISTEMA DEVE avisar', desenho: D, tarefas: T(' ') }, '', '0009').join(), /1\.2: nenhuma tarefa/));
test('tarefa feita pede teste com o numero', () => { assert.match(confere({ requisitos: R, desenho: D, tarefas: T('x') }, '', '0009').join(), /nenhum teste/); assert.deepEqual(confere({ requisitos: R, desenho: D, tarefas: T('x') }, "test('0009/1.1 troca de conta')", '0009'), []); });
test('fase fora de ordem', () => assert.match(confere({ requisitos: R.replace('aprovado', 'rascunho'), desenho: D }, '', '0009').join(), /antes dos requisitos/));
