// A area onde se mexe com o mouse: escolher, arrastar, esticar, girar e escrever. Imagem, slide e video usam este mesmo palco.
import { createEffect, createMemo, createSignal, For, on, onCleanup, onMount, Show } from 'solid-js';
import { falha, loja } from '../loja';
import { alturaTexto, carregaTudo, estiloFonte, alturaLinha, guardaMidia, novoId, pintaCena, type Cena, type Item } from './cena';
import { cruza, dentro, encosta, envolve, estica, type Caixa, type Guia } from './guias';

const ALCAS: [number, number][] = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
];
const CURSOR = ['ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize'];
let copiados: Item[] = [];

type Props = {
  cena: Cena;
  sel: string[];
  escolhe: (ids: string[]) => void;
  /** Troca os itens. Mesmo `junta` em seguida vale um desfazer so. */
  muda: (f: (v: Item[]) => Item[], junta?: string) => void;
  /** Pinta no lugar do desenho padrao. O video usa para mostrar o quadro do instante. */
  pinta?: (c: CanvasRenderingContext2D, escala: number, fora?: string) => unknown;
  nome: string;
  solta?: (arquivos: { caminho: string }[], x: number, y: number) => void;
};

export function Palco(p: Props) {
  const [escala, poeEscala] = createSignal(1);
  const [zoom, poeZoom] = createSignal(0);
  const [guias, poeGuias] = createSignal<Guia[]>([]);
  const [laco, poeLaco] = createSignal<Caixa | null>(null);
  const [escrevendo, escreve] = createSignal('');
  const [previa, poePrevia] = createSignal<Map<string, Partial<Item>> | null>(null);
  let fora!: HTMLDivElement;
  let folha!: HTMLDivElement;
  let tela!: HTMLCanvasElement;
  const projeto = loja.projeto;

  // Enquanto a pessoa arrasta, so a previa muda. O documento recebe o resultado quando ela solta.
  const itens = createMemo(() => {
    const m = previa();
    return m ? p.cena.itens.map((i) => (m.has(i.id) ? { ...i, ...m.get(i.id) } : i)) : p.cena.itens;
  });
  const escolhidos = createMemo(() => itens().filter((i) => p.sel.includes(i.id)));
  const pinta = () => {
    const d = Math.min(3, devicePixelRatio || 1) * escala();
    const w = Math.max(1, Math.round(p.cena.w * d));
    const h = Math.max(1, Math.round(p.cena.h * d));
    if (tela.width !== w || tela.height !== h) {
      tela.width = w;
      tela.height = h;
    }
    const c = tela.getContext('2d')!;
    if (p.pinta) p.pinta(c, d, escrevendo() || undefined);
    else pintaCena(c, { ...p.cena, itens: itens() }, projeto, d, escrevendo() || undefined);
  };
  let pedido = 0;
  const agenda = () => {
    // Tocando, cada quadro pede outro: cancelar o que ja vinha faria a tela nunca pintar.
    pedido ||= requestAnimationFrame(() => {
      pedido = 0;
      pinta();
    });
  };
  createEffect(() => {
    itens();
    void p.cena.fundo;
    void p.cena.w;
    void p.cena.h;
    escala();
    escrevendo();
    void p.pinta;
    agenda();
  });
  const fontes = createMemo(() => p.cena.itens.map((i) => `${i.src ?? ''}|${i.tipo === 'texto' ? estiloFonte(i) : ''}`).join());
  createEffect(on(fontes, () => void carregaTudo(projeto, p.cena.itens).then(agenda)));

  const mede = () => {
    const [w, h] = [fora.clientWidth - 30, fora.clientHeight - 30];
    if (w > 0 && h > 0) poeEscala(zoom() || Math.min(w / p.cena.w, h / p.cena.h));
  };
  createEffect(() => {
    void p.cena.w;
    void p.cena.h;
    zoom();
    mede();
  });
  onMount(() => {
    const o = new ResizeObserver(mede);
    o.observe(fora);
    onCleanup(() => {
      o.disconnect();
      cancelAnimationFrame(pedido);
    });
  });

  const ponto = (e: MouseEvent, r = folha.getBoundingClientRect()) => ({
    x: (e.clientX - r.left) / escala(),
    y: (e.clientY - r.top) / escala(),
  });
  const acha = (x: number, y: number) =>
    [...itens()].reverse().find((i) => !i.oculto && !i.preso && dentro(i, x, y, i.forma === 'linha' ? 8 / escala() : 0));
  const aplica = (junta?: string) => {
    const m = previa();
    poeGuias([]);
    if (!m) return;
    p.muda((v) => v.map((i) => (m.has(i.id) ? { ...i, ...m.get(i.id) } : i)), junta);
    poePrevia(null);
  };
  /** Segue o ponteiro ate soltar. A conta roda no maximo uma vez por quadro. */
  const segue = (e: PointerEvent, anda: (x: number, y: number, m: PointerEvent) => void, fim: () => void) => {
    const r = folha.getBoundingClientRect();
    let ultimo: PointerEvent | null = null;
    let vez = 0;
    const roda = () => {
      vez = 0;
      if (ultimo) {
        const q = ponto(ultimo, r);
        anda(q.x, q.y, ultimo);
      }
    };
    const move = (m: PointerEvent) => {
      ultimo = m;
      vez ||= requestAnimationFrame(roda);
    };
    const acaba = () => {
      cancelAnimationFrame(vez);
      roda();
      fora.removeEventListener('pointermove', move);
      fora.removeEventListener('pointerup', acaba);
      fora.removeEventListener('pointercancel', acaba);
      fim();
    };
    fora.setPointerCapture(e.pointerId);
    fora.addEventListener('pointermove', move);
    fora.addEventListener('pointerup', acaba);
    fora.addEventListener('pointercancel', acaba);
  };
  const aperta = (e: PointerEvent) => {
    if (e.button || (e.target as HTMLElement).closest('textarea, .alca')) return;
    if (escrevendo()) paraDeEscrever();
    fora.focus({ preventScroll: true });
    const de = ponto(e);
    const alvo = acha(de.x, de.y);
    if (!alvo) {
      const antes = e.shiftKey ? p.sel : [];
      if (!e.shiftKey) p.escolhe([]);
      segue(
        e,
        (x, y) => {
          const c = { x: Math.min(de.x, x), y: Math.min(de.y, y), w: Math.abs(x - de.x), h: Math.abs(y - de.y) };
          poeLaco(c);
          p.escolhe([
            ...new Set([
              ...antes,
              ...itens()
                .filter((i) => !i.oculto && !i.preso && cruza(c, i))
                .map((i) => i.id),
            ]),
          ]);
        },
        () => poeLaco(null),
      );
      return;
    }
    let ids = p.sel;
    if (e.shiftKey) ids = ids.includes(alvo.id) ? ids.filter((i) => i !== alvo.id) : [...ids, alvo.id];
    else if (!ids.includes(alvo.id)) ids = [alvo.id];
    p.escolhe(ids);
    const vao = p.cena.itens.filter((i) => ids.includes(i.id));
    if (!vao.length) return;
    const caixa = envolve(vao);
    const outros = p.cena.itens.filter((i) => !ids.includes(i.id) && !i.oculto);
    segue(
      e,
      (x, y, m) => {
        const [dx, dy] = [x - de.x, y - de.y];
        if (!previa() && Math.hypot(dx, dy) * escala() < 3) return;
        const r = encosta({ ...caixa, x: caixa.x + dx, y: caixa.y + dy }, m.altKey ? [] : outros, p.cena, m.altKey ? 0 : 6 / escala());
        poeGuias(r.guias);
        poePrevia(new Map(vao.map((i) => [i.id, { x: Math.round(i.x + r.x - caixa.x), y: Math.round(i.y + r.y - caixa.y) }])));
      },
      () => aplica(),
    );
  };
  const puxa = (e: PointerEvent, hx: number, hy: number) => {
    e.stopPropagation();
    const i = p.cena.itens.find((x) => x.id === p.sel[0])!;
    const de = ponto(e);
    segue(
      e,
      (x, y, m) => {
        const c = estica(i, hx, hy, x - de.x, y - de.y, (i.tipo === 'imagem' || i.tipo === 'video') !== m.shiftKey);
        const novo: Partial<Item> = { x: Math.round(c.x), y: Math.round(c.y), w: Math.round(c.w), h: Math.round(c.h) };
        // Puxar o canto de um texto muda o tamanho da letra junto.
        if (i.tipo === 'texto' && hx && hy) novo.tamanho = Math.max(6, Math.round(((i.tamanho ?? 32) * c.h) / i.h));
        if (i.tipo === 'texto' && !(hx && hy)) novo.h = Math.max(novo.h!, alturaTexto({ ...i, ...novo }));
        poePrevia(new Map([[i.id, novo]]));
      },
      () => aplica(),
    );
  };
  const roda = (e: PointerEvent) => {
    e.stopPropagation();
    const i = p.cena.itens.find((x) => x.id === p.sel[0])!;
    segue(
      e,
      (x, y, m) => {
        let g = (Math.atan2(y - i.y - i.h / 2, x - i.x - i.w / 2) * 180) / Math.PI + 90;
        const passo = m.shiftKey ? 15 : 0;
        if (passo) g = Math.round(g / passo) * passo;
        else if (Math.abs(g - Math.round(g / 90) * 90) < 3) g = Math.round(g / 90) * 90;
        poePrevia(new Map([[i.id, { giro: Math.round(((g % 360) + 360) % 360) }]]));
      },
      () => aplica(),
    );
  };

  const paraDeEscrever = () => {
    const i = p.cena.itens.find((x) => x.id === escrevendo());
    escreve('');
    if (i && !i.texto?.trim()) {
      p.muda((v) => v.filter((x) => x.id !== i.id));
      p.escolhe([]);
    }
  };
  const digita = (id: string, texto: string) =>
    p.muda((v) => v.map((i) => (i.id === id ? { ...i, texto, h: Math.max(i.h, alturaTexto({ ...i, texto })) } : i)), `texto:${id}`);
  const comecaTexto = (e: MouseEvent) => {
    const q = ponto(e);
    const i = acha(q.x, q.y);
    if (i?.tipo === 'texto') {
      p.escolhe([i.id]);
      escreve(i.id);
    }
  };
  const teclas = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).matches('textarea, input')) {
      if (e.key === 'Escape') {
        paraDeEscrever();
        fora.focus();
      }
      return;
    }
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    const passo = e.shiftKey ? 10 : 1;
    const seta = (
      { arrowleft: [-passo, 0], arrowright: [passo, 0], arrowup: [0, -passo], arrowdown: [0, passo] } as Record<string, [number, number]>
    )[k];
    const vao = () => p.cena.itens.filter((i) => p.sel.includes(i.id));
    const cola = (v: Item[], d: number) => {
      const n = v.map((i) => ({ ...i, id: novoId(), x: i.x + d, y: i.y + d }));
      p.muda((x) => [...x, ...n]);
      p.escolhe(n.map((i) => i.id));
    };
    if (seta && p.sel.length)
      p.muda((v) => v.map((i) => (p.sel.includes(i.id) && !i.preso ? { ...i, x: i.x + seta[0], y: i.y + seta[1] } : i)), 'setas');
    else if ((k === 'delete' || k === 'backspace') && p.sel.length) {
      p.muda((v) => v.filter((i) => !p.sel.includes(i.id)));
      p.escolhe([]);
    } else if (ctrl && k === 'a') p.escolhe(p.cena.itens.filter((i) => !i.preso && !i.oculto).map((i) => i.id));
    else if (ctrl && k === 'd' && p.sel.length) cola(vao(), 20);
    else if (ctrl && (k === 'c' || k === 'x') && p.sel.length) {
      copiados = vao();
      void navigator.clipboard?.writeText('').catch(() => {});
      if (k === 'x') {
        p.muda((v) => v.filter((i) => !p.sel.includes(i.id)));
        p.escolhe([]);
      }
    } else if (k === 'enter' && vao()[0]?.tipo === 'texto') escreve(p.sel[0]);
    else if (k === 'escape') p.escolhe([]);
    else return;
    e.preventDefault();
  };
  const recebe = async (arquivos: File[], x: number, y: number) => {
    try {
      const v: { caminho: string }[] = [];
      for (const a of arquivos.filter((f) => /^(image|video|audio)\//.test(f.type)))
        v.push({ caminho: await guardaMidia(projeto, a.name, new Uint8Array(await a.arrayBuffer())) });
      if (v.length) p.solta?.(v, x, y);
    } catch (e) {
      falha(e);
    }
  };
  const colou = (e: ClipboardEvent) => {
    if ((e.target as HTMLElement).matches('textarea, input')) return;
    const f = [...(e.clipboardData?.files ?? [])];
    const t = e.clipboardData?.getData('text/plain').trim();
    if (f.length) void recebe(f, p.cena.w / 2, p.cena.h / 2);
    else if (!t && copiados.length) {
      const n = copiados.map((i) => ({ ...i, id: novoId(), x: i.x + 20, y: i.y + 20 }));
      p.muda((v) => [...v, ...n]);
      p.escolhe(n.map((i) => i.id));
    } else return;
    e.preventDefault();
  };
  const larga = (e: DragEvent) => {
    e.preventDefault();
    const q = ponto(e);
    const c = e.dataTransfer?.getData('text/plain');
    if (e.dataTransfer?.files.length) void recebe([...e.dataTransfer.files], q.x, q.y);
    else if (c && /\.(png|jpe?g|webp|gif|svg|bmp|mp4|webm|mov|mp3|wav|m4a|ogg)$/i.test(c)) p.solta?.([{ caminho: c }], q.x, q.y);
  };
  const caixaCss = (c: Caixa) => ({
    left: `${c.x * escala()}px`,
    top: `${c.y * escala()}px`,
    width: `${c.w * escala()}px`,
    height: `${c.h * escala()}px`,
  });
  const sozinho = createMemo(() => (escolhidos().length === 1 ? escolhidos()[0] : undefined));
  const editado = createMemo(() => p.cena.itens.find((i) => i.id === escrevendo()));

  return (
    <div
      class="palco-ed"
      ref={fora}
      tabindex="0"
      role="application"
      aria-label={p.nome}
      onPointerDown={aperta}
      onDblClick={comecaTexto}
      onKeyDown={teclas}
      onPaste={colou}
      onDragOver={(e) => e.preventDefault()}
      onDrop={larga}
      onWheel={(e) => {
        if (!e.ctrlKey) return;
        e.preventDefault();
        poeZoom(Math.min(6, Math.max(0.05, escala() * (e.deltaY < 0 ? 1.12 : 0.89))));
      }}
    >
      <div
        class="folha-ed"
        classList={{ vazada: !p.cena.fundo }}
        ref={folha}
        style={{ width: `${p.cena.w * escala()}px`, height: `${p.cena.h * escala()}px` }}
      >
        <canvas ref={tela} />
        <For each={guias()}>
          {(g) => (
            <span
              class="guia-ed"
              style={
                g.em === 'x'
                  ? { left: `${g.onde * escala()}px`, top: 0, bottom: 0, width: '1px' }
                  : { top: `${g.onde * escala()}px`, left: 0, right: 0, height: '1px' }
              }
            />
          )}
        </For>
        <Show when={laco()}>{(l) => <span class="laco-ed" style={caixaCss(l())} />}</Show>
        <Show when={escolhidos().length > 1}>
          <For each={escolhidos()}>
            {(i) => <span class="caixa-ed" style={{ ...caixaCss(i), transform: `rotate(${i.giro ?? 0}deg)` }} />}
          </For>
        </Show>
        <Show when={!escrevendo() && sozinho()}>
          {(i) => (
            <span class="caixa-ed" classList={{ presa: i().preso }} style={{ ...caixaCss(i()), transform: `rotate(${i().giro ?? 0}deg)` }}>
              <Show when={!i().preso}>
                <For each={i().forma === 'linha' ? ALCAS.filter(([, y]) => !y) : ALCAS}>
                  {([x, y]) => (
                    <span
                      class="alca"
                      style={{
                        left: `${(x + 1) * 50}%`,
                        top: `${(y + 1) * 50}%`,
                        cursor: CURSOR[Math.round((((Math.atan2(y, x) * 180) / Math.PI + 90 + (i().giro ?? 0) + 360) % 180) / 45) % 4],
                      }}
                      onPointerDown={(e) => puxa(e, x, y)}
                    />
                  )}
                </For>
                <span class="alca giro" onPointerDown={roda} />
              </Show>
            </span>
          )}
        </Show>
        <Show when={editado()}>
          {(i) => (
            <textarea
              class="texto-ed"
              aria-label="Texto"
              spellcheck={false}
              value={i().texto ?? ''}
              ref={(e) =>
                queueMicrotask(() => {
                  e.focus();
                  e.select();
                })
              }
              onInput={(e) => digita(i().id, e.currentTarget.value)}
              onBlur={paraDeEscrever}
              style={{
                left: `${i().x * escala()}px`,
                top: `${i().y * escala()}px`,
                width: `${i().w}px`,
                height: `${Math.max(i().h, alturaTexto(i()))}px`,
                transform: `scale(${escala()}) rotate(${i().giro ?? 0}deg)`,
                font: estiloFonte(i()),
                'line-height': `${alturaLinha(i())}px`,
                'text-align': i().alinha ?? 'left',
                color: i().cor,
                'padding-top':
                  i().vertical === 'meio'
                    ? `${Math.max(0, (i().h - alturaTexto(i())) / 2)}px`
                    : i().vertical === 'base'
                      ? `${Math.max(0, i().h - alturaTexto(i()))}px`
                      : 0,
              }}
            />
          )}
        </Show>
      </div>
      <button type="button" class="zoom-ed num" title="Ajustar à tela" onClick={() => poeZoom(0)}>
        {Math.round(escala() * 100)}%
      </button>
    </div>
  );
}
