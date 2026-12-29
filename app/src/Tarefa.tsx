// Uma tarefa aberta no proprio lugar dela no quadro: o que e, os passos, quando, e quem cuida. Tudo se guarda sozinho.
import { createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { abreThread, diz, loja, oficioDe, projetos, recarrega, tenta, vivo } from './loja';
import { BotaoIcone, calmo, estadoTexto, Gato, Icone, Menu } from './partes';
import { nucleo, pede, type Cartao, type Rapido } from './ponte';

export function Tarefa(p: {
  c: Cartao;
  quando: (c: Cartao) => string;
  tempo: (m: number) => string;
  fecha: () => void;
  apaga: (c: Cartao) => void;
}) {
  let caixa!: HTMLDivElement, novoPasso!: HTMLInputElement, titulo!: HTMLTextAreaElement, nota!: HTMLTextAreaElement;
  const [c, poe] = createSignal<Cartao>({ ...p.c, itens: [...(p.c.itens ?? [])] }),
    [indo, vai] = createSignal(false),
    [etiqueta, escreveEtiqueta] = createSignal('');
  let relogio = 0,
    sujo = false,
    apagou = false;
  const cresce = (e: HTMLTextAreaElement) => {
    e.style.height = 'auto';
    e.style.height = `${e.scrollHeight}px`;
  };
  onMount(() => {
    cresce(titulo);
    cresce(nota);
    titulo.focus({ preventScroll: true });
    titulo.setSelectionRange(titulo.value.length, titulo.value.length);
    caixa.scrollIntoView({ block: 'nearest', behavior: calmo ? 'auto' : 'smooth' });
    // Clicar fora fecha. Os menus moram fora do cartao, mas sao dele.
    const fora = (e: Event) => {
      if (!caixa.contains(e.target as Node) && !(e.target as Element).closest('.menu-flut')) p.fecha();
    };
    const espera = setTimeout(() => document.addEventListener('pointerdown', fora, true));
    onCleanup(() => {
      clearTimeout(espera);
      document.removeEventListener('pointerdown', fora, true);
    });
  });
  const guarda = async () => {
    clearTimeout(relogio);
    if (!sujo || apagou || !c().titulo.trim()) return;
    sujo = false;
    await tenta(pede('quadro_mudar', { cartao: c() }));
  };
  onCleanup(() => void guarda());
  const m = (o: Partial<Cartao>) => {
    poe((x) => ({ ...x, ...o }));
    sujo = true;
    clearTimeout(relogio);
    relogio = window.setTimeout(() => void guarda(), 500);
  };
  const itens = () => c().itens ?? [];
  const poeItem = (i: number, o: Partial<{ texto: string; feito: boolean }>) =>
    m({ itens: itens().map((x, n) => (n === i ? { ...x, ...o } : x)) });
  const soma = (t: string) => {
    const v = t
      .split('\n')
      .map((x) => x.replace(/^\s*(?:[-*•]|\d+[.)])\s*(?:\[[ x]\]\s*)?/i, '').trim())
      .filter(Boolean);
    if (v.length) m({ itens: [...itens(), ...v.map((texto) => ({ texto, feito: false }))] });
  };
  const poeEtiqueta = () => {
    const v = etiqueta().trim().replace(/^#/, '').replace(/\s+/g, '-').toLowerCase();
    escreveEtiqueta('');
    if (v && !c().etiquetas.includes(v)) m({ etiquetas: [...c().etiquetas, v] });
  };
  /** "sexta 14h" se escreve igual aqui e na barra de anotar. */
  const poeQuando = async (e: HTMLInputElement) => {
    const v = e.value.trim();
    if (!v) m({ prazo: null, hora: null });
    else if (v !== p.quando(c())) {
      const [r] = await pede<Rapido[]>('quadro_entender', { texto: `x ${v}` }).catch(() => []);
      if (r?.prazo) m({ prazo: r.prazo, hora: r.hora ?? null });
    }
    e.value = p.quando(c());
  };
  const t = () => loja.estado.threads.find((x) => x.id === c().thread);
  const manda = async (projeto: string) => {
    vai(true);
    const o = loja.estado.oficios.find((x) => x.projeto === projeto && x.orquestra);
    const n = o && (await tenta(nucleo.novaThread(projeto, o.id)));
    if (n) {
      await tenta(nucleo.mudarThread(n.id, { nome: c().titulo.slice(0, 60) }));
      m({ thread: n.id, projeto });
      await guarda();
      await recarrega();
      p.fecha();
      await abreThread(n.id);
      const passos = itens()
        .filter((x) => !x.feito)
        .map((x) => `- ${x.texto}`)
        .join('\n');
      await diz(n.id, [c().titulo, c().nota, passos].filter(Boolean).join('\n\n'));
    }
    vai(false);
  };
  return (
    <div
      class="tarefa-q aberta"
      role="group"
      aria-label={c().titulo}
      ref={caixa}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        p.fecha();
      }}
    >
      <textarea
        ref={titulo}
        class="tarefa-titulo"
        rows="1"
        value={c().titulo}
        aria-label="Tarefa"
        onInput={(e) => {
          m({ titulo: e.currentTarget.value.replace(/\n/g, ' ') });
          cresce(e.currentTarget);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            p.fecha();
          }
        }}
      />
      <textarea
        ref={nota}
        rows="1"
        value={c().nota}
        onInput={(e) => {
          m({ nota: e.currentTarget.value });
          cresce(e.currentTarget);
        }}
        aria-label="Anotações"
        placeholder="Anotações"
      />
      <ul class="passos-t">
        <For each={itens().map((_, i) => i)}>
          {(i) => (
            <li classList={{ feito: itens()[i]?.feito }}>
              <input
                type="checkbox"
                checked={itens()[i]?.feito}
                aria-label={itens()[i]?.texto}
                onChange={(e) => poeItem(i, { feito: e.currentTarget.checked })}
              />
              <input
                value={itens()[i]?.texto ?? ''}
                aria-label={`Passo ${i + 1}`}
                onChange={(e) =>
                  e.currentTarget.value.trim()
                    ? poeItem(i, { texto: e.currentTarget.value })
                    : m({ itens: itens().filter((_, n) => n !== i) })
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter') novoPasso.focus();
                }}
              />
              <BotaoIcone n="fecha" nome="Tirar passo" onClick={() => m({ itens: itens().filter((_, n) => n !== i) })} />
            </li>
          )}
        </For>
        <li>
          <Icone n="mais" t={14} />
          <input
            ref={novoPasso}
            aria-label="Novo passo"
            placeholder="Passo"
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              soma(e.currentTarget.value);
              e.currentTarget.value = '';
            }}
            onPaste={(e) => {
              const x = e.clipboardData?.getData('text') ?? '';
              if (!x.includes('\n')) return;
              e.preventDefault();
              soma(x);
            }}
            onBlur={(e) => {
              soma(e.currentTarget.value);
              e.currentTarget.value = '';
            }}
          />
        </li>
      </ul>
      <div class="tarefa-junto">
        <label title="Quando">
          <Icone n="relogio" t={14} />
          <input
            value={p.quando(c())}
            aria-label="Quando"
            placeholder="Quando"
            onBlur={(e) => void poeQuando(e.currentTarget)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
          />
        </label>
        <Menu
          nome="Tempo"
          classe="tarefa-dado"
          itens={[null, 15, 30, 60, 120, 240, 480].map((x) => ({
            nome: x ? p.tempo(x) : 'Sem estimativa',
            certo: (c().estimativa ?? null) === x,
            faz: () => m({ estimativa: x }),
          }))}
        >
          {c().estimativa ? p.tempo(c().estimativa!) : 'Tempo'}
        </Menu>
        <Show when={projetos().length}>
          <Menu
            nome="Projeto"
            classe="tarefa-dado"
            itens={[
              { nome: 'Nenhum', certo: !c().projeto, faz: () => m({ projeto: null }) },
              ...projetos().map((x) => ({ nome: x.nome, certo: c().projeto === x.id, faz: () => m({ projeto: x.id }) })),
            ]}
          >
            <span class="cheio">{projetos().find((x) => x.id === c().projeto)?.nome ?? 'Projeto'}</span>
          </Menu>
        </Show>
        <For each={c().etiquetas}>
          {(x) => (
            <button
              type="button"
              class="etiqueta"
              title={`Tirar ${x}`}
              onClick={() => m({ etiquetas: c().etiquetas.filter((y) => y !== x) })}
            >
              {x}
              <Icone n="fecha" t={11} />
            </button>
          )}
        </For>
        <input
          class="etiqueta-nova"
          value={etiqueta()}
          onInput={(e) => escreveEtiqueta(e.currentTarget.value)}
          onBlur={poeEtiqueta}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              poeEtiqueta();
            }
          }}
          aria-label="Nova etiqueta"
          placeholder="#etiqueta"
        />
      </div>
      <footer>
        <Show
          when={t()}
          fallback={
            <Show when={projetos().length}>
              <Menu
                nome="Mandar para um agente"
                classe="leve"
                desligado={indo()}
                itens={[
                  { nome: 'Em qual projeto', titulo: true, faz: () => {} },
                  ...[...projetos()]
                    .sort((a, b) => Number(b.id === c().projeto) - Number(a.id === c().projeto))
                    .map((x) => ({ nome: x.nome, faz: () => void manda(x.id) })),
                ]}
              >
                <Icone n="gato" t={16} />
                {indo() ? 'Mandando' : 'Mandar para um agente'}
              </Menu>
            </Show>
          }
        >
          {(x) => (
            <button
              type="button"
              class="leve"
              onClick={() => {
                p.fecha();
                void abreThread(x().id);
              }}
            >
              <Gato gato={oficioDe(x())?.gato ?? 0} vida={vivo(x().id).vida} lado={22} />
              {oficioDe(x())?.nome ?? 'Agente'}
              <span class="sub fraco">{estadoTexto(vivo(x().id).vida)}</span>
            </button>
          )}
        </Show>
        <span class="folga" />
        <BotaoIcone
          n="lixo"
          nome="Apagar tarefa"
          onClick={() => {
            apagou = true;
            p.fecha();
            p.apaga(c());
          }}
        />
      </footer>
    </div>
  );
}
