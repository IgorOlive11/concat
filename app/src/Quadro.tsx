import { createEffect, createMemo, createSignal, For, on, onMount, Show } from 'solid-js';
import { abreThread, diz, gosto, loja, mudaGosto, muda, projetos, recarrega, tenta } from './loja';
import { nucleo, pede, type Cartao, type Coluna } from './ponte';
import { Botao, BotaoIcone, calmo, Gato, Menu, pergunta } from './partes';
import { Caixinha } from './Captura';

const dia = (c: Cartao) => {
  if (!c.prazo) return null;
  const h = new Date();
  h.setHours(0, 0, 0, 0);
  const d = new Date(`${c.prazo}T00:00`),
    n = Math.round((+d - +h) / 864e5);
  return {
    t: `${
      n === 0
        ? 'Hoje'
        : n === 1
          ? 'Amanhã'
          : n === -1
            ? 'Ontem'
            : n > 1 && n < 7
              ? d
                  .toLocaleDateString('pt-BR', { weekday: 'long' })
                  .replace('-feira', '')
                  .replace(/^./, (x) => x.toUpperCase())
              : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
    }${c.hora ? ` ${c.hora.slice(0, 5)}` : ''}`,
    quente: n <= 0,
  };
};
const tempo = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60}` : ''}`);
const guarda = (c: Coluna[]) => tenta(pede('quadro_colunas', { colunas: c }));

function Editar(p: { c: Cartao; fecha: () => void }) {
  let caixa!: HTMLDialogElement;
  const [c, poe] = createSignal({ ...p.c }),
    [indo, vai] = createSignal('');
  onMount(() => caixa.showModal());
  const m = (o: Partial<Cartao>) => poe((x) => ({ ...x, ...o }));
  const salva = async () => {
    if (await tenta(pede('quadro_mudar', { cartao: c() }).then(() => true))) p.fecha();
  };
  const manda = async (projeto: string) => {
    vai(projeto);
    const o = loja.estado.oficios.find((x) => x.projeto === projeto && x.orquestra);
    const t = o && (await tenta(nucleo.novaThread(projeto, o.id)));
    if (t) {
      await tenta(nucleo.mudarThread(t.id, { nome: c().titulo.slice(0, 60) }));
      await tenta(pede('quadro_mudar', { cartao: { ...c(), thread: t.id, projeto } }));
      await recarrega();
      p.fecha();
      await abreThread(t.id);
      await diz(t.id, `${c().titulo}${c().nota ? `\n\n${c().nota}` : ''}`);
    }
    vai('');
  };
  return (
    <dialog class="dialogo largo" ref={caixa} onClose={p.fecha}>
      <form
        class="campos"
        onSubmit={(e) => {
          e.preventDefault();
          void salva();
        }}
      >
        <input class="grande" value={c().titulo} onInput={(e) => m({ titulo: e.currentTarget.value })} aria-label="Tarefa" />
        <textarea
          rows="4"
          value={c().nota}
          onInput={(e) => m({ nota: e.currentTarget.value })}
          aria-label="Anotações"
          placeholder="Anotações"
        />
        <Show when={projetos().length}>
          <select value={c().projeto ?? ''} onChange={(e) => m({ projeto: e.currentTarget.value || null })} aria-label="Projeto">
            <option value="">Sem projeto</option>
            <For each={projetos()}>{(x) => <option value={x.id}>{x.nome}</option>}</For>
          </select>
        </Show>
        <div class="grade-campos">
          <label>
            Dia
            <input type="date" value={c().prazo ?? ''} onInput={(e) => m({ prazo: e.currentTarget.value || null })} />
          </label>
          <label>
            Hora
            <input type="time" value={c().hora?.slice(0, 5) ?? ''} onInput={(e) => m({ hora: e.currentTarget.value || null })} />
          </label>
          <label>
            Tempo, em minutos
            <input
              type="number"
              min="0"
              max="480"
              step="5"
              value={c().estimativa ?? ''}
              onInput={(e) => m({ estimativa: +e.currentTarget.value || null })}
            />
          </label>
        </div>
        <div class="acoes fim">
          <Menu
            nome="Mais"
            itens={[{ nome: 'Apagar tarefa', quente: true, faz: () => void tenta(pede('quadro_tirar', { cartao: c().id })).then(p.fecha) }]}
          />
          <span class="folga" />
          <Show when={!c().thread && projetos().length}>
            <Menu
              nome="Mandar para um agente"
              classe="comum"
              itens={projetos().map((x) => ({ nome: x.nome, faz: () => void manda(x.id) }))}
            >
              {indo() ? 'Mandando' : 'Mandar para um agente'}
            </Menu>
          </Show>
          <Show when={c().thread}>
            <Botao
              onClick={() => {
                p.fecha();
                void abreThread(c().thread!);
              }}
            >
              Abrir conversa
            </Botao>
          </Show>
          <button class="principal">Salvar</button>
        </div>
      </form>
    </dialog>
  );
}
export default function Quadro() {
  const [anota, abreAnota] = createSignal<string | null>(null),
    [edita, abreEdita] = createSignal<Cartao | null>(null),
    [leva, poeLeva] = createSignal(''),
    [sobre, poeSobre] = createSignal('');
  let cx!: HTMLDialogElement;
  createEffect(() => {
    if (anota() !== null) cx.showModal();
    else cx.close();
  });
  const move = (id: string, coluna: string, antesDe: string | null) => {
    if (id === antesDe) return;
    muda('quadro', 'cartoes', (c) => c.id === id, 'coluna', coluna);
    void tenta(pede('quadro_mover', { cartao: id, coluna, antesDe }));
  };
  const de = (k: Coluna) => loja.quadro.cartoes.filter((c) => c.coluna === k.id),
    t = (c: Cartao) => loja.estado.threads.find((x) => x.id === c.thread),
    o = (c: Cartao) => loja.estado.oficios.find((x) => x.id === t(c)?.oficio);
  const cols = () => loja.quadro.colunas;
  const teclas = (e: KeyboardEvent, c: Cartao) => {
    if (!e.altKey) return;
    const i = cols().findIndex((k) => k.id === c.coluna),
      v = de(cols()[i]),
      n = v.findIndex((x) => x.id === c.id);
    if (e.key === 'ArrowRight' && cols()[i + 1]) move(c.id, cols()[i + 1].id, null);
    else if (e.key === 'ArrowLeft' && cols()[i - 1]) move(c.id, cols()[i - 1].id, null);
    else if (e.key === 'ArrowUp' && n > 0) move(c.id, c.coluna, v[n - 1].id);
    else if (e.key === 'ArrowDown' && n < v.length - 1) move(c.id, c.coluna, v[n + 2]?.id ?? null);
    else return;
    e.preventDefault();
  };
  const atalho = async () => {
    const a = await pergunta({
      titulo: 'Atalho para anotar',
      texto: 'Funciona com o Concat em segundo plano. Vazio desliga.',
      campo: ' ',
      valor: gosto().atalho ?? 'Ctrl+Alt+Space',
      sim: 'Usar',
    });
    if (a !== null) await mudaGosto({ atalho: a.trim() });
  };
  const doProjeto = (c: Cartao) => loja.estado.projetos.find((p) => p.id === (c.projeto ?? t(c)?.projeto) && !p.geral)?.nome ?? '';
  const quando = createMemo(() => loja.quadro.cartoes.length);
  // Quando uma tarefa muda de lugar, ela desliza de onde estava. Vale para a pessoa e para o agente.
  let mesa!: HTMLElement;
  const onde = new Map<string, { x: number; y: number }>();
  const mede = () => {
    const base = mesa.getBoundingClientRect(),
      v = [...mesa.querySelectorAll<HTMLElement>('[data-cartao]')].map((e) => ({ e, r: e.getBoundingClientRect() }));
    for (const { e, r } of v) {
      const id = e.dataset.cartao!,
        a = onde.get(id),
        b = { x: r.left - base.left, y: r.top - base.top };
      onde.set(id, b);
      if (a && !calmo && Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > 2)
        e.animate([{ transform: `translate(${a.x - b.x}px, ${a.y - b.y}px)` }, { transform: 'none' }], {
          duration: 220,
          easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)',
        });
    }
  };
  createEffect(
    on(
      () => loja.quadro.cartoes.map((c) => c.id + c.coluna + c.ordem).join(),
      () => queueMicrotask(mede),
    ),
  );
  return (
    <section class="quadro-tela" data-n={quando()} ref={mesa}>
      <div class="cabecalho-tela">
        <h1>Quadro</h1>
        <div class="acoes">
          <Menu nome="Ajustes do quadro" itens={[{ nome: `Atalho: ${gosto().atalho ?? 'Ctrl+Alt+Space'}`, faz: () => void atalho() }]} />
          <Botao principal onClick={() => abreAnota('')}>
            Anotar
          </Botao>
        </div>
      </div>
      <div class="colunas">
        <For each={cols()}>
          {(k, i) => (
            <section
              class="coluna-q"
              classList={{ sobre: sobre() === k.id }}
              aria-label={k.nome}
              onDragOver={(e) => {
                if (leva()) {
                  e.preventDefault();
                  if (sobre() !== k.id) poeSobre(k.id);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                const a = (e.target as HTMLElement).closest<HTMLElement>('[data-cartao]');
                move(leva(), k.id, a?.dataset.cartao ?? null);
                poeLeva('');
                poeSobre('');
              }}
            >
              <header>
                <h2>{k.nome}</h2>
                <span class="num fraco">{de(k).length}</span>
                <span class="folga" />
                <Menu
                  nome={`Ações de ${k.nome}`}
                  itens={[
                    {
                      nome: 'Renomear',
                      faz: async () => {
                        const n = await pergunta({ titulo: 'Nome da coluna', campo: 'Nome', valor: k.nome, sim: 'Salvar' });
                        if (n) await guarda(cols().map((x) => (x.id === k.id ? { ...x, nome: n } : x)));
                      },
                    },
                    i() > 0 && {
                      nome: 'Mover para a esquerda',
                      faz: () => {
                        const v = [...cols()];
                        v.splice(i() - 1, 0, v.splice(i(), 1)[0]);
                        void guarda(v);
                      },
                    },
                    i() < cols().length - 1 && {
                      nome: 'Mover para a direita',
                      faz: () => {
                        const v = [...cols()];
                        v.splice(i() + 1, 0, v.splice(i(), 1)[0]);
                        void guarda(v);
                      },
                    },
                    {
                      nome: 'Apagar coluna',
                      quente: true,
                      desligado: de(k).length > 0 || cols().length < 2,
                      faz: () => void guarda(cols().filter((x) => x.id !== k.id)),
                    },
                  ]}
                />
              </header>
              <div class="cartoes">
                <For each={de(k)}>
                  {(c) => (
                    <button
                      type="button"
                      class="tarefa-q"
                      data-cartao={c.id}
                      draggable="true"
                      title="Alt e setas também movem"
                      onDragStart={() => poeLeva(c.id)}
                      onDragEnd={() => {
                        poeLeva('');
                        poeSobre('');
                      }}
                      onKeyDown={(e) => teclas(e, c)}
                      onClick={() => abreEdita(c)}
                    >
                      <span>{c.titulo}</span>
                      <Show when={dia(c) || c.estimativa || c.etiquetas.length || doProjeto(c)}>
                        <span class="sub">
                          <Show when={dia(c)}>
                            {(d) => (
                              <span classList={{ quente: d().quente && k.tipo !== 'feito', fraco: !d().quente || k.tipo === 'feito' }}>
                                {d().t}{' '}
                              </span>
                            )}
                          </Show>
                          <span class="fraco">
                            {[doProjeto(c), c.estimativa ? tempo(c.estimativa) : '', ...c.etiquetas.map((x) => `#${x}`)]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </span>
                      </Show>
                      <Show when={o(c)}>
                        {(x) => (
                          <span class="tarefa-dono sub">
                            <Gato gato={x().gato} lado={22} />
                            {x().nome}
                          </span>
                        )}
                      </Show>
                    </button>
                  )}
                </For>
              </div>
              <button type="button" class="leve" onClick={() => abreAnota(k.id)}>
                Nova tarefa
              </button>
            </section>
          )}
        </For>
        <BotaoIcone
          n="mais"
          nome="Nova coluna"
          onClick={async () => {
            const n = await pergunta({ titulo: 'Nova coluna', campo: 'Nome', sim: 'Criar' });
            if (n) await guarda([...cols(), { id: `c${Date.now().toString(36)}`, nome: n, tipo: 'outra' }]);
          }}
        />
      </div>
      <dialog class="dialogo solto" ref={cx} onClose={() => abreAnota(null)}>
        <Show when={anota() !== null}>
          <Caixinha coluna={anota() || undefined} fecha={() => abreAnota(null)} />
        </Show>
      </dialog>
      <Show when={edita()} keyed>
        {(c) => <Editar c={c} fecha={() => abreEdita(null)} />}
      </Show>
    </section>
  );
}
