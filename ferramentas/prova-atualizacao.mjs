// Parte de prova-instalador.ps1: dentro do app aberto no Windows, espera a versao nova chegar sozinha e, se for o caso, reinicia.
import { join } from 'node:path';
import { chromium } from 'playwright';

const [jeito, saida] = process.argv.slice(2);
let nav;
for (let i = 0; i < 60 && !nav; i++) {
  nav = await chromium.connectOverCDP('http://127.0.0.1:9333').catch(() => null);
  if (!nav) await new Promise((ok) => setTimeout(ok, 500));
}
if (!nav) throw new Error('o app nao abriu');
const acha = () =>
  nav
    .contexts()
    .flatMap((c) => c.pages())
    .find((p) => !p.url().includes('captura'));
for (let i = 0; i < 40 && !acha(); i++) await new Promise((ok) => setTimeout(ok, 250));
const p = acha(),
  botao = p.getByRole('dialog', { name: 'Versão nova' }).getByRole('button', { name: 'Atualizar' });
try {
  await botao.waitFor({ timeout: 60000 });
} finally {
  await p.screenshot({ path: join(saida, `app-${jeito}.png`) }).catch(() => {});
}
console.log(`ok: ${jeito}: a versao nova chegou sozinha`);
if (jeito === 'reiniciar') await botao.click({ noWaitAfter: true });
setTimeout(() => process.exit(0), 300);
