import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mesmoNome, parecido } from '../app/src/parecido.ts';
const gente = ['Orquestrador', 'Back-end', 'Testes', 'Documentação'].map((nome) => ({ nome }));
test('acha o agente parecido e deixa passar quem e outro', () => {
  const de = (n) => parecido(n, gente)?.nome;
  assert.equal(de('Documentacao'), 'Documentação');
  assert.equal(de('backend'), 'Back-end');
  assert.equal(de('Teste de tela'), 'Testes');
  assert.equal(de('Agente de testes'), 'Testes');
  assert.equal(de('orquestrador'), 'Orquestrador');
  for (const n of ['Infra', 'Front-end', 'Design', '', 'de']) assert.equal(de(n), undefined, n);
});
test('nome igual e o que o nucleo reaproveita', () => {
  assert.ok(mesmoNome(' back-END', 'Back-end'));
  assert.ok(!mesmoNome('Documentacao', 'Documentação'));
});
