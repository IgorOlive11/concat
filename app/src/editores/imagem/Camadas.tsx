// As camadas, de cima para baixo: escolher, esconder, arrastar de lugar, agrupar e criar.
import { createEffect, createSignal, Index, on, onCleanup, onMount, Show } from 'solid-js';
import { BotaoIcone, Icone, Itens, Menu, type ItemMenu } from '../../partes';
import { poeNaTela, type Oficina } from '../oficina';
import { AJUSTES, inicio, nomeCamada, passo, TIPO, todas, type Camada, type Estado } from './nomes';

type Vao = { id: number; onde: 'above' | 'below' | 'into' };
export function Camadas(p: { o: Oficina<Estado>; poeFoto: () => void }) {
  const e = () => p.o.e()!;
  const [leva, poeLeva] = createSignal<number[]>([]),
    [vao, poeVao] = createSignal<Vao | null>(null),
    [renomeia, poeRenomeia] = createSignal<number | null>(null),
    [menu, poeMenu] = createSignal<{ x: number; y: number } | null>(null);
  const ativa = () => todas(e().camadas).find((c) => c.id === e().ativa);
  const escolhe = (c: Camada, ev: { ctrlKey: boolean; shiftKey: boolean }) =>
    void p.o.manda('layer.select', { layer: c.id, mode: ev.ctrlKey ? 'toggle' : ev.shiftKey ? 'range' : 'replace' });
  const itens = (): ItemMenu[] => {
    const c = ativa();
    if (!c) return [];
    const varias = e().escolhidas.length > 1;
    return [
      { nome: 'Duplicar', icone: 'frente', faz: () => void p.o.manda('layer.duplicate') },
      { nome: 'Agrupar', icone: 'pasta', faz: () => void p.o.manda('layer.groupLayers') },
      ...(c.kind === 'Group' ? [{ nome: 'Desagrupar', faz: () => void p.o.manda('layer.ungroupLayers') }] : []),
      {
        nome: c.clipped ? 'Soltar da camada de baixo' : 'Prender na camada de baixo',
        icone: 'encosta',
        faz: () => void p.o.manda(c.clipped ? 'layer.releaseClippingMask' : 'layer.createClippingMask'),
      },
      c.hasMask
        ? { nome: 'Tirar a máscara', faz: () => void p.o.manda('layer.layerMask.delete') }
        : {
            nome: e().selecao ? 'Máscara com a área escolhida' : 'Máscara',
            faz: () => void p.o.manda(`layer.layerMask.${e().selecao ? 'revealSelection' : 'revealAll'}`),
          },
      {
        nome: varias ? 'Juntar as escolhidas' : 'Juntar com a de baixo',
        icone: 'desce',
        faz: () => void p.o.manda(varias ? 'layer.mergeLayers' : 'layer.mergeDown'),
      },
      { nome: 'Transformar em pontos', faz: () => void p.o.manda('layer.rasterize.layer') },
      { nome: 'Juntar tudo', faz: () => void p.o.manda('layer.flattenImage') },
      { nome: 'Apagar', icone: 'lixo', quente: true, faz: () => void p.o.manda('layer.delete') },
    ];
  };
  const solta = async () => {
    const v = vao(),
      layers = leva();
    poeVao(null);
    poeLeva([]);
    if (v && layers.length && !layers.includes(v.id)) await p.o.manda('layer.moveTo', { layers, target: v.id, position: v.onde });
  };

  function Mini(q: { c: Camada }) {
    let tela!: HTMLCanvasElement;
    const [vista, poeVista] = createSignal(false);
    const pinta = p.o.pintor((d) => poeNaTela(tela, d));
    onMount(() => {
      const o = new IntersectionObserver((v) => poeVista(v.at(-1)!.isIntersecting));
      o.observe(tela);
      onCleanup(() => o.disconnect());
    });
    // A miniatura espera a pessoa parar: desenhar todas a cada traco seguraria a mao.
    createEffect(
      on([vista, () => e().versao, () => q.c.id], ([v, , camada]) => {
        if (!v) return;
        const t = setTimeout(() => void pinta({ camada, lado: 72 }), 250);
        onCleanup(() => clearTimeout(t));
      }),
    );
    return <canvas ref={tela} width={36} height={36} aria-hidden="true" />;
  }
  function Linha(q: { c: Camada; nivel: number }) {
    const c = () => q.c;
    const tipo = () => TIPO[c().kind] ?? TIPO.Pixel;
    return (
      <>
        <li
          data-id={c().id}
          classList={{
            sel: e().escolhidas.includes(c().id),
            some: !c().visible,
            antes: vao()?.id === c().id && vao()?.onde === 'above',
            depois: vao()?.id === c().id && vao()?.onde === 'below',
            dentro: vao()?.id === c().id && vao()?.onde === 'into',
          }}
          style={{ 'padding-left': `${6 + q.nivel * 16 + (c().clipped ? 14 : 0)}px` }}
          draggable={renomeia() !== c().id}
          onDragStart={(ev) => {
            ev.stopPropagation();
            poeLeva(e().escolhidas.includes(c().id) ? e().escolhidas : [c().id]);
            ev.dataTransfer!.effectAllowed = 'move';
            ev.dataTransfer!.setData('text/plain', c().name);
          }}
          onDragOver={(ev) => {
            if (!leva().length) return;
            ev.preventDefault();
            const r = ev.currentTarget.getBoundingClientRect(),
              t = (ev.clientY - r.top) / r.height;
            poeVao({ id: c().id, onde: c().kind === 'Group' && t > 0.3 && t < 0.7 ? 'into' : t < 0.5 ? 'above' : 'below' });
          }}
          onDrop={(ev) => (ev.preventDefault(), void solta())}
          onDragEnd={() => (poeLeva([]), poeVao(null))}
          onContextMenu={(ev) => {
            ev.preventDefault();
            if (!e().escolhidas.includes(c().id)) escolhe(c(), { ctrlKey: false, shiftKey: false });
            poeMenu({ x: ev.clientX, y: ev.clientY });
          }}
        >
          <BotaoIcone
            n={c().visible ? 'olho' : 'olhoFechado'}
            nome={c().visible ? 'Esconder' : 'Mostrar'}
            onClick={() => void p.o.manda('layer.setProps', { layer: c().id, visible: !c().visible })}
          />
          <Show when={c().kind === 'Group'}>
            <BotaoIcone
              n={c().expanded ? 'baixo' : 'lado'}
              nome={c().expanded ? 'Fechar grupo' : 'Abrir grupo'}
              onClick={() => void p.o.manda('layer.setExpanded', { layer: c().id, expanded: !c().expanded })}
            />
          </Show>
          <Show when={c().clipped}>
            <Icone n="desce" t={13} />
          </Show>
          <Show
            when={renomeia() === c().id}
            fallback={
              <button
                type="button"
                class="im-nome"
                aria-pressed={e().escolhidas.includes(c().id)}
                onClick={(ev) => escolhe(c(), ev)}
                onDblClick={() => poeRenomeia(c().id)}
              >
                <Show
                  when={['Pixel', 'Smart Object', 'Shape', 'Type', 'Fill'].includes(c().kind)}
                  fallback={
                    <span class="im-tipo">
                      <Icone n={tipo()[1]} t={17} />
                    </span>
                  }
                >
                  <Mini c={c()} />
                </Show>
                <span>{nomeCamada(c())}</span>
                <Show when={c().hasMask}>
                  <small>máscara</small>
                </Show>
                <Show when={c().effects?.items.length}>
                  <small>efeito</small>
                </Show>
              </button>
            }
          >
            <input
              class="im-nome"
              aria-label="Nome da camada"
              value={nomeCamada(c())}
              ref={(x) => queueMicrotask(() => x.select())}
              onBlur={(ev) => {
                const name = ev.currentTarget.value.trim();
                poeRenomeia(null);
                if (name && name !== nomeCamada(c())) void p.o.manda('layer.setProps', { layer: c().id, name });
              }}
              onKeyDown={(ev) => {
                ev.stopPropagation();
                if (ev.key === 'Escape') ev.currentTarget.value = '';
                if (ev.key === 'Enter' || ev.key === 'Escape') ev.currentTarget.blur();
              }}
            />
          </Show>
        </li>
        <Show when={c().expanded !== false}>
          <Index each={c().children}>{(f) => <Linha c={f()} nivel={q.nivel + 1} />}</Index>
        </Show>
      </>
    );
  }
  return (
    <section class="im-camadas" aria-label="Camadas">
      <header>
        <h2>Camadas</h2>
        <Menu
          nome="Nova camada"
          n="mais"
          itens={[
            { nome: 'Vazia', icone: 'mais', faz: () => void p.o.manda('layer.new.layer') },
            { nome: 'Foto', icone: 'imagem', faz: p.poeFoto },
            { nome: 'Cor', icone: 'balde', faz: () => void p.o.manda('layer.newFillLayer.solidColor', { color: e().cores.frente }) },
            {
              nome: 'Degradê',
              faz: () => void p.o.manda('layer.newFillLayer.gradient', { from: e().cores.frente, to: e().cores.fundo }),
            },
            { nome: 'Ajuste', titulo: true, faz: () => {} },
            ...Object.entries(AJUSTES).map(([k, a]) => ({
              nome: a.nome,
              faz: () =>
                void p.o.passos([passo(`layer.newAdjustmentLayer.${k}`, k === 'curves' || k === 'photoFilter' ? {} : inicio(a.controles))]),
            })),
          ]}
        />
        <Menu nome="Ações da camada" itens={itens()} desligado={!ativa()} />
      </header>
      <ol
        onKeyDown={(ev) => {
          const v = todas(e().camadas),
            i = v.findIndex((c) => c.id === e().ativa) + (ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowUp' ? -1 : 0);
          if (ev.key === 'Delete') void p.o.manda('layer.delete');
          else if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && v[i]) {
            escolhe(v[i], ev);
            ev.currentTarget.querySelector<HTMLElement>(`[data-id="${v[i].id}"] .im-nome`)?.focus();
          } else return;
          ev.preventDefault();
        }}
      >
        <Index each={e().camadas}>{(c) => <Linha c={c()} nivel={0} />}</Index>
      </ol>
      <Show when={menu()} keyed>
        {(m) => <Itens em={() => ({ left: m.x, right: m.x, top: m.y, bottom: m.y })} itens={itens()} fecha={() => poeMenu(null)} />}
      </Show>
    </section>
  );
}
