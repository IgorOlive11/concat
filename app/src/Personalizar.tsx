import { createEffect, For } from 'solid-js';
import { coresFundo, CORES, paleta, PRONTOS } from '../../tema/nucleo.js';
import { FUNDOS, vesteAmostras } from '../../tema/fundo.js';
import { tema, veste } from './loja';
import type { Tema } from './ponte';
import { calmo, Escolha } from './partes';

declare module 'solid-js' {
  namespace JSX {
    interface IntrinsicElements {
      'fundo-amostra': { 'attr:nome': string; 'aria-hidden'?: 'true' };
    }
  }
}

export default function Personalizar() {
  const muda = (o: Partial<Tema>) => veste({ ...tema(), name: '', ...o });
  createEffect(() => vesteAmostras(coresFundo(tema(), 0.9), !calmo));

  return (
    <section class="projeto">
      <h1>Personalizar</h1>
      <div class="quadros" role="group" aria-label="Tema">
        <For each={PRONTOS as Tema[]}>
          {(m) => {
            const q = paleta(m);
            return (
              <button
                type="button"
                class="quadro"
                aria-pressed={tema().name === m.name}
                onClick={() => veste({ ...m, fundo: tema().fundo, letra: tema().letra })}
              >
                <svg data-amostra-tema viewBox="0 0 160 96" aria-hidden="true">
                  <path d="M0 0H160V96H0Z" fill={q.bg} />
                  <path d="M0 50C40 36 62 60 92 52S140 28 160 34V96H0Z" fill={m.cor} opacity=".36" />
                  <path d="M60 96C92 86 112 58 160 56V96Z" fill={m.c2} opacity=".62" />
                  <path d="M0 0H42V96H0Z" fill={q.cd} />
                  <path d="M9 16H32V21H9Z" fill={q.t2} />
                  <path d="M9 29H32V41H9Z" fill={m.cor} />
                </svg>
                <span>{m.name}</span>
              </button>
            );
          }}
        </For>
      </div>

      <div class="painel">
        <h2>Fundo</h2>
        <div class="quadros" role="group" aria-label="Fundo">
          <For each={[...Object.keys(FUNDOS), 'Liso']}>
            {(n) => (
              <button type="button" class="quadro" aria-pressed={tema().fundo === n} onClick={() => muda({ fundo: n })}>
                <fundo-amostra attr:nome={n} aria-hidden="true" />
                <span>{n}</span>
              </button>
            )}
          </For>
        </div>
      </div>

      <div class="painel linhas">
        <div class="linha">
          <span>Modo</span>
          <Escolha nome="Modo" opcoes={[['Escuro', 'Escuro'], ['Claro', 'Claro']] as const} valor={tema().modo} muda={(modo) => muda({ modo })} />
        </div>
        <div class="linha">
          <span>Cor</span>
          <span class="cores" role="group" aria-label="Cor">
            <For each={CORES}>
              {([n, c]) => (
                <button type="button" aria-label={n} title={n} aria-pressed={tema().cor === c} onClick={() => muda({ cor: c })}>
                  <span style={{ background: c }} />
                </button>
              )}
            </For>
          </span>
        </div>
        <div class="linha">
          <span>Gatos</span>
          <Escolha nome="Gatos" opcoes={[['Cor', 'Em cor'], ['Cinza', 'Em cinza']] as const} valor={tema().gatos as 'Cor' | 'Cinza'} muda={(gatos) => muda({ gatos })} />
        </div>
        <label class="linha">
          <span>Transparência</span>
          <span class="faixa-wrap">
            <input type="range" min="0" max="100" step="5" value={tema().transp} onChange={(e) => muda({ transp: +e.currentTarget.value })} />
            <span class="num">{tema().transp} %</span>
          </span>
        </label>
      </div>
    </section>
  );
}
