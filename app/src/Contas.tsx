import { createMemo, createSignal, For, Show } from 'solid-js';
import { contaAtiva, contaLimitada, loja, recarrega, rotuloConta, rotuloCurtoConta, sincronizarContas, tenta } from './loja';
import { AGENTES, INSTALAR_AGENTE, NOME_AGENTE, nucleo, type Agente, type Conta } from './ponte';
import { Botao, BotaoIcone, horaCurta, Icone, IconeAgente, Interruptor, Menu } from './partes';
import { Janelas } from './UsoPopover';

/** Cada janela do plano com a sua barra: a de 5 horas, a da semana. */
function BarraUso(p: { conta: Conta }) {
  const lim = () => contaLimitada(p.conta) && !p.conta.janelas?.length;
  return (
    <Show
      when={p.conta.conectada && !p.conta.sem_plano}
      fallback={
        <span classList={{ quente: p.conta.conectada, fraco: !p.conta.conectada }}>{p.conta.conectada ? 'Sem plano' : 'Sem login'}</span>
      }
    >
      <Show
        when={lim()}
        fallback={
          <Show
            when={p.conta.janelas?.length}
            fallback={
              <Show when={p.conta.usado !== null}>
                <div class="metrica">
                  <span class="uso" aria-hidden="true">
                    <span style={{ width: `${p.conta.usado}%` }} />
                  </span>
                  <span class="num">{p.conta.usado}% usado</span>
                </div>
              </Show>
            }
          >
            <Janelas v={p.conta.janelas!} />
          </Show>
        }
      >
        <div class="metrica">
          <span class="uso limite" aria-hidden="true">
            <span style={{ width: '100%' }} />
          </span>
          <span class="quente num">Limitado{p.conta.volta ? ` · ${horaCurta(p.conta.volta)}` : ''}</span>
        </div>
      </Show>
    </Show>
  );
}

/** Tela completa de Contas de Provedores de IA (acordeao limpo, sem campo livre obrigatorio). */
export default function Contas() {
  const [abertos, mudaAbertos] = createSignal<Record<string, boolean>>({ claude: true, antigravity: true, gemini: true });
  const [ocupado, poeOcupado] = createSignal<string>('');
  const [editando, poeEditando] = createSignal<{ id: string; nome: string } | null>(null);

  const alterna = (a: Agente) => mudaAbertos((x) => ({ ...x, [a]: !x[a] }));

  const adicionar = async (a: Agente) => {
    if (ocupado()) return;
    mudaAbertos((x) => ({ ...x, [a]: true }));
    poeOcupado(`add:${a}`);
    await tenta(nucleo.novaConta(a));
    await recarrega();
    poeOcupado('');
  };

  const conectar = async (c: Conta) => {
    if (ocupado()) return;
    // Estes dois fazem perguntas antes de abrir o navegador: o login acontece no terminal do Concat.
    if (c.agente === 'opencode' || c.agente === 'gemini')
      return void (await import('./Terminal')).entraNoTerminal(c.agente, c.padrao ? null : c.id);
    poeOcupado(`con:${c.id}`);
    await tenta(nucleo.conectarConta(c.id));
    await recarrega();
    poeOcupado('');
  };

  const trocar = async (c: Conta) => {
    await tenta(nucleo.selecionarContaAtiva(c.id));
    await recarrega();
  };

  const salvarNome = async (e: Event) => {
    e.preventDefault();
    const ed = editando();
    if (!ed || !ed.nome.trim()) return;
    await tenta(nucleo.renomearConta(ed.id, ed.nome));
    await recarrega();
    poeEditando(null);
  };

  const remover = async (c: Conta) => {
    await tenta(nucleo.removerConta(c.id));
    await recarrega();
  };

  return (
    <section class="contas-pagina">
      <div class="contas-tela">
        <div class="cabecalho-tela">
          <div>
            <h1>Contas</h1>
          </div>
          <BotaoIcone
            n="recarrega"
            nome={loja.sincronizando ? 'Atualizando' : 'Atualizar'}
            disabled={loja.sincronizando}
            onClick={() => void sincronizarContas()}
          />
        </div>

        <div class="painel linhas">
          <Interruptor
            ligado={loja.estado.trocar}
            texto="Trocar de conta automaticamente ao atingir o limite"
            muda={async (v) => {
              await tenta(nucleo.mudarTroca(v));
              await recarrega();
            }}
          />
        </div>

        <div class="provedores" role="region" aria-label="Provedores de IA">
          <For each={AGENTES}>
            {(a) => {
              const lista = createMemo(() => loja.estado.contas.filter((c) => c.agente === a));
              const quantas = createMemo(() => lista().filter((c) => !c.padrao || c.conectada).length);
              const ativa = createMemo(() => contaAtiva(a));
              const instalado = () => loja.estado.tem[a];
              const aberto = () => !!abertos()[a];
              const adicionando = () => ocupado() === `add:${a}`;

              return (
                <div class="provedor">
                  <div class="provedor-cab">
                    <button type="button" class="provedor-abre" aria-expanded={aberto()} onClick={() => alterna(a)}>
                      <IconeAgente agente={a} tamanho={18} />
                      <strong>{NOME_AGENTE[a]}</strong>
                      <Show when={quantas()}>
                        <span class="contagem fraco" title={quantas() === 1 ? '1 conta' : `${quantas()} contas`}>
                          <Icone n="pessoas" t={14} />
                          {quantas()}
                        </span>
                      </Show>
                      <span class="provedor-ativa cheio" classList={{ fraco: !instalado() || !ativa()?.conectada }}>
                        {!instalado() ? 'Não instalado' : ativa()?.conectada ? rotuloCurtoConta(ativa()) : 'Padrão do sistema'}
                      </span>
                    </button>

                    <div class="provedor-acoes">
                      <button
                        type="button"
                        class="icone-btn"
                        aria-label={`Adicionar conta ${NOME_AGENTE[a]}`}
                        title={`Adicionar conta ${NOME_AGENTE[a]}`}
                        disabled={!instalado() || !!ocupado()}
                        onClick={() => void adicionar(a)}
                      >
                        <Icone n="mais" t={16} />
                      </button>
                      <button
                        type="button"
                        class="icone-btn"
                        aria-label={aberto() ? `Recolher ${NOME_AGENTE[a]}` : `Expandir ${NOME_AGENTE[a]}`}
                        aria-expanded={aberto()}
                        onClick={() => alterna(a)}
                      >
                        <svg
                          width="16"
                          height="16"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="1.8"
                          stroke-linecap="round"
                          stroke-linejoin="round"
                          classList={{ virado: aberto() }}
                          aria-hidden="true"
                        >
                          <path d="M6 9l6 6 6-6" />
                        </svg>
                      </button>
                    </div>
                  </div>

                  <Show when={aberto()}>
                    <div class="provedor-corpo">
                      <Show when={adicionando()}>
                        <div class="conta-aviso">Aguardando login oficial de {NOME_AGENTE[a]} no navegador...</div>
                      </Show>

                      <Show when={!instalado()}>
                        <div class="conta-aviso fraco">{INSTALAR_AGENTE[a]}</div>
                      </Show>

                      <For each={lista()}>
                        {(c) => {
                          const ehAtiva = () => ativa()?.id === c.id;
                          const conectando = () => ocupado() === `con:${c.id}`;
                          const emEdicao = () => editando()?.id === c.id;
                          const detalhe = () => {
                            if (c.padrao) {
                              const meta = [c.organizacao, c.plano].filter(Boolean).join(' · ');
                              return meta || `Usar o login do ${NOME_AGENTE[a]} neste computador.`;
                            }
                            return [c.organizacao, c.plano].filter(Boolean).join(' · ') || 'Conta isolada no Concat';
                          };

                          return (
                            <div class="conta-linha">
                              <div class="conta-info">
                                <Show
                                  when={emEdicao()}
                                  fallback={
                                    <>
                                      <div class="conta-titulo">
                                        <strong class="cheio">{rotuloConta(c)}</strong>
                                        <Show when={ehAtiva()}>
                                          <span class="selo">Ativa</span>
                                        </Show>
                                      </div>
                                      <span class="fraco sub cheio">{detalhe()}</span>
                                    </>
                                  }
                                >
                                  <form class="renomear-form" onSubmit={(e) => void salvarNome(e)}>
                                    <input
                                      value={editando()!.nome}
                                      onInput={(e) => poeEditando({ id: c.id, nome: e.currentTarget.value })}
                                      aria-label="Nome da conta"
                                      autofocus
                                    />
                                    <Botao compacto principal type="submit">
                                      Salvar
                                    </Botao>
                                    <Botao compacto onClick={() => poeEditando(null)}>
                                      Cancelar
                                    </Botao>
                                  </form>
                                </Show>
                              </div>

                              <div class="conta-lado">
                                <BarraUso conta={c} />

                                <Show when={!c.conectada && instalado()}>
                                  <Botao compacto disabled={!!ocupado()} onClick={() => void conectar(c)}>
                                    {conectando() ? 'Entre no navegador' : 'Entrar'}
                                  </Botao>
                                </Show>

                                <Show when={c.conectada && !ehAtiva()}>
                                  <Botao compacto onClick={() => void trocar(c)}>
                                    Trocar
                                  </Botao>
                                </Show>

                                <Menu
                                  nome={`Ações para ${rotuloCurtoConta(c)}`}
                                  itens={[
                                    { nome: 'Renomear', icone: 'lapis', faz: () => poeEditando({ id: c.id, nome: c.nome }) },
                                    instalado() && { nome: 'Entrar de novo', icone: 'recarrega', faz: () => void conectar(c) },
                                    !c.padrao && { nome: 'Remover conta', icone: 'lixo', quente: true, faz: () => void remover(c) },
                                  ]}
                                />
                              </div>
                            </div>
                          );
                        }}
                      </For>
                    </div>
                  </Show>
                </div>
              );
            }}
          </For>
        </div>
      </div>
    </section>
  );
}
