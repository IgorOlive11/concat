// As 16 cores do terminal, puxadas para o tema: os nomes ANSI continuam reconheciveis e legiveis no fundo dele.
import { mix, paleta } from './nucleo.js';
const BASE = { red: '#e5484d', green: '#3f9d4f', yellow: '#d9930d', blue: '#2f7df6', magenta: '#c65bd6', cyan: '#12a594' };
export const coresTerminal = (t) => {
  const p = paleta(t), e = t.modo === 'Escuro', r = { background: p.bg, foreground: p.tx, cursor: p.lk, cursorAccent: p.bg, selectionBackground: mix(p.bg, t.cor, .5), black: e ? p.l2 : p.tx, white: e ? p.t2 : p.mu, brightBlack: p.mu, brightWhite: p.tx };
  for (const [k, c] of Object.entries(BASE)) { r[k] = mix(c, p.tx, e ? .25 : .15); r['bright' + k[0].toUpperCase() + k.slice(1)] = mix(c, p.tx, .42); } return r;
};
