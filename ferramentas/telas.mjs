#!/usr/bin/env node
// Abre cada tela em cada tema e tamanho e reprova o que o olho deixaria passar.
// Uso: node ferramentas/telas.mjs [--tela ts,sql] [--tema Papel] [--rapido]
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { chromium } from 'playwright';

const conf = JSON.parse(await readFile('ferramentas/telas.json', 'utf8'));
const arg = (n) => { const i = process.argv.indexOf('--' + n); return i < 0 ? null : (process.argv[i + 1] ?? '').split(','); };
const rapido = process.argv.includes('--rapido');
const telas = Object.keys(conf.telas).filter((t) => !arg('tela') || arg('tela').includes(t));
const temas = conf.temas.filter((t) => !arg('tema') || arg('tema').includes(t.nome)).filter((_, i) => !rapido || i % 4 === 0);
const tamanhos = rapido ? conf.tamanhos.slice(0, 1) : conf.tamanhos;

const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const raiz = resolve(conf.raiz);
const servidor = createServer(async (q, r) => {
  const arquivo = join(raiz, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!arquivo.startsWith(raiz)) return r.writeHead(403).end();
  if (q.url === '/favicon.ico') return r.writeHead(204).end();
  try { const b = await readFile(arquivo); r.writeHead(200, { 'content-type': TIPOS[extname(arquivo)] ?? 'application/octet-stream' }).end(b); } catch { r.writeHead(404).end(); }
});
await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${servidor.address().port}/${conf.pagina}`;

// ---- roda dentro da pagina
function examina({ escuro, textos }) {
  const achados = []; const diz = (regra, el, detalhe) => achados.push({ regra, onde: caminho(el), detalhe });
  const caminho = (el) => { const n = el.getAttribute?.('aria-label') || el.textContent?.trim().replace(/\s+/g, ' ').slice(0, 40) || el.className || ''; return `${el.localName} "${n}"`; };
  const cor = (s) => { const m = s.match(/[\d.]+/g); return m ? [+m[0], +m[1], +m[2], m[3] === undefined ? 1 : +m[3]] : [0, 0, 0, 0]; };
  const sobre = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  const razao = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const visivel = (el) => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && +s.opacity > .02; };
  const fundo = (el) => { const pilha = []; for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.backgroundImage !== 'none') return null; const c = cor(s.backgroundColor); if (c[3]) pilha.push(c); if (c[3] === 1) break; } let f = escuro ? [0, 0, 0, 1] : [255, 255, 255, 1]; for (const c of pilha.reverse()) f = sobre(c, f); return f; };
  const rola = (el, eixo) => { for (let e = el.parentElement; e; e = e.parentElement) if (/auto|scroll/.test(getComputedStyle(e)['overflow' + eixo])) return true; return false; };
  if (document.documentElement.scrollWidth > innerWidth + 1) achados.push({ regra: 'pagina-larga', onde: 'html', detalhe: `${document.documentElement.scrollWidth} px em ${innerWidth}` });
  const lido = document.body.innerText + [...document.querySelectorAll('input,textarea')].map((e) => '\n' + e.value).join('');
  for (const t of textos) if (!lido.includes(t)) achados.push({ regra: 'conteudo-sumiu', onde: 'tela', detalhe: `falta "${t}"` });
  // fileira: botoes de texto iguais, so com contorno, um ao lado do outro
  const contorno = new Map(); for (const el of document.querySelectorAll('button,a,label')) {
    if (!visivel(el) || el.querySelector('img,svg,canvas')) continue; const s = getComputedStyle(el), r = el.getBoundingClientRect(); if (r.height > 72 || !['Top', 'Right', 'Bottom', 'Left'].every((l) => parseFloat(s[`border${l}Width`]) && s[`border${l}Style`] !== 'none')) continue;
    contorno.set(el.parentElement, [...(contorno.get(el.parentElement) ?? []), el]);
  }
  for (const [pai, l] of contorno) if (l.length > 2) diz('fileira', l[0], `${l.length} botoes de contorno iguais em seguida`);
  for (const g of document.querySelectorAll('[role=group]')) { const l = [...g.querySelectorAll('button')].filter(visivel); const linha = l.filter((b) => Math.abs(b.getBoundingClientRect().top - l[0]?.getBoundingClientRect().top) < 4).length; if (l.length > 5 && linha > 2 && l.every((b) => b.textContent.trim() && !b.querySelector('img,svg,canvas'))) diz('fileira', l[0], `${l.length} opcoes so em texto`); }
  for (const el of document.querySelectorAll('body *')) {
    if (!visivel(el)) continue; const s = getComputedStyle(el), r = el.getBoundingClientRect(), fixo = el.closest('[data-documento],.p,.am');
    const texto = [...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) || (/^(input|textarea)$/.test(el.localName) && el.value && !/^(range|color|checkbox|file)$/.test(el.type));
    if (texto && !el.closest(':disabled,[aria-hidden=true]')) {
      let opaco = 1; for (let e = el; e; e = e.parentElement) opaco *= +getComputedStyle(e).opacity;
      const f = fundo(el); if (f && opaco > .5) { const c = cor(s.color); c[3] *= opaco; const x = razao(sobre(c, f), f), px = parseFloat(s.fontSize), min = px >= 24 || (px >= 18.66 && +s.fontWeight >= 700) ? 3 : 4.5; if (x < min - .02) diz('contraste', el, `${x.toFixed(2)}, minimo ${min}`); }
      if (!fixo && parseFloat(s.fontSize) < 12) diz('letra-pequena', el, s.fontSize);
      if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth && s.overflowX === 'hidden' && s.textOverflow !== 'ellipsis') diz('texto-cortado', el, `${el.scrollWidth} em ${el.clientWidth} px`);
      if (el.localName === 'input' && el.scrollWidth > el.clientWidth + 1 && s.textOverflow !== 'ellipsis') diz('texto-cortado', el, `valor "${el.value}"`);
      if ((r.right > innerWidth + 1 || r.left < -1) && !rola(el, 'X')) diz('fora-da-tela', el, `${Math.round(r.left)} a ${Math.round(r.right)}`);
    }
    // ilha: area grande com a claridade do tema contrario
    const b = cor(s.backgroundColor); if (!fixo && !el.closest('[data-amostra-tema]') && b[3] > .85 && r.width * r.height > 6000) { const l = lum(b); if (escuro ? l > .55 : l < .08) diz('ilha-de-tema', el, s.backgroundColor); }
    if (/^(button|a|select|input)$/.test(el.localName) && el.type !== 'range') {
      if (Math.min(r.width, r.height) < 24 && !el.closest('label')) diz('alvo-pequeno', el, `${Math.round(r.width)}x${Math.round(r.height)}`);
      if (!(el.getAttribute('aria-label') || el.textContent.trim() || el.closest('label') || el.placeholder || el.querySelector('img[alt]:not([alt=""])'))) diz('sem-nome', el, 'controle sem nome acessivel');
    }
    if (el.localName === 'img' && el.complete && !el.naturalWidth) diz('imagem-quebrada', el, el.src.slice(0, 80));
    if (/^(tbody|ul|ol)$/.test(el.localName) && !el.innerText.trim() && !el.querySelector('img,input')) diz('lista-vazia', el, 'nenhum item');
  }
  return achados;
}

const nav = await chromium.launch({ executablePath: process.env.CHROME || undefined }); const tudo = []; let vistas = 0;
for (const tam of tamanhos) {
  const pag = await nav.newPage({ viewport: { width: tam[0], height: tam[1] }, reducedMotion: 'reduce' }); let erros = [];
  pag.on('pageerror', (e) => erros.push(e.message.split('\n')[0])); pag.on('console', (m) => m.type() === 'error' && !/ERR_|fonts\./.test(m.text()) && erros.push(m.text().slice(0, 160)));
  for (const tela of telas) for (const tema of temas) {
    erros = []; await pag.goto('about:blank'); await pag.goto(`${base}#${tela}~${encodeURIComponent(tema.nome)}`); await pag.waitForTimeout(conf.espera ?? 250); await pag.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch {} })); vistas++;
    const a = await pag.evaluate(examina, { escuro: tema.escuro, textos: conf.telas[tela] }); for (const e of erros) a.push({ regra: 'erro-no-console', onde: 'pagina', detalhe: e });
    for (const x of a) tudo.push({ tela, tema: tema.nome, tamanho: tam.join('x'), ...x });
  }
  // paginas inteiras, fora do app: o tema troca pelo proprio seletor
  if (!arg('tela')) for (const [pagina, textos] of Object.entries(conf.paginas ?? {})) for (const tema of temas) {
    erros = []; await pag.goto(base.replace(conf.pagina, pagina)); await pag.locator('#pal button', { hasText: tema.nome }).click(); await pag.waitForTimeout(500); vistas++;
    const a = await pag.evaluate(examina, { escuro: tema.escuro, textos }); for (const e of erros) a.push({ regra: 'erro-no-console', onde: 'pagina', detalhe: e });
    for (const x of a) tudo.push({ tela: pagina, tema: tema.nome, tamanho: tam.join('x'), ...x });
  }
  await pag.close();
}
await nav.close(); servidor.close();
const grupos = new Map(); for (const a of tudo) { const k = [a.regra, a.onde, a.detalhe].join(' | '); const g = grupos.get(k) ?? { ...a, vezes: 0, em: new Set() }; g.vezes++; g.em.add(`${a.tela}/${a.tema}`); grupos.set(k, g); }
const lista = [...grupos.values()].sort((x, y) => y.vezes - x.vezes), porRegra = {}; for (const g of lista) porRegra[g.regra] = (porRegra[g.regra] ?? 0) + 1;
await mkdir('relatorios', { recursive: true }); await writeFile('relatorios/telas.json', JSON.stringify(lista.map((g) => ({ ...g, em: [...g.em] })), null, 1));
console.log(`${vistas} combinacoes de tela, tema e tamanho. ${lista.length} problemas diferentes.`); console.log(porRegra);
for (const g of lista.slice(0, 40)) console.log(`${g.regra.padEnd(16)} ${String(g.vezes).padStart(3)}x  ${g.onde}  ${g.detalhe}  [${[...g.em].slice(0, 2).join(', ')}]`);
process.exit(lista.length ? 1 : 0);
