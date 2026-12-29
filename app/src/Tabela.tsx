// Resultado em linhas e colunas. So desenha o que cabe na tela, para 2 mil linhas pesarem como 40.
import { comMenu, copia } from './direito';
import { createMemo, createSignal, For, Show } from 'solid-js';
type V = string | number | null;
const H = 30;
export function Tabela(p: { colunas: string[]; linhas: V[][]; nome: string }) {
  const [topo, rola] = createSignal(0),
    [alt, mede] = createSignal(600),
    [ordem, poe] = createSignal<[number, 1 | -1] | null>(null);
  const num = (v: V) => (v === null || v === '' ? NaN : +v);
  const v = createMemo(() => {
    const o = ordem();
    if (!o) return p.linhas;
    const [i, d] = o;
    return [...p.linhas].sort((a, b) => {
      const x = a[i],
        y = b[i];
      if (x === null) return 1;
      if (y === null) return -1;
      const n = num(x) - num(y);
      return d * (Number.isNaN(n) ? String(x).localeCompare(String(y), 'pt-BR', { numeric: true }) : n);
    });
  });
  const de = createMemo(() => Math.max(0, Math.floor(topo() / H) - 8)),
    ate = createMemo(() => Math.min(v().length, de() + Math.ceil(alt() / H) + 18)),
    numerica = createMemo(() => p.colunas.map((_, i) => p.linhas.slice(0, 30).every((l) => l[i] === null || !Number.isNaN(num(l[i])))));
  return (
    <div
      class="tabela"
      tabindex="0"
      ref={(e) => {
        queueMicrotask(() => mede(e.clientHeight || 600));
        new ResizeObserver(() => mede(e.clientHeight)).observe(e);
      }}
      onScroll={(e) => rola(e.currentTarget.scrollTop)}
    >
      <table aria-label={p.nome}>
        <thead>
          <tr>
            <For each={p.colunas}>
              {(c, i) => (
                <th
                  scope="col"
                  aria-sort={ordem()?.[0] === i() ? (ordem()![1] === 1 ? 'ascending' : 'descending') : undefined}
                  classList={{ n: numerica()[i()] }}
                >
                  <button type="button" onClick={() => poe((o) => (o?.[0] !== i() ? [i(), 1] : o[1] === 1 ? [i(), -1] : null))}>
                    {c}
                  </button>
                </th>
              )}
            </For>
          </tr>
        </thead>
        <tbody>
          <Show when={de()}>
            <tr style={{ height: `${de() * H}px` }}>
              <td colspan={p.colunas.length} />
            </tr>
          </Show>
          <For each={v().slice(de(), ate())}>
            {(l) => (
              <tr>
                <For each={l}>
                  {(x, i) => (
                    <td
                      ref={comMenu(() => [
                        { nome: 'Copiar', icone: 'frente', faz: () => copia(x === null ? '' : String(x)) },
                        { nome: 'Copiar a linha', faz: () => copia(l.map((y) => y ?? '').join('\t')) },
                        { nome: 'Copiar tudo em CSV', faz: () => copia(comoCsv(p.colunas, p.linhas)) },
                      ])}
                      classList={{ n: numerica()[i()], nulo: x === null }}
                      title={x === null ? '' : String(x)}
                    >
                      {x === null ? 'vazio' : String(x)}
                    </td>
                  )}
                </For>
              </tr>
            )}
          </For>
          <Show when={ate() < v().length}>
            <tr style={{ height: `${(v().length - ate()) * H}px` }}>
              <td colspan={p.colunas.length} />
            </tr>
          </Show>
        </tbody>
      </table>
    </div>
  );
}
export const comoCsv = (c: string[], l: V[][]) =>
  [c, ...l]
    .map((r) =>
      r
        .map((x) => {
          const t = x === null ? '' : String(x);
          return /[",\n;]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t;
        })
        .join(','),
    )
    .join('\r\n');
