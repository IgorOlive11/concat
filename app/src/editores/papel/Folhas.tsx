// As folhas do documento. O motor pagina e desenha; aqui ficam a mao, o cursor e as alcas do objeto.
import { createEffect, createMemo, createSignal, For, Index, on, onCleanup, onMount, Show } from 'solid-js';
import { Itens, type ItemMenu } from '../../partes';
import { poeNaTela, type Oficina } from '../oficina';
import { comFoco, focaTeclado, guardaFoco, recebeImagens, Teclado } from '../Teclado';
import type { Estado } from './nomes';

const RESPIRO = 24;
const CANTOS = [
  [0, 0, 'nwse-resize'],
  [1, 0, 'nesw-resize'],
  [1, 1, 'nwse-resize'],
  [0, 1, 'nesw-resize'],
  [1, 0.5, 'ew-resize'],
  [0.5, 1, 'ns-resize'],
] as const;

export function Folhas(p: {
  o: Oficina<Estado>;
  zoom: number | null;
  poeZoom: (z: number | null) => void;
  poeEscala: (k: number) => void;
  menu: () => ItemMenu[];
}) {
  let palco!: HTMLDivElement;
  const e = () => p.o.e()!;
  const [largo, poeLargo] = createSignal(800),
    [menu, poeMenu] = createSignal<{ x: number; y: number } | null>(null),
    [puxa, poePuxa] = createSignal<{ x: number; y: number; w: number; h: number } | null>(null);
  const maior = createMemo(() => Math.max(...e().paginas.map((q) => q[0])));
  const k = createMemo(() => p.zoom ?? Math.min(1.9, Math.max(0.3, (largo() - RESPIRO * 2) / maior())));
  createEffect(() => p.poeEscala(k()));
  onMount(() => {
    const o = new ResizeObserver(([r]) => poeLargo(r.contentRect.width));
    o.observe(palco);
    onCleanup(() => o.disconnect());
    focaTeclado();
  });

  function Folha(q: { n: number; t: [number, number] }) {
    let tela!: HTMLCanvasElement, caixa!: HTMLDivElement;
    const [vista, poeVista] = createSignal(false);
    const pinta = p.o.pintor((d) => poeNaTela(tela, d));
    onMount(() => {
      const o = new IntersectionObserver((v) => poeVista(v.at(-1)!.isIntersecting), { root: palco, rootMargin: '200px' });
      o.observe(caixa);
      onCleanup(() => o.disconnect());
    });
    createEffect(
      on([vista, () => e().versao, () => Math.min(4, k() * devicePixelRatio)], ([v, , escala]) => v && void pinta({ n: q.n, escala })),
    );
    return (
      <div class="pp-folha" data-n={q.n} ref={caixa} style={{ width: `${q.t[0] * k()}px`, height: `${q.t[1] * k()}px` }}>
        <canvas ref={tela} aria-hidden="true" />
        <svg class="sl-marcas" viewBox={`0 0 ${q.t[0]} ${q.t[1]}`} aria-hidden="true">
          <For each={e().areas.filter((a) => a[0] === q.n)}>
            {(a) => <rect class="sl-trecho" x={a[1]} y={a[2]} width={a[3]} height={a[4]} />}
          </For>
          <Show when={comFoco() && !e().trecho && e().cursor?.pagina === q.n && e().cursor} keyed>
            {(c) => <path class="sl-cursor" d={`M${c.x} ${c.y}v${c.h}`} />}
          </Show>
          <Show when={e().objeto?.pagina === q.n && (puxa() ?? e().objeto)}>
            {(o) => <rect class="sl-caixa" x={o().x} y={o().y} width={o().w} height={o().h} />}
          </Show>
        </svg>
        <Show when={e().objeto?.pagina === q.n && (puxa() ?? e().objeto)}>
          {(o) => (
            <For each={CANTOS}>
              {([x, y, cursor]) => (
                <span
                  class="alca"
                  style={{ left: `${(o().x + o().w * x) * k()}px`, top: `${(o().y + o().h * y) * k()}px`, cursor }}
                  onPointerDown={(ev) => estica(ev, x, y)}
                />
              )}
            </For>
          )}
        </Show>
      </div>
    );
  }
  /** Puxar uma alca do objeto: a caixa segue a mao e o motor recebe o tamanho no fim. */
  const estica = (ev: PointerEvent, cx: number, cy: number) => {
    ev.stopPropagation();
    const a = e().objeto!,
      x0 = ev.clientX,
      y0 = ev.clientY,
      alvo = ev.currentTarget as HTMLElement;
    alvo.setPointerCapture(ev.pointerId);
    const move = (m: PointerEvent) => {
      const dx = ((m.clientX - x0) / k()) * (cx === 0 ? -1 : cx === 1 ? 1 : 0),
        dy = ((m.clientY - y0) / k()) * (cy === 0 ? -1 : cy === 1 ? 1 : 0);
      let w = Math.max(8, a.w + dx),
        h = Math.max(8, a.h + dy);
      // Pelos cantos a proporcao fica; pelos lados, so aquele lado muda.
      if (cx !== 0.5 && cy !== 0.5) {
        const f = Math.max(w / a.w, h / a.h);
        w = a.w * f;
        h = a.h * f;
      }
      poePuxa({ w, h, x: cx === 0 ? a.x + a.w - w : a.x, y: cy === 0 ? a.y + a.h - h : a.y });
    };
    const fim = () => {
      alvo.removeEventListener('pointermove', move);
      const r = puxa();
      if (r)
        void p.o
          .manda(a.tipo === 'imagem' ? 'picture.size' : 'shape.size', { width: r.w, height: r.h, lockAspect: false })
          .finally(() => poePuxa(null));
      focaTeclado();
    };
    alvo.addEventListener('pointermove', move);
    alvo.addEventListener('lostpointercapture', fim, { once: true });
  };

  // ---- a mao
  const manda = (faz: string, ev: PointerEvent) => {
    const f =
      (document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.pp-folha') as HTMLElement | null) ??
      [...palco.querySelectorAll<HTMLElement>('.pp-folha')].reduce((a, b) => {
        const d = (x: HTMLElement) => {
          const r = x.getBoundingClientRect();
          return Math.max(r.top - ev.clientY, ev.clientY - r.bottom, 0);
        };
        return d(b) < d(a) ? b : a;
      });
    const r = f.getBoundingClientRect();
    p.o.gesto({
      g: 'ponteiro',
      faz,
      pagina: +f.dataset.n!,
      x: (ev.clientX - r.left) / k(),
      y: (ev.clientY - r.top) / k(),
      shift: ev.shiftKey,
    });
  };
  const desce = (ev: PointerEvent) => {
    if (ev.button === 1 || ev.target === palco) return;
    poeMenu(null);
    focaTeclado();
    if (ev.button === 2) return manda('menu', ev);
    palco.setPointerCapture(ev.pointerId);
    manda(ev.detail === 2 ? 'duplo' : ev.detail >= 3 ? 'triplo' : 'desce', ev);
  };
  onMount(() =>
    palco.addEventListener(
      'wheel',
      (ev) => {
        if (!ev.ctrlKey) return;
        ev.preventDefault();
        p.poeZoom(Math.max(0.2, Math.min(5, k() * Math.exp(-ev.deltaY / 400))));
      },
      { passive: false },
    ),
  );
  /** O cursor nunca sai da vista enquanto a pessoa escreve ou anda com as setas. */
  createEffect(
    on(
      () => e().cursor,
      (c) => {
        const f = c && palco.querySelector<HTMLElement>(`[data-n="${c.pagina}"]`);
        if (!c || !f || !comFoco()) return;
        const y = f.offsetTop + c.y * k(),
          h = c.h * k();
        if (y < palco.scrollTop + 8) palco.scrollTop = y - 40;
        else if (y + h > palco.scrollTop + palco.clientHeight - 8) palco.scrollTop = y + h - palco.clientHeight + 60;
      },
      { defer: true },
    ),
  );
  return (
    <div
      class="pp-palco"
      ref={palco}
      onMouseDown={guardaFoco}
      onPointerDown={desce}
      onPointerMove={(ev) => ev.buttons & 1 && palco.hasPointerCapture(ev.pointerId) && manda('arrasta', ev)}
      onPointerUp={(ev) => ev.button === 0 && manda('sobe', ev)}
      onContextMenu={(ev) => {
        ev.preventDefault();
        poeMenu({ x: ev.clientX, y: ev.clientY });
      }}
      onDragOver={(ev) => ev.preventDefault()}
      onDrop={(ev) => {
        ev.preventDefault();
        void recebeImagens(p.o, [...(ev.dataTransfer?.files ?? [])]);
      }}
    >
      <Teclado
        o={p.o}
        nome={`Página ${e().agora + 1} de ${e().paginas.length}`}
        escreve={() => true}
        temTrecho={() => e().trecho}
        antes={(ev) => {
          if (ev.key !== 'Escape' || !e().cabecalho) return false;
          void p.o.manda('insert.closeHeader');
          return true;
        }}
      />
      <Index each={e().paginas}>{(t, n) => <Folha n={n} t={t()} />}</Index>
      <Show when={menu()} keyed>
        {(m) => (
          <Itens
            em={() => ({ left: m.x, right: m.x, top: m.y, bottom: m.y })}
            itens={p.menu()}
            fecha={() => (poeMenu(null), focaTeclado())}
          />
        )}
      </Show>
    </div>
  );
}
