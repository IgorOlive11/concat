import { createMemo, createSignal, For, Show } from 'solid-js';
import { abreTela, contaAtiva, contaLimitada, loja, recarrega, rotuloCurtoConta, sincronizarContas, tenta } from './loja';
import { AGENTES, NOME_AGENTE, nucleo, type Agente, type Conta } from './ponte';
import { IconeAgente, Interruptor, tempoRestante } from './partes';

/** Popover rapido de Uso e Contas (dois niveis, inspirado no painel de uso do Orca). */
export function UsoPopover(p: { fecha: () => void; emConversa?: { threadId: string; agenteAtual: Agente } }) {
  const instalados = createMemo(() => {
    const lista = AGENTES.filter((a) => loja.estado.tem[a]);
    return lista.length ? lista : AGENTES;
  });
  const [foco, mudaFoco] = createSignal<Agente>(p.emConversa?.agenteAtual ?? instalados()[0]);
  const contasDoFoco = createMemo(() => loja.estado.contas.filter((c) => c.agente === foco()));
  const ativaDoFoco = createMemo(() => contaAtiva(foco()));

  const escolherConta = async (c: Conta) => {
    if (p.emConversa) {
      await tenta(nucleo.usarConta(p.emConversa.threadId, c.id));
    } else {
      await tenta(nucleo.selecionarContaAtiva(c.id));
    }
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
    if (contaLimitada(c)) return { texto: 'Limitado', quente: true, pct: 100 };
    if (c.usado !== null) return { texto: `${c.usado}%`, quente: false, pct: c.usado };
    return { texto: 'Pronto', quente: false, pct: null as number | null };
  };

  return (
    <div class="uso-pop" role="dialog" aria-label="Uso e contas">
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
          <span class="fraco sub">{loja.sincronizando ? 'Atualizando...' : 'Contas disponíveis'}</span>
        </div>

        <Show when={ativaDoFoco()}>
          {(c) => (
            <div class="uso-cartao">
              <div class="uso-cartao-topo">
                <strong>{rotuloCurtoConta(c())}</strong>
                <span class="num" classList={{ quente: contaLimitada(c()), fraco: !contaLimitada(c()) }}>
                  {contaLimitada(c()) ? 'Limitado' : c().usado !== null ? `${c().usado}% usado` : c().conectada ? 'Conectada' : 'Sem login'}
                </span>
              </div>
              <Show when={contaLimitada(c())}>
                <p class="fraco sub">
                  {NOME_AGENTE[foco()]} está no limite agora{c().volta ? ` (${tempoRestante(c().volta)})` : ''}.
                </p>
              </Show>
              <Show when={!contaLimitada(c()) && c().usado !== null}>
                <span class="uso largo" aria-hidden="true">
                  <span style={{ width: `${c().usado}%` }} />
                </span>
              </Show>
            </div>
          )}
        </Show>

        <div class="uso-subcab">
          <span>Contas</span>
          <span>Usado</span>
        </div>

        <div class="uso-contas">
          <For each={contasDoFoco()}>
            {(c) => {
              const selecionada = () =>
                p.emConversa
                  ? loja.estado.threads.find((t) => t.id === p.emConversa!.threadId)?.conta === c.id
                  : ativaDoFoco()?.id === c.id;
              const lim = () => contaLimitada(c);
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
                          fallback={<span class="fraco sub">{c.conectada ? 'Uso indisponível' : 'Sem login'}</span>}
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

        <div class="uso-pe">
          <button type="button" class="uso-link" onClick={abrirGestao}>
            <span>Adicionar ou gerenciar contas</span>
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
    </div>
  );
}
