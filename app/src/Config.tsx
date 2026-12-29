// Configuracoes: uma lista de assuntos de um lado, o assunto do outro e uma busca que acha qualquer ajuste.
import { createMemo, createResource, createSignal, For, lazy, Match, onCleanup, onMount, Show, Suspense, Switch } from 'solid-js';
import { LISTA, donoDa, nomeDaTecla, teclaDe } from './comandos';
import { MODOS } from './Compositor';
import { abreThread, acentua, geral, gosto, loja, muda, mudaGosto, mudaModoNovo, tenta, type Tela } from './loja';
import { nomeDaMaquina, useMaquinas } from './Levar';
import { modo, passo, procura } from './novidade';
import { Botao, BotaoIcone, Escolha, Icone, Interruptor, Menu, pergunta, type NomeIcone } from './partes';
import { abreFora, NOME_AGENTE, nucleo, pede, pj, type Agente } from './ponte';
import { explica } from './Vps';

const Contas = lazy(() => import('./Contas')),
  Conectores = lazy(() => import('./Conectores')),
  Gatos = lazy(() => import('./Gatos')),
  Aparencia = lazy(() => import('./Personalizar')),
  Rotinas = lazy(() => import('./Rotinas')),
  Trazer = lazy(() => import('./Trazer'));

const ASSUNTOS: [Tela, string, NomeIcone, string][] = [
  ['ajustes', 'Geral', 'ajustes', 'avisos notificação atalho anotar modo permissão automático atualização versão widget bandeja'],
  ['contas', 'Contas', 'pessoas', 'login claude codex gemini limite plano provedor agente trocar'],
  ['conectores', 'Conectores', 'elo', 'mcp servidor gmail notion jira github figma ferramenta serviço integração'],
  ['maquinas', 'Máquinas', 'nuvem', 'vps servidor ssh pc desligado remoto instalar'],
  ['rotinas', 'Agendados', 'relogio', 'hora rotina todo dia automático'],
  ['memoria', 'Memória', 'spec', 'lembrar instruções preferências agentes'],
  ['tema', 'Aparência', 'balde', 'tema cor fundo claro escuro letra fonte transparência'],
  ['gatos', 'Gatos', 'imagem', 'avatar desenho agente'],
  ['atalhos', 'Atalhos', 'codigo', 'teclado tecla comando'],
  ['trazer', 'Trazer do Orca', 'baixa', 'importar projeto conversa orca'],
];
export const ehConfig = (t: Tela) => t !== 'projeto' && t !== 'novo';

export default function Config() {
  const [busca, poeBusca] = createSignal('');
  const acha = createMemo(() => {
    const q = busca()
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    return ASSUNTOS.filter(
      (a) =>
        !q ||
        `${a[1]} ${a[3]}`
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .includes(q),
    );
  });
  const sai = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !e.defaultPrevented && !(e.target as HTMLElement).closest('input, textarea, select, dialog, .menu-flut'))
      muda('tela', 'projeto');
  };
  onMount(() => {
    addEventListener('keydown', sai);
    onCleanup(() => removeEventListener('keydown', sai));
  });
  return (
    <div class="config">
      <nav class="config-lado" aria-label="Configurações">
        <button type="button" class="config-volta" onClick={() => muda('tela', 'projeto')}>
          <Icone n="volta" t={16} />
          Voltar
        </button>
        <label class="busca-c">
          <Icone n="busca" t={15} />
          <input
            value={busca()}
            onInput={(e) => poeBusca(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && acha()[0]) muda('tela', acha()[0][0]);
              if (e.key === 'Escape') poeBusca('');
            }}
            aria-label="Buscar configuração"
            placeholder="Buscar"
          />
        </label>
        <For each={acha()} fallback={<p class="fraco sub">Nada com “{busca()}”.</p>}>
          {([id, nome, icone]) => (
            <button type="button" class="config-item" aria-current={loja.tela === id ? 'page' : undefined} onClick={() => muda('tela', id)}>
              <Icone n={icone} />
              {nome}
            </button>
          )}
        </For>
      </nav>
      <Suspense>
        <Switch>
          <Match when={loja.tela === 'ajustes'}>
            <Geral />
          </Match>
          <Match when={loja.tela === 'contas'}>
            <Contas />
          </Match>
          <Match when={loja.tela === 'conectores'}>
            <Conectores />
          </Match>
          <Match when={loja.tela === 'maquinas'}>
            <Maquinas />
          </Match>
          <Match when={loja.tela === 'rotinas'}>
            <Rotinas />
          </Match>
          <Match when={loja.tela === 'memoria'}>
            <Memoria />
          </Match>
          <Match when={loja.tela === 'tema'}>
            <Aparencia />
          </Match>
          <Match when={loja.tela === 'gatos'}>
            <Gatos />
          </Match>
          <Match when={loja.tela === 'atalhos'}>
            <Atalhos />
          </Match>
          <Match when={loja.tela === 'trazer'}>
            <Trazer />
          </Match>
        </Switch>
      </Suspense>
    </div>
  );
}

/** Uma tecla que a pessoa troca apertando a nova. */
function Tecla(p: { nome: string; valor: string; muda: (t: string) => void; le?: (e: KeyboardEvent) => string }) {
  const [ouvindo, ouve] = createSignal(false);
  return (
    <button
      type="button"
      class="tecla"
      classList={{ ouvindo: ouvindo() }}
      aria-label={`${p.nome}: ${p.valor || 'sem atalho'}`}
      onClick={() => ouve(true)}
      onBlur={() => ouve(false)}
      onKeyDown={(e) => {
        if (!ouvindo()) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Escape') return void ouve(false);
        if (e.key === 'Backspace') {
          ouve(false);
          return p.muda('');
        }
        const t = (p.le ?? nomeDaTecla)(e);
        if (!t || !/Ctrl|Alt|Super|^F\d/.test(t)) return;
        ouve(false);
        p.muda(t);
      }}
    >
      {ouvindo() ? 'Aperte a nova' : p.valor || 'Nenhum'}
    </button>
  );
}

function Geral() {
  const [versao] = createResource(() => pede<string>('versao_do_app').catch(() => '')),
    [vendo, ve] = createSignal('');
  const atualiza = async () => {
    ve('Procurando');
    try {
      ve((await procura()) ? '' : 'Tudo em dia');
    } catch (e) {
      ve(acentua(String(e)));
    }
  };
  // O atalho de anotar vale no sistema inteiro: o nome da tecla e o que o Windows entende.
  const doSistema = (e: KeyboardEvent) =>
    ['Control', 'Alt', 'Shift', 'Meta'].includes(e.key) || !(e.ctrlKey || e.altKey || e.metaKey)
      ? ''
      : [e.ctrlKey && 'Ctrl', e.metaKey && 'Super', e.altKey && 'Alt', e.shiftKey && 'Shift', e.code.replace(/^Key|^Digit/, '')]
          .filter(Boolean)
          .join('+');
  return (
    <section class="contas-pagina">
      <div class="contas-tela">
        <div class="cabecalho-tela">
          <h1>Geral</h1>
        </div>
        <h2 class="config-grupo">Agentes</h2>
        <div class="painel linhas">
          <div class="linha">
            <span>Conversa nova começa em</span>
            <select
              class="config-escolha"
              aria-label="Conversa nova começa em"
              value={loja.modoNovo}
              onChange={(e) => mudaModoNovo(e.currentTarget.value as 'perguntar')}
            >
              <For each={MODOS}>{([m, n]) => <option value={m}>{n}</option>}</For>
            </select>
          </div>
          <Interruptor
            ligado={!gosto().semAviso}
            texto="Avisar quando um agente terminar ou precisar de você"
            muda={(v) => void mudaGosto({ semAviso: !v })}
          />
        </div>
        <h2 class="config-grupo">Fora do Concat</h2>
        <div class="painel linhas">
          <Interruptor
            ligado={!!gosto().widget?.aberto}
            texto="Widget sempre por cima, com o que importa agora"
            muda={(v) => void tenta(pede('widget', { aberto: v }))}
          />
          <Interruptor
            ligado={!!gosto().bandeja}
            texto="Fechar a janela deixa o Concat na bandeja"
            muda={(v) => void mudaGosto({ bandeja: v })}
          />
          <div class="linha">
            <span>Atalho para anotar de qualquer programa</span>
            <Tecla
              nome="Atalho para anotar"
              valor={(gosto().atalho ?? 'Ctrl+Alt+Space').replace('Space', 'Espaço')}
              le={doSistema}
              muda={(atalho) => void mudaGosto({ atalho })}
            />
          </div>
        </div>
        <h2 class="config-grupo">Concat {versao()}</h2>
        <div class="painel linhas">
          <div class="linha">
            <span>Atualizações</span>
            <Escolha
              nome="Atualizações"
              opcoes={
                [
                  ['sozinho', 'Automáticas'],
                  ['avisa', 'Só avisar'],
                  ['nunca', 'Desligadas'],
                ] as const
              }
              valor={modo()}
              muda={(m) => void mudaGosto({ atualiza: m })}
            />
          </div>
          <div class="linha">
            <span role="status">{loja.nova ? `A versão ${loja.nova.versao} está pronta para baixar` : vendo()}</span>
            <span class="acoes">
              <Show when={loja.nova}>
                {(n) => (
                  <Botao compacto onClick={() => void abreFora(`https://github.com/IgorOlive11/concat/releases/tag/v${n().versao}`)}>
                    O que mudou
                  </Botao>
                )}
              </Show>
              <Show
                when={passo()}
                fallback={
                  <Botao compacto disabled={vendo() === 'Procurando'} onClick={() => void atualiza()}>
                    Procurar atualização
                  </Botao>
                }
              >
                {(p) => (
                  <Botao compacto disabled={!p().faz} onClick={() => p().faz?.()}>
                    {p().nome}
                  </Botao>
                )}
              </Show>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

function Maquinas() {
  const todas = useMaquinas(),
    [texto, escreve] = createSignal('');
  const soma = (e: Event) => {
    e.preventDefault();
    const m = texto().trim();
    if (!m) return;
    escreve('');
    void mudaGosto({ maquinas: [m, ...(gosto().maquinas ?? []).filter((x) => x !== m)] });
  };
  return (
    <section class="contas-pagina">
      <div class="contas-tela">
        <div class="cabecalho-tela">
          <h1>Máquinas</h1>
        </div>
        <form class="vps-campo" onSubmit={soma}>
          <Icone n="nuvem" t={18} />
          <input
            value={texto()}
            onInput={(e) => escreve(e.currentTarget.value)}
            aria-label="Máquina nova"
            placeholder="usuario@servidor"
            spellcheck={false}
            autocomplete="off"
          />
          <button type="submit" class="vps-vai" aria-label="Somar máquina" title="Somar máquina" disabled={!texto().trim()}>
            <Icone n="mais" t={18} />
          </button>
        </form>
        <For each={todas()}>{(m) => <Maquina m={m} />}</For>
      </div>
    </section>
  );
}
function Maquina(p: { m: string }) {
  const [agente, poeAgente] = createSignal<Agente>('claude'),
    [vez, conta] = createSignal(0),
    [aberta, abre] = createSignal(false);
  const [ver] = createResource(
    () => (aberta() ? ([agente(), vez()] as const) : null),
    async ([a]) =>
      nucleo.vpsVer(p.m, a).then(
        (v) => ({ v, erro: null }),
        (e) => ({ v: null, erro: explica(String(e), nomeDaMaquina(p.m)) }),
      ),
  );
  const la = () => loja.estado.threads.filter((t) => t.copia?.maquina === p.m && !t.arquivada),
    minha = () => (gosto().maquinas ?? []).includes(p.m);
  const tira = async () => {
    if ((await pergunta({ titulo: `Tirar ${nomeDaMaquina(p.m)}?`, texto: 'Nada muda na máquina.', sim: 'Tirar' })) === null) return;
    await mudaGosto({ maquinas: (gosto().maquinas ?? []).filter((x) => x !== p.m) });
  };
  const estado = () => {
    if (!aberta() || ver.loading) return aberta() ? 'Olhando' : '';
    const v = ver()?.v;
    if (!v) return ver()?.erro?.titulo ?? '';
    if (!v.git) return 'Falta o Git';
    if (!v.agente) return `Falta o ${NOME_AGENTE[agente()]}`;
    if (!v.login) return `${NOME_AGENTE[agente()]} sem conta`;
    return 'Pronta';
  };
  return (
    <div class="maquina-c">
      <div class="linha">
        <button type="button" class="maquina-nome" aria-expanded={aberta()} onClick={() => abre(!aberta())}>
          <Icone n={aberta() ? 'baixo' : 'lado'} t={15} />
          <Icone n="nuvem" />
          <strong class="cheio">{p.m}</strong>
        </button>
        <span
          class="sub"
          classList={{ quente: aberta() && !ver.loading && estado() !== 'Pronta', fraco: estado() === 'Olhando' }}
          role="status"
        >
          {estado() || (la().length ? `${la().length} ${la().length > 1 ? 'conversas' : 'conversa'}` : '')}
        </span>
        <Show when={minha()}>
          <Menu nome={`Ações de ${p.m}`} itens={[{ nome: 'Tirar da lista', icone: 'fecha', faz: () => void tira() }]} />
        </Show>
      </div>
      <Show when={aberta()}>
        <div class="linha">
          <span>Conferir para</span>
          <span class="acoes">
            <select
              class="config-escolha"
              aria-label="Agente"
              value={agente()}
              onChange={(e) => poeAgente(e.currentTarget.value as Agente)}
            >
              <For each={Object.entries(NOME_AGENTE)}>{([a, n]) => <option value={a}>{n}</option>}</For>
            </select>
            <BotaoIcone n="recarrega" nome="Conferir de novo" onClick={() => conta((n) => n + 1)} />
          </span>
        </div>
        <Show when={ver()?.erro}>{(e) => <p class="maquina-dica fraco">{e().dica}</p>}</Show>
        <Show when={ver()?.v}>
          {(v) => (
            <>
              <For
                each={
                  [
                    ['Git', v().git, v().instalaGit, 'Instalar'],
                    [NOME_AGENTE[agente()], v().agente, v().instalaAgente, 'Instalar'],
                    [`Conta do ${NOME_AGENTE[agente()]}`, v().login, v().agente ? v().entra : null, 'Entrar'],
                  ] as [string, boolean, string | null, string][]
                }
              >
                {([n, ok, comando, faz]) => (
                  <div class="linha">
                    <span class="maquina-tem" classList={{ falta: !ok }}>
                      <Icone n={ok ? 'certo' : 'fecha'} t={15} />
                      {n}
                    </span>
                    <Show when={!ok && comando}>
                      <Botao
                        compacto
                        onClick={async () => {
                          muda('tela', 'projeto');
                          (await import('./comandos')).comandos.mostrarTerminal?.();
                          await (await import('./Terminal')).abreTerminal({ nome: nomeDaMaquina(p.m), maquina: p.m, comando: comando! });
                        }}
                      >
                        {faz}
                      </Botao>
                    </Show>
                  </div>
                )}
              </For>
              <Show when={v().livre !== null}>
                <div class="linha">
                  <span>Espaço livre</span>
                  <span class="num" classList={{ quente: v().livre! < 2048 }}>
                    {(v().livre! / 1024).toFixed(1).replace('.', ',')} GB
                  </span>
                </div>
              </Show>
            </>
          )}
        </Show>
        <For each={la()}>
          {(t) => (
            <button type="button" class="linha maquina-fio" onClick={() => void abreThread(t.id)}>
              <span class="cheio">{t.nome}</span>
              <Icone n="lado" t={14} />
            </button>
          )}
        </For>
      </Show>
    </div>
  );
}

function Memoria() {
  const g = () => geral()!.id;
  const [antes, poeAntes] = createSignal<string | null>(null),
    [texto, escreve] = createSignal(''),
    [salvo, poeSalvo] = createSignal(true);
  let relogio = 0;
  onMount(async () => {
    const t = await pj(g(), 'ler', { caminho: 'memoria.md' }).then(
      (x) => x.texto ?? '',
      () => '',
    );
    poeAntes(t);
    escreve(t);
  });
  const grava = async () => {
    clearTimeout(relogio);
    if (salvo()) return;
    const t = texto();
    if ((await tenta(pj(g(), 'gravar', { caminho: 'memoria.md', texto: t, antes: null }).then(() => true))) && texto() === t)
      poeSalvo(true);
  };
  onCleanup(() => void grava());
  return (
    <section class="contas-pagina">
      <div class="contas-tela memoria-tela">
        <div class="cabecalho-tela">
          <h1>Memória</h1>
          <span class="fraco sub" role="status">
            {antes() === null ? '' : salvo() ? 'Salva' : 'Salvando'}
          </span>
        </div>
        <textarea
          class="memoria-campo"
          aria-label="O que todos os agentes lembram"
          placeholder={'- Responda curto\n- Uso Windows\n- Nunca mande nada para outra pessoa sem perguntar'}
          value={texto()}
          disabled={antes() === null}
          onInput={(e) => {
            escreve(e.currentTarget.value);
            poeSalvo(false);
            clearTimeout(relogio);
            relogio = window.setTimeout(() => void grava(), 800);
          }}
        />
      </div>
    </section>
  );
}

function Atalhos() {
  const [busca, poeBusca] = createSignal('');
  const troca = async (c: string, t: string) => {
    const dono = donoDa(t);
    if (dono && dono !== c) {
      const nome = LISTA.find((x) => x[0] === dono)![1];
      if ((await pergunta({ titulo: `${t} já é de “${nome}”`, texto: 'Passar para este comando?', sim: 'Passar' })) === null) return;
      await mudaGosto({ teclas: { ...gosto().teclas, [dono]: '', [c]: t } });
    } else await mudaGosto({ teclas: { ...gosto().teclas, [c]: t } });
  };
  const volta = () => void mudaGosto({ teclas: {} });
  return (
    <section class="contas-pagina">
      <div class="contas-tela">
        <div class="cabecalho-tela">
          <h1>Atalhos</h1>
          <Show when={Object.keys(gosto().teclas ?? {}).length}>
            <Botao compacto onClick={volta}>
              Voltar ao original
            </Botao>
          </Show>
        </div>
        <label class="busca-c">
          <Icone n="busca" t={15} />
          <input
            value={busca()}
            onInput={(e) => poeBusca(e.currentTarget.value)}
            aria-label="Buscar comando"
            placeholder="Buscar comando"
          />
        </label>
        <div class="painel linhas">
          <For each={LISTA.filter((c) => `${c[1]} ${teclaDe(c[0])}`.toLowerCase().includes(busca().toLowerCase()))}>
            {([c, nome]) => (
              <div class="linha">
                <span>{nome}</span>
                <Tecla nome={nome} valor={teclaDe(c)} muda={(t) => void troca(c, t)} />
              </div>
            )}
          </For>
        </div>
      </div>
    </section>
  );
}
