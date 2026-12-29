// Refaz as imagens do README a partir do app: npm run build --prefix app && npm run imagens
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { chromium } from 'playwright';

const raiz = resolve('app/dist'),
  TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const servidor = createServer(async (q, r) => {
  const c = decodeURIComponent(new URL(q.url, 'http://x').pathname),
    f = join(raiz, c === '/' ? 'index.html' : c);
  if (!f.startsWith(raiz + sep)) return r.writeHead(403).end();
  await readFile(f).then(
    (b) => r.writeHead(200, { 'content-type': TIPOS[extname(f)] ?? 'application/octet-stream' }).end(b),
    () => r.writeHead(404).end(),
  );
});
await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));

/** Nome do arquivo, vista, tema e o que clicar antes. Uma lista de vistas vira uma imagem so, dividida em quatro. */
const TELAS = [
  ['abertura', 'conversa'],
  ['codigo', 'terminal'],
  ['especificacao', 'arquivo:.concat/specs/frete-gratis/requisitos.md', 'Índigo', 'Prepara a 2.4.1'],
  ['editores', [['arquivo:midia/novidade.pptx', 'Índigo'], ['arquivo:midia/post.psd', 'Papel'], ['arquivo:docs/proposta.docx', 'Névoa'], ['arquivo:midia/novidade.video.json', 'Grafite']]],
  ['limite', 'uso'],
  ['quadro', 'quadro'],
  ['versoes', 'ver:versoes'],
  ['gatos', 'gatos'],
  ['temas', 'tema', 'Papel'],
];
const nav = await chromium.launch({ executablePath: process.env.CHROME || undefined }),
  janela = { viewport: { width: 1360, height: 850 }, deviceScaleFactor: 1.5 };
const fotografa = async (vista, tema = 'Índigo', clica) => {
  const p = await nav.newPage(janela);
  await p.goto(`http://127.0.0.1:${servidor.address().port}/#${vista}~${encodeURIComponent(tema)}`);
  await p.waitForTimeout(3000);
  if (clica) {
    await p.getByRole('button', { name: clica }).first().click();
    await p.waitForTimeout(900);
  }
  const b = await p.screenshot({ type: 'jpeg', quality: 88 });
  await p.close();
  return b;
};
await mkdir('docs/imagens', { recursive: true });
for (const [nome, vista, tema, clica] of TELAS) {
  let b;
  if (Array.isArray(vista)) {
    const partes = [];
    for (const v of vista) partes.push(`<img src="data:image/jpeg;base64,${(await fotografa(...v)).toString('base64')}">`);
    const p = await nav.newPage(janela);
    await p.setContent(`<style>body{margin:0;display:grid;grid-template-columns:1fr 1fr;gap:8px;background:black}img{width:100%;display:block}</style>${partes.join('')}`);
    b = await p.screenshot({ type: 'jpeg', quality: 86, fullPage: true });
    await p.close();
  } else b = await fotografa(vista, tema, clica);
  await writeFile(`docs/imagens/${nome}.jpg`, b);
  console.log(nome, Math.round(b.length / 1024), 'KB');
}
await nav.close();
servidor.close();
