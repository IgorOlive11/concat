import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fazBmp, lePng } from '../app/src-tauri/instalador/bmp.mjs';

const le = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
test('o roteiro do instalador e o da versao do Tauri que monta o app', () => {
  const usada = JSON.parse(le('app/package-lock.json')).packages['node_modules/@tauri-apps/cli'].version;
  assert.match(
    le('app/src-tauri/instalador/instalador.nsi'),
    new RegExp(`@tauri-apps/cli ${usada.replaceAll('.', '\\.')}\\)`),
    'compare com o installer.nsi novo do tauri-bundler e atualize o cabecalho',
  );
});
test('as medidas da tela sao as mesmas no desenho e no instalador', () => {
  const nsh = le('app/src-tauri/instalador/tela.nsh');
  for (const [, , caixa] of le('app/src-tauri/instalador/gerar.mjs').matchAll(/(gato|botao|pasta): \[([\d, ]+)\]/g))
    assert.ok(nsh.includes(`TelaMede ${caixa.replaceAll(',', '')}\n`), `falta a caixa ${caixa}`);
});
test('o PNG vira BMP com os mesmos pontos', () => {
  const p = lePng(readFileSync(new URL('../app/src-tauri/instalador/arte/100/botao.png', import.meta.url))),
    b = fazBmp(p);
  assert.deepEqual([p.largo, p.alto], [200, 48]);
  // Meio do lado esquerdo do botao: o amarelo da acao principal, em BGR.
  assert.deepEqual([...b.subarray(54 + 24 * 600 + 12, 54 + 24 * 600 + 15)], [0x1e, 0xec, 0xf5]);
});
test('o app so aceita versao assinada para o numero anunciado', () => {
  const u = JSON.parse(le('app/src-tauri/tauri.conf.json')).plugins.updater;
  assert.equal(u.requireSignedVersion, true);
  assert.ok(!u.dangerousInsecureTransportProtocol && !u.allowDowngrades);
  assert.ok(u.endpoints.every((e) => e.startsWith('https://github.com/IgorOlive11/concat/')));
});
