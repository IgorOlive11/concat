// A curva de tons: arrasta um ponto, clica na linha para criar, dois cliques tiram.
import { createSignal, For } from 'solid-js';
import type { P } from './nomes';

const LADO = 255;
export function Curva(p: { pontos: P[]; muda: (v: P[], solta: boolean) => void }) {
  let caixa!: SVGSVGElement;
  const [leva, poeLeva] = createSignal<P[] | null>(null);
  let qual = -1;
  const v = () => leva() ?? p.pontos;
  const onde = (e: PointerEvent): P => {
    const r = caixa.getBoundingClientRect(),
      n = (x: number) => Math.round(Math.max(0, Math.min(LADO, x * LADO)));
    return [n((e.clientX - r.left) / r.width), n(1 - (e.clientY - r.top) / r.height)];
  };
  const desce = (e: PointerEvent) => {
    const q = onde(e);
    let n = [...p.pontos];
    qual = n.findIndex((x) => Math.hypot(x[0] - q[0], x[1] - q[1]) < 14);
    if (e.detail === 2) {
      if (qual > 0 && qual < n.length - 1) p.muda((n.splice(qual, 1), n), true);
      return;
    }
    if (qual < 0) {
      n = [...n, q].sort((a, b) => a[0] - b[0]);
      qual = n.indexOf(q);
      p.muda(n, false);
    }
    poeLeva(n);
    caixa.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    const n = leva();
    if (!n || qual < 0) return;
    const [x, y] = onde(e),
      de = qual ? n[qual - 1][0] + 1 : 0,
      ate = qual < n.length - 1 ? n[qual + 1][0] - 1 : LADO;
    const w = n.map((q, i): P => (i === qual ? [Math.max(de, Math.min(ate, x)), y] : q));
    poeLeva(w);
    p.muda(w, false);
  };
  const sobe = () => {
    const n = leva();
    poeLeva(null);
    if (n) p.muda(n, true);
  };
  /** A mesma suavidade que se espera ver: cada ponto puxa a reta dos vizinhos. */
  const risco = () => {
    const w = v().map(([x, y]) => [x, LADO - y]);
    return w
      .map(([x, y], i) => {
        if (!i) return `M0 ${y}L${x} ${y}`;
        const [a, b] = w[i - 1],
          antes = w[i - 2] ?? w[i - 1],
          depois = w[i + 1] ?? w[i],
          t = (x - a) / 3;
        const s1 = (y - antes[1]) / Math.max(1, x - antes[0]),
          s2 = (depois[1] - b) / Math.max(1, depois[0] - a);
        return `C${a + t} ${b + s1 * t} ${x - t} ${y - s2 * t} ${x} ${y}`;
      })
      .concat(`L${LADO} ${w.at(-1)![1]}`)
      .join('');
  };
  return (
    <svg
      class="im-curva"
      viewBox={`0 0 ${LADO} ${LADO}`}
      ref={caixa}
      role="application"
      aria-label="Curva de tons"
      onPointerDown={desce}
      onPointerMove={move}
      onPointerUp={sobe}
    >
      <path class="grade" d="M64 0V255M128 0V255M191 0V255M0 64H255M0 128H255M0 191H255" />
      <path class="reta" d="M0 255L255 0" />
      <path class="linha" d={risco()} />
      <For each={v()}>{([x, y]) => <circle cx={x} cy={LADO - y} r={5} />}</For>
    </svg>
  );
}
