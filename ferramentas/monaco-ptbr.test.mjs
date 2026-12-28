import assert from 'node:assert/strict';
import test from 'node:test';
import { traduz } from '../app/monaco-ptbr.ts';
test('traduz o que conhece e deixa o resto como veio', () => {
  assert.equal(traduz("localize(12, 'Undo')"), 'localize(12, "Desfazer")');
  assert.equal(traduz("localize2(12, \"&&Copy\")"), 'localize2(12, "Copiar")');
  assert.equal(traduz("localize(141, '{0} hidden lines', n)"), 'localize(141, "{0} linhas iguais", n)');
  // Nome que todo objeto ja tem nao e traducao.
  for (const t of ["localize(818, \"constructor\")", "localize(1, 'toString')", "localize(1, 'Outro texto')"]) assert.equal(traduz(t), t);
});
