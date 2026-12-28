#!/usr/bin/env node
// Fotografa as telas do app, em tema escuro e claro, para o pull request. Usa a previa do navegador, com dados de exemplo.
// Uso: npm run build --prefix app && node ferramentas/capturas.mjs [pasta]
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { chromium } from 'playwright';

const raiz = resolve('app/dist'),
  saida = resolve(process.argv[2] ?? 'relatorios/capturas');
const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
};
const servidor = createServer(async (q, r) => {
  const c = decodeURIComponent(new URL(q.url, 'http://x').pathname),
    f = join(raiz, c === '/' ? 'index.html' : c);
  if (!f.startsWith(raiz + sep)) return r.writeHead(403).end();
  try {
    const b = await readFile(f);
    r.writeHead(200, { 'content-type': TIPOS[extname(f)] ?? 'application/octet-stream' }).end(b);
  } catch {
    r.writeHead(404).end();
  }
});
await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${servidor.address().port}/`;
const telas = JSON.parse(await readFile('ferramentas/capturas.json', 'utf8')),
  TEMAS = [
    ['escuro', 'Índigo'],
    ['claro', 'Papel'],
  ];
const nome = (t) =>
  t
    .normalize('NFD')
    .replace(/[^\w ]/g, '')
    .trim()
    .toLowerCase()
    .replaceAll(' ', '-');
const nav = await chromium.launch({ executablePath: process.env.CHROME || undefined }),
  linhas = [],
  erros = [];
await mkdir(saida, { recursive: true });
for (const t of telas) {
  for (const [modo, tema] of TEMAS) {
    const p = await nav.newPage({ viewport: { width: 1360, height: 860 } });
    p.on('pageerror', (e) => erros.push(`${t.nome} (${modo}): ${e.message}`));
    await p.goto(`${base}#${t.vista}~${encodeURIComponent(tema)}`);
    await p.waitForTimeout(t.espera ?? 1500);
    for (const c of t.clica ?? []) {
      await p.getByRole('button', { name: c, exact: true }).first().click();
      await p.waitForTimeout(900);
    }
    await p.screenshot({ path: join(saida, `${nome(t.nome)}-${modo}.png`) });
    await p.close();
  }
  linhas.push({ nome: t.nome, arquivo: nome(t.nome) });
}
await writeFile(join(saida, 'lista.json'), JSON.stringify(linhas));
await nav.close();
servidor.close();
console.log(`${linhas.length} telas em ${saida}`);
if (erros.length) {
  console.error(erros.join('\n'));
  process.exit(1);
}
