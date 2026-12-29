// O lado esquerdo: os agentes, os arquivos do projeto e, embaixo, em que versao ele esta. No geral, o quadro.
import { lazy, Show, Suspense } from 'solid-js';
import { abreFerramenta } from './abas';
import { Agentes } from './Agentes';
import Arvore from './codigo/Arvore';
import { loja, noGeral, projeto } from './loja';
import { Divisa, Icone } from './partes';

const Quadro = lazy(() => import('./Quadro'));

function Rodape() {
  const g = () => loja.git[loja.projeto],
    n = () => new Set(g()?.mudancas.map((m) => m.caminho)).size;
  return (
    <button type="button" class="lado-git" onClick={() => abreFerramenta('versoes')} title="Versões">
      <Icone n="versoes" />
      <Show when={g()?.tem} fallback={<span>Guardar versões</span>}>
        <span class="cheio">{g()!.solta ? 'Fora de uma branch' : g()!.branch}</span>
        <Show when={g()!.atras}>
          <span class="num fraco">{g()!.atras}↓</span>
        </Show>
        <Show when={g()!.naFrente}>
          <span class="num fraco">{g()!.naFrente}↑</span>
        </Show>
        <span class="folga" />
        <Show when={n()}>
          <span class="num quente">
            {n()} {n() === 1 ? 'mudança' : 'mudanças'}
          </span>
        </Show>
      </Show>
    </button>
  );
}
export default function Lado() {
  return (
    <aside class="lado" classList={{ largo: noGeral() }} aria-label={noGeral() ? 'Quadro' : 'Projeto'}>
      <Show
        when={!noGeral()}
        fallback={
          <Suspense>
            <Quadro />
          </Suspense>
        }
      >
        <Divisa nome="Largura da lateral" guarda="l-lado" padrao={264} min={190} max={560} />
        <Show when={projeto()?.maquina}>
          <span class="maquina" title={projeto()!.maquina!}>
            <Icone n="nuvem" t={14} />
            {projeto()!.maquina!.split('@').at(-1)}
          </span>
        </Show>
        <Agentes />
        <Arvore />
        <Rodape />
      </Show>
    </aside>
  );
}
