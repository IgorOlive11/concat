#!/usr/bin/env node
// Desenha a tela do instalador com o gato, o fundo e as cores do app. Nao edite as imagens a mao.
// Cada peca e um recorte opaco da mesma tela, por isso encostam sem emenda. As medidas sao as de tela.nsh.
// Uso, na raiz do repositorio: node app/src-tauri/instalador/gerar.mjs
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const aqui = dirname(fileURLToPath(import.meta.url)),
  raiz = resolve(aqui, '../../..'),
  TELA = [680, 420],
  CAIXAS = { gato: [40, 90, 240, 240], botao: [400, 224, 200, 48], pasta: [400, 288, 200, 28] },
  ESCALAS = [100, 125, 150, 175, 200],
  GATOS = {
    'gato-0': ['Atentos', [0, 0]],
    'gato-1': ['Felizes', [0, 0]],
    'gato-2': ['Atentos', [1, 0.6]],
    'gato-3': ['Felizes', [0, 0], 'Sorriso'],
  };

const junto = await build({
  stdin: {
    contents: `import { GATOS, PRONTOS, gato, paleta, coresFundo } from './tema/nucleo.js'; import { ligaFundo } from './tema/fundo.js';
      Object.assign(window, { GATOS, PRONTOS, gato, paleta, coresFundo, ligaFundo });`,
    resolveDir: raiz,
  },
  bundle: true,
  write: false,
  format: 'iife',
});
const letra = (await readFile(join(raiz, 'app/node_modules/@fontsource-variable/archivo/files/archivo-latin-wght-normal.woff2'))).toString(
    'base64',
  ),
  marca = await readFile(join(raiz, 'marca/letreiro.svg'), 'utf8');

const lugar = ([x, y, w, h]) => `left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
const pagina = `<!doctype html><meta charset="utf-8"><style>${await readFile(join(raiz, 'app/src/tokens.css'), 'utf8')}</style><style>
  @font-face { font-family: Archivo; src: url(data:font/woff2;base64,${letra}); font-weight: 100 900 }
  * { box-sizing: border-box; margin: 0 }
  body { width: ${TELA[0]}px; height: ${TELA[1]}px; overflow: hidden; position: relative; background: var(--bg); color: var(--tx); font: 600 16px Archivo }
  body > * { position: absolute }
  #fundo { left: 0; top: 0; width: 320px; height: 420px; border-right: 1px solid var(--l1); overflow: hidden }
  #marca { left: 400px; top: 126px; width: 200px }
  #marca svg { display: block; width: 100% }
  #gato { ${lugar(CAIXAS.gato)} }
  #gato img { display: block; width: 100%; height: 100% }
  #botao { ${lugar(CAIXAS.botao)}; display: grid; place-items: center; background: var(--botao-fundo); color: var(--botao-texto); clip-path: polygon(0 0, 100% 0, 100% calc(100% - 12px), calc(100% - 12px) 100%, 0 100%) }
  #pasta { ${lugar(CAIXAS.pasta)}; display: grid; place-items: center; color: var(--t2); font-weight: 500; font-size: 14px }
</style><div id="fundo"></div><div id="gato"><img alt=""></div><div id="marca">${marca}</div><div id="botao">Instalar</div><div id="pasta">Outra pasta</div>`;

const nav = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--enable-unsafe-swiftshader'] });
for (const e of ESCALAS) {
  const s = e / 100,
    p = await nav.newPage({ viewport: { width: TELA[0], height: TELA[1] }, deviceScaleFactor: s }),
    destino = join(aqui, 'arte', String(e));
  await mkdir(destino, { recursive: true });
  await p.setContent(pagina);
  await p.addScriptTag({ content: junto.outputFiles[0].text });
  await p.evaluate(async () => {
    const t = window.PRONTOS[0];
    for (const [k, v] of Object.entries(window.paleta(t)))
      if (typeof v === 'string') document.documentElement.style.setProperty(`--${k}`, v);
    window.ligaFundo(document.querySelector('#fundo'), t.fundo, window.coresFundo(t, 0.9), false);
    await document.fonts.load('600 16px Archivo');
    await document.fonts.ready;
  });
  await p.waitForTimeout(700);
  // A mesma conta do tela.nsh: posicao px(x), largura px(x + w) - px(x).
  const px = (v) => Math.floor(v * s + 0.5),
    foto = async (nome, caixa) => {
      const [x, y, w, h] = caixa ?? [0, 0, ...TELA],
        clip = { x: px(x) / s, y: px(y) / s, width: (px(x + w) - px(x)) / s, height: (px(y + h) - px(y)) / s };
      await writeFile(join(destino, `${nome}.png`), await p.screenshot({ clip }));
    },
    mostra = (v) =>
      p.evaluate((v) => {
        for (const id of ['botao', 'pasta']) document.getElementById(id).hidden = !v.includes(id);
        for (const id of ['botao', 'pasta']) document.getElementById(id).style.visibility = v.includes(id) ? 'visible' : 'hidden';
      }, v),
    faz = (olhos, olha, boca) =>
      p.evaluate(
        async ([olhos, olha, boca]) => {
          const g = { ...window.GATOS[0], olhos, ...(boca ? { boca } : {}) },
            i = document.querySelector('#gato img');
          i.src = window.gato(g, '', '', olha);
          await i.decode();
        },
        [olhos, olha, boca],
      );
  await mostra([]);
  for (const [nome, g] of Object.entries(GATOS)) {
    await faz(...g);
    await foto(nome, CAIXAS.gato);
  }
  if (e === 100) await faz(...GATOS['gato-2']).then(() => foto('esperado-instalando'));
  await faz(...GATOS['gato-0']);
  await foto('fundo');
  await mostra(['botao', 'pasta']);
  await foto('botao', CAIXAS.botao);
  await foto('pasta', CAIXAS.pasta);
  if (e === 100) await foto('esperado-entrada');
  await p.close();
}
await nav.close();
