// Diferenca por linha (Myers). Serve para a margem do editor, escolher so um trecho e montar o remendo.
export type Trecho = { a: number; b: number; sai: string[]; entra: string[] };
export const linhasDe = (t: string) => {
  const l = t.split('\n');
  if (l.at(-1) === '') l.pop();
  return l;
};
/** No Windows o Git guarda LF e a pasta tem CRLF. Se so um lado tem, a diferenca de quebra nao conta. */
const mesmaQuebra = (x: string, y: string): [string, string] => (x.includes('\r\n') === y.includes('\r\n') ? [x, y] : [semCr(x), semCr(y)]);
export const semCr = (t: string) => t.replaceAll('\r\n', '\n');
/** `a` e `b` contam do zero: onde o trecho comeca de cada lado. */
export function trechos(x: string, y: string): Trecho[] {
  [x, y] = mesmaQuebra(x, y);
  const A = linhasDe(x),
    B = linhasDe(y);
  let i0 = 0;
  while (i0 < A.length && i0 < B.length && A[i0] === B[i0]) i0++;
  let fa = A.length,
    fb = B.length;
  while (fa > i0 && fb > i0 && A[fa - 1] === B[fb - 1]) {
    fa--;
    fb--;
  }
  const a = A.slice(i0, fa),
    b = B.slice(i0, fb),
    N = a.length,
    M = b.length;
  if (!N && !M) return [];
  const inteiro = [{ a: i0, b: i0, sai: a, entra: b }];
  if (!N || !M || N + M > 8000) return inteiro;
  const max = Math.min(N + M, 1500),
    v = new Int32Array(2 * max + 2),
    rastro: Int32Array[] = [];
  let achou = -1;
  for (let d = 0; d <= max && achou < 0; d++) {
    rastro.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let p = k === -d || (k !== d && v[k - 1 + max] < v[k + 1 + max]) ? v[k + 1 + max] : v[k - 1 + max] + 1,
        q = p - k;
      while (p < N && q < M && a[p] === b[q]) {
        p++;
        q++;
      }
      v[k + max] = p;
      if (p >= N && q >= M) {
        achou = d;
        break;
      }
    }
  }
  if (achou < 0) return inteiro;
  const pares: [number, number][] = [];
  let p = N,
    q = M;
  for (let d = achou; d > 0; d--) {
    const w = rastro[d],
      k = p - q,
      ant = k === -d || (k !== d && w[k - 1 + max] < w[k + 1 + max]) ? k + 1 : k - 1,
      pp = w[ant + max],
      qq = pp - ant;
    while (p > pp && q > qq && p > 0 && q > 0) {
      p--;
      q--;
      pares.push([p, q]);
      if (p === Math.max(pp, 0) && q === Math.max(qq, 0)) break;
      if (p <= (ant < k ? pp + 1 : pp) && q <= (ant < k ? qq : qq + 1)) break;
    }
    p = pp;
    q = qq;
  }
  while (p > 0 && q > 0) {
    p--;
    q--;
    pares.push([p, q]);
  }
  pares.reverse();
  const r: Trecho[] = [];
  let i = 0,
    j = 0;
  for (const [m, n] of [...pares, [N, M] as [number, number]]) {
    if (m > i || n > j) r.push({ a: i0 + i, b: i0 + j, sai: a.slice(i, m), entra: b.slice(j, n) });
    i = m + 1;
    j = n + 1;
  }
  return r;
}
/** O remendo de um trecho so, sem linhas em volta, para `git apply --unidiff-zero`. */
export function remendo(caminho: string, t: Trecho, x: string, y: string): string {
  [x, y] = mesmaQuebra(x, y);
  const A = linhasDe(x),
    B = linhasDe(y),
    semA = x !== '' && !x.endsWith('\n') && t.a + t.sai.length === A.length,
    semB = y !== '' && !y.endsWith('\n') && t.b + t.entra.length === B.length,
    S = '\\ No newline at end of file',
    conta = (i: number, n: number) => `${n ? i + 1 : i}${n === 1 ? '' : `,${n}`}`;
  return [
    `--- a/${caminho}`,
    `+++ b/${caminho}`,
    `@@ -${conta(t.a, t.sai.length)} +${conta(t.b, t.entra.length)} @@`,
    ...t.sai.map((l) => `-${l}`),
    ...(semA && t.sai.length ? [S] : []),
    ...t.entra.map((l) => `+${l}`),
    ...(semB && t.entra.length ? [S] : []),
    '',
  ].join('\n');
}
/** Aplica um remendo comum (com `@@`) num texto. Devolve null se ele nao encaixa. */
export function aplica(texto: string, r: string): string | null {
  [texto, r] = [semCr(texto), semCr(r)];
  const A = linhasDe(texto),
    sai: string[] = [];
  let i = 0;
  for (const p of r.split(/^(?=@@ )/m).filter((x) => x.startsWith('@@ '))) {
    const m = p.match(/^@@ -(\d+)(?:,(\d+))? /);
    if (!m) return null;
    const n = m[2] === undefined ? 1 : +m[2],
      de = +m[1] - (n ? 1 : 0);
    if (de < i || de > A.length) return null;
    sai.push(...A.slice(i, de));
    i = de;
    for (const l of p.split('\n').slice(1)) {
      if (l.startsWith('+')) sai.push(l.slice(1));
      else if (l.startsWith('-') || l.startsWith(' ')) {
        if (A[i] !== l.slice(1)) return null;
        if (l[0] === ' ') sai.push(A[i]);
        i++;
      }
    }
  }
  return [...sai, ...A.slice(i)].join('\n') + (texto.endsWith('\n') || !texto ? '\n' : '');
}
