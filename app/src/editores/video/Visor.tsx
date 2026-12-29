// O visor: o quadro de agora, com as alcas para mexer no que esta escolhido, e os controles de tocar.
import { createEffect, createMemo, createSignal, For, on, onCleanup, onMount, Show } from 'solid-js';
import { BotaoIcone, Icone, Menu } from '../../partes';
import { param, relogio, type Inteiro, type Quad, type Quadro } from './filme';
import type { Mesa } from './mesa';
import { FORMATOS } from './nomes';

const par = (v: unknown): [number, number] | null =>
  Array.isArray(v) && Number.isFinite(v[0]) && Number.isFinite(v[1]) ? [v[0] as number, v[1] as number] : null;
/** O contorno do clipe na tela do filme. Texto e forma vem prontos do motor; imagem se calcula pela posicao dela. */
export const contorno = (c: Inteiro | null): Quad | null => {
  if (!c) return null;
  if (c.camadas) {
    const q = c.camadas.flatMap((x) => x.quad ?? []);
    if (!q.length) return null;
    if (c.camadas.length === 1) return q as Quad;
    const [x, y] = [q.map((p) => p[0]), q.map((p) => p[1])];
    const [a, b, d, f] = [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)];
    return [
      [a, b],
      [d, b],
      [d, f],
      [a, f],
    ];
  }
  const pos = par(param(c, 'motion', 'position')?.valor),
    apoio = par(param(c, 'motion', 'anchor')?.valor) ?? [c.w / 2, c.h / 2];
  if (!pos || !c.w) return null;
  const e = +(param(c, 'motion', 'scale')?.valor ?? 100) / 100,
    ex = param(c, 'motion', 'uniform_scale')?.valor === false ? +(param(c, 'motion', 'scale_width')?.valor ?? 100) / 100 : e,
    g = (+(param(c, 'motion', 'rotation')?.valor ?? 0) * Math.PI) / 180;
  return (
    [
      [0, 0],
      [c.w, 0],
      [c.w, c.h],
      [0, c.h],
    ] as Quad
  ).map(([x, y]) => {
    const [a, b] = [(x - apoio[0]) * ex, (y - apoio[1]) * e];
    return [pos[0] + a * Math.cos(g) - b * Math.sin(g), pos[1] + a * Math.sin(g) + b * Math.cos(g)];
  });
};
const dentro = (q: Quad, x: number, y: number) => {
  let r = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++)
    if (q[i][1] > y !== q[j][1] > y && x < ((q[j][0] - q[i][0]) * (y - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0]) r = !r;
  return r;
};
/** Em qual efeito e parametro mora a posicao desse clipe. */
export const lugarDe = (c: Inteiro) => {
  const f = c.efeitos.find((e) => e.id === 'graphic_text' || e.id === 'graphic_shape');
  return f ? f.id : 'motion';
};

export function Visor(p: { m: Mesa; edita: () => void }) {
  const m = p.m;
  let palco!: HTMLDivElement, tela!: HTMLCanvasElement;
  const [cabe, poeCabe] = createSignal({ w: 1, h: 1 }),
    [guias, poeGuias] = createSignal<{ x?: number; y?: number }>({}),
    [area, poeArea] = createSignal(false),
    [cheia, poeCheia] = createSignal(false),
    [nitidez, poeNitidez] = createSignal(1),
    [previa, poePrevia] = createSignal<Quad | null>(null);
  const e = () => m.e()!;
  const tam = createMemo(() => {
    const k = Math.min(cabe().w / e().w, cabe().h / e().h);
    return { w: Math.max(1, Math.floor(e().w * k)), h: Math.max(1, Math.floor(e().h * k)), k };
  });
  const pinta = (q: Quadro) => {
    if (tela.width !== q.w || tela.height !== q.h) {
      tela.width = q.w;
      tela.height = q.h;
    }
    tela.getContext('2d')!.putImageData(new ImageData(q.px as Uint8ClampedArray<ArrayBuffer>, q.w, q.h), 0, 0);
  };
  onMount(() => {
    const o = new ResizeObserver(([r]) => poeCabe({ w: r.contentRect.width - 24, h: r.contentRect.height - 24 }));
    o.observe(palco);
    onCleanup(() => o.disconnect());
    const f = () => poeCheia(document.fullscreenElement === palco.parentElement);
    document.addEventListener('fullscreenchange', f);
    onCleanup(() => document.removeEventListener('fullscreenchange', f));
  });
  // Desenha do tamanho em que aparece. Tocando, nao passa de meio quadro, para o som e a imagem andarem juntos.
  const escala = () => {
    const k = tam().k * Math.min(2, devicePixelRatio) * nitidez();
    return Math.max(0.08, Math.min(m.tocando() ? 0.5 : 1, k));
  };
  createEffect(on([() => tam().w, nitidez], () => m.poeMostra({ pinta, escala })));
  onCleanup(() => m.poeMostra(null));

  const quad = createMemo(() => {
    const c = m.primeiro(),
      i = m.inteiro();
    if (!c || !i || i.id !== c.id || c.tipo === 'som' || c.tipo === 'ajuste' || m.tocando()) return null;
    if (m.agora() < c.de || m.agora() >= c.de + c.dura) return null;
    return contorno(i);
  });
  const mostraQuad = () => previa() ?? quad();
  const aqui = (x: PointerEvent | MouseEvent): [number, number] => {
    const r = tela.getBoundingClientRect();
    return [(x.clientX - r.left) / tam().k, (x.clientY - r.top) / tam().k];
  };
  /** Quem esta debaixo do ponteiro, de cima para baixo. */
  const quemEsta = async (x: number, y: number) => {
    for (const t of [...e().video].reverse()) {
      if (t.some) continue;
      const c = t.clipes.find((k) => !k.some && m.agora() >= k.de && m.agora() < k.de + k.dura);
      if (!c || c.tipo === 'ajuste') continue;
      const i = await m.fala<Inteiro>('clipe', { id: c.id, quadro: Math.round(m.agora()) });
      const q = contorno(i);
      if (q && dentro(q, x, y)) return { c, i, q };
    }
    return null;
  };
  const arrasta = (ev: PointerEvent, mexe: (x: PointerEvent) => void, fim: (andou: boolean) => void) => {
    const x0 = ev.clientX,
      y0 = ev.clientY;
    let andou = false;
    const anda = (x: PointerEvent) => {
      if (!andou && Math.hypot(x.clientX - x0, x.clientY - y0) < 3) return;
      andou = true;
      mexe(x);
    };
    palco.setPointerCapture(ev.pointerId);
    palco.addEventListener('pointermove', anda);
    palco.addEventListener(
      'pointerup',
      () => {
        palco.removeEventListener('pointermove', anda);
        fim(andou);
      },
      { once: true },
    );
  };
  let vez = 0;
  const move = (ev: PointerEvent, i: Inteiro, q: Quad) => {
    const [x0, y0] = aqui(ev),
      ef = lugarDe(i),
      base = par(param(i, ef, 'position')?.valor);
    if (!base) return;
    const meio = [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2],
      k = `mexe${++vez}`;
    arrasta(
      ev,
      (x) => {
        const [a, b] = aqui(x);
        let [dx, dy] = [a - x0, b - y0];
        if (x.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0);
        const g: { x?: number; y?: number } = {},
          perto = 8 / tam().k;
        if (Math.abs(meio[0] + dx - e().w / 2) < perto) [dx, g.x] = [e().w / 2 - meio[0], e().w / 2];
        if (Math.abs(meio[1] + dy - e().h / 2) < perto) [dy, g.y] = [e().h / 2 - meio[1], e().h / 2];
        poeGuias(g);
        poePrevia(q.map(([u, v]) => [u + dx, v + dy]));
        m.ajusta(ef, 'position', [Math.round(base[0] + dx), Math.round(base[1] + dy)], k);
      },
      () => {
        poeGuias({});
        poePrevia(null);
      },
    );
  };
  const aperta = async (ev: PointerEvent) => {
    if (ev.button || m.tocando() || (ev.target as HTMLElement).closest('.alca')) return;
    const [x, y] = aqui(ev),
      ja = quad(),
      i = m.inteiro();
    if (ja && i && dentro(ja, x, y)) return move(ev, i, ja);
    const q = await quemEsta(x, y);
    if (!q) return m.poeSel({ clipes: [], troca: null, fala: null });
    m.escolhe([q.c.id]);
    if (ev.buttons) move(ev, q.i, q.q);
  };
  const cresce = (ev: PointerEvent) => {
    ev.stopPropagation();
    const i = m.inteiro(),
      q = quad();
    if (!i || !q) return;
    const ef = lugarDe(i),
      base = +(param(i, ef, 'scale')?.valor ?? 100),
      [cx, cy] = [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2],
      [x0, y0] = aqui(ev),
      d0 = Math.max(1, Math.hypot(x0 - cx, y0 - cy)),
      pos = par(param(i, ef, 'position')?.valor),
      k = `cresce${++vez}`;
    arrasta(
      ev,
      (x) => {
        const [a, b] = aqui(x),
          f = Math.max(0.02, Math.hypot(a - cx, b - cy) / d0);
        poePrevia(q.map(([u, v]) => [cx + (u - cx) * f, cy + (v - cy) * f]));
        m.ajusta(ef, 'scale', +(base * f).toFixed(1), k);
        // O texto cresce a partir do ponto de apoio dele; a posicao acompanha para o meio ficar parado.
        if (pos && ef !== 'motion') m.ajusta(ef, 'position', [cx + (pos[0] - cx) * f, cy + (pos[1] - cy) * f], k);
      },
      () => poePrevia(null),
    );
  };
  const gira = (ev: PointerEvent) => {
    ev.stopPropagation();
    const i = m.inteiro(),
      q = quad();
    if (!i || !q) return;
    const ef = lugarDe(i),
      base = +(param(i, ef, 'rotation')?.valor ?? 0),
      [cx, cy] = [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2],
      [x0, y0] = aqui(ev),
      a0 = Math.atan2(y0 - cy, x0 - cx),
      pos = par(param(i, ef, 'position')?.valor),
      k = `gira${++vez}`;
    arrasta(
      ev,
      (x) => {
        const [a, b] = aqui(x);
        let g = base + ((Math.atan2(b - cy, a - cx) - a0) * 180) / Math.PI;
        // Perto de reto, fica reto. Com Shift anda de 15 em 15.
        const passo = x.shiftKey ? 15 : 90,
          reto = Math.round(g / passo) * passo;
        if (x.shiftKey || Math.abs(g - reto) < 3) g = reto;
        const r = ((g - base) * Math.PI) / 180,
          vira = ([u, v]: [number, number]): [number, number] => [
            cx + (u - cx) * Math.cos(r) - (v - cy) * Math.sin(r),
            cy + (u - cx) * Math.sin(r) + (v - cy) * Math.cos(r),
          ];
        poePrevia(q.map(vira));
        m.ajusta(ef, 'rotation', +(((((g + 180) % 360) + 360) % 360) - 180).toFixed(1), k);
        if (pos && ef !== 'motion') m.ajusta(ef, 'position', vira(pos), k);
      },
      () => poePrevia(null),
    );
  };
  const formato = () => FORMATOS.find((f) => f[2] * e().h === f[3] * e().w)?.[0] ?? `${e().w} × ${e().h}`;
  const pontos = () =>
    mostraQuad()
      ?.map(([x, y]) => `${x * tam().k},${y * tam().k}`)
      .join(' ');
  const topo = () => {
    const q = mostraQuad()!;
    const [x, y] = [(q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2],
      [cx, cy] = [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2],
      d = Math.max(1, Math.hypot(x - cx, y - cy)),
      f = 24 / tam().k / d;
    return [x + (x - cx) * f, y + (y - cy) * f];
  };

  return (
    <section class="vd-visor" aria-label="Visor" classList={{ cheia: cheia() }}>
      <div
        class="vd-palco"
        ref={palco}
        onPointerDown={(x) => void aperta(x)}
        onDblClick={() => m.primeiro()?.tipo === 'texto' && p.edita()}
      >
        <div class="vd-folha" style={{ width: `${tam().w}px`, height: `${tam().h}px` }}>
          <canvas ref={tela} aria-label={`Quadro em ${relogio(m.agora(), m.fps())}`} />
          <Show when={area()}>
            <span class="vd-segura" aria-hidden="true" />
          </Show>
          <Show when={guias().x !== undefined}>
            <span class="guia-ed" style={{ left: '50%', top: '0', bottom: '0', width: '1px' }} />
          </Show>
          <Show when={guias().y !== undefined}>
            <span class="guia-ed" style={{ top: '50%', left: '0', right: '0', height: '1px' }} />
          </Show>
          <Show when={mostraQuad()}>
            {(q) => (
              <>
                <svg class="vd-contorno" aria-hidden="true">
                  <polygon points={pontos()} />
                </svg>
                <For each={[0, 1, 2, 3]}>
                  {(i) => (
                    <span
                      class="alca"
                      style={{
                        left: `${q()[i][0] * tam().k}px`,
                        top: `${q()[i][1] * tam().k}px`,
                        cursor: i % 2 ? 'nesw-resize' : 'nwse-resize',
                      }}
                      onPointerDown={cresce}
                    />
                  )}
                </For>
                <span
                  class="alca vd-giro"
                  title="Girar"
                  style={{ left: `${topo()[0] * tam().k}px`, top: `${topo()[1] * tam().k}px` }}
                  onPointerDown={gira}
                />
              </>
            )}
          </Show>
        </div>
      </div>
      <div class="vd-toca" role="toolbar" aria-label="Tocar">
        <span class="vd-hora num">
          <strong>{relogio(m.agora(), m.fps())}</strong>
          <span class="fraco vd-total"> / {relogio(e().dura, m.fps())}</span>
        </span>
        <span class="vd-meio">
          <BotaoIcone n="volta" nome="Um quadro para trás (←)" disabled={!e().dura} onClick={() => m.vai(m.agora() - 1)} />
          <button
            type="button"
            class="vd-play"
            aria-label={m.tocando() ? 'Pausar (Espaço)' : 'Tocar (Espaço)'}
            title={m.tocando() ? 'Pausar (Espaço)' : 'Tocar (Espaço)'}
            disabled={!e().dura}
            onClick={m.toca}
          >
            <Icone n={m.tocando() ? 'pausa' : 'roda'} t={20} />
          </button>
          <BotaoIcone n="lado" nome="Um quadro para a frente (→)" disabled={!e().dura} onClick={() => m.vai(m.agora() + 1)} />
        </span>
        <span class="vd-fim">
          <span class="vd-volume">
            <BotaoIcone
              n={m.volume() ? 'altoFalante' : 'mudo'}
              nome={m.volume() ? 'Calar a prévia' : 'Ouvir a prévia'}
              onClick={() => m.poeVolume(m.volume() ? 0 : 1)}
            />
            <input
              type="range"
              aria-label="Volume da prévia"
              min={0}
              max={1}
              step={0.02}
              value={m.volume()}
              onInput={(x) => m.poeVolume(+x.currentTarget.value)}
            />
          </span>
          <Menu
            nome="Formato do vídeo"
            classe="vd-formato"
            itens={FORMATOS.map(([n, d, w, h]) => ({
              nome: `${n}  ${d}`,
              certo: w * e().h === h * e().w,
              faz: () => void m.manda('sequence.settings', { width: w, height: h, scaleMotion: true }),
            }))}
          >
            {formato()}
          </Menu>
          <Menu
            nome="Prévia"
            n="ajustes"
            itens={[
              { nome: 'Área segura do Reels', certo: area(), faz: () => poeArea(!area()) },
              { nome: 'Nitidez da prévia', titulo: true, faz: () => {} },
              { nome: 'Boa', certo: nitidez() === 1, faz: () => poeNitidez(1) },
              { nome: 'Rápida', certo: nitidez() === 0.5, faz: () => poeNitidez(0.5) },
            ]}
          />
          <BotaoIcone
            n="inteira"
            nome={cheia() ? 'Sair da tela cheia (Esc)' : 'Tela cheia'}
            onClick={() => void (cheia() ? document.exitFullscreen() : palco.parentElement!.requestFullscreen())}
          />
        </span>
      </div>
    </section>
  );
}
