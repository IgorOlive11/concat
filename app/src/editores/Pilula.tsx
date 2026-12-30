// A barra dos editores: uma pilula embaixo da folha, com poucos icones. Nunca quebra em duas linhas.
import { createEffect, onCleanup, onMount, Show, type JSX } from 'solid-js';
import { tipoMime } from '../abrir';
import { juntaNaMensagem, lugar } from '../loja';
import { BotaoIcone, Icone, Menu } from '../partes';

export const Seta = () => <Icone n="baixo" t={11} />;
export function Pilula(p: { nome: string; caminho: string; curta?: boolean; children: JSX.Element }) {
  return (
    <div class="pilula" role="toolbar" aria-label={p.nome}>
      {p.children}
      <button
        type="button"
        class="pilula-agente"
        title="Pedir ao agente"
        aria-label="Pedir ao agente"
        onClick={() =>
          juntaNaMensagem({ nome: p.caminho.split('/').at(-1)!, caminho: `${lugar().pasta}/${p.caminho}`, tipo: tipoMime(p.caminho) })
        }
      >
        <Icone n="gato" t={17} />
        <Show when={!p.curta}>
          <span>Pedir ao agente</span>
        </Show>
      </button>
    </div>
  );
}
/** Ctrl+F vale para o arquivo aberto, esteja o foco onde estiver, menos em quem tem busca propria. */
export const aoBuscar = (abre: () => void) =>
  onMount(() => {
    const f = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== 'f' || (e.target as Element).closest?.('.terminais, .dialogo'))
        return;
      e.preventDefault();
      e.stopPropagation();
      abre();
    };
    window.addEventListener('keydown', f, true);
    onCleanup(() => window.removeEventListener('keydown', f, true));
  });
/** Buscar no arquivo: so aparece quando a pessoa pede, com Ctrl+F ou pelo menu. */
export function Acha(p: {
  texto: string;
  poe: (t: string) => void;
  anda: (d: 1 | -1) => void;
  volta?: boolean;
  conta?: string;
  fecha: () => void;
  troca?: (por: string) => void;
}) {
  let campo!: HTMLInputElement, por!: HTMLInputElement;
  onMount(() => campo.focus());
  createEffect(() => p.texto === '' && (campo.value = ''));
  return (
    <div
      class="acha"
      role="search"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') p.fecha();
      }}
    >
      <div>
        <input
          ref={campo}
          aria-label="Buscar no arquivo"
          placeholder="Buscar"
          value={p.texto}
          onInput={(e) => p.poe(e.currentTarget.value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), p.anda(e.shiftKey && p.volta ? -1 : 1))}
        />
        <Show when={p.conta}>
          <span class="num fraco">{p.conta}</span>
        </Show>
        <Show when={p.volta}>
          <BotaoIcone n="volta" nome="Anterior (Shift+Enter)" disabled={!p.texto} onClick={() => p.anda(-1)} />
        </Show>
        <BotaoIcone n="lado" nome="Próximo (Enter)" disabled={!p.texto} onClick={() => p.anda(1)} />
        <BotaoIcone n="fecha" nome="Fechar (Esc)" onClick={p.fecha} />
      </div>
      <Show when={p.troca}>
        <div>
          <input ref={por} aria-label="Trocar por" placeholder="Trocar por" />
          <button type="button" class="elo sub" disabled={!p.texto} onClick={() => p.troca!(por.value)}>
            Trocar tudo
          </button>
        </div>
      </Show>
    </div>
  );
}
/** O tamanho em que a folha aparece: discreto no canto, e tudo num menu. */
export function Zoom(p: {
  escala: number;
  fixo: number | null;
  poe: (z: number | null) => void;
  cheio: number;
  /** Quem nao tem folha para caber na tela, como a planilha, fica so com os tamanhos. */
  caber?: string;
  classe?: string;
}) {
  return (
    <Menu
      nome="Zoom"
      classe={p.classe ?? 'canto fim num'}
      itens={[
        p.caber && { nome: p.caber, certo: p.fixo === null, faz: () => p.poe(null) },
        ...[50, 75, 100, 150, 200, 400].map((n) => ({
          nome: `${n}%`,
          certo: p.fixo !== null && Math.round((p.fixo * 100) / p.cheio) === n,
          faz: () => p.poe((n / 100) * p.cheio),
        })),
      ]}
    >
      {Math.round((p.escala * 100) / p.cheio)}%
    </Menu>
  );
}
