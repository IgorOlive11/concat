import { createEffect, createMemo, createSignal, For, lazy, Match, on, onCleanup, onMount, Show, Suspense, Switch } from 'solid-js';
import { render } from 'solid-js/web';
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
  abaAtual,
  abas,
  abreArquivo,
  abreFerramenta,
  fechaAba,
  giraAba,
  lembra,
  lembrado,
  sujos,
  chaveSujo,
  vaiPara,
  type TipoAba,
} from './abas';
import { veste, abreProjeto, abreTela, abreThread, falha, liga, loja, muda, projeto, tema, tenta, threads } from './loja';
import { passo, procura, vigiaVersao } from './novidade';
import { nucleo, ouve, type Tema } from './ponte';
import { Botao, Dialogos, Divisa, Fundo, Icone, Menu, pergunta } from './partes';
import { comandos, tecla } from './comandos';
import Centro from './Centro';
import Conversa from './Conversa';
import Lado from './Lado';
import Lembretes from './Lembretes';
import { abrePasta, SemProjeto } from './Projeto';
import { abreVps, VpsSeAberta } from './Vps';

const Contas = lazy(() => import('./Contas')),
  Personalizar = lazy(() => import('./Personalizar')),
  Quadro = lazy(() => import('./Quadro')),
  Gatos = lazy(() => import('./Gatos'));
const Terminais = lazy(() => import('./Terminal')),
  Paleta = lazy(() => import('./Paleta')),
  Captura = lazy(() => import('./Captura'));

function Abas() {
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
  return (
    <div class="abas" role="tablist" aria-label="Abertos">
      <For each={abas()}>
        {(a) => (
          <div
            class="aba"
            classList={{ ligada: abaAtual()?.id === a.id }}
            ref={(e) =>
              createEffect(() => {
                if (abaAtual()?.id === a.id) queueMicrotask(() => e.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
              })
            }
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
              {a.nome}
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
    </div>
  );
}

function App() {
  const [pronto, abre] = createSignal(false),
    [uso, mudaUso] = createSignal(false),
    [terminal, abreTerminal] = createSignal(false),
    [paletaAberta, abrePaleta] = createSignal<'' | 'arquivos' | 'comandos'>('');
  onMount(async () => {
    const [vista, nomeTema] = decodeURIComponent(window.location.hash.slice(1)).split('~');
    await tenta(liga());
    if (nomeTema) {
      const t = (PRONTOS as Tema[]).find((x) => x.name === nomeTema);
      if (t) veste(t);
    }
    if (['contas', 'tema', 'quadro', 'gatos'].includes(vista)) muda('tela', vista as 'contas');
    else if (vista === 'conversa' && threads()[1]) await abreThread(threads()[1].id);
    else if (vista === 'uso') mudaUso(true);
    else if (vista === 'vps') abreVps();
    else if (vista === 'nova') await procura(true);
    else if (vista?.startsWith('arquivo:')) abreArquivo(vista.slice(8));
    else if (vista === 'terminal') {
      abreArquivo('src/frete/frete.ts');
      abreTerminal(true);
    } else if (vista?.startsWith('ver:')) abreFerramenta(vista.slice(4) as TipoAba);
    abre(true);
  });
  createEffect(() => {
    const p = paleta(tema()),
      r = document.documentElement.style;
    for (const [k, v] of Object.entries(p)) if (typeof v === 'string') r.setProperty(`--${k}`, v);
    r.colorScheme = p.cs!;
    r.setProperty('--letra', `'${tema().letra ?? 'Archivo'} Variable'`);
  });
  const [semConversa, tiraConversa] = createSignal(lembrado('concat.sem-conversa', false));
  // Abrir uma conversa pela lista traz o painel de volta.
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
    const f = ouve<{ projeto: string; tipo: string }>('navegador', (a) => {
      if (a.tipo === 'abriu' && a.projeto === loja.projeto) abreFerramenta('navegador');
    });
    onCleanup(() => void f.then((x) => x()));
    onCleanup(vigiaVersao());
  });
  Object.assign(comandos, {
    mostrarTerminal: () => abreTerminal(true),
    conversa: () => {
      tiraConversa(!semConversa());
      lembra('concat.sem-conversa', semConversa());
    },
    terminal: () => abreTerminal(!terminal()),
    irParaArquivo: () => abrePaleta('arquivos'),
    comandos: () => abrePaleta('comandos'),
    buscar: () => abreFerramenta('busca'),
    proximaAba: () => giraAba(1),
    abaAnterior: () => giraAba(-1),
    quadro: () => abreTela('quadro'),
    versoes: () => abreFerramenta('versoes'),
  });
  onMount(() => {
    window.addEventListener('keydown', tecla, true);
    onCleanup(() => window.removeEventListener('keydown', tecla, true));
  });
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
    noProjeto = () => loja.tela === 'projeto' && !!projeto();
  return (
    <Show when={pronto()}>
      <div class="app" classList={{ aberto: noProjeto() }}>
        <Fundo anda={(noProjeto() && !abaAtual()) || loja.tela === 'tema'} />
        <header class="topo">
          <span class="marca" innerHTML={marca} />
          <nav aria-label="Projetos">
            <button type="button" aria-pressed={loja.tela === 'quadro'} onClick={() => abreTela('quadro')}>
              <Icone n="quadro" />
              Quadro
              <Show when={tarefas()}>
                <span class="quente num">{tarefas()}</span>
              </Show>
            </button>
            <For each={loja.estado.projetos}>
              {(p) => (
                <button type="button" aria-pressed={p.id === loja.projeto && loja.tela === 'projeto'} onClick={() => abreProjeto(p.id)}>
                  {p.nome}
                </button>
              )}
            </For>
          </nav>
          <Menu
            nome="Abrir projeto"
            n="mais"
            itens={[
              { nome: 'Pasta deste computador', faz: () => void abrePasta() },
              { nome: 'Pasta na VPS', faz: abreVps },
            ]}
          />
          <span class="folga" />
          <div class="topo-dir">
            <Show when={passo()}>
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
            <Show when={noProjeto()}>
              <button type="button" class="leve" aria-pressed={!semConversa()} title="Ctrl+Alt+B" onClick={() => comandos.conversa()}>
                <Icone n="conversa" />
                Conversa
              </button>
            </Show>
            <button type="button" class="leve" aria-pressed={terminal()} onClick={() => abreTerminal(!terminal())}>
              <Icone n="terminal" />
              Terminal
            </button>
            <button type="button" class="leve" aria-pressed={loja.tela === 'contas'} onClick={() => abreTela('contas')}>
              <Icone n="pessoas" />
              Contas
            </button>
            <button type="button" class="leve" aria-pressed={loja.tela === 'tema'} onClick={() => abreTela('tema')}>
              <Icone n="ajustes" />
              Personalizar
            </button>
          </div>
        </header>
        <Show when={projeto()}>
          <Lado uso={uso()} mudaUso={mudaUso} />
        </Show>
        <main>
          <Show when={loja.erro}>
            <div class="erro" role="alert">
              <span>{loja.erro}</span>
              <Botao compacto onClick={() => muda('erro', '')}>
                Fechar
              </Botao>
            </div>
          </Show>
          <div class="palco">
            <Suspense>
              <Switch
                fallback={
                  <Show when={projeto()} fallback={<SemProjeto />}>
                    <Show when={abas().length}>
                      <Abas />
                    </Show>
                    <Centro />
                  </Show>
                }
              >
                <Match when={loja.tela === 'contas'}>
                  <Contas />
                </Match>
                <Match when={loja.tela === 'tema'}>
                  <Personalizar />
                </Match>
                <Match when={loja.tela === 'quadro'}>
                  <Quadro />
                </Match>
                <Match when={loja.tela === 'gatos'}>
                  <Gatos />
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
        </main>
        <Show when={noProjeto() && !semConversa()}>
          <Conversa />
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
if (window.location.hash === '#captura') {
  document.documentElement.classList.add('captura');
  render(
    () => (
      <Suspense>
        <Captura />
      </Suspense>
    ),
    raiz,
  );
} else render(() => <App />, raiz);
void nucleo;
