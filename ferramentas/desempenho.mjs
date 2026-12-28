#!/usr/bin/env node
// Mede o que vira bola de neve. CPU 4x mais lenta, para o computador rapido de quem programa nao esconder o problema.
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { chromium } from 'playwright';
const conf = JSON.parse(await readFile('ferramentas/telas.json', 'utf8')), L = conf.limites, raiz = resolve(conf.raiz);
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp' };
const servidor = createServer(async (q, r) => { const f = join(raiz, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(raiz)) return r.writeHead(403).end(); try { const b = await readFile(f); r.writeHead(200, { 'content-type': TIPOS[extname(f)] ?? 'application/octet-stream' }).end(b); } catch { r.writeHead(204).end(); } });
await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${servidor.address().port}/${conf.pagina}`, nav = await chromium.launch({ executablePath: process.env.CHROME || undefined }), linhas = [];
for (const tela of process.argv[2] ? process.argv[2].split(',') : [...conf.telasDesempenho, ...(conf.telasComFundo ?? [])]) {
  const comFundo = conf.telasComFundo?.includes(tela); // o fundo se mexe: aqui conta so abrir, trocas e digitar
  const pag = await nav.newPage({ viewport: { width: 1440, height: 900 } }), cdp = await pag.context().newCDPSession(pag);
  await pag.addInitScript(() => {
    window.m = { quadros: 0, longas: [], trocas: 0 }; const raf = window.requestAnimationFrame; window.requestAnimationFrame = (f) => raf((t) => { m.quadros++; f(t); });
    new PerformanceObserver((l) => l.getEntries().forEach((e) => m.longas.push(Math.round(e.duration)))).observe({ entryTypes: ['longtask'] });
    addEventListener('DOMContentLoaded', () => new MutationObserver((l) => l.forEach((x) => { if (x.type === 'childList' || x.attributeName === 'src') m.trocas++; })).observe(document.body, { childList: true, subtree: true, attributes: true }));
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 }); await cdp.send('Performance.enable');
  // codigo + estilo + layout. O tempo de pintura fica de fora: sem placa de video (CI) ele mede a maquina, nao o app
  const trabalho = async () => { const x = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((v) => [v.name, v.value])); return (x.ScriptDuration + x.LayoutDuration + x.RecalcStyleDuration) * 1000; };
  const zera = () => pag.evaluate(() => { m.quadros = 0; m.trocas = 0; m.longas = []; }), le = () => pag.evaluate(() => ({ ...m, longas: Math.max(0, ...m.longas) }));
  await pag.goto(`${base}#${tela}`); await pag.waitForTimeout(1200); const abrir = (await le()).longas;
  await zera(); await pag.waitForTimeout(2000); const parado = await le();
  await zera(); for (let i = 0; i < 40; i++) await pag.mouse.move(200 + i * 25, 150 + i * 12); await pag.waitForTimeout(200); const mouse = await le();
  let tecla = null; const campo = pag.locator('textarea[aria-label^="Mensagem"]'); if (await campo.count()) { await campo.focus(); const t0 = await trabalho(); await pag.keyboard.type('mensagem de teste aqui', { delay: 30 }); tecla = Math.round((await trabalho() - t0) / 22); }
  linhas.push({ tela, 'abrir (ms)': abrir, 'quadros parado': comFundo ? null : parado.quadros, 'trocas parado': parado.trocas, 'trocas no mouse': mouse.trocas, 'por tecla (ms)': tecla }); await pag.close();
}
await nav.close(); servidor.close(); console.table(linhas); await mkdir('relatorios', { recursive: true }); await writeFile('relatorios/desempenho.json', JSON.stringify(linhas, null, 1));
const ruim = linhas.flatMap((l) => Object.entries(L).filter(([k, max]) => l[k] !== null && l[k] > (conf.excecoes?.[k]?.[l.tela] ?? max)).map(([k, max]) => `${l.tela}: ${k} = ${l[k]}, limite ${max}`));
console.log(ruim.length ? ruim.join('\n') : 'Dentro dos limites.'); process.exit(ruim.length ? 1 : 0);
