// O quadro: todas as tarefas da pessoa, de todos os projetos. Anotar na coluna, arrastar, buscar, filtrar e mandar para um agente.
import { comMenu, copia } from './direito';
import { createEffect, createMemo, createSignal, For, on, onCleanup, onMount, Show } from 'solid-js';
import { Caixinha } from './Captura';
import { prepara } from './Compositor';
import { abreThread, diz, falha, loja, muda, nasceConversa, novaConversa, oficioDe, tenta, vivo } from './loja';
import { Botao, BotaoIcone, calmo, estadoTexto, Gato, Icone, Menu, pergunta } from './partes';
import { nucleo, pede, type Cartao, type Coluna, type Rapido } from './ponte';
import { Tarefa } from './Tarefa';

const hoje = () => new Date().setHours(0, 0, 0, 0);
const faltam = (c: Cartao) => (c.prazo ? Math.round((+new Date(`${c.prazo}T00:00`) - hoje()) / 864e5) : null);
const quando = (c: { prazo: string | null; hora: string | null }) => {
  const n = faltam(c as Cartao);
  if (n === null) return '';
  const d = new Date(`${c.prazo}T00:00`);
  const dia =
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
            : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  return `${dia}${c.hora ? ` ${c.hora.slice(0, 5)}` : ''}`;
};
const tempo = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60}` : ''}`);
const guarda = (c: Coluna[]) => tenta(pede('quadro_colunas', { colunas: c }));
const VISTAS = 15;

/** Escrever direto na coluna. Entende "sexta 14h" e mostra o que entendeu antes de guardar. */
function Nova(p: { coluna: string; projeto: string; fecha: () => void }) {
  let campo!: HTMLTextAreaElement,
    relogio = 0;
  const [texto, escreve] = createSignal(''),
    [r, poeR] = createSignal<Rapido | null>(null);
  onMount(() => {
    campo.focus();
    campo.scrollIntoView({ block: 'nearest' });
  });
  const entende = (t: string) => {
    escreve(t);
    clearTimeout(relogio);
    relogio = window.setTimeout(async () => {
      const v = t.trim() ? await pede<Rapido[]>('quadro_entender', { texto: t }).catch(() => []) : [];
      if (texto() === t) poeR(v[0] ?? null);
    }, 160);
  };
  onCleanup(() => clearTimeout(relogio));
  const grava = async () => {
    const t = texto().trim();
    if (!t) return p.fecha();
    escreve('');
    poeR(null);
    const v = await tenta(pede<Cartao[]>('quadro_anotar', { texto: t, coluna: p.coluna, thread: null }));
    if (v && p.projeto) for (const c of v) await tenta(pede('quadro_mudar', { cartao: { ...c, projeto: p.projeto } }));
    campo?.focus();
  };
  const viu = () =>
    [r()?.prazo && quando(r() as Rapido), r()?.estimativa && tempo(r()!.estimativa!), ...(r()?.etiquetas ?? []).map((x) => `#${x}`)].filter(
      Boolean,
    );
  return (
    <form
      class="nova-q"
      onSubmit={(e) => {
        e.preventDefault();
        void grava();
      }}
    >
      <textarea
        ref={campo}
        rows="2"
        value={texto()}
        aria-label="Nova tarefa"
        placeholder="Ligar para o fornecedor sexta 14h"
        onInput={(e) => entende(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            void grava();
          }
          if (e.key === 'Escape') {
            e.stopPropagation();
            p.fecha();
          }
        }}
        onBlur={() => !texto().trim() && p.fecha()}
      />
      <Show when={viu().length}>
        <span class="sub">{viu().join(' · ')}</span>
      </Show>
    </form>
  );
}

export default function Quadro() {
  const [anota, abreAnota] = createSignal(false),
    [nova, abreNova] = createSignal(''),
    [edita, abreEdita] = createSignal<Cartao | null>(null),
    [leva, poeLeva] = createSignal(''),
    [alvo, poeAlvo] = createSignal<{ coluna: string; antes: string | null } | null>(null),
    [busca, poeBusca] = createSignal(''),
    [projeto, poeProjeto] = createSignal(''),
    [prazo, poePrazo] = createSignal(''),
    [inteiras, mostraInteira] = createSignal<string[]>([]),
    [apagada, poeApagada] = createSignal<Cartao | null>(null);
  let cx!: HTMLDialogElement, campoBusca!: HTMLInputElement, foto!: HTMLInputElement, mesa!: HTMLElement;
  createEffect(() => {
    if (anota()) cx.showModal();
    else cx.close();
  });
  const cols = () => loja.quadro.colunas,
    t = (c: Cartao) => loja.estado.threads.find((x) => x.id === c.thread),
    donoDe = (c: Cartao) => c.projeto ?? t(c)?.projeto ?? '',
    doProjeto = (c: Cartao) => loja.estado.projetos.find((p) => p.id === donoDe(c) && !p.geral)?.nome ?? '';
  const comTarefa = createMemo(() => loja.estado.projetos.filter((p) => !p.geral && loja.quadro.cartoes.some((c) => donoDe(c) === p.id)));
  const passa = createMemo(() => {
    const q = busca().trim().toLowerCase(),
      feitas = new Set(
        cols()
          .filter((k) => k.tipo === 'feito')
          .map((k) => k.id),
      );
    return new Set(
      loja.quadro.cartoes
        .filter((c) => {
          const n = faltam(c);
          return (
            (!projeto() || (projeto() === '-' ? !doProjeto(c) : donoDe(c) === projeto())) &&
            (!prazo() ||
              (n !== null && !feitas.has(c.coluna) && (prazo() === 'atrasadas' ? n < 0 : prazo() === 'hoje' ? n <= 0 : n <= 7))) &&
            (!q ||
              `${c.titulo} ${c.nota} ${c.etiquetas.map((x) => `#${x}`).join(' ')} ${(c.itens ?? []).map((x) => x.texto).join(' ')} ${doProjeto(c)}`
                .toLowerCase()
                .includes(q))
          );
        })
        .map((c) => c.id),
    );
  });
  const filtrando = () => !!(busca().trim() || projeto() || prazo());
  const de = (k: Coluna) => {
    const v = loja.quadro.cartoes.filter((c) => c.coluna === k.id && passa().has(c.id));
    return k.tipo === 'feito' ? v.sort((a, b) => (b.feito ?? 0) - (a.feito ?? 0)) : v;
  };
  const atrasadas = createMemo(
    () =>
      loja.quadro.cartoes.filter((c) => {
        const n = faltam(c);
        return n !== null && n < 0 && cols().find((k) => k.id === c.coluna)?.tipo !== 'feito';
      }).length,
  );

  // Um aviso pediu esta tarefa: ela aparece mesmo com filtro ligado ou no fim da coluna.
  createEffect(
    on(
      () => loja.tarefa,
      (id) => {
        if (!id) return;
        muda('tarefa', '');
        const c = loja.quadro.cartoes.find((x) => x.id === id);
        if (!c) return;
        poeBusca('');
        poeProjeto('');
        poePrazo('');
        mostraInteira((v) => (v.includes(c.coluna) ? v : [...v, c.coluna]));
        abreEdita(c);
      },
    ),
  );

  // ---- mover
  const move = (id: string, coluna: string, antesDe: string | null) => {
    if (id === antesDe) return;
    muda('quadro', 'cartoes', (c) => c.id === id, 'coluna', coluna);
    void tenta(pede('quadro_mover', { cartao: id, coluna, antesDe }));
  };
  const sobre = (e: DragEvent, k: Coluna) => {
    if (!leva()) return;
    e.preventDefault();
    // Entra antes do primeiro cartao cujo meio esta abaixo do ponteiro.
    const v = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[data-cartao]')].filter(
      (x) => x.dataset.cartao !== leva(),
    );
    const antes =
      v.find((x) => {
        const r = x.getBoundingClientRect();
        return e.clientY < r.top + r.height / 2;
      })?.dataset.cartao ?? null;
    if (alvo()?.coluna !== k.id || alvo()?.antes !== antes) poeAlvo({ coluna: k.id, antes });
  };
  const largou = () => {
    const a = alvo();
    if (leva() && a) move(leva(), a.coluna, a.antes);
    poeLeva('');
    poeAlvo(null);
  };
  const foca = (id: string) => requestAnimationFrame(() => mesa.querySelector<HTMLElement>(`[data-cartao="${id}"] .tarefa-abre`)?.focus());
  const teclas = (e: KeyboardEvent, c: Cartao) => {
    const i = cols().findIndex((k) => k.id === c.coluna),
      v = de(cols()[i]),
      n = v.findIndex((x) => x.id === c.id);
    if (e.key === 'Delete') void apaga(c);
    else if (!e.key.startsWith('Arrow')) return;
    else if (e.altKey) {
      if (e.key === 'ArrowRight' && cols()[i + 1]) move(c.id, cols()[i + 1].id, null);
      else if (e.key === 'ArrowLeft' && cols()[i - 1]) move(c.id, cols()[i - 1].id, null);
      else if (e.key === 'ArrowUp' && n > 0) move(c.id, c.coluna, v[n - 1].id);
      else if (e.key === 'ArrowDown' && n < v.length - 1) move(c.id, c.coluna, v[n + 2]?.id ?? null);
      else return;
      foca(c.id);
    } else {
      const lado = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      const x = lado
        ? de(cols()[i + lado] ?? cols()[i])[Math.min(n, de(cols()[i + lado] ?? cols()[i]).length - 1)]
        : v[n + (e.key === 'ArrowDown' ? 1 : -1)];
      if (x) foca(x.id);
    }
    e.preventDefault();
  };
  // N anota, barra busca. So quando ninguem esta escrevendo.
  onMount(() => {
    const f = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey || (e.target as HTMLElement).closest('input, textarea, select, dialog, .menu-flut, .paleta'))
        return;
      if (e.key.toLowerCase() === 'n' && cols()[0]) abreNova(cols()[0].id);
      else if (e.key === '/') campoBusca.focus();
      else return;
      e.preventDefault();
    };
    addEventListener('keydown', f);
    onCleanup(() => removeEventListener('keydown', f));
  });

  // ---- apagar com volta
  let relogio = 0;
  const apaga = async (c: Cartao) => {
    if ((await tenta(pede('quadro_tirar', { cartao: c.id }).then(() => true))) === undefined) return;
    poeApagada(c);
    clearTimeout(relogio);
    relogio = window.setTimeout(() => poeApagada(null), 8000);
  };
  onCleanup(() => clearTimeout(relogio));
  const repoe = () => {
    const c = apagada();
    poeApagada(null);
    if (c) void tenta(pede('quadro_repor', { cartao: c }));
  };

  /** A folha do caderno vai para o agente geral, que le e propoe. Nada entra no quadro sem a pessoa dizer. */
  const leFolha = async (fs: File[]) => {
    if (!fs.length) return;
    try {
      await novaConversa();
      const id = await nasceConversa();
      if (!id) return;
      await nucleo.mudarThread(id, { nome: 'Folha do caderno' });
      await abreThread(id);
      const v = [];
      for (const f of fs) {
        const x = await prepara(f);
        v.push({ nome: x.nome, caminho: await nucleo.juntar(id, x.nome, x.dados), tipo: x.tipo, miniatura: x.miniatura });
      }
      await diz(
        id,
        'Leia esta folha do meu caderno. Diga as tarefas que achou, quais já estão no quadro e o que não deu para ler. Só mexa no quadro depois que eu confirmar.',
        v,
      );
    } catch (e) {
      falha(e);
    }
  };

  // Quando uma tarefa muda de lugar, ela desliza de onde estava. Vale para a pessoa e para o agente.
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

  const prazoEm = (c: Cartao, dias: number | null) => {
    const d = new Date();
    d.setDate(d.getDate() + (dias ?? 0));
    const prazo =
      dias === null ? null : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    void tenta(pede('quadro_mudar', { cartao: { ...c, prazo, hora: prazo ? c.hora : null } }));
  };
  const Cartaozinho = (q: { c: Cartao; k: Coluna }) => {
    const c = () => q.c,
      n = () => faltam(c()),
      feito = () => q.k.tipo === 'feito',
      passos = () => c().itens ?? [];
    return (
      <div
        class="tarefa-q"
        ref={comMenu(() => [
          { nome: 'Abrir', icone: 'lapis', faz: () => abreEdita(c()) },
          !!t(c()) && { nome: 'Abrir a conversa', icone: 'conversa', faz: () => void abreThread(t(c())!.id) },
          { nome: 'Copiar o título', icone: 'frente', faz: () => copia(c().titulo) },
          { nome: 'Mover para', titulo: true, faz: () => {} },
          ...cols().map((k) => ({ nome: k.nome, certo: k.id === c().coluna, faz: () => k.id !== c().coluna && move(c().id, k.id, null) })),
          { nome: 'Prazo', titulo: true, faz: () => {} },
          ...(
            [
              ['Hoje', 0],
              ['Amanhã', 1],
              ['Semana que vem', 7],
            ] as const
          ).map(([nome, n]) => ({ nome, certo: faltam(c()) === n, faz: () => prazoEm(c(), n) })),
          !!c().prazo && { nome: 'Sem prazo', faz: () => prazoEm(c(), null) },
          { nome: '', titulo: true, faz: () => {} },
          { nome: 'Apagar', icone: 'lixo', quente: true, faz: () => void apaga(c()) },
        ])}
        classList={{ indo: leva() === c().id, antes: alvo()?.coluna === q.k.id && alvo()?.antes === c().id, pronta: feito() }}
        data-cartao={c().id}
        draggable="true"
        onDragStart={(e) => {
          poeLeva(c().id);
          e.dataTransfer!.effectAllowed = 'move';
          e.dataTransfer!.setData('text/x-tarefa', c().id);
        }}
        onDragEnd={() => {
          poeLeva('');
          poeAlvo(null);
        }}
      >
        <button type="button" class="tarefa-abre" onKeyDown={(e) => teclas(e, c())} onClick={() => abreEdita(c())}>
          {c().titulo}
        </button>
        <Show when={quando(c()) || c().estimativa || passos().length || c().nota || c().etiquetas.length || doProjeto(c())}>
          <span class="tarefa-dados sub">
            <Show when={quando(c())}>
              <span class="dado" classList={{ quente: !feito() && n()! <= 0 }}>
                <Icone n="relogio" t={13} />
                {quando(c())}
              </span>
            </Show>
            <Show when={c().estimativa}>
              <span class="dado">{tempo(c().estimativa!)}</span>
            </Show>
            <Show when={passos().length}>
              <span class="dado num" title="Passos">
                <Icone n="certo" t={13} />
                {passos().filter((x) => x.feito).length}/{passos().length}
              </span>
            </Show>
            <Show when={c().nota}>
              <span class="dado" title="Tem anotações">
                <Icone n="lista" t={13} />
              </span>
            </Show>
            <Show when={doProjeto(c()) && !projeto()}>
              <span class="dado">{doProjeto(c())}</span>
            </Show>
            <For each={c().etiquetas}>
              {(x) => (
                <button type="button" class="etiqueta" onClick={() => poeBusca(`#${x}`)}>
                  {x}
                </button>
              )}
            </For>
          </span>
        </Show>
        <Show when={t(c())}>
          {(x) => (
            <button type="button" class="tarefa-dono sub" onClick={() => void abreThread(x().id)}>
              <Gato gato={oficioDe(x())?.gato ?? 0} vida={vivo(x().id).vida} lado={24} />
              <span class="cheio">{oficioDe(x())?.nome}</span>
              <Show when={vivo(x().id).vida}>
                <span classList={{ quente: vivo(x().id).vida === 'espera' }}>{estadoTexto(vivo(x().id).vida)}</span>
              </Show>
            </button>
          )}
        </Show>
      </div>
    );
  };
  return (
    <section class="quadro-tela" ref={mesa}>
      <div class="quadro-barra">
        <h1>Quadro</h1>
        <label class="busca-c">
          <Icone n="busca" t={15} />
          <input
            ref={campoBusca}
            value={busca()}
            onInput={(e) => poeBusca(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                poeBusca('');
                e.currentTarget.blur();
              }
            }}
            aria-label="Buscar tarefa"
            placeholder="Buscar"
          />
        </label>
        <Menu
          nome="Filtrar"
          n="funil"
          itens={[
            { nome: 'Prazo', titulo: true, faz: () => {} },
            ...(
              [
                ['', 'Qualquer prazo'],
                ['atrasadas', `Atrasadas${atrasadas() ? ` (${atrasadas()})` : ''}`],
                ['hoje', 'Até hoje'],
                ['semana', 'Até 7 dias'],
              ] as const
            ).map(([v, nome]) => ({ nome, certo: prazo() === v, faz: () => void poePrazo(v) })),
            ...(comTarefa().length
              ? [
                  { nome: 'Projeto', titulo: true, faz: () => {} },
                  { nome: 'Todos os projetos', certo: !projeto(), faz: () => void poeProjeto('') },
                  ...comTarefa().map((x) => ({ nome: x.nome, certo: projeto() === x.id, faz: () => void poeProjeto(x.id) })),
                  { nome: 'Sem projeto', certo: projeto() === '-', faz: () => void poeProjeto('-') },
                ]
              : []),
          ]}
        />
        <Show when={filtrando()}>
          <button
            type="button"
            class="filtro-em"
            title="Limpar o filtro"
            onClick={() => {
              poeBusca('');
              poeProjeto('');
              poePrazo('');
            }}
          >
            <span class="cheio">
              {[
                { atrasadas: 'Atrasadas', hoje: 'Até hoje', semana: 'Até 7 dias' }[prazo()],
                projeto() === '-' ? 'Sem projeto' : comTarefa().find((x) => x.id === projeto())?.nome,
              ]
                .filter(Boolean)
                .join(', ') || 'Busca'}
            </span>
            <Icone n="fecha" t={13} />
          </button>
        </Show>
        <span class="folga" />
        <BotaoIcone n="imagem" nome="Ler uma foto do caderno" onClick={() => foto.click()} />
        <Botao principal compacto onClick={() => abreAnota(true)}>
          Anotar
        </Botao>
        <input
          ref={foto}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            void leFolha([...(e.currentTarget.files ?? [])]);
            e.currentTarget.value = '';
          }}
        />
      </div>
      <div class="colunas">
        <For each={cols()}>
          {(k, i) => {
            const todas = createMemo(() => de(k)),
              cortada = () => k.tipo === 'feito' && !inteiras().includes(k.id) && todas().length > VISTAS;
            return (
              <section
                class="coluna-q"
                data-menu
                classList={{ sobre: alvo()?.coluna === k.id }}
                aria-label={k.nome}
                onDragOver={(e) => sobre(e, k)}
                onDrop={(e) => {
                  e.preventDefault();
                  largou();
                }}
              >
                <header>
                  <h2>{k.nome}</h2>
                  <span class="num fraco">{todas().length}</span>
                  <span class="folga" />
                  <BotaoIcone n="mais" nome={`Nova tarefa em ${k.nome}`} onClick={() => abreNova(k.id)} />
                  <Menu
                    nome={`Ações de ${k.nome}`}
                    itens={[
                      {
                        nome: 'Renomear',
                        icone: 'lapis',
                        faz: async () => {
                          const n = await pergunta({ titulo: 'Nome da coluna', campo: 'Nome', valor: k.nome, sim: 'Salvar' });
                          if (n) await guarda(cols().map((x) => (x.id === k.id ? { ...x, nome: n } : x)));
                        },
                      },
                      i() > 0 && {
                        nome: 'Mover para a esquerda',
                        icone: 'volta',
                        faz: () => {
                          const v = [...cols()];
                          v.splice(i() - 1, 0, v.splice(i(), 1)[0]);
                          void guarda(v);
                        },
                      },
                      i() < cols().length - 1 && {
                        nome: 'Mover para a direita',
                        icone: 'lado',
                        faz: () => {
                          const v = [...cols()];
                          v.splice(i() + 1, 0, v.splice(i(), 1)[0]);
                          void guarda(v);
                        },
                      },
                      {
                        nome: 'Apagar coluna',
                        icone: 'lixo',
                        quente: true,
                        desligado: loja.quadro.cartoes.some((c) => c.coluna === k.id) || cols().length < 2,
                        faz: () => void guarda(cols().filter((x) => x.id !== k.id)),
                      },
                    ]}
                  />
                </header>
                <div class="cartoes">
                  <Show when={nova() === k.id}>
                    <Nova coluna={k.id} projeto={projeto() === '-' ? '' : projeto()} fecha={() => abreNova('')} />
                  </Show>
                  <For each={cortada() ? todas().slice(0, VISTAS) : todas()}>
                    {(c) => (
                      <Show when={edita()?.id === c.id} fallback={<Cartaozinho c={c} k={k} />}>
                        <Tarefa
                          c={c}
                          quando={quando}
                          tempo={tempo}
                          fecha={() => {
                            abreEdita((x) => (x?.id === c.id ? null : x));
                            foca(c.id);
                          }}
                          apaga={(x) => void apaga(x)}
                        />
                      </Show>
                    )}
                  </For>
                  <Show when={alvo()?.coluna === k.id && alvo()?.antes === null}>
                    <i class="cai-aqui" aria-hidden="true" />
                  </Show>
                  <Show when={cortada()}>
                    <button type="button" class="elo sub" onClick={() => mostraInteira((v) => [...v, k.id])}>
                      Mostrar mais {todas().length - VISTAS}
                    </button>
                  </Show>
                  <Show when={!todas().length && nova() !== k.id && !alvo()}>
                    <button
                      type="button"
                      class="coluna-vazia"
                      onClick={() => (filtrando() ? undefined : abreNova(k.id))}
                      disabled={filtrando()}
                    >
                      {filtrando() ? 'Nada com este filtro' : 'Nova tarefa'}
                    </button>
                  </Show>
                </div>
              </section>
            );
          }}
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
      <Show when={apagada()}>
        {(c) => (
          <div class="aviso-solto" role="status">
            <span class="cheio">“{c().titulo}” saiu do quadro</span>
            <Botao compacto onClick={repoe}>
              Desfazer
            </Botao>
          </div>
        )}
      </Show>
      <dialog class="dialogo solto" ref={cx} onClose={() => abreAnota(false)}>
        <Show when={anota()}>
          <Caixinha fecha={() => abreAnota(false)} />
        </Show>
      </dialog>
    </section>
  );
}
