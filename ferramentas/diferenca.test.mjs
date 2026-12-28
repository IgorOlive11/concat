import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aplica, remendo, trechos } from '../app/src/codigo/diferenca.ts';
const refaz = (x, t) => {
  const l = x.split('\n');
  if (l.at(-1) === '') l.pop();
  let d = 0;
  for (const k of t) {
    assert.deepEqual(l.slice(k.a + d, k.a + d + k.sai.length), k.sai);
    l.splice(k.a + d, k.sai.length, ...k.entra);
    d += k.entra.length - k.sai.length;
  }
  return l.join('\n');
};
test('quebra de linha do Windows nao vira mudanca', () => {
  assert.deepEqual(trechos('a\nb\nc\n', 'a\r\nb\r\nc\r\n'), []);
  const [t, ...resto] = trechos('a\nb\nc\n', 'a\r\nB\r\nc\r\n');
  assert.equal(resto.length, 0);
  assert.equal(remendo('x.txt', t, 'a\nb\nc\n', 'a\r\nB\r\nc\r\n'), '--- a/x.txt\n+++ b/x.txt\n@@ -2 +2 @@\n-b\n+B\n');
  assert.equal(aplica('a\r\nb\r\n', '@@ -2 +2 @@\n-b\n+B\n'), 'a\nB\n');
  // Quando os dois lados usam CRLF, ele continua no remendo.
  assert.match(remendo('x.txt', trechos('a\r\nb\r\n', 'a\r\nB\r\n')[0], 'a\r\nb\r\n', 'a\r\nB\r\n'), /\+B\r/);
});
test('a diferenca refaz o texto novo, em 600 textos sorteados', () => {
  let s = 7;
  const r = (n) => (s = (s * 48271) % 2147483647) % n;
  for (let i = 0; i < 600; i++) {
    const a = Array.from({ length: r(14) }, () => 'abcd'[r(4)]),
      b = a.filter(() => r(4));
    for (let k = r(4); k--;) b.splice(r(b.length + 1), 0, 'abcde'[r(5)]);
    const x = a.join('\n') + '\n',
      y = b.join('\n') + '\n',
      t = trechos(x, y);
    assert.equal(refaz(x, t), refaz(y, []), JSON.stringify([a, b, t]));
  }
});
test('trechos separados ficam separados', () => assert.equal(trechos('1\n2\n3\n4\n5\n', '1\nX\n3\n4\nY\n').length, 2));
test('remendo de quem entra no fim sem quebra de linha', () => {
  const [t] = trechos('a\n', 'a\nb');
  assert.equal(remendo('x', t, 'a\n', 'a\nb'), '--- a/x\n+++ b/x\n@@ -1,0 +2 @@\n+b\n\\ No newline at end of file\n');
});
test('aplica remendo so quando encaixa', () => {
  const r = '@@ -1,3 +1,3 @@\n a\n-b\n+B\n c\n';
  assert.equal(aplica('a\nb\nc\n', r), 'a\nB\nc\n');
  assert.equal(aplica('a\nz\nc\n', r), null);
});
