import { createEffect, createMemo, createSignal, For, lazy, Match, onMount, Show, Suspense, Switch } from 'solid-js';
import { render } from 'solid-js/web';
import '@fontsource-variable/archivo';
import '@fontsource-variable/jetbrains-mono';
import './tokens.css';
import './tela.css';
import marca from '../../marca/letreiro-mono.svg?raw';
import { paleta, PRONTOS } from '../../tema/nucleo.js';
import {
  abreProjeto, abreTela, abreThread, atual, contaAtiva, contaLimitada, liga, loja, muda, projeto, recarrega, tema, tenta, threads, vivo,
} from './loja';
import { AGENTES, nucleo, type Tema } from './ponte';
import { estadoTexto, Fundo, Gato, IconeAgente } from './partes';
import Conversa from './Conversa';
import Projeto from './Projeto';
import { UsoPopover } from './UsoPopover';

const Contas = lazy(() => import('./Contas'));
const Personalizar = lazy(() => import('./Personalizar'));

function App() {
  const [pronto, abre] = createSignal(false);
  const [usoAberto, mudaUso] = createSignal(false);

  onMount(async () => {
    const hash = decodeURIComponent(window.location.hash.slice(1));
    const [vista, nomeTema] = hash ? hash.split('~') : ['', ''];
    if (nomeTema) {
      const achado = (PRONTOS as Tema[]).find((x) => x.name === nomeTema);
      if (achado) await tenta(nucleo.mudarTema(achado));
    }
    await tenta(liga());
    if (vista === 'contas') muda('tela', 'contas');
    else if (vista === 'tema') muda('tela', 'tema');
    else if (vista === 'conversa' && threads()[0]) await abreThread(threads()[0].id);
    else if (vista === 'uso') mudaUso(true);
    abre(true);
  });

  createEffect(() => {
    const p = paleta(tema());
    const r = document.documentElement.style;
    for (const [k, v] of Object.entries(p)) if (typeof v === 'string') r.setProperty(`--${k}`, v);
    r.colorScheme = p.cs!;
  });

  const escolhe = async () => {
    const p = await tenta(nucleo.escolherProjeto());
    if (p) {
      await recarrega();
      abreProjeto(p.id);
    }
  };

  const resumoBarra = createMemo(() =>
    AGENTES.filter((a) => loja.estado.tem[a]).slice(0, 3).map((a) => {
      const c = contaAtiva(a);
      const lim = contaLimitada(c);
      return { agente: a, lim, pct: c?.usado ?? null };
    }),
  );

  return (
    <Show when={pronto()}>
      <div class="app">
        <Fundo anda={(!atual() && loja.tela === 'projeto') || loja.tela === 'tema'} />

        <header class="topo">
          <span class="marca" innerHTML={marca} />
          <nav aria-label="Projetos">
            <For each={loja.estado.projetos}>
              {(p) => (
                <button type="button" aria-pressed={p.id === loja.projeto && loja.tela === 'projeto'} onClick={() => abreProjeto(p.id)}>
                  {p.nome}
                </button>
              )}
            </For>
            <button type="button" class="mais" onClick={escolhe} aria-label="Abrir pasta" title="Abrir pasta">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </button>
          </nav>

          <div class="topo-dir">
            <button type="button" class="leve" aria-pressed={loja.tela === 'contas'} onClick={() => { mudaUso(false); abreTela('contas'); }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
              </svg>
              Contas
            </button>
            <button type="button" class="leve" aria-pressed={loja.tela === 'tema'} onClick={() => { mudaUso(false); abreTela('tema'); }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M4 7h9M17 7h3M15 5v4M4 12h3M11 12h9M9 10v4M4 17h7M15 17h5M13 15v4" />
              </svg>
              Personalizar
            </button>
          </div>
        </header>

        <Show when={projeto()}>
          <aside class="lado">
            <nav class="lado-lista" aria-label="Agentes">
              <button
                type="button"
                class="nome"
                aria-pressed={!atual() && loja.tela === 'projeto'}
                onClick={() => abreProjeto(loja.projeto)}
              >
                {projeto()!.nome}
              </button>
              <For each={threads()}>
                {(t) => (
                  <button
                    type="button"
                    aria-pressed={t.id === loja.thread && loja.tela === 'projeto'}
                    onClick={() => abreThread(t.id)}
                  >
                    <Gato gato={t.gato} vida={vivo(t.id).vida} lado={36} />
                    <span class="lado-info">
                      <span class="cheio">{t.nome}</span>
                      <span class="sub" classList={{ quente: vivo(t.id).vida === 'espera', fraco: vivo(t.id).vida !== 'espera' }}>
                        {estadoTexto(vivo(t.id).vida) || 'Pronto'}
                      </span>
                    </span>
                  </button>
                )}
              </For>
            </nav>

            <div class="lado-rodape">
              <Show when={usoAberto()}>
                <div class="lado-pop">
                  <UsoPopover fecha={() => mudaUso(false)} />
                </div>
              </Show>
              <button type="button" class="uso-chip" aria-expanded={usoAberto()} onClick={() => mudaUso(!usoAberto())}>
                <span class="fraco">Uso</span>
                <span class="uso-chips">
                  <For each={resumoBarra()}>
                    {(r) => (
                      <span class="uso-mini" classList={{ quente: r.lim }}>
                        <IconeAgente agente={r.agente} tamanho={14} />
                        <Show when={r.lim} fallback={<Show when={r.pct !== null}><span class="num">{r.pct}%</span></Show>}>
                          <span>!</span>
                        </Show>
                      </span>
                    )}
                  </For>
                </span>
              </button>
            </div>
          </aside>
        </Show>

        <main>
          <Show when={loja.erro}>
            <div class="erro" role="alert">
              <span>{loja.erro}</span>
              <button type="button" class="leve" onClick={() => muda('erro', '')}>Fechar</button>
            </div>
          </Show>

          <Switch fallback={<Projeto />}>
            <Match when={loja.tela === 'contas'}>
              <Suspense><Contas /></Suspense>
            </Match>
            <Match when={loja.tela === 'tema'}>
              <Suspense><Personalizar /></Suspense>
            </Match>
            <Match when={atual()}>
              <Conversa />
            </Match>
          </Switch>
        </main>
      </div>
    </Show>
  );
}

render(() => <App />, document.getElementById('app')!);
