// A pagina: o desenho vem do motor, e por cima ficam as alcas, as guias e o cursor do texto. O motor decide o que cada
// gesto faz; aqui so se diz onde a mao esta.
import { createEffect, createMemo, createSignal, For, on, onCleanup, onMount, Show } from 'solid-js';
import { Itens, type ItemMenu } from '../../partes';
import { poeNaTela, type Oficina } from '../oficina';
import { comFoco, focaTeclado, guardaFoco, recebeImagens, Teclado } from '../Teclado';
import type { Estado, P } from './nomes';

const MUDA = ['nwse-resize', 'ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize', 'ew-resize'];
const linha = (v: P[], fecha = false) => v.map((p, i) => `${i ? 'L' : 'M'}${p[0]} ${p[1]}`).join('') + (fecha ? 'Z' : '');
const RESPIRO = 28;

export function Folha(p: {
  o: Oficina<Estado>;
  zoom: number | null;
  poeZoom: (z: number | null) => void;
  poeEscala: (k: number) => void;
  menu: () => ItemMenu[];
}) {
  let palco!: HTMLDivElement, folha!: HTMLDivElement, tela!: HTMLCanvasElement;
  const e = () => p.o.e()!;
  const [area, poeArea] = createSignal({ w: 800, h: 500 }),
    [cursor, poeCursor] = createSignal('default'),
    [menu, poeMenu] = createSignal<{ x: number; y: number } | null>(null);
  const cabe = createMemo(() => Math.max(0.1, Math.min((area().w - RESPIRO * 2) / e().w, (area().h - RESPIRO * 2) / e().h)));
  const k = createMemo(() => p.zoom ?? cabe());
  createEffect(() => p.poeEscala(k()));
  onMount(() => {
    const o = new ResizeObserver(([r]) => poeArea({ w: r.contentRect.width, h: r.contentRect.height }));
    o.observe(palco);
    onCleanup(() => o.disconnect());
    focaTeclado();
  });

  // ---- o desenho
  const pinta = p.o.pintor((d) => poeNaTela(tela, d));
  createEffect(
    on(
      () => [e().versao, e().agora, e().texto?.id, Math.min(4, k() * devicePixelRatio), e().slides[e().agora]?.v] as const,
      ([, n, , escala]) => e().slides.length && void pinta({ n, escala }),
    ),
  );

  // ---- a mao
  const onde = (x: number, y: number): P => {
    const r = folha.getBoundingClientRect();
    return [(x - r.left) / k(), (y - r.top) / k()];
  };
  const manda = (faz: string, ev: PointerEvent | MouseEvent) => {
    const [x, y] = onde(ev.clientX, ev.clientY);
    p.o.gesto({ g: 'ponteiro', faz, x, y, folga: 5 / k(), shift: ev.shiftKey, alt: ev.altKey, ctrl: ev.ctrlKey || ev.metaKey });
  };
  const perto = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 9 / k();
  const formaDaMao = (q: P): string => {
    if (e().ferramenta) return e().ferramenta === 'texto' ? 'text' : 'crosshair';
    for (const a of e().alcas) {
      if (a.preso) continue;
      if (a.linha?.some((l) => perto(l, q)) || a.ajuste?.some((l) => perto(l, q))) return 'pointer';
      if (!e().texto && a.gira && perto(a.gira, q)) return 'grab';
      const i = a.cantos?.findIndex((l) => perto(l, q)) ?? -1;
      if (i >= 0) {
        const g = e().formas.find((f) => f.id === a.id)?.caixa.giro ?? 0;
        return MUDA[(i + Math.round(g / 45) + 8) % 8];
      }
    }
    const f = e().formas.findLast(({ caixa: c, some }) => !some && q[0] >= c.x && q[0] <= c.x + c.w && q[1] >= c.y && q[1] <= c.y + c.h);
    if (!f) return 'default';
    return e().texto?.id === f.id || f.tipo === 'espaco' ? 'text' : 'move';
  };
  const desce = (ev: PointerEvent) => {
    if (ev.button === 1) return;
    poeMenu(null);
    focaTeclado();
    if (ev.button === 2) return manda('menu', ev);
    palco.setPointerCapture(ev.pointerId);
    manda(ev.detail === 2 ? 'duplo' : ev.detail >= 3 ? 'triplo' : 'desce', ev);
  };
  const anda = (ev: PointerEvent) => {
    if (ev.buttons & 1) manda('arrasta', ev);
    else {
      poeCursor(formaDaMao(onde(ev.clientX, ev.clientY)));
      // Desenhar uma curva ponto a ponto pede o caminho do ponteiro solto.
      if (['curve', 'freeform'].includes(e().ferramenta)) manda('passa', ev);
    }
  };
  const roda = (ev: WheelEvent) => {
    if (!ev.ctrlKey) return;
    ev.preventDefault();
    p.poeZoom(Math.max(0.1, Math.min(6, k() * Math.exp(-ev.deltaY / 400))));
  };
  onMount(() => {
    palco.addEventListener('wheel', roda, { passive: false });
  });

  // ---- o teclado
  const antes = (ev: KeyboardEvent, letra: boolean) => {
    const solto = !e().texto && !e().sel.length;
    if (letra) {
      // Digitar com uma forma escolhida escreve nela.
      if (!e().texto && e().sel.length === 1 && ev.key !== ' ') p.o.gesto({ g: 'tecla', tecla: 'Enter' });
      return false;
    }
    if (ev.key === 'Escape' && e().ferramenta) p.o.gesto({ g: 'ferramenta', qual: '' });
    const d = solto
      ? (
          {
            ArrowDown: 'next',
            ArrowRight: 'next',
            PageDown: 'next',
            ArrowUp: 'previous',
            ArrowLeft: 'previous',
            PageUp: 'previous',
          } as Record<string, string>
        )[ev.key]
      : '';
    if (d) void p.o.manda(`slide.${d}`);
    return !!d;
  };
  const px = (n: number) => n / k();
  return (
    <div
      class="sl-palco"
      ref={palco}
      style={{ cursor: cursor() }}
      onMouseDown={guardaFoco}
      onPointerDown={desce}
      onPointerMove={anda}
      onPointerUp={(ev) => ev.button === 0 && manda('sobe', ev)}
      onPointerCancel={() => p.o.gesto({ g: 'larga' })}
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
        compoe
        nome={`Slide ${e().agora + 1} de ${e().slides.length}. ${e().slides[e().agora]?.titulo ?? ''}`}
        escreve={() => !!e().texto || e().sel.length > 0}
        temTrecho={() => !!e().texto?.trecho || e().sel.length > 0}
        antes={antes}
      />
      <div class="sl-centro" style={{ 'min-width': `${e().w * k() + RESPIRO * 2}px`, 'min-height': `${e().h * k() + RESPIRO * 2}px` }}>
        <Show
          when={e().slides.length}
          fallback={
            <button type="button" class="sl-vazio" onClick={() => void p.o.manda('slide.new', { layout: 'title' })}>
              Novo slide
            </button>
          }
        >
          <div
            class="sl-folha"
            classList={{ escondido: e().slides[e().agora]?.escondido }}
            ref={folha}
            style={{ width: `${e().w * k()}px`, height: `${e().h * k()}px` }}
          >
            <canvas ref={tela} aria-hidden="true" />
            <svg class="sl-marcas" viewBox={`0 0 ${e().w} ${e().h}`} style={{ '--u': px(1) }} aria-hidden="true">
              <For each={e().texto?.areas}>{(a) => <path class="sl-trecho" d={linha(a, true)} />}</For>
              <For each={e().celulas}>{(a) => <path class="sl-trecho" d={linha(a, true)} />}</For>
              <For each={e().guias}>
                {(g) => <path class="sl-guia" d={g.v ? `M${g.em} ${g.de}V${g.ate}` : `M${g.de} ${g.em}H${g.ate}`} />}
              </For>
              <Show when={!e().pontos.length}>
                <For each={e().alcas}>
                  {(a) => (
                    <>
                      <Show when={a.cantos}>
                        {(c) => (
                          <>
                            <path class="sl-caixa" classList={{ escreve: !!e().texto }} d={linha([c()[0], c()[2], c()[4], c()[6]], true)} />
                            <Show when={!a.preso && !e().arrasta}>
                              <Show when={!e().texto && a.gira}>
                                <path class="sl-caixa" d={linha([c()[1], a.gira!])} />
                                <circle class="sl-alca" cx={a.gira![0]} cy={a.gira![1]} r={px(5)} />
                              </Show>
                              <For each={c()}>
                                {(q) => (
                                  <rect class="sl-alca" x={q[0] - px(4)} y={q[1] - px(4)} width={px(8)} height={px(8)} rx={px(1.5)} />
                                )}
                              </For>
                            </Show>
                          </>
                        )}
                      </Show>
                      <For each={e().arrasta ? [] : a.ajuste}>{(q) => <circle class="sl-alca jeito" cx={q[0]} cy={q[1]} r={px(5)} />}</For>
                      <For each={a.linha}>{(q) => <circle class="sl-alca" cx={q[0]} cy={q[1]} r={px(5)} />}</For>
                    </>
                  )}
                </For>
              </Show>
              <For each={e().puxa}>
                {(l) => (
                  <>
                    <path class="sl-caixa" d={linha(l)} />
                    <circle class="sl-alca jeito" cx={l[1][0]} cy={l[1][1]} r={px(4)} />
                  </>
                )}
              </For>
              <For each={e().pontos}>
                {(q) => (
                  <rect class="sl-alca" classList={{ sel: q.sel }} x={q.p[0] - px(4)} y={q.p[1] - px(4)} width={px(8)} height={px(8)} />
                )}
              </For>
              <For each={e().encaixes}>{(q) => <circle class="sl-alca jeito" cx={q[0]} cy={q[1]} r={px(4)} />}</For>
              <Show when={e().traco.length > 1}>
                <path class="sl-caixa" d={linha(e().traco)} />
              </Show>
              <Show when={e().previa}>{(q) => <path class="sl-caixa" d={linha(q(), true)} />}</Show>
              <Show when={e().laco}>{(l) => <path class="sl-laco" d={`M${l()[0]} ${l()[1]}H${l()[2]}V${l()[3]}H${l()[0]}Z`} />}</Show>
              <Show when={comFoco() && !e().texto?.trecho && e().texto?.cursor} keyed>
                {(c) => <path class="sl-cursor" d={linha(c)} />}
              </Show>
            </svg>
          </div>
        </Show>
      </div>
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
