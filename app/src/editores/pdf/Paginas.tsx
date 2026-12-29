// As paginas pequenas do PDF: escolher, reordenar arrastando, e o que se faz com elas.
import { createEffect, createSignal, Index, on, onCleanup, onMount, Show } from 'solid-js';
import { Itens, type ItemMenu } from '../../partes';
import { poeNaTela, type Oficina } from '../oficina';
import type { Estado, Pagina } from './nomes';

export function Paginas(p: {
  o: Oficina<Estado>;
  vista: number;
  escolhidas: number[];
  escolhe: (v: number[]) => void;
  vai: (n: number) => void;
  menu: () => ItemMenu[];
}) {
  const e = () => p.o.e()!;
  const [leva, poeLeva] = createSignal<number | null>(null),
    [vao, poeVao] = createSignal<number | null>(null),
    [menu, poeMenu] = createSignal<{ x: number; y: number } | null>(null);
  let lista!: HTMLOListElement;
  createEffect(
    on(
      () => p.vista,
      (n) => lista.querySelector(`[data-n="${n}"]`)?.scrollIntoView({ block: 'nearest' }),
    ),
  );
  const clica = (n: number, ev: { ctrlKey: boolean; shiftKey: boolean }) => {
    if (ev.ctrlKey) p.escolhe(p.escolhidas.includes(n) ? p.escolhidas.filter((x) => x !== n) : [...p.escolhidas, n].sort((a, b) => a - b));
    else if (ev.shiftKey) {
      const a = p.escolhidas[0] ?? p.vista;
      p.escolhe(Array.from({ length: Math.abs(n - a) + 1 }, (_, i) => Math.min(a, n) + i));
    } else {
      p.escolhe([n]);
      p.vai(n);
    }
  };
  function Mini(q: { g: Pagina }) {
    let tela!: HTMLCanvasElement;
    const [vista, poeVista] = createSignal(false);
    const pinta = p.o.pintor((d) => poeNaTela(tela, d));
    onMount(() => {
      const o = new IntersectionObserver((v) => poeVista(v.at(-1)!.isIntersecting), { rootMargin: '300px' });
      o.observe(tela);
      onCleanup(() => o.disconnect());
    });
    createEffect(on([vista, () => e().versao, () => q.g.page], ([v, , n]) => v && void pinta({ n: n - 1, escala: 240 / q.g.width })));
    return <canvas ref={tela} width={16} height={22} style={{ 'aspect-ratio': `${q.g.width} / ${q.g.height}` }} aria-hidden="true" />;
  }
  return (
    <aside class="sl-tiras" aria-label="Páginas">
      <ol
        ref={lista}
        onKeyDown={(ev) => {
          const d = ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowUp' ? -1 : 0,
            n = Math.max(1, Math.min(e().paginas.length, p.vista + d));
          if (!d) return;
          ev.preventDefault();
          clica(n, ev);
          lista.querySelector<HTMLElement>(`[data-n="${n}"] button`)?.focus();
        }}
      >
        <Index each={e().paginas}>
          {(g) => (
            <li
              data-n={g().page}
              classList={{
                sel: p.escolhidas.includes(g().page) || (!p.escolhidas.length && p.vista === g().page),
                antes: vao() === g().page,
                depois: vao() === g().page + 1 && g().page === e().paginas.length,
              }}
              draggable={e().edita}
              onDragStart={(ev) => {
                poeLeva(g().page);
                ev.dataTransfer!.effectAllowed = 'move';
                ev.dataTransfer!.setData('text/plain', String(g().page));
              }}
              onDragOver={(ev) => {
                if (leva() === null) return;
                ev.preventDefault();
                const r = ev.currentTarget.getBoundingClientRect();
                poeVao(ev.clientY < r.top + r.height / 2 ? g().page : g().page + 1);
              }}
              onDrop={(ev) => {
                ev.preventDefault();
                const n = leva(),
                  to = vao();
                if (n === null || to === null) return;
                const pages = p.escolhidas.includes(n) ? p.escolhidas : [n];
                void p.o.manda('page_move', { pages, to }).then(() => p.escolhe([]));
              }}
              onDragEnd={() => (poeLeva(null), poeVao(null))}
              onContextMenu={(ev) => {
                ev.preventDefault();
                if (!p.escolhidas.includes(g().page)) p.escolhe([g().page]);
                poeMenu({ x: ev.clientX, y: ev.clientY });
              }}
            >
              <span class="num sl-ordem">{g().label || g().page}</span>
              <button
                type="button"
                aria-label={`Página ${g().page}`}
                aria-current={p.vista === g().page}
                onClick={(ev) => clica(g().page, ev)}
              >
                <Mini g={g()} />
              </button>
            </li>
          )}
        </Index>
      </ol>
      <Show when={menu()} keyed>
        {(m) => <Itens em={() => ({ left: m.x, right: m.x, top: m.y, bottom: m.y })} itens={p.menu()} fecha={() => poeMenu(null)} />}
      </Show>
    </aside>
  );
}
