// Refaz as imagens do README a partir do prototipo: npm run imagens (com `npm run prototipo` aberto)
import { chromium } from 'playwright'; import { mkdir } from 'node:fs/promises';
const TELAS = [['abertura', 'dev'], ['especificacao', 'spec'], ['codigo', 'ts'], ['limite', 'limite'], ['quadro', 'quadro'], ['editores', 'imagem'], ['versoes', 'versoes'], ['gatos', 'gatos'], ['temas', 'temas~Papel']];
const nav = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); await mkdir('docs/imagens', { recursive: true });
for (const [nome, tela] of TELAS) { const p = await nav.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.5 }); await p.goto('http://localhost:4173/app.html#' + tela); await p.waitForTimeout(1500); await p.screenshot({ path: `docs/imagens/${nome}.jpg`, type: 'jpeg', quality: 82 }); await p.close(); }
await nav.close();
