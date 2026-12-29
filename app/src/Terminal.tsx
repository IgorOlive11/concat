import { comMenu, copia } from './direito';
import { FitAddon } from '@xterm/addon-fit';
import { SearchAddon } from '@xterm/addon-search';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { Terminal as Xterm } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import { createEffect, createResource, createSignal, For, on, onCleanup, onMount, Show } from 'solid-js';
import { coresTerminal } from '../../tema/terminal.js';
import { aqui, gosto, lugar, mudaGosto, recarrega, sincronizarContas, tema, tenta, juntaNaMensagem } from './loja';
import { abreFora, cano, NOME_AGENTE, ouve, pede, type Agente } from './ponte';
import { comandos } from './comandos';
import { BotaoIcone, Icone, Menu } from './partes';

type Aberto = {
  id: string;
  nome: string;
  projeto: string;
  x: Xterm;
  cabe: FitAddon;
  caixa: HTMLDivElement;
  fim: boolean;
  entrar?: boolean;
  aoFim?: () => void;
};
// Os terminais vivem fora da tela: esconder a gaveta ou trocar de projeto nao fecha nada.
const [todos, poe] = createSignal<Aberto[]>([]),
  [atual, vai] = createSignal<Record<string, string>>({});
const cores = () => coresTerminal(tema());
void ouve<[string, boolean]>('terminal-fim', ([id]) => {
  const a = todos().find((t) => t.id === id);
  if (!a) return;
  a.x.write('\r\n\x1b[2mFechou.\x1b[0m\r\n');
  poe((v) => v.map((t) => (t.id === id ? { ...t, fim: true } : t)));
  if (a.entrar) void sincronizarContas().then(recarrega);
  a.aoFim?.();
});

export const abreTerminal = async (
  o: {
    nome?: string;
    interpretador?: string;
    entrar?: [Agente, string | null];
    comando?: string;
    maquina?: string;
    /** Fora da gaveta: dentro de uma caixa, com um recado quando acabar. */
    dentro?: HTMLElement;
    aoFim?: () => void;
  } = {},
) => {
  const id = `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    x = new Xterm({
      fontFamily: "'JetBrains Mono Variable', monospace",
      fontSize: 13,
      lineHeight: 1.25,
      cursorBlink: false,
      scrollback: 8000,
      theme: cores(),
      allowProposedApi: true,
    }),
    cabe = new FitAddon();
  x.loadAddon(cabe);
  x.loadAddon(new SearchAddon());
  x.loadAddon(new WebLinksAddon((_, u) => void abreFora(u)));
  const caixa = document.createElement('div');
  caixa.className = 'xterm-caixa';
  const p = o.dentro ? '' : aqui(),
    a: Aberto = {
      id,
      nome: o.nome ?? (lugar().maquina ? lugar().maquina!.split('@').at(-1)! : 'Terminal'),
      projeto: p,
      x,
      cabe,
      caixa,
      fim: false,
      entrar: !!o.entrar,
      aoFim: o.aoFim,
    };
  comMenu(() => [
    { nome: 'Copiar', icone: 'frente', atalho: 'Ctrl+C', desligado: !x.hasSelection(), faz: () => copia(x.getSelection()) },
    { nome: 'Colar', atalho: 'Ctrl+V', faz: () => void navigator.clipboard.readText().then((t) => (x.paste(t), x.focus())) },
    {
      nome: x.hasSelection() ? 'Juntar à mensagem' : 'Juntar a saída à mensagem',
      icone: 'conversa',
      faz: () => {
        const b = x.buffer.active,
          tudo = () =>
            Array.from(
              { length: Math.min(200, b.length) },
              (_, i) => b.getLine(Math.max(0, b.length - 200) + i)?.translateToString(true) ?? '',
            )
              .join('\n')
              .trim();
        juntaNaMensagem({ nome: 'Terminal', texto: x.hasSelection() ? x.getSelection() : tudo() });
      },
    },
    { nome: 'Limpar', icone: 'lixo', faz: () => x.clear() },
  ])(caixa);
  x.attachCustomKeyEventHandler((e) => {
    if (e.type !== 'keydown' || !e.ctrlKey) return true;
    if ((e.key === 'c' && x.hasSelection()) || (e.shiftKey && e.key === 'C')) {
      void navigator.clipboard.writeText(x.getSelection());
      x.clearSelection();
      return false;
    }
    if (e.key.toLowerCase() === 'v') {
      void navigator.clipboard.readText().then((t) => x.paste(t));
      return false;
    }
    return true;
  });
  poe((v) => [...v, a]);
  if (o.dentro) o.dentro.append(caixa);
  else vai((v) => ({ ...v, [p]: id }));
  await new Promise((r) => requestAnimationFrame(r));
  if (!x.element) {
    x.open(caixa);
  }
  cabe.fit();
  x.onData((dados) => void pede('terminal_escrever', { id, dados }).catch(() => {}));
  x.onResize(({ cols, rows }) => void pede('terminal_medir', { id, colunas: cols, linhas: rows }).catch(() => {}));
  const ok = await tenta(
    pede('terminal_abrir', {
      id,
      projeto: p || null,
      maquina: o.maquina ?? null,
      interpretador: o.interpretador ?? (await preferido()),
      entrar: o.entrar ?? null,
      comando: o.comando ?? null,
      colunas: x.cols,
      linhas: x.rows,
      saida: cano((b) => x.write(new Uint8Array(b))),
    }).then(() => true),
  );
  if (!ok) fecha(id);
  else x.focus();
  return id;
};
const fecha = (id: string) => {
  const a = todos().find((t) => t.id === id);
  void pede('terminal_fechar', { id }).catch(() => {});
  a?.x.dispose();
  poe((v) => v.filter((t) => t.id !== id));
};

/** O que a pessoa usou por ultimo, se ainda existe nesta maquina. */
const preferido = async () => {
  const quer = gosto().interpretador;
  if (!quer) return null;
  const v = await pede<[string, string][]>('interpretadores').catch(() => []);
  return v.some(([, c]) => c === quer) ? quer : null;
};

/** Um terminal dentro de outra tela, para um passo so: instalar algo, entrar numa conta. */
export function TerminalAqui(p: { nome: string; maquina: string; comando: string; fim: () => void }) {
  let alvo!: HTMLDivElement,
    id = '';
  onMount(() => {
    void abreTerminal({ nome: p.nome, maquina: p.maquina, comando: p.comando, dentro: alvo, aoFim: p.fim }).then((x) => {
      id = x;
      const o = new ResizeObserver(() =>
        todos()
          .find((t) => t.id === x)
          ?.cabe.fit(),
      );
      o.observe(alvo);
      onCleanup(() => o.disconnect());
    });
  });
  onCleanup(() => id && fecha(id));
  return <div class="terminal-dentro" ref={alvo} role="group" aria-label={p.nome} />;
}

export default function Terminais(p: { fecha: () => void }) {
  let alvo!: HTMLDivElement;
  const [quais] = createResource(() => pede<[string, string][]>('interpretadores').catch(() => [])),
    meus = () => todos().filter((t) => t.projeto === aqui()),
    este = () => meus().find((t) => t.id === atual()[aqui()]) ?? meus().at(-1),
    [grande, cresce] = createSignal(false);
  createEffect(
    on(
      () => este()?.id,
      () => {
        const a = este();
        alvo.replaceChildren();
        if (a) {
          alvo.append(a.caixa);
          if (!a.x.element) a.x.open(a.caixa);
          a.cabe.fit();
          a.x.focus();
        }
      },
    ),
  );
  createEffect(() => {
    const c = cores();
    for (const t of todos()) t.x.options.theme = c;
  });
  onMount(() => {
    const o = new ResizeObserver(() => este()?.cabe.fit());
    o.observe(alvo);
    onCleanup(() => o.disconnect());
  });
  createEffect(
    on(
      () => aqui(),
      () => {
        if (!meus().length) void abreTerminal();
      },
    ),
  );
  return (
    <section class="terminais" classList={{ grande: grande() }} aria-label="Terminal">
      <div class="abas baixa" role="tablist">
        <For each={meus()}>
          {(t) => (
            <div class="aba" classList={{ ligada: este()?.id === t.id }}>
              <button
                type="button"
                role="tab"
                aria-selected={este()?.id === t.id}
                classList={{ fraco: t.fim }}
                onClick={() => vai((v) => ({ ...v, [aqui()]: t.id }))}
              >
                {t.nome}
              </button>
              <button type="button" class="aba-x" aria-label={`Fechar ${t.nome}`} onClick={() => fecha(t.id)}>
                <Icone n="fecha" t={13} />
              </button>
            </div>
          )}
        </For>
        <Show
          when={(quais()?.length ?? 0) > 1 && !lugar().maquina}
          fallback={<BotaoIcone n="mais" nome="Novo terminal" onClick={() => void abreTerminal()} />}
        >
          <Menu
            nome="Novo terminal"
            n="mais"
            itens={(quais() ?? []).map(([n, c]) => ({
              nome: n,
              faz: () => {
                void mudaGosto({ interpretador: c });
                void abreTerminal({ nome: n, interpretador: c });
              },
            }))}
          />
        </Show>
        <span class="folga" />
        <BotaoIcone
          n="grande"
          nome={grande() ? 'Diminuir' : 'Aumentar'}
          onClick={() => {
            cresce(!grande());
            este()?.x.focus();
          }}
        />
        <BotaoIcone n="fecha" nome="Esconder terminal" onClick={p.fecha} />
      </div>
      <div class="terminal-alvo" ref={alvo} />
    </section>
  );
}
/** O login que faz perguntas no terminal acontece aqui, com a conta ja separada. */
export const entraNoTerminal = (a: Agente, conta: string | null) => {
  comandos.mostrarTerminal?.();
  return abreTerminal({ nome: `Entrar no ${NOME_AGENTE[a]}`, entrar: [a, conta] });
};
