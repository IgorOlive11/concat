// As folhas do PDF e o que se faz sobre elas com a mao: escolher texto, comentar, preencher, assinar e trocar palavras.
import { tinta } from '../midia';
import { createEffect, createMemo, createResource, createSignal, For, Index, on, onCleanup, onMount, Show } from 'solid-js';
import { pergunta } from '../../partes';
import { poeNaTela, type Oficina } from '../oficina';
import { pedeAssinatura } from './Assinatura';
import type { Caixa, Campo, Estado, Linha, Modo, Pagina, Paragrafo, Posto } from './nomes';

type P = [number, number];
const RESPIRO = 24;
const lugar = (r: Caixa, k: number) => ({
  left: `${r[0] * k}px`,
  top: `${r[1] * k}px`,
  width: `${(r[2] - r[0]) * k}px`,
  height: `${(r[3] - r[1]) * k}px`,
});
const regua = document.createElement('canvas').getContext('2d')!;
/** Quanto esticar a letra invisivel para ela cobrir a linha desenhada. */
const estica = (l: Linha) => {
  regua.font = `${l.rect[3] - l.rect[1]}px sans-serif`;
  return (l.rect[2] - l.rect[0]) / Math.max(1, regua.measureText(l.text).width);
};

export function Folhas(p: {
  o: Oficina<Estado>;
  zoom: number | null;
  poeZoom: (z: number | null) => void;
  poeEscala: (k: number) => void;
  modo: Modo;
  poeModo: (m: Modo) => void;
  cor: string;
  sel: { page: number; index: number } | null;
  poeSel: (s: { page: number; index: number } | null) => void;
  vista: (n: number) => void;
  vai: () => number;
  achados: { page: number; rects: Caixa[] }[];
  qual: number;
}) {
  let palco!: HTMLDivElement;
  const e = () => p.o.e()!;
  const [largo, poeLargo] = createSignal(800);
  const maior = createMemo(() => Math.max(...e().paginas.map((q) => q.width)));
  const k = createMemo(() => p.zoom ?? Math.min(1.9, Math.max(0.25, (largo() - RESPIRO * 2) / maior())));
  createEffect(() => p.poeEscala(k()));
  onMount(() => {
    const o = new ResizeObserver(([r]) => poeLargo(r.contentRect.width));
    o.observe(palco);
    onCleanup(() => o.disconnect());
    palco.addEventListener(
      'wheel',
      (ev) => {
        if (!ev.ctrlKey) return;
        ev.preventDefault();
        p.poeZoom(Math.max(0.2, Math.min(5, k() * Math.exp(-ev.deltaY / 400))));
      },
      { passive: false },
    );
  });
  createEffect(on(p.vai, (n) => palco.querySelector(`[data-n="${n}"]`)?.scrollIntoView({ block: 'start' }), { defer: true }));
  const rola = () => {
    const meio = palco.scrollTop + palco.clientHeight / 3;
    const f = [...palco.querySelectorAll<HTMLElement>('.pd-folha')].findLast((x) => x.offsetTop <= meio);
    if (f) p.vista(+f.dataset.n!);
  };

  function Folha(q: { g: Pagina }) {
    let tela!: HTMLCanvasElement, caixa!: HTMLDivElement;
    const n = () => q.g.page;
    const [vista, poeVista] = createSignal(false),
      [traco, poeTraco] = createSignal<P[]>([]),
      [escreve, poeEscreve] = createSignal<Paragrafo | null>(null),
      [novo, poeNovo] = createSignal<P | null>(null);
    const pinta = p.o.pintor((d) => poeNaTela(tela, d));
    onMount(() => {
      const o = new IntersectionObserver((v) => poeVista(v.at(-1)!.isIntersecting), { root: palco, rootMargin: '300px' });
      o.observe(caixa);
      onCleanup(() => o.disconnect());
    });
    createEffect(
      on(
        [vista, () => e().versao, () => Math.min(4, k() * devicePixelRatio), n],
        ([v, , escala, x]) => v && void pinta({ n: x - 1, escala }),
      ),
    );
    const chave = () => vista() && { page: n(), v: e().versao };
    const [linhas] = createResource(
      () => (p.modo === 'ler' || p.modo === 'marca') && chave(),
      (c) =>
        p.o
          .pergunta<{ lines: Linha[] }>('text_lines', { page: c.page })
          .then((x) => x.lines)
          .catch(() => [] as Linha[]),
    );
    const [paragrafos] = createResource(
      () => p.modo === 'editar' && chave(),
      (c) =>
        p.o
          .pergunta<{ paragraphs: Paragrafo[] }>('text_paragraphs', { page: c.page })
          .then((x) => x.paragraphs)
          .catch(() => [] as Paragrafo[]),
    );
    const ponto = (ev: PointerEvent): P => {
      const r = caixa.getBoundingClientRect();
      return [(ev.clientX - r.left) / k(), (ev.clientY - r.top) / k()];
    };
    const comenta = (x: Record<string, unknown>) => p.o.manda('comment_add', { page: n(), color: p.cor, author: 'Concat', ...x });
    /** O trecho escolhido com o mouse vira marca-texto: cada linha com o seu retangulo. */
    const marca = async () => {
      const s = getSelection();
      if (!s || s.isCollapsed) return;
      const f = caixa.getBoundingClientRect();
      const quads = [...s.getRangeAt(0).getClientRects()]
        .filter((r) => r.width > 1 && r.height > 1 && r.top < f.bottom && r.bottom > f.top)
        .map((r) => [(r.left - f.left) / k(), (r.top - f.top) / k(), (r.right - f.left) / k(), (r.bottom - f.top) / k()])
        .map(([a, b, c, d]) => [a, b, c, b, a, d, c, d]);
      s.removeAllRanges();
      if (quads.length) await comenta({ type: 'highlight', quads });
    };
    const desce = async (ev: PointerEvent) => {
      if (ev.button || (ev.target as HTMLElement).closest('input, textarea, select, button')) return;
      p.poeSel(null);
      // Clicar fora termina o texto que estava sendo escrito, e nada mais.
      if (novo()) return (document.activeElement as HTMLElement | null)?.blur();
      if (p.modo === 'ler' || p.modo === 'marca' || p.modo === 'editar') return;
      const a = ponto(ev);
      if (p.modo === 'nota') {
        ev.preventDefault();
        const contents = await pergunta({ titulo: 'Nota', campo: 'Texto', longo: true, sim: 'Pôr' });
        if (contents) await comenta({ type: 'note', at: a, contents });
        return;
      }
      if (p.modo === 'texto') {
        ev.preventDefault();
        return void poeNovo(a);
      }
      if (p.modo === 'assinar') {
        ev.preventDefault();
        const x = await pedeAssinatura();
        if (x) await p.o.manda('fill_sign_add', { page: n(), type: 'signature', at: a, ...x });
        return;
      }
      poeTraco([a]);
      caixa.setPointerCapture(ev.pointerId);
    };
    const move = (ev: PointerEvent) => {
      if (!traco().length) return;
      const b = ponto(ev);
      poeTraco((t) => (p.modo === 'caneta' ? [...t, b] : [t[0], b]));
    };
    const sobe = async () => {
      if (p.modo === 'marca') return marca();
      const t = traco();
      poeTraco([]);
      if (t.length < 2 || Math.hypot(t.at(-1)![0] - t[0][0], t.at(-1)![1] - t[0][1]) < 3) {
        if (p.modo !== 'caneta' || t.length < 4) return;
      }
      const [a, b] = [t[0], t.at(-1)!],
        rect = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
      if (p.modo === 'caneta') await comenta({ type: 'ink', strokes: [t], width: 2 });
      if (p.modo === 'retangulo') await comenta({ type: 'rectangle', rect, width: 2 });
      if (p.modo === 'seta') await comenta({ type: 'arrow', from: a, to: b, width: 2 });
      if (p.modo === 'tarja') await p.o.manda('redact_mark', { page: n(), rect });
    };
    const campos = createMemo(() => e().campos.filter((c) => c.page === n() && c.rect && !['button', 'signature'].includes(c.type)));
    const caixaDoTraco = (): Caixa | null => {
      const t = traco();
      return t.length > 1
        ? [Math.min(t[0][0], t[1][0]), Math.min(t[0][1], t[1][1]), Math.max(t[0][0], t[1][0]), Math.max(t[0][1], t[1][1])]
        : null;
    };
    return (
      <div
        class="pp-folha pd-folha"
        classList={{ mira: !['ler', 'marca', 'editar'].includes(p.modo) }}
        data-n={n()}
        ref={caixa}
        style={{ width: `${q.g.width * k()}px`, height: `${q.g.height * k()}px` }}
        onPointerDown={(ev) => void desce(ev)}
        onPointerMove={move}
        onPointerUp={() => void sobe()}
      >
        <canvas ref={tela} aria-hidden="true" />
        <Show when={(p.modo === 'ler' || p.modo === 'marca') && linhas()?.length}>
          <div class="pd-letras">
            <For each={linhas()}>
              {(l) => (
                <span
                  style={{
                    left: `${l.rect[0] * k()}px`,
                    top: `${l.rect[1] * k()}px`,
                    'font-size': `${(l.rect[3] - l.rect[1]) * k()}px`,
                    transform: `scaleX(${estica(l)})`,
                  }}
                >
                  {l.text}
                  <br />
                </span>
              )}
            </For>
          </div>
        </Show>
        <For each={p.achados}>
          {(a, i) => (
            <Show when={a.page === n()}>
              <For each={a.rects}>{(r) => <span class="pd-achado" classList={{ agora: i() === p.qual }} style={lugar(r, k())} />}</For>
            </Show>
          )}
        </For>
        <Show when={p.modo === 'ler'}>
          <For each={e().comentarios.filter((c) => c.page === n())}>
            {(c) => (
              <button
                type="button"
                class="pd-comentario"
                classList={{ sel: p.sel?.page === c.page && p.sel?.index === c.index, nota: c.type === 'Text' }}
                style={lugar(c.rect, k())}
                aria-label={`Comentário: ${c.contents || c.type}`}
                title={c.contents}
                onClick={() => p.poeSel({ page: c.page, index: c.index })}
              />
            )}
          </For>
          <Index each={campos()}>{(c) => <CampoNaFolha o={p.o} c={c()} k={k()} />}</Index>
          <For each={e().postos.filter((c) => c.page === n())}>{(c) => <PostoNaFolha o={p.o} c={c} k={k()} />}</For>
        </Show>
        <Show when={p.modo === 'editar'}>
          <For each={(paragrafos() ?? []).filter((x) => !x.clipping)}>
            {(x) => (
              <Show when={escreve() !== x}>
                <button
                  type="button"
                  class="pd-paragrafo"
                  style={lugar(x.rect, k())}
                  aria-label={x.text.slice(0, 80)}
                  onClick={() => poeEscreve(x)}
                />
              </Show>
            )}
          </For>
          <Show when={escreve()} keyed>
            {(x) => (
              <Escrita
                rect={x.rect}
                k={k()}
                tamanho={x.size}
                texto={x.editor_text || x.text}
                fim={async (t) => {
                  poeEscreve(null);
                  if (t !== null && t !== (x.editor_text || x.text))
                    await p.o.manda('text_edit', { page: n(), paragraph: x.paragraph, text: t });
                }}
              />
            )}
          </Show>
        </Show>
        <Show when={novo()} keyed>
          {(a) => (
            <Escrita
              rect={[a[0], a[1], Math.min(q.g.width - 10, a[0] + 220), a[1] + 20]}
              k={k()}
              tamanho={12}
              texto=""
              fim={async (t) => {
                poeNovo(null);
                p.poeModo('ler');
                if (t?.trim())
                  await p.o.manda('page_add_text', {
                    page: n(),
                    text: t,
                    at: a,
                    width: Math.min(220, q.g.width - 10 - a[0]),
                    size: 12,
                    color: p.cor === tinta('gold') ? tinta('black') : p.cor,
                  });
              }}
            />
          )}
        </Show>
        <Show when={traco().length > 1}>
          <svg class="sl-marcas" viewBox={`0 0 ${q.g.width} ${q.g.height}`} aria-hidden="true">
            <Show
              when={p.modo === 'caneta' || p.modo === 'seta'}
              fallback={
                <rect
                  x={caixaDoTraco()![0]}
                  y={caixaDoTraco()![1]}
                  width={caixaDoTraco()![2] - caixaDoTraco()![0]}
                  height={caixaDoTraco()![3] - caixaDoTraco()![1]}
                  fill={p.modo === 'tarja' ? 'black' : 'none'}
                  fill-opacity="0.5"
                  stroke={p.modo === 'tarja' ? 'black' : p.cor}
                  stroke-width={2}
                />
              }
            >
              <polyline
                points={traco()
                  .map((t) => t.join(','))
                  .join(' ')}
                fill="none"
                stroke={p.cor}
                stroke-width={2}
              />
            </Show>
          </svg>
        </Show>
      </div>
    );
  }
  return (
    <div class="pp-palco pd-palco" ref={palco} tabindex="0" aria-label="Páginas do PDF" onScroll={rola}>
      <Index each={e().paginas}>{(g) => <Folha g={g()} />}</Index>
    </div>
  );
}
/** Um texto sendo escrito em cima da folha. Enter com Ctrl ou sair grava; Esc desiste. */
function Escrita(p: { rect: Caixa; k: number; tamanho: number; texto: string; fim: (t: string | null) => void }) {
  let campo!: HTMLTextAreaElement,
    feito = false;
  const fim = (t: string | null) => {
    if (feito) return;
    feito = true;
    p.fim(t);
  };
  const cresce = () => {
    campo.style.height = 'auto';
    campo.style.height = `${campo.scrollHeight}px`;
  };
  onMount(() => {
    campo.focus();
    cresce();
  });
  return (
    <textarea
      ref={campo}
      class="pd-escrita"
      aria-label="Texto"
      value={p.texto}
      style={{
        left: `${p.rect[0] * p.k - 3}px`,
        top: `${p.rect[1] * p.k - 3}px`,
        width: `${(p.rect[2] - p.rect[0]) * p.k + 12}px`,
        'font-size': `${p.tamanho * p.k}px`,
      }}
      onInput={cresce}
      onBlur={() => fim(campo.value)}
      onKeyDown={(ev) => {
        if (ev.key === 'Escape') fim(null);
        else if (ev.key === 'Enter' && ev.ctrlKey) fim(campo.value);
        else return;
        ev.preventDefault();
        ev.stopPropagation();
      }}
    />
  );
}
function CampoNaFolha(p: { o: Oficina<Estado>; c: Campo; k: number }) {
  const muda = (v: unknown) => void p.o.manda('form_fill', { values: { [p.c.name]: v } });
  const nome = () => p.c.tooltip || p.c.name;
  const opcoes = () => (p.c.options ?? []).map((x) => (typeof x === 'string' ? { export: x, label: x } : x));
  return (
    <Show when={!p.c.read_only}>
      <Show
        when={p.c.type === 'checkbox' || p.c.type === 'radio'}
        fallback={
          <Show
            when={p.c.type === 'combo' || p.c.type === 'list'}
            fallback={
              <textarea
                class="pd-campo"
                aria-label={nome()}
                required={p.c.required}
                value={String(p.c.value ?? '')}
                style={{ ...lugar(p.c.rect!, p.k), 'font-size': `${Math.min(12, (p.c.rect![3] - p.c.rect![1]) * 0.7) * p.k}px` }}
                onKeyDown={(ev) => ev.key === 'Enter' && !ev.shiftKey && !p.c.multiline && (ev.preventDefault(), ev.currentTarget.blur())}
                onChange={(ev) => muda(ev.currentTarget.value)}
              />
            }
          >
            <select class="pd-campo" aria-label={nome()} style={lugar(p.c.rect!, p.k)} onChange={(ev) => muda(ev.currentTarget.value)}>
              <For each={opcoes()}>
                {(x) => (
                  <option value={x.export} selected={x.export === p.c.value}>
                    {x.label}
                  </option>
                )}
              </For>
            </select>
          </Show>
        }
      >
        <button
          type="button"
          class="pd-campo pd-marcavel"
          role={p.c.type as 'checkbox' | 'radio'}
          aria-checked={!!p.c.value}
          aria-label={nome()}
          style={lugar(p.c.rect!, p.k)}
          onClick={() => muda(p.c.type === 'checkbox' ? !p.c.value : { widget: 1 })}
        />
      </Show>
    </Show>
  );
}
/** O texto ou a imagem que a pessoa pos: arrasta para mudar de lugar, Delete tira. */
function PostoNaFolha(p: { o: Oficina<Estado>; c: Posto; k: number }) {
  const [d, poeD] = createSignal<P>([0, 0]);
  const r = (): Caixa => [p.c.rect[0] + d()[0], p.c.rect[1] + d()[1], p.c.rect[2] + d()[0], p.c.rect[3] + d()[1]];
  let x0 = 0,
    y0 = 0;
  return (
    <button
      type="button"
      class="pd-posto"
      aria-label={p.c.text ?? 'Imagem'}
      style={lugar(r(), p.k)}
      onPointerDown={(ev) => {
        ev.stopPropagation();
        x0 = ev.clientX;
        y0 = ev.clientY;
        ev.currentTarget.setPointerCapture(ev.pointerId);
      }}
      onPointerMove={(ev) => ev.buttons & 1 && poeD([(ev.clientX - x0) / p.k, (ev.clientY - y0) / p.k])}
      onPointerUp={() => {
        if (Math.hypot(...d()) > 1) void p.o.manda('content_update', { page: p.c.page, index: p.c.index, rect: r() });
      }}
      onKeyDown={(ev) => {
        if (ev.key !== 'Delete' && ev.key !== 'Backspace') return;
        ev.preventDefault();
        void p.o.manda('content_delete', { page: p.c.page, index: p.c.index });
      }}
    />
  );
}
