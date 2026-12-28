import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
test('nenhum arquivo difere de outro so pela caixa das letras: no Windows seriam o mesmo', () => {
  const vistos = new Map();
  for (const f of execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean)) {
    // O import nao diz a extensao, entao Tela.tsx e tela.ts tambem se confundem.
    const k = f.toLowerCase().replace(/\.(tsx?|jsx?|mjs)$/, ''), nome = f.replace(/\.(tsx?|jsx?|mjs)$/, '');
    assert.ok(!vistos.has(k) || vistos.get(k) === nome, `${f} e ${vistos.get(k)}`);
    vistos.set(k, nome);
  }
});
