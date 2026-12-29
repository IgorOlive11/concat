// As miniaturas: mostram a ordem, levam de um slide a outro e mudam de lugar arrastando ou com Alt e as setas.
import { createEffect, createSignal, Index, on, onCleanup, onMount, Show } from 'solid-js';
import { Botao, Icone, Itens, Menu, pergunta, type ItemMenu } from '../../partes';
import { poeNaTela, type Desenho, type Oficina } from '../oficina';
import { LAYOUT, type Estado, type Slide } from './nomes';

const guardadas = new Map<string, Desenho>();
/** O desenho pequeno de um slide. So pede quando esta a vista, e guarda por versao. */
export function Mini(p: { o: Oficina<Estado>; s: Slide; largura: number }) {
  let tela!: HTMLCanvasElement;
  const [vista, poeVista] = createSignal(false);
  const pinta = p.o.pintor((d) => {
    guardadas.set(chave(), d);
    if (guardadas.size > 240) guardadas.delete(guardadas.keys().next().value!);
    poeNaTela(tela, d);
  });
  const escala = () => (p.largura * Math.min(2, devicePixelRatio)) / p.o.e()!.w;
  const chave = () => `${p.o.projeto}:${p.o.caminho}:${p.s.v}:${escala()}`;
  onMount(() => {
    const o = new IntersectionObserver((v) => poeVista(v.some((x) => x.isIntersecting)), { rootMargin: '300px' });
    o.observe(tela);
    onCleanup(() => o.disconnect());
  });
  createEffect(
    on([vista, chave, () => p.o.e()!.arrasta], ([v, c, arrasta]) => {
      if (!v || arrasta) return;
      const d = guardadas.get(c);
      if (d) poeNaTela(tela, d);
      else void pinta({ como: 'mini', n: p.s.n, escala: escala() });
    }),
  );
  return <canvas ref={tela} width={16} height={9} style={{ 'aspect-ratio': `${p.o.e()!.w} / ${p.o.e()!.h}` }} aria-hidden="true" />;
}
export function Tiras(p: { o: Oficina<Estado> }) {
  const e = () => p.o.e()!;
  const [menu, poeMenu] = createSignal<{ x: number; y: number } | null>(null),
    [leva, poeLeva] = createSignal<number | null>(null),
    [vao, poeVao] = createSignal<number | null>(null);
  let lista!: HTMLOListElement;
  createEffect(
    on(
      () => e().agora,
      (n) => lista.querySelector(`[data-n="${n}"]`)?.scrollIntoView({ block: 'nearest' }),
    ),
  );
  const escolhidos = () => (e().paginas.length ? e().paginas : [e().slides[e().agora]?.id]).filter((x) => x !== undefined);
  const vai = (n: number, ev: { shiftKey: boolean; ctrlKey: boolean }) =>
    ev.shiftKey
      ? p.o.manda('slide.selectRange', { to: n })
      : ev.ctrlKey
        ? p.o.manda('slide.selectSlides', { ids: [e().slides[n].id], add: true })
        : p.o.manda('slide.go', { index: n });
  const move = (ids: number[], antes: number) => {
    // O destino conta sem os que estao indo.
    const to = e().slides.filter((s, i) => i < antes && !ids.includes(s.id)).length;
    void p.o.manda('slide.move', { ids, to });
  };
  const apaga = () => void p.o.manda('slide.delete', { ids: escolhidos() });
  const itens = (): ItemMenu[] => {
    const s = e().slides[e().agora],
      quantos = escolhidos().length;
    return [
      { nome: 'Novo slide', icone: 'mais', faz: () => void p.o.manda('slide.new') },
      { nome: 'Duplicar', icone: 'frente', faz: () => void p.o.manda('slide.duplicate') },
      { nome: s?.escondido ? 'Mostrar na apresentação' : 'Pular na apresentação', icone: 'olho', faz: () => void p.o.manda('slide.hide') },
      {
        nome: 'Começar seção aqui',
        faz: async () => {
          const nome = await pergunta({ titulo: 'Nova seção', campo: 'Nome', valor: 'Seção', sim: 'Criar' });
          if (nome) await p.o.manda('section.add', { name: nome, at: e().agora });
        },
      },
      { nome: quantos > 1 ? `Apagar ${quantos} slides` : 'Apagar', icone: 'lixo', quente: true, faz: apaga },
    ];
  };
  const tecla = (ev: KeyboardEvent) => {
    const d = ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowUp' ? -1 : 0,
      n = e().agora + d;
    if (ev.key === 'Delete' || ev.key === 'Backspace') apaga();
    else if (d && ev.altKey) move(escolhidos(), d > 0 ? n + 1 : n);
    else if (d && n >= 0 && n < e().slides.length)
      void vai(n, ev).then(() => lista.querySelector<HTMLElement>(`[data-n="${n}"] button`)?.focus());
    else if (ev.ctrlKey && ['z', 'y', 'd'].includes(ev.key))
      void p.o.manda({ z: 'edit.undo', y: 'edit.redo', d: 'slide.duplicate' }[ev.key]!);
    else return;
    ev.preventDefault();
    ev.stopPropagation();
  };
  const secao = (id: number) => e().secoes.findIndex((s) => s.slides[0] === id);
  return (
    <aside class="sl-tiras" aria-label="Slides">
      <div class="sl-novo">
        <Botao onClick={() => void p.o.manda('slide.new')}>
          <Icone n="mais" t={16} />
          Slide
        </Botao>
        <Menu
          nome="Novo slide com outro layout"
          classe="comum"
          itens={[
            { nome: 'Layout do novo slide', titulo: true, faz: () => {} },
            ...[...new Set(e().layouts)].map((l) => ({
              nome: LAYOUT[l] ?? l,
              certo: l === e().layout,
              faz: () => void p.o.manda('slide.new', { layout: l }),
            })),
          ]}
        >
          <Icone n="baixo" t={14} />
        </Menu>
      </div>
      <ol ref={lista} onKeyDown={tecla}>
        <Index each={e().slides}>
          {(s) => (
            <>
              <Show when={secao(s().id) >= 0}>
                <li class="sl-secao">
                  <span class="cheio">{e().secoes[secao(s().id)].nome}</span>
                  <Menu
                    nome={`Seção ${e().secoes[secao(s().id)].nome}`}
                    itens={[
                      {
                        nome: 'Mudar nome',
                        icone: 'lapis',
                        faz: async () => {
                          const i = secao(s().id),
                            nome = await pergunta({ titulo: 'Mudar nome', campo: 'Nome', valor: e().secoes[i].nome, sim: 'Mudar' });
                          if (nome) await p.o.manda('section.rename', { index: i, name: nome });
                        },
                      },
                      { nome: 'Desfazer a seção', faz: () => void p.o.manda('section.remove', { index: secao(s().id) }) },
                    ]}
                  />
                </li>
              </Show>
              <li
                data-n={s().n}
                classList={{
                  sel: escolhidos().includes(s().id),
                  pula: s().escondido,
                  antes: vao() === s().n,
                  depois: vao() === s().n + 1 && s().n === e().slides.length - 1,
                }}
                draggable="true"
                onDragStart={(ev) => {
                  if (!escolhidos().includes(s().id)) void p.o.manda('slide.go', { index: s().n });
                  poeLeva(s().id);
                  ev.dataTransfer!.effectAllowed = 'move';
                  ev.dataTransfer!.setData('text/plain', s().titulo);
                }}
                onDragOver={(ev) => {
                  if (leva() === null) return;
                  ev.preventDefault();
                  const r = ev.currentTarget.getBoundingClientRect();
                  poeVao(ev.clientY < r.top + r.height / 2 ? s().n : s().n + 1);
                }}
                onDrop={(ev) => {
                  ev.preventDefault();
                  const id = leva(),
                    v = vao();
                  if (id !== null && v !== null) move(escolhidos().includes(id) ? escolhidos() : [id], v);
                }}
                onDragEnd={() => (poeLeva(null), poeVao(null))}
                onContextMenu={(ev) => {
                  ev.preventDefault();
                  if (!escolhidos().includes(s().id)) void p.o.manda('slide.go', { index: s().n });
                  poeMenu({ x: ev.clientX, y: ev.clientY });
                }}
              >
                <span class="num sl-ordem">
                  {s().n + 1}
                  <Show when={s().troca || s().anima}>
                    <span title={s().anima ? `${s().anima} animações` : 'Com transição'}>
                      <Icone n="brilho" t={12} />
                    </span>
                  </Show>
                </span>
                <button
                  type="button"
                  aria-label={`Slide ${s().n + 1}${s().titulo ? `, ${s().titulo}` : ''}${s().escondido ? ', fora da apresentação' : ''}`}
                  aria-current={s().n === e().agora}
                  tabindex={s().n === e().agora ? 0 : -1}
                  onClick={(ev) => void vai(s().n, ev)}
                >
                  <Mini o={p.o} s={s()} largura={150} />
                </button>
              </li>
            </>
          )}
        </Index>
      </ol>
      <Show when={menu()} keyed>
        {(m) => <Itens em={() => ({ left: m.x, right: m.x, top: m.y, bottom: m.y })} itens={itens()} fecha={() => poeMenu(null)} />}
      </Show>
    </aside>
  );
}
