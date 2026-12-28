// Barras, linha e numero, desenhados a mao em SVG com as cores do tema. A tabela por tras fica para o leitor de tela.
import { createMemo, createSignal, For, onCleanup, Show } from 'solid-js';
export type Ponto = { nome: string; valor: number };
const f = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const passo = (max: number) => {
  const p = 10 ** Math.floor(Math.log10(max || 1)),
    r = max / p;
  return (r <= 1.5 ? 0.25 : r <= 3 ? 0.5 : r <= 7 ? 1 : 2) * p;
};
export function Grafico(p: { tipo: 'barras' | 'linha'; pontos: Ponto[]; nome: string }) {
  const [W, mede] = createSignal(420),
    H = 230,
    E = 58,
    B = 34;
  const e = createMemo(() => {
    const max = Math.max(0, ...p.pontos.map((x) => x.valor)),
      min = Math.min(0, ...p.pontos.map((x) => x.valor)),
      s = passo(max - min || 1),
      a = Math.ceil(max / s) * s || 1,
      b = Math.floor(min / s) * s,
      v: number[] = [];
    for (let x = b; x <= a + s / 2; x += s) v.push(+x.toPrecision(12));
    return { a, b, v, y: (n: number) => 8 + (H - B - 8) * (1 - (n - b) / (a - b)) };
  });
  const n = () => p.pontos.length,
    l = () => (W() - E - 6) / Math.max(1, n()),
    x = (i: number) => E + l() * (i + 0.5),
    cada = () => Math.max(1, Math.ceil((n() * 62) / (W() - E)));
  return (
    <figure
      class="grafico"
      ref={(e) => {
        const o = new ResizeObserver(() => e.clientWidth && mede(e.clientWidth));
        o.observe(e);
        onCleanup(() => o.disconnect());
      }}
    >
      <svg
        viewBox={`0 0 ${W()} ${H}`}
        height={H}
        role="img"
        aria-label={`${p.nome}. ${p.pontos
          .slice(0, 40)
          .map((q) => `${q.nome}: ${f(q.valor)}`)
          .join(', ')}`}
      >
        <For each={e().v}>
          {(v) => (
            <>
              <line x1={E} x2={W()} y1={e().y(v)} y2={e().y(v)} class="grade" />
              <text x={E - 8} y={e().y(v) + 4} text-anchor="end">
                {f(v)}
              </text>
            </>
          )}
        </For>
        <Show
          when={p.tipo === 'barras'}
          fallback={
            <>
              <path class="linha-g" d={p.pontos.map((q, i) => `${i ? 'L' : 'M'}${x(i)} ${e().y(q.valor)}`).join('')} />
              <For each={n() <= 60 ? p.pontos : []}>
                {(q, i) => (
                  <circle cx={x(i())} cy={e().y(q.valor)} r="3.5">
                    <title>
                      {q.nome}: {f(q.valor)}
                    </title>
                  </circle>
                )}
              </For>
            </>
          }
        >
          <For each={p.pontos}>
            {(q, i) => {
              const w = () => Math.min(48, l() * 0.68);
              return (
                <rect
                  x={x(i()) - w() / 2}
                  width={w()}
                  y={Math.min(e().y(q.valor), e().y(0))}
                  height={Math.max(1, Math.abs(e().y(q.valor) - e().y(0)))}
                  rx="2"
                >
                  <title>
                    {q.nome}: {f(q.valor)}
                  </title>
                </rect>
              );
            }}
          </For>
        </Show>
        <For each={p.pontos}>
          {(q, i) => (
            <Show when={i() % cada() === 0}>
              <text x={x(i())} y={H - 10} text-anchor="middle">
                {q.nome.length > 11 && l() * cada() < 90 ? `${q.nome.slice(0, 10)}…` : q.nome.slice(0, 18)}
              </text>
            </Show>
          )}
        </For>
      </svg>
    </figure>
  );
}
export const numero = f;
