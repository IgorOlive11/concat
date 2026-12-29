// Uma tarefa aberta: o que e, os passos, quando, e quem cuida. Tudo se guarda sozinho.
import { createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { abreThread, diz, loja, oficioDe, projetos, recarrega, tenta, vivo } from './loja';
import { Botao, BotaoIcone, estadoTexto, Gato, Icone, Menu } from './partes';
import { nucleo, pede, type Cartao } from './ponte';

export function Tarefa(p: { c: Cartao; fecha: () => void; apaga: (c: Cartao) => void }) {
  let caixa!: HTMLDialogElement, novoPasso!: HTMLInputElement, titulo!: HTMLTextAreaElement;
  const [c, poe] = createSignal<Cartao>({ ...p.c, itens: [...(p.c.itens ?? [])] }),
    [indo, vai] = createSignal(false),
    [etiqueta, escreveEtiqueta] = createSignal('');
  let relogio = 0,
    sujo = false,
    apagou = false;
  const cresce = () => {
    titulo.style.height = 'auto';
    titulo.style.height = `${titulo.scrollHeight}px`;
  };
  onMount(() => {
    caixa.showModal();
    titulo.focus({ preventScroll: true });
    caixa.tabIndex = -1;
    caixa.focus();
    cresce();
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
  const coluna = async (id: string) => {
    await guarda();
    poe((x) => ({ ...x, coluna: id }));
    await tenta(pede('quadro_mover', { cartao: c().id, coluna: id, antesDe: null }));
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
    <dialog class="dialogo tarefa-d" ref={caixa} aria-label={c().titulo} onClose={p.fecha}>
      <header>
        <textarea
          ref={titulo}
          class="tarefa-titulo"
          rows="1"
          value={c().titulo}
          aria-label="Tarefa"
          onInput={(e) => {
            m({ titulo: e.currentTarget.value.replace(/\n/g, ' ') });
            cresce();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
        />
        <Menu
          nome="Mais"
          itens={[
            {
              nome: 'Apagar tarefa',
              icone: 'lixo',
              quente: true,
              faz: () => {
                apagou = true;
                p.fecha();
                p.apaga(c());
              },
            },
          ]}
        />
        <BotaoIcone n="fecha" nome="Fechar" onClick={p.fecha} />
      </header>
      <div class="tarefa-duas">
        <div class="tarefa-meio">
          <textarea
            rows="5"
            value={c().nota}
            onInput={(e) => m({ nota: e.currentTarget.value })}
            aria-label="Anotações"
            placeholder="Anotações"
          />
          <h3>
            Passos
            <Show when={itens().length}>
              <span class="num fraco">
                {itens().filter((x) => x.feito).length} de {itens().length}
              </span>
            </Show>
          </h3>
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
                    class="passo-texto"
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
          </ul>
          <input
            ref={novoPasso}
            class="passo-novo"
            aria-label="Novo passo"
            placeholder="Novo passo"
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
        </div>
        <aside class="tarefa-lado">
          <label>
            Coluna
            <select value={c().coluna} onChange={(e) => void coluna(e.currentTarget.value)}>
              <For each={loja.quadro.colunas}>{(k) => <option value={k.id}>{k.nome}</option>}</For>
            </select>
          </label>
          <Show when={projetos().length}>
            <label>
              Projeto
              <select value={c().projeto ?? ''} onChange={(e) => m({ projeto: e.currentTarget.value || null })}>
                <option value="">Nenhum</option>
                <For each={projetos()}>{(x) => <option value={x.id}>{x.nome}</option>}</For>
              </select>
            </label>
          </Show>
          <label>
            Dia
            <input type="date" value={c().prazo ?? ''} onInput={(e) => m({ prazo: e.currentTarget.value || null })} />
          </label>
          <label>
            Hora
            <input type="time" value={c().hora?.slice(0, 5) ?? ''} onInput={(e) => m({ hora: e.currentTarget.value || null })} />
          </label>
          <label>
            Tempo
            <select value={String(c().estimativa ?? '')} onChange={(e) => m({ estimativa: +e.currentTarget.value || null })}>
              <option value="">Sem estimativa</option>
              <For
                each={[...new Set([15, 30, 45, 60, 90, 120, 180, 240, 480, ...(c().estimativa ? [c().estimativa!] : [])])].sort(
                  (a, b) => a - b,
                )}
              >
                {(x) => <option value={String(x)}>{x < 60 ? `${x} min` : `${Math.floor(x / 60)} h${x % 60 ? ` ${x % 60}` : ''}`}</option>}
              </For>
            </select>
          </label>
          <div class="tarefa-etiquetas">
            <span>Etiquetas</span>
            <span class="etiquetas-v">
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
                placeholder="Nova"
              />
            </span>
          </div>
          <Show
            when={t()}
            fallback={
              <Show when={projetos().length}>
                <Show
                  when={c().projeto}
                  fallback={
                    <Menu
                      nome="Mandar para um agente"
                      classe="comum"
                      itens={projetos().map((x) => ({ nome: x.nome, faz: () => void manda(x.id) }))}
                    >
                      {indo() ? 'Mandando' : 'Mandar para um agente'}
                    </Menu>
                  }
                >
                  <Botao principal disabled={indo()} onClick={() => void manda(c().projeto!)}>
                    {indo() ? 'Mandando' : 'Mandar para um agente'}
                  </Botao>
                </Show>
              </Show>
            }
          >
            {(x) => (
              <button
                type="button"
                class="tarefa-conversa"
                onClick={() => {
                  p.fecha();
                  void abreThread(x().id);
                }}
              >
                <Gato gato={oficioDe(x())?.gato ?? 0} vida={vivo(x().id).vida} lado={34} />
                <span class="cheio">
                  <strong>{oficioDe(x())?.nome ?? 'Agente'}</strong>
                  <span class="sub fraco">{estadoTexto(vivo(x().id).vida) || 'Abrir conversa'}</span>
                </span>
                <Icone n="lado" t={14} />
              </button>
            )}
          </Show>
        </aside>
      </div>
    </dialog>
  );
}
