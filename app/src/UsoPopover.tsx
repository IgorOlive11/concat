import { createEffect, createMemo, createSignal, For, on, onCleanup, onMount, Show } from 'solid-js';
import { abreTela, contaAtiva, contaLimitada, loja, recarrega, rotuloCurtoConta, sincronizarContas, tenta } from './loja';
import { AGENTES, NOME_AGENTE, nucleo, type Agente, type Conta, type Janela } from './ponte';
import { IconeAgente, Interruptor, tempoRestante } from './partes';

export function Janelas(p: { v: Janela[] }) {
  return (
    <div class="janelas">
      <For each={p.v}>
        {(j) => (
          <div>
            <span class="sub">{j.nome}</span>
            <span class="uso largo" classList={{ limite: j.usado >= 90 }} aria-hidden="true">
              <span style={{ width: `${j.usado}%` }} />
            </span>
            <span class="num sub" title={tempoRestante(j.volta)}>
              {j.usado}%
            </span>
          </div>
        )}
      </For>
    </div>
  );
}

/** Popover rapido de Uso e Contas (dois niveis, inspirado no painel de uso do Orca). */
export function UsoPopover(p: { fecha: () => void; emConversa?: { threadId: string; agenteAtual: Agente } }) {
  const instalados = createMemo(() => {
    const lista = AGENTES.filter((a) => loja.estado.tem[a]);
    return lista.length ? lista : AGENTES;
  });
  const [foco, mudaFoco] = createSignal<Agente>(p.emConversa?.agenteAtual ?? instalados()[0]);
  const contasDoFoco = createMemo(() => loja.estado.contas.filter((c) => c.agente === foco()));
  const ativaDoFoco = createMemo(() => contaAtiva(foco()));

  let caixa!: HTMLDivElement;
  onMount(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') p.fecha();
    };
    const fora = (e: Event) => {
      if (!caixa.contains(e.target as Node) && !(e.target as Element).closest?.('[aria-expanded=true]')) p.fecha();
    };
    document.addEventListener('keydown', tecla);
    document.addEventListener('pointerdown', fora, true);
    onCleanup(() => {
      document.removeEventListener('keydown', tecla);
      document.removeEventListener('pointerdown', fora, true);
    });
  });
  createEffect(
    on(
      () => loja.projeto,
      () => p.fecha(),
      { defer: true },
    ),
  );
  const escolherConta = async (c: Conta) => {
    if (p.emConversa) {
      await tenta(nucleo.usarConta(p.emConversa.threadId, c.id));
    } else {
      await tenta(nucleo.selecionarContaAtiva(c.id));
    }
    await recarrega();
    p.fecha();
  };

  const conversa = () => loja.estado.threads.find((t) => t.id === p.emConversa?.threadId);
  /** Os que o agente contou na ultima vez que abriu. O Claude atende pelos apelidos mesmo antes disso. */
  const modelos = () => {
    const v = loja.sabe[foco()]?.modelos ?? [];
    const sem = v.filter((m) => m.id !== 'default');
    const lista =
      sem.length || foco() !== 'claude' ? sem : ['Opus', 'Sonnet', 'Haiku'].map((nome) => ({ id: nome.toLowerCase(), nome, sobre: '' }));
    return lista.length ? [{ id: '', nome: 'Padrão', sobre: v.find((m) => m.id === 'default')?.sobre ?? '' }, ...lista] : [];
  };
  const escolherModelo = async (modelo: string) => {
    await tenta(nucleo.mudarThread(p.emConversa!.threadId, { modelo }));
    await recarrega();
    p.fecha();
  };
  const abrirGestao = () => {
    p.fecha();
    if (loja.tela !== 'contas') abreTela('contas');
  };

  const resumoUso = (a: Agente) => {
    const c = contaAtiva(a);
    if (!loja.estado.tem[a]) return { texto: 'Não instalado', quente: false, pct: null as number | null };
    if (!c || !c.conectada) return { texto: 'Sem login', quente: false, pct: null as number | null };
    if (c.sem_plano) return { texto: 'Sem plano', quente: true, pct: null as number | null };
    if (contaLimitada(c)) return { texto: 'Limitado', quente: true, pct: 100 };
    if (c.usado !== null) return { texto: `${c.usado}%`, quente: false, pct: c.usado };
    return { texto: 'Pronto', quente: false, pct: null as number | null };
  };

  return (
    <div class="uso-pop" ref={caixa} role="dialog" aria-label="Uso e contas">
      <div class="uso-col uso-esq">
        <div class="uso-topo">
          <div>
            <strong>Uso</strong>
            <span class="fraco"> · todos os agentes</span>
          </div>
          <button
            type="button"
            class="icone-btn"
            aria-label="Atualizar uso das contas"
            title="Atualizar uso das contas"
            disabled={loja.sincronizando}
            onClick={() => void sincronizarContas()}
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M21 12a9 9 0 1 1-2.64-6.36L21 8" />
              <path d="M21 3v5h-5" />
            </svg>
          </button>
        </div>

        <div class="uso-lista" role="listbox" aria-label="Provedores">
          <For each={instalados()}>
            {(a) => {
              const r = () => resumoUso(a);
              return (
                <button
                  type="button"
                  class="uso-item"
                  aria-selected={foco() === a}
                  onMouseEnter={() => mudaFoco(a)}
                  onFocus={() => mudaFoco(a)}
                  onClick={() => mudaFoco(a)}
                >
                  <IconeAgente agente={a} />
                  <span class="uso-nome">{NOME_AGENTE[a]}</span>
                  <span class="uso-dir">
                    <Show when={r().pct !== null && !r().quente}>
                      <span class="uso mini" aria-hidden="true">
                        <span style={{ width: `${r().pct}%` }} />
                      </span>
                    </Show>
                    <span class="num" classList={{ quente: r().quente, fraco: !r().quente }}>
                      {r().texto}
                    </span>
                    <svg
                      width="13"
                      height="13"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="1.8"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M9 6l6 6-6 6" />
                    </svg>
                  </span>
                </button>
              );
            }}
          </For>
        </div>

        <div class="uso-pe">
          <Interruptor
            ligado={loja.estado.trocar}
            texto="Trocar no limite"
            muda={async (v) => {
              await tenta(nucleo.mudarTroca(v));
              await recarrega();
            }}
          />
          <button type="button" class="uso-link" onClick={abrirGestao}>
            <span>Gerenciar contas</span>
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M9 6l6 6-6 6" />
            </svg>
          </button>
        </div>
      </div>

      <div class="uso-col uso-detalhe">
        <div class="uso-topo">
          <div class="uso-titulo-prov">
            <IconeAgente agente={foco()} />
            <strong>{NOME_AGENTE[foco()]}</strong>
          </div>
          <Show when={loja.sincronizando}>
            <span class="fraco sub">Atualizando</span>
          </Show>
        </div>

        <Show when={p.emConversa?.agenteAtual === foco() && modelos().length}>
          <div class="uso-subcab">
            <span>Modelo</span>
          </div>
          <div class="uso-contas uso-modelos" role="group" aria-label="Modelo">
            <For each={modelos()}>
              {(m) => {
                const escolhido = () => (conversa()?.modelo ?? '') === m.id;
                return (
                  <button type="button" class="uso-conta-row" aria-pressed={escolhido()} onClick={() => void escolherModelo(m.id)}>
                    <span class="uso-check" aria-hidden="true">
                      {escolhido() ? '✓' : ''}
                    </span>
                    <span class="uso-conta-info">
                      <span class="cheio">{m.nome || m.id}</span>
                      <Show when={m.sobre}>
                        <span class="fraco sub cheio" title={m.sobre}>
                          {m.sobre}
                        </span>
                      </Show>
                    </span>
                  </button>
                );
              }}
            </For>
          </div>
        </Show>
        <Show when={ativaDoFoco()?.janelas?.length}>
          <div class="uso-cartao">
            <Janelas v={ativaDoFoco()!.janelas!} />
          </div>
        </Show>

        <div class="uso-subcab">
          <span>Contas</span>
        </div>

        <div class="uso-contas">
          <For each={contasDoFoco()}>
            {(c) => {
              const selecionada = () =>
                p.emConversa
                  ? loja.estado.threads.find((t) => t.id === p.emConversa!.threadId)?.conta === c.id
                  : ativaDoFoco()?.id === c.id;
              const lim = () => contaLimitada(c) && !c.sem_plano;
              return (
                <button type="button" class="uso-conta-row" aria-pressed={selecionada()} onClick={() => void escolherConta(c)}>
                  <span class="uso-check" aria-hidden="true">
                    {selecionada() ? '✓' : ''}
                  </span>
                  <span class="uso-conta-info">
                    <span class="cheio">{rotuloCurtoConta(c)}</span>
                    <Show when={c.organizacao || c.plano}>
                      <span class="fraco sub cheio">{[c.organizacao, c.plano].filter(Boolean).join(' · ')}</span>
                    </Show>
                  </span>
                  <span class="uso-conta-lado">
                    <Show
                      when={lim()}
                      fallback={
                        <Show
                          when={c.usado !== null}
                          fallback={<span class="fraco sub">{c.sem_plano ? 'Sem plano' : c.conectada ? '' : 'Sem login'}</span>}
                        >
                          <span class="uso-conta-med">
                            <span class="uso mini" aria-hidden="true">
                              <span style={{ width: `${c.usado}%` }} />
                            </span>
                            <span class="num">{c.usado}%</span>
                          </span>
                        </Show>
                      }
                    >
                      <span class="uso-conta-med">
                        <span class="uso mini limite" aria-hidden="true">
                          <span style={{ width: '100%' }} />
                        </span>
                        <span class="quente num">100%</span>
                      </span>
                    </Show>
                    <Show when={lim() && c.volta}>
                      <span class="fraco sub">{tempoRestante(c.volta)}</span>
                    </Show>
                  </span>
                </button>
              );
            }}
          </For>
        </div>
      </div>
    </div>
  );
}
