import { createEffect, createSignal, For, lazy, Match, onMount, Show, Suspense, Switch } from 'solid-js';
import { render } from 'solid-js/web';
import '@fontsource-variable/archivo'; import '@fontsource-variable/jetbrains-mono'; import './tokens.css'; import './tela.css';
import marca from '../../marca/letreiro-mono.svg?raw';
import { paleta } from '../../tema/nucleo.js';
import { abreProjeto, abreThread, atual, liga, loja, muda, projeto, recarrega, tema, tenta, threads, vivo } from './loja';
import { nucleo } from './ponte';
import { estadoTexto, Fundo, Gato } from './partes';
import Conversa from './Conversa'; import Projeto from './Projeto';
const Personalizar = lazy(() => import('./Personalizar'));

function App() {
  const [pronto, abre] = createSignal(false); onMount(async () => { await tenta(liga()); abre(true); });
  createEffect(() => { const p = paleta(tema()), r = document.documentElement.style; for (const [k, v] of Object.entries(p)) if (typeof v === 'string') r.setProperty(`--${k}`, v); r.colorScheme = p.cs!; });
  const escolhe = async () => { const p = await tenta(nucleo.escolherProjeto()); if (p) { await recarrega(); abreProjeto(p.id); } };
  return <Show when={pronto()}><div class="app"><Fundo anda={!atual() || loja.tela === 'tema'} />
    <header class="topo"><span class="marca" innerHTML={marca} /><nav aria-label="Projetos"><For each={loja.estado.projetos}>{(p) => <button type="button" aria-pressed={p.id === loja.projeto} onClick={() => abreProjeto(p.id)}>{p.nome}</button>}</For><button type="button" onClick={escolhe} aria-label="Abrir pasta" title="Abrir pasta">+</button></nav><button type="button" class="leve" aria-pressed={loja.tela === 'tema'} onClick={() => muda('tela', loja.tela === 'tema' ? 'projeto' : 'tema')}>Personalizar</button></header>
    <Show when={projeto()}><nav class="lado" aria-label="Agentes"><button type="button" class="nome" aria-pressed={!atual()} onClick={() => abreProjeto(loja.projeto)}>{projeto()!.nome}</button><For each={threads()}>{(t) => <button type="button" aria-pressed={t.id === loja.thread} onClick={() => abreThread(t.id)}><Gato gato={t.gato} vida={vivo(t.id).vida} lado={36} /><span><span class="cheio">{t.nome}</span><span classList={{ quente: vivo(t.id).vida === 'espera', fraco: vivo(t.id).vida !== 'espera' }}>{estadoTexto(vivo(t.id).vida)}</span></span></button>}</For></nav></Show>
    <main><Show when={loja.erro}><div class="erro" role="alert"><span>{loja.erro}</span><button type="button" class="leve" onClick={() => muda('erro', '')}>Fechar</button></div></Show>
      <Switch fallback={<Projeto />}><Match when={loja.tela === 'tema'}><Suspense><Personalizar /></Suspense></Match><Match when={atual()}><Conversa /></Match></Switch></main></div></Show>;
}
render(() => <App />, document.getElementById('app')!);
