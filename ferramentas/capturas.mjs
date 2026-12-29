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
// Roda dentro da pagina, na menor janela que o app aceita: botao cortado, espremido ou por cima de outro.
function aperta() {
  const nome = (e) => (e.getAttribute('aria-label') || e.textContent.trim() || e.className).replace(/\s+/g, ' ').slice(0, 40),
    achados = [],
    vistos = [];
  for (const e of document.querySelectorAll('button, select, input:not([type=file], [type=range]), h1')) {
    const r = e.getBoundingClientRect();
    if (!r.width || !r.height || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
    let rola = false,
      fora = r.right > innerWidth + 1;
    for (let p = e.parentElement; p; p = p.parentElement) {
      const s = getComputedStyle(p),
        q = p.getBoundingClientRect();
      if (/auto|scroll/.test(s.overflowX + s.overflowY)) {
        rola = true;
        break;
      }
      if (r.right > q.right + 2 && (s.overflowX !== 'visible' || p.matches('main, aside, .conversa, .mesa-lado'))) fora = true;
    }
    if (fora && !rola) achados.push(`cortado: ${nome(e)}`);
    if (
      e.localName === 'button' &&
      e.scrollWidth > e.clientWidth + 2 &&
      getComputedStyle(e).overflowX === 'visible' &&
      e.textContent.trim()
    )
      achados.push(`espremido: ${nome(e)}`);
    for (const [o, q] of vistos)
      if (
        o.parentElement === e.parentElement &&
        getComputedStyle(e).position === 'static' &&
        getComputedStyle(o).position === 'static' &&
        Math.min(r.right, q.right) - Math.max(r.left, q.left) > 3 &&
        Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 3
      )
        achados.push(`por cima: ${nome(o)} e ${nome(e)}`);
    vistos.push([e, r]);
  }
  return achados;
}
/** Tres controles com moldura lado a lado, com ou sem icone, e barra que quebra em duas linhas: nenhum app bom faz isso. */
function enfileira() {
  const achados = [],
    nome = (e) => (e.getAttribute('aria-label') || e.textContent.trim() || e.className).replace(/\s+/g, ' ').slice(0, 30),
    vista = (e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && e.checkVisibility({ visibilityProperty: true, opacityProperty: true });
    },
    cheia = (c) => c !== 'transparent' && !/, 0\)$|\/ 0\)$/.test(c),
    moldura = (e) => {
      const s = getComputedStyle(e);
      if (e.matches('.principal')) return true;
      return ['Top', 'Right', 'Bottom', 'Left'].filter((l) => parseFloat(s[`border${l}Width`]) && cheia(s[`border${l}Color`])).length >= 3;
    };
  const pais = new Set([...document.querySelectorAll('button, select')].map((e) => e.parentElement));
  for (const pai of pais) {
    const s = getComputedStyle(pai);
    if (s.display !== 'flex' && s.display !== 'inline-flex') continue;
    if (s.flexDirection.startsWith('column')) continue;
    const todos = [...pai.children].filter(vista),
      botoes = todos.filter((e) => e.matches('button, select') && (e.textContent.trim() || e.querySelector('svg')));
    let seguidos = [];
    for (const e of todos) {
      if (botoes.includes(e) && moldura(e)) seguidos.push(e);
      else {
        if (seguidos.length >= 3) achados.push(`fileira de botoes com moldura: ${seguidos.map(nome).join(', ')}`);
        seguidos = [];
      }
    }
    if (seguidos.length >= 3) achados.push(`fileira de botoes com moldura: ${seguidos.map(nome).join(', ')}`);
    const so = botoes.filter((e) => e.localName === 'button');
    if (so.length >= 5 && so.at(-1).getBoundingClientRect().top >= so[0].getBoundingClientRect().bottom)
      achados.push(`barra em duas linhas: ${nome(so[0])} ate ${nome(so.at(-1))}`);
  }
  return achados;
}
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
    if (modo === TEMAS[0][0]) for (const x of new Set(await p.evaluate(enfileira))) erros.push(`${t.nome}: ${x}`);
    await p.close();
  }
  const p = await nav.newPage({ viewport: { width: 900, height: 600 }, reducedMotion: 'reduce' });
  await p.goto(`${base}#${t.vista}~${encodeURIComponent('Índigo')}`);
  await p.waitForTimeout(t.espera ?? 1500);
  // O menu do navegador nunca aparece: o botao direito e do Concat em qualquer ponto da tela.
  for (const [x, y] of [
    [450, 300],
    [120, 540],
    [780, 300],
    [450, 20],
  ]) {
    const nosso = await p.evaluate(
      ([x, y]) =>
        !(document.elementFromPoint(x, y) ?? document.body).dispatchEvent(
          new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2 }),
        ),
      [x, y],
    );
    if (!nosso) erros.push(`${t.nome}: menu do navegador em ${x}, ${y}`);
    await p.keyboard.press('Escape');
  }
  for (const x of new Set([...(await p.evaluate(aperta)), ...(await p.evaluate(enfileira))])) erros.push(`${t.nome} (900 x 600): ${x}`);
  await p.close();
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
