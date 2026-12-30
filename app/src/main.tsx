import { createEffect, createMemo, createSignal, For, lazy, Match, on, onCleanup, onMount, Show, Suspense, Switch } from 'solid-js';
import { Dynamic, render } from 'solid-js/web';
import '@fontsource-variable/archivo';
import '@fontsource-variable/geist';
import '@fontsource-variable/ibm-plex-sans';
import '@fontsource-variable/jetbrains-mono';
import './tokens.css';
import './tela.css';
import marca from '../../marca/letreiro-mono.svg?raw';
import { paleta, PRONTOS } from '../../tema/nucleo.js';
import { Aviso } from './editores/Barra';
import {
  abaAoLado,
  abaAtual,
  abas,
  abreArquivo,
  abreFerramenta,
  abreTarefa,
  fechaAba,
  giraAba,
  lembra,
  lembrado,
  NOMES,
  poeAoLado,
  sujos,
  chaveSujo,
  vaiPara,
  type Aba,
  type TipoAba,
} from './abas';
import {
  aqui,
  veste,
  abreProjeto,
  abreTela,
  abreThread,
  contaAtiva,
  contaLimitada,
  falha,
  geral,
  gosto,
  liga,
  loja,
  muda,
  noGeral,
  novaConversa,
  projeto,
  projetos,
  recarregaGit,
  tema,
  tenta,
  threads,
  vivo,
} from './loja';
import { adia, aviso, passo, procura, vigiaVersao } from './novidade';
import { abreFora, AGENTES, nucleo, ouve, pede, type Tema, mostraNaPasta } from './ponte';
import {
  Botao,
  BotaoIcone,
  Dialogos,
  Divisa,
  Firme,
  Fundo,
  Gato,
  Icone,
  IconeAgente,
  Itens,
  Menu,
  mostraSe,
  pergunta,
  rodaDeLado,
  type ItemMenu,
  type NomeIcone,
} from './partes';
import { UsoPopover } from './UsoPopover';
import { comandos, poeTeclas, tecla, teclaDe } from './comandos';
import Config, { ehConfig } from './Config';
import { comoAbre, FERRAMENTA } from './abrir';
import Centro, { reabreCom } from './Centro';
import Conversa from './Conversa';
import Lado from './Lado';
import Lembretes from './Lembretes';
import { comMenu, copia, Direito } from './direito';
import { abreInstrucoes, abrePasta, NovoProjeto, renomeiaProjeto, tiraProjeto, trazConversas } from './Projeto';
import { abreVps, VpsSeAberta } from './Vps';
import { ComparaSeAberta } from './Comparar';
import { LevarSeAberta } from './Levar';
const Terminais = lazy(() => import('./Terminal')),
  Paleta = lazy(() => import('./Paleta')),
  Captura = lazy(() => import('./Captura')),
  Widget = lazy(() => import('./Widget'));

function Abas(p: { lado?: () => void; ladoAberto: boolean; conversa?: () => void }) {
  const fecha = async (id: string, caminho?: string) => {
    if (
      caminho &&
      sujos[chaveSujo(caminho)] &&
      (await pergunta({ titulo: 'Fechar sem salvar?', texto: `${caminho} tem mudanças que não foram gravadas.`, sim: 'Fechar' })) === null
    )
      return;
    if (caminho) (await import('./codigo/modelos')).larga(caminho);
    fechaAba(id);
  };
  comandos.fecharAba = () => {
    const a = abaAtual();
    if (a) void fecha(a.id, a.caminho);
  };
  const [menu, abreMenu] = createSignal<{ a: Aba; x: number; y: number } | null>(null);
  const itens = (a: Aba): ItemMenu[] => [
    { nome: 'Pôr ao lado', icone: 'tabela', desligado: abas().length < 2, faz: () => poeAoLado(a.id) },
    { nome: 'Fechar', icone: 'fecha', faz: () => void fecha(a.id, a.caminho) },
    {
      nome: 'Fechar as outras',
      icone: 'fecha',
      desligado: abas().length < 2,
      faz: async () => {
        for (const x of abas().filter((y) => y.id !== a.id)) await fecha(x.id, x.caminho);
      },
    },
    ...(a.tipo === 'arquivo' && a.caminho ? reabreCom(a) : []),
  ];
  return (
    <div class="abas" role="tablist" aria-label="Abertos" onWheel={rodaDeLado}>
      <Show when={p.lado}>
        {(f) => <BotaoIcone n="lateral" class="abre-lado" nome="Agentes e arquivos" aria-expanded={p.ladoAberto} onClick={() => f()()} />}
      </Show>
      <For each={abas()}>
        {(a) => (
          <div
            class="aba"
            classList={{ ligada: abaAtual()?.id === a.id, 'ao-lado': abaAoLado()?.id === a.id }}
            onContextMenu={(e) => {
              e.preventDefault();
              abreMenu({ a, x: e.clientX, y: e.clientY });
            }}
            ref={mostraSe(() => abaAtual()?.id === a.id)}
          >
            <button
              type="button"
              role="tab"
              aria-selected={abaAtual()?.id === a.id}
              title={a.caminho ?? a.nome}
              onClick={() => vaiPara(a.id)}
              onAuxClick={(e) => {
                if (e.button === 1) void fecha(a.id, a.caminho);
              }}
            >
              <Show when={a.tipo === 'arquivo' && a.caminho}>
                <Icone n={FERRAMENTA[comoAbre(a)][1]} t={15} />
              </Show>
              <Show when={loja.estado.oficios.find((o) => o.id === a.quem)}>{(o) => <Gato gato={o().gato} lado={20} />}</Show>
              {a.nome}
              <Show when={a.caminho && abas().some((x) => x.id !== a.id && x.nome === a.nome && x.caminho !== a.caminho)}>
                <span class="fraco sub">{a.caminho!.split('/').at(-2) ?? projeto()?.nome}</span>
              </Show>
              <Show when={a.tipo === 'mudanca'}>
                <span class="fraco sub">{a.permissao ? 'proposta' : 'mudança'}</span>
              </Show>
            </button>
            <button type="button" class="aba-x" aria-label={`Fechar ${a.nome}`} onClick={() => void fecha(a.id, a.caminho)}>
              <Show when={a.caminho && sujos[chaveSujo(a.caminho)]} fallback={<Icone n="fecha" t={13} />}>
                <span class="bolinha" />
              </Show>
            </button>
          </div>
        )}
      </For>
      <Menu
        nome="Abrir ferramenta"
        n="mais"
        itens={FERRAMENTAS.map(([t, icone]) => ({ nome: NOMES[t]!, icone, faz: () => abreFerramenta(t) }))}
      />
      <Show when={p.conversa}>
        {(f) => <BotaoIcone n="conversa" class="abre-conversa" nome="Mostrar conversa" onClick={() => f()()} />}
      </Show>
      <Show when={menu()} keyed>
        {(m) => <Itens em={() => ({ left: m.x, right: m.x, top: m.y, bottom: m.y })} itens={itens(m.a)} fecha={() => abreMenu(null)} />}
      </Show>
    </div>
  );
}

const NOVIDADES = 'https://github.com/IgorOlive11/concat/releases/tag';
const FERRAMENTAS: [TipoAba, NomeIcone][] = [
  ['navegador', 'navegador'],
  ['versoes', 'versoes'],
  ['pedidos', 'pedido'],
  ['provas', 'provas'],
  ['banco', 'banco'],
  ['publicar', 'foguete'],
];
/** Uso do plano, sempre a um clique: so as contas dos agentes instalados. */
function Uso() {
  const [aberto, abre] = createSignal(false);
  comandos.uso = () => abre(!aberto());
  const resumo = createMemo(() =>
    AGENTES.filter((a) => loja.estado.tem[a])
      .slice(0, 3)
      .map((a) => ({ a, c: contaAtiva(a) }))
      .filter(({ c }) => c?.conectada),
  );
  return (
    <div class="uso-topo-caixa">
      <button type="button" class="uso-chip" aria-label="Uso das contas" aria-expanded={aberto()} onClick={() => abre(!aberto())}>
        <For each={resumo()} fallback={<span>Contas</span>}>
          {({ a, c }) => (
            <span class="uso-mini" classList={{ quente: contaLimitada(c) || !!c?.sem_plano }}>
              <IconeAgente agente={a} tamanho={15} />
              <span class="num">{c?.sem_plano ? 'Sem plano' : contaLimitada(c) ? 'No limite' : c?.usado != null ? `${c.usado}%` : ''}</span>
            </span>
          )}
        </For>
      </button>
      <Show when={aberto()}>
        <div class="topo-pop">
          <UsoPopover fecha={() => abre(false)} />
        </div>
      </Show>
    </div>
  );
}

function App() {
  const [pronto, abre] = createSignal(false),
    [terminal, abreTerminal] = createSignal(false),
    [paletaAberta, abrePaleta] = createSignal<'' | 'arquivos' | 'comandos' | 'juntar'>('');
  onMount(async () => {
    const [vista, nomeTema] = decodeURIComponent(window.location.hash.slice(1)).split('~');
    await tenta(liga());
    if (nomeTema) {
      const t = (PRONTOS as Tema[]).find((x) => x.name === nomeTema);
      if (t) veste(t);
    }
    if (['ajustes', 'contas', 'tema', 'gatos', 'rotinas', 'maquinas', 'atalhos', 'memoria', 'conectores', 'novo'].includes(vista))
      muda('tela', vista as 'contas');
    else if (vista === 'quadro') abreProjeto(geral()!.id);
    else if (vista === 'conversa' && threads()[1]) await abreThread(threads()[1].id);
    else if (vista === 'nova-conversa') await novaConversa();
    else if (vista === 'vps') abreVps();
    else if (vista === 'nova') await procura(true);
    else if (vista?.startsWith('arquivo:')) abreArquivo(vista.slice(8));
    else if (vista === 'terminal') {
      abreArquivo('src/frete/frete.ts');
      abreTerminal(true);
    } else if (vista?.startsWith('ver:')) abreFerramenta(vista.slice(4) as TipoAba);
    abre(true);
    if (vista === 'uso') comandos.uso();
  });
  createEffect(() => {
    const p = paleta(tema()),
      r = document.documentElement.style;
    for (const [k, v] of Object.entries(p)) if (typeof v === 'string') r.setProperty(`--${k}`, v);
    r.colorScheme = p.cs!;
    r.setProperty('--letra', `'${tema().letra ?? 'Archivo'} Variable'`);
  });
  const [semConversa, tiraConversa] = createSignal(lembrado('concat.sem-conversa', false)),
    [semArvore, tiraArvore] = createSignal(lembrado('concat.sem-arvore', false)),
    // Janela pequena com arquivo aberto: a lateral vira gaveta, para o arquivo caber.
    pequena = window.matchMedia('(max-width: 1179px)'),
    [estreita, poeEstreita] = createSignal(pequena.matches),
    [gaveta, abreGaveta] = createSignal(false),
    apertada = () => estreita() && noProjeto() && !noGeral() && (!!abas().length || terminal());
  onMount(() => {
    const mede = () => poeEstreita(pequena.matches),
      fora = (e: PointerEvent) => {
        if (gaveta() && !(e.target as Element).closest?.('.lado, .abre-lado, .menu-flut, .dialogo')) abreGaveta(false);
      },
      sai = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && !e.defaultPrevented) abreGaveta(false);
      };
    pequena.addEventListener('change', mede);
    window.addEventListener('pointerdown', fora, true);
    window.addEventListener('keydown', sai);
    onCleanup(() => {
      pequena.removeEventListener('change', mede);
      window.removeEventListener('pointerdown', fora, true);
      window.removeEventListener('keydown', sai);
    });
  });
  // Escolheu o arquivo ou a conversa: a gaveta ja serviu.
  createEffect(on([() => abaAtual()?.id, () => loja.thread, apertada], () => abreGaveta(false), { defer: true }));
  // Abrir uma conversa traz o painel de volta.
  createEffect(
    on(
      () => loja.thread,
      (t) => {
        if (t) tiraConversa(false);
      },
      { defer: true },
    ),
  );
  // O agente abriu uma pagina: a pessoa ve acontecer.
  onMount(() => {
    const f = ouve<{ projeto: string; tipo: string; quem?: string }>('navegador', (a) => {
      if (a.tipo === 'abriu' && a.projeto === loja.projeto) abreFerramenta('navegador', a.quem);
    });
    onCleanup(() => void f.then((x) => x()));
    onCleanup(vigiaVersao());
    // O widget, a bandeja e o clique num aviso pedem uma conversa, uma tarefa ou uma tela.
    const ir = ouve<{ thread: string | null; tela: string | null; tarefa?: string | null }>('ir', (a) => {
      if (a.thread) {
        // A conversa pode ter sido apagada depois do aviso.
        if (!loja.estado.threads.some((t) => t.id === a.thread)) return;
        tiraConversa(false);
        void abreThread(a.thread);
      } else if (a.tarefa) abreTarefa(a.tarefa);
      else if (a.tela === 'quadro') abreProjeto(geral()!.id);
    });
    onCleanup(() => void ir.then((x) => x()));
  });
  Object.assign(comandos, {
    mostrarTerminal: () => abreTerminal(true),
    conversa: () => {
      tiraConversa(!semConversa());
      lembra('concat.sem-conversa', semConversa());
    },
    arvore: () => {
      if (apertada()) return void abreGaveta(!gaveta());
      tiraArvore(!semArvore());
      lembra('concat.sem-arvore', semArvore());
    },
    terminal: () => abreTerminal(!terminal()),
    irParaArquivo: () => abrePaleta('arquivos'),
    escolherArquivo: () => abrePaleta('juntar'),
    comandos: () => abrePaleta('comandos'),
    buscar: () => abreFerramenta('busca'),
    proximaAba: () => giraAba(1),
    abaAnterior: () => giraAba(-1),
    quadro: () => abreProjeto(geral()!.id),
    novaConversa: () => void novaConversa(),
    versoes: () => abreFerramenta('versoes'),
    navegador: () => abreFerramenta('navegador'),
    pedidos: () => abreFerramenta('pedidos'),
    provas: () => abreFerramenta('provas'),
    banco: () => abreFerramenta('banco'),
    publicar: () => abreFerramenta('publicar'),
    contas: () => abreTela('contas'),
    personalizar: () => abreTela('tema'),
    rotinas: () => abreTela('rotinas'),
    novoProjeto: () => abreTela('novo'),
    memoria: () => abreTela('memoria'),
    configuracoes: () => abreTela('ajustes'),
    maquinas: () => abreTela('maquinas'),
    widget: () => void tenta(pede('widget', { aberto: !gosto().widget?.aberto })),
    atalhos: () => abreTela('atalhos'),
  });
  onMount(() => {
    window.addEventListener('keydown', tecla, true);
    onCleanup(() => window.removeEventListener('keydown', tecla, true));
  });
  createEffect(() => poeTeclas(gosto().teclas ?? {}));
  createEffect(
    on(aqui, (a) => {
      if (!a) return;
      void recarregaGit(a);
      void nucleo.vigiar(a).catch(() => {});
    }),
  );
  createEffect(
    on(
      () => loja.projeto,
      () => abrePaleta(''),
      { defer: true },
    ),
  );
  const tarefas = createMemo(() => {
      const feito = new Set(loja.quadro.colunas.filter((c) => c.tipo === 'feito').map((c) => c.id));
      return loja.quadro.cartoes.filter((c) => !feito.has(c.coluna)).length;
    }),
    noProjeto = () => loja.tela === 'projeto' && !!projeto() && (noGeral() || !!projetos().length),
    /** Sem nada aberto no meio, arquivos e conversa dividem a tela. */
    semMeio = () => noProjeto() && !(noGeral() ? abaAtual() : abas().length) && !terminal(),
    temLado = () => noProjeto() && (noGeral() ? !abaAtual() : apertada() ? gaveta() : !semArvore()),
    esperando = (id: string) =>
      loja.estado.threads.some((t) => t.projeto === id && (vivo(t.id).vida === 'espera' || loja.novas.includes(t.id)));
  /** O projeto aberto: no menu do topo e no botao direito da aba dele. */
  const doProjeto = (): ItemMenu[] => [
    { nome: 'Instruções do projeto', icone: 'texto', faz: () => void abreInstrucoes() },
    { nome: 'Renomear', icone: 'lapis', faz: () => void renomeiaProjeto() },
    !projeto()!.maquina && { nome: 'Mostrar na pasta', icone: 'pasta', faz: () => void tenta(mostraNaPasta(projeto()!.pasta)) },
    { nome: 'Copiar caminho', icone: 'frente', faz: () => copia(projeto()!.pasta) },
    !projeto()!.maquina && { nome: 'Trazer conversas do Claude Code', icone: 'conversa', faz: () => void trazConversas() },
    { nome: 'Tirar do Concat', icone: 'fecha', quente: true, faz: () => void tiraProjeto() },
  ];
  return (
    <Show when={pronto()}>
      <div
        class="app"
        classList={{ 'sem-meio': semMeio(), 'sem-lado': !temLado() || apertada(), apertada: apertada(), 'no-geral': noGeral() }}
      >
        <Direito />
        <Show when={aviso()}>
          {(n) => (
            <section class="versao-aviso" role="dialog" aria-label="Versão nova">
              <Gato gato={0} vida="fala" lado={44} />
              <div>
                <strong>{n().pronta ? `Concat ${n().versao} está pronto` : `Saiu o Concat ${n().versao}`}</strong>
                <button type="button" class="elo sub" onClick={() => void abreFora(`${NOVIDADES}/v${n().versao}`)}>
                  O que mudou
                </button>
              </div>
              <div class="acoes">
                <button type="button" class="leve" onClick={adia}>
                  Depois
                </button>
                <Botao principal compacto onClick={() => passo()?.faz?.()}>
                  {n().pronta ? 'Atualizar' : 'Baixar'}
                </Botao>
              </div>
            </section>
          )}
        </Show>
        <Fundo anda={!noProjeto() || loja.tela === 'tema'} />
        <header class="topo">
          <span class="marca" innerHTML={marca} />
          <nav aria-label="Projetos" onWheel={rodaDeLado}>
            <button type="button" aria-pressed={noGeral() && loja.tela === 'projeto'} onClick={() => abreProjeto(geral()!.id)}>
              <Icone n="quadro" />
              Geral
              <Show when={tarefas()}>
                <span class="fraco num">{tarefas()}</span>
              </Show>
            </button>
            <For each={projetos()}>
              {(p) => (
                <button
                  type="button"
                  ref={(e) => {
                    mostraSe(() => p.id === loja.projeto)(e);
                    comMenu(doProjeto)(e);
                  }}
                  aria-pressed={p.id === loja.projeto && loja.tela === 'projeto'}
                  title={p.pasta}
                  onClick={() => abreProjeto(p.id)}
                  onContextMenu={() => abreProjeto(p.id)}
                >
                  {p.nome}
                  <Show when={p.id !== loja.projeto && esperando(p.id)}>
                    <i class="nova-resposta" role="img" aria-label="Tem resposta" />
                  </Show>
                </button>
              )}
            </For>
          </nav>
          <Menu
            nome="Projeto novo ou existente"
            n="mais"
            itens={[
              { nome: 'Novo projeto', icone: 'mais', faz: () => abreTela('novo') },
              { nome: 'Abrir pasta', icone: 'pasta', faz: () => void abrePasta() },
              { nome: 'Abrir na VPS', icone: 'nuvem', faz: abreVps },
            ]}
          />
          <span class="folga" />
          <div class="topo-dir">
            <Show when={!aviso() && passo()}>
              {(p) => (
                <button
                  type="button"
                  class="leve nova"
                  aria-label={p().nome}
                  title={`${p().nome}. Concat ${loja.nova?.versao}`}
                  disabled={!p().faz}
                  onClick={() => p().faz?.()}
                >
                  <Icone n={loja.nova?.pronta ? 'recarrega' : 'baixa'} />
                  <span>{p().nome}</span>
                </button>
              )}
            </Show>
            <Uso />
            <BotaoIcone n="terminal" nome="Terminal" aria-pressed={terminal()} onClick={() => abreTerminal(!terminal())} />
            <Menu
              nome="Mais"
              itens={[
                { nome: 'Configurações', icone: 'ajustes', atalho: teclaDe('configuracoes'), faz: () => abreTela('ajustes') },
                { nome: 'Agendados', icone: 'relogio', faz: () => abreTela('rotinas') },
                { nome: 'Widget na tela', icone: 'alfinete', certo: !!gosto().widget?.aberto, faz: () => comandos.widget() },
                { nome: 'Todos os comandos', icone: 'busca', faz: () => abrePaleta('comandos') },
                !!projeto() && !noGeral() && { nome: projeto()!.nome, titulo: true, faz: () => {} },
                ...(projeto() && !noGeral() ? doProjeto() : []),
              ]}
            />
          </div>
        </header>
        <Show when={temLado()}>
          <Firme nome="A lateral">
            <Lado />
          </Firme>
        </Show>
        <main>
          <Show when={loja.erro}>
            <div class="erro" role="alert">
              <span>{loja.erro}</span>
              <BotaoIcone n="fecha" nome="Fechar" onClick={() => muda('erro', '')} />
            </div>
          </Show>
          <Show when={!semMeio()}>
            <div class="palco">
              <Suspense>
                <Switch
                  fallback={
                    <Show when={noProjeto()} fallback={<NovoProjeto />}>
                      <Show when={abas().length || apertada()}>
                        <Abas
                          lado={noGeral() || (temLado() && !apertada()) ? undefined : () => comandos.arvore?.()}
                          ladoAberto={temLado()}
                          conversa={semConversa() ? () => comandos.conversa?.() : undefined}
                        />
                        <Show when={abas().length}>
                          <div class="mesa" classList={{ dupla: !!abaAoLado() }}>
                            <Show when={abaAtual()}>
                              {(a) => (
                                <section class="mesa-lado entra">
                                  <Firme nome={a().nome}>
                                    <Centro aba={a()} />
                                  </Firme>
                                </section>
                              )}
                            </Show>
                            <Show when={abaAoLado()}>
                              {(a) => (
                                <section class="mesa-lado entra">
                                  <Centro aba={a()} />
                                </section>
                              )}
                            </Show>
                          </div>
                        </Show>
                      </Show>
                    </Show>
                  }
                >
                  <Match when={ehConfig(loja.tela)}>
                    <Firme nome="Esta tela">
                      <Config />
                    </Firme>
                  </Match>
                </Switch>
              </Suspense>
            </div>
            <Show when={terminal()}>
              <div class="gaveta">
                <Divisa nome="Altura do terminal" guarda="l-terminal" padrao={260} min={120} max={700} deitada inverte />
                <Suspense>
                  <Terminais fecha={() => abreTerminal(false)} />
                </Suspense>
              </div>
            </Show>
          </Show>
        </main>
        <Show when={noProjeto() && (!semConversa() || semMeio())}>
          <Firme nome="A conversa">
            <Conversa />
          </Firme>
        </Show>
        <Show when={paletaAberta()}>
          {(m) => (
            <Suspense>
              <Paleta modo={m() as 'arquivos'} fecha={() => abrePaleta('')} />
            </Suspense>
          )}
        </Show>
        <Lembretes />
        <Aviso />
        <VpsSeAberta />
        <LevarSeAberta />
        <ComparaSeAberta />
        <Dialogos />
      </div>
    </Show>
  );
}
window.addEventListener('unhandledrejection', (e) => {
  // O editor cancela o proprio trabalho quando a pessoa segue em frente. Nao e erro.
  if (e.reason?.name === 'Canceled') return e.preventDefault();
  falha(e.reason);
});
const raiz = document.getElementById('app')!;
const solta = ({ '#captura': Captura, '#widget': Widget } as Record<string, typeof Captura>)[window.location.hash.split('~')[0]];
if (solta) {
  if (window.location.hash.startsWith('#captura')) document.documentElement.classList.add('captura');
  render(
    () => (
      <Suspense>
        <Dynamic component={solta} />
      </Suspense>
    ),
    raiz,
  );
} else render(() => <App />, raiz);
