// Abre o prototipo em http://localhost:4173
import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join, resolve, sep } from 'node:path';
const raiz = resolve('prototipo'), TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png' };
createServer(async (q, r) => {
  try { const c = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = join(raiz, c === '/' ? 'index.html' : c); if (!f.startsWith(raiz + sep)) throw 0; const b = await readFile(f); r.writeHead(200, { 'content-type': TIPOS[extname(f)] || 'application/octet-stream' }).end(b); } catch { r.writeHead(404).end('Nao achei'); }
}).listen(4173, '127.0.0.1', () => console.log('http://localhost:4173'));
