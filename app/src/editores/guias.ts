// Contas de arrastar, esticar e girar. Sem tela aqui: da para testar.
import type { Item } from './cena';

export type Caixa = { x: number; y: number; w: number; h: number };
export type Guia = { em: 'x' | 'y'; onde: number };

export const envolve = (v: Caixa[]): Caixa => {
  const x = Math.min(...v.map((i) => i.x));
  const y = Math.min(...v.map((i) => i.y));
  return { x, y, w: Math.max(...v.map((i) => i.x + i.w)) - x, h: Math.max(...v.map((i) => i.y + i.h)) - y };
};
/** Encosta a caixa nas bordas e no centro da pagina e dos outros itens. */
export const encosta = (c: Caixa, outros: Caixa[], pagina: { w: number; h: number }, perto: number) => {
  const guias: Guia[] = [];
  const eixo = (de: number, tam: number, alvos: number[], em: 'x' | 'y') => {
    let melhor = perto;
    let soma = 0;
    let guia: number | null = null;
    for (const a of alvos) {
      for (const p of [de, de + tam / 2, de + tam]) {
        if (Math.abs(a - p) < melhor) {
          melhor = Math.abs(a - p);
          soma = a - p;
          guia = a;
        }
      }
    }
    if (guia !== null) guias.push({ em, onde: guia });
    return de + soma;
  };
  const de = (k: 'x' | 'y', t: 'w' | 'h') => [0, pagina[t] / 2, pagina[t], ...outros.flatMap((o) => [o[k], o[k] + o[t] / 2, o[k] + o[t]])];
  return { x: eixo(c.x, c.w, de('x', 'w'), 'x'), y: eixo(c.y, c.h, de('y', 'h'), 'y'), guias };
};
/** Puxa uma alca (hx e hy de -1 a 1). O lado oposto fica parado, mesmo com o item girado. */
export const estica = (
  i: Pick<Item, 'x' | 'y' | 'w' | 'h' | 'giro'>,
  hx: number,
  hy: number,
  dx: number,
  dy: number,
  proporcao: boolean,
): Caixa => {
  const a = ((i.giro ?? 0) * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  let w = Math.max(8, i.w + hx * (dx * c + dy * s));
  let h = Math.max(8, i.h + hy * (dy * c - dx * s));
  if (proporcao && hx && hy) {
    if (Math.abs(w / i.w - 1) > Math.abs(h / i.h - 1)) h = (w * i.h) / i.w;
    else w = (h * i.w) / i.h;
  }
  const mx = (hx * (w - i.w)) / 2;
  const my = (hy * (h - i.h)) / 2;
  return { x: i.x + i.w / 2 + mx * c - my * s - w / 2, y: i.y + i.h / 2 + mx * s + my * c - h / 2, w, h };
};
export const dentro = (i: Pick<Item, 'x' | 'y' | 'w' | 'h' | 'giro'>, px: number, py: number, folga = 0) => {
  const a = (-(i.giro ?? 0) * Math.PI) / 180;
  const dx = px - i.x - i.w / 2;
  const dy = py - i.y - i.h / 2;
  return (
    Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) <= i.w / 2 + folga && Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) <= i.h / 2 + folga
  );
};
export const cruza = (a: Caixa, b: Caixa) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
