import { createEffect, createResource, createSignal, For, on, onMount, Show } from 'solid-js';
import { abaAtual, abreArquivo, lembra, lembrado, renomeiaAbas } from '../abas';
import { comandos } from '../comandos';
import { falha, loja, mexida, projeto } from '../loja';
import { mostraNaPasta, pj, type Entrada, type Mudanca } from '../ponte';
import { BotaoIcone, Divisa, Icone, Menu, pergunta } from '../partes';

const [abertas, abrePastas] = createSignal<Record<string, boolean>>(lembrado('concat.pastas', {}));
const chave = (c: string) => `${loja.projeto}:${c}`,
  aberta = (c: string) => !!abertas()[chave(c)];
const alterna = (c: string, v = !aberta(c)) => {
  abrePastas((x) => ({ ...x, [chave(c)]: v }));
  lembra('concat.pastas', abertas());
};
const [vez, conta] = createSignal(0);
const MODELOS: [string, string, string][] = [
  ['Novo documento', 'documento.md', ''],
  ['Nova planilha', 'planilha.csv', ''],
  ['Nova apresentação', 'apresentacao.slides.json', ''],
  ['Nova imagem', 'arte.imagem.json', ''],
  ['Novo vídeo', 'corte.video.json', ''],
];

const cria = async (dir: string, pasta: boolean, sugestao = '', texto = '') => {
  const n = await pergunta({
    titulo: pasta ? 'Nova pasta' : 'Novo arquivo',
    texto: dir || undefined,
    campo: 'Nome',
    valor: sugestao,
    sim: 'Criar',
  });
  if (!n) return;
  const c = dir ? `${dir}/${n}` : n;
  try {
    await pj(loja.projeto, 'criar', { caminho: c, pasta });
    if (texto) await pj(loja.projeto, 'gravar', { caminho: c, texto, antes: null });
    if (dir) alterna(dir, true);
    conta((x) => x + 1);
    if (pasta) alterna(c, true);
    else abreArquivo(c);
  } catch (e) {
    falha(e);
  }
};
const aqui = () => abaAtual()?.caminho?.split('/').slice(0, -1).join('/') ?? '';
comandos.novoArquivo = () => void cria(aqui(), false);
for (const [i, [, s, t]] of MODELOS.entries()) comandos[`novo${i}`] = () => void cria(aqui(), false, s, t);
const renomeia = async (e: Entrada) => {
  const n = await pergunta({ titulo: 'Renomear ou mover', campo: 'Caminho', valor: e.caminho, sim: 'Renomear' });
  if (!n || n === e.caminho) return;
  try {
    await pj(loja.projeto, 'renomear', { de: e.caminho, para: n });
    renomeiaAbas(e.caminho, n);
    conta((x) => x + 1);
  } catch (x) {
    falha(x);
  }
};
const apaga = async (e: Entrada) => {
  if ((await pergunta({ titulo: `Mandar ${e.nome} para a lixeira?`, sim: 'Mandar' })) === null) return;
  try {
    await pj(loja.projeto, 'apagar', { caminho: e.caminho });
    renomeiaAbas(e.caminho, null);
    conta((x) => x + 1);
  } catch (x) {
    falha(x);
  }
};
/** A marca do Git ao lado do nome: a letra do arquivo, ou um ponto na pasta que tem mudanca dentro. */
const marca = (e: Entrada): Mudanca | undefined =>
  loja.git[loja.projeto]?.mudancas.find((m) => m.caminho === e.caminho || (e.pasta && m.caminho.startsWith(`${e.caminho}/`)));

function Ramo(p: { dir: string; nivel: number; menu: (e: Entrada, x: number, y: number) => void }) {
  const [v] = createResource(
    () => [loja.projeto, p.dir, vez()] as const,
    async ([pr, dir]) => {
      try {
        return await pj(pr, 'listar', { dir });
      } catch (e) {
        if (!dir) falha(e);
        return [];
      }
    },
  );
  const teclas = (ev: KeyboardEvent, e: Entrada) => {
    const b = ev.currentTarget as HTMLElement,
      v = [...b.closest('.arvore')!.querySelectorAll<HTMLElement>('.folha')],
      i = v.indexOf(b);
    if (ev.key === 'ArrowDown') v[i + 1]?.focus();
    else if (ev.key === 'ArrowUp') v[i - 1]?.focus();
    else if (ev.key === 'ArrowRight' && e.pasta) alterna(e.caminho, true);
    else if (ev.key === 'ArrowLeft' && e.pasta) alterna(e.caminho, false);
    else if (ev.key === 'F2') void renomeia(e);
    else if (ev.key === 'Delete') void apaga(e);
    else return;
    ev.preventDefault();
  };
  return (
    <For each={v.latest}>
      {(e) => (
        <>
          <button
            type="button"
            class="folha"
            role="treeitem"
            aria-expanded={e.pasta ? aberta(e.caminho) : undefined}
            aria-selected={abaAtual()?.caminho === e.caminho}
            style={{ 'padding-left': `${12 + p.nivel * 13}px` }}
            classList={{ mudou: !!marca(e) }}
            draggable={!e.pasta}
            onDragStart={(ev) => ev.dataTransfer?.setData('text/plain', e.caminho)}
            onKeyDown={(ev) => teclas(ev, e)}
            onClick={() => (e.pasta ? alterna(e.caminho) : abreArquivo(e.caminho))}
            onContextMenu={(ev) => {
              ev.preventDefault();
              p.menu(e, ev.clientX, ev.clientY);
            }}
          >
            <Show when={e.pasta} fallback={<span class="recuo" />}>
              <span class="gira" classList={{ aberto: aberta(e.caminho) }}>
                <Icone n="lado" t={12} />
              </span>
            </Show>
            <span class="cheio">{e.nome}</span>
            <Show when={marca(e)}>{(m) => <span class="letra">{e.pasta ? '•' : m().tipo === '?' ? 'N' : m().tipo}</span>}</Show>
          </button>
          <Show when={e.pasta && aberta(e.caminho)}>
            <Ramo dir={e.caminho} nivel={p.nivel + 1} menu={p.menu} />
          </Show>
        </>
      )}
    </For>
  );
}
export default function Arvore() {
  const [menu, abreMenu] = createSignal<{ e: Entrada; x: number; y: number } | null>(null);
  let cx!: HTMLElement;
  createEffect(
    on(
      mexida,
      (m) => {
        if (m.projeto === loja.projeto && m.caminhos.length) conta((n) => n + 1);
      },
      { defer: true },
    ),
  );
  // Abrir um arquivo mostra onde ele esta.
  createEffect(
    on(
      () => abaAtual()?.caminho,
      (c) => {
        const p = c?.split('/').slice(0, -1) ?? [];
        p.forEach((_, i) => {
          const d = p.slice(0, i + 1).join('/');
          if (!aberta(d)) alterna(d, true);
        });
      },
    ),
  );
  onMount(() => {
    const f = (e: Event) => {
      if (!(e.target as HTMLElement).closest('.menu-solto')) abreMenu(null);
    };
    cx.ownerDocument.addEventListener('pointerdown', f);
  });
  const itens = (e: Entrada): [string, () => void, boolean?][] => {
    const d = e.pasta ? e.caminho : e.caminho.split('/').slice(0, -1).join('/');
    return [
      ['Novo arquivo', () => void cria(d, false)],
      ['Nova pasta', () => void cria(d, true)],
      ...MODELOS.map(([n, s, t]): [string, () => void] => [n, () => void cria(d, false, s, t)]),
      ['Renomear ou mover', () => void renomeia(e)],
      ['Copiar caminho', () => void navigator.clipboard.writeText(e.caminho)],
      ...(projeto()?.maquina
        ? []
        : [['Mostrar na pasta', () => void mostraNaPasta(`${projeto()!.pasta}/${e.caminho}`)] as [string, () => void]]),
      ['Mandar para a lixeira', () => void apaga(e), true],
    ];
  };
  return (
    <nav class="arvore" ref={cx} aria-label="Arquivos">
      <Divisa nome="Largura dos arquivos" guarda="l-arvore" padrao={216} min={140} max={480} />
      <div class="arvore-cab">
        <span class="cheio">Arquivos</span>
        <Menu
          nome="Novo"
          n="mais"
          itens={[
            { nome: 'Novo arquivo', faz: () => comandos.novoArquivo() },
            { nome: 'Nova pasta', faz: () => void cria(aqui(), true) },
            ...MODELOS.map(([nome, s, t]) => ({ nome, faz: () => void cria(aqui(), false, s, t) })),
          ]}
        />
        <BotaoIcone n="recarrega" nome="Ler de novo" onClick={() => conta((n) => n + 1)} />
      </div>
      <div
        class="folhas"
        role="tree"
        onContextMenu={(e) => {
          if (e.target === e.currentTarget) {
            e.preventDefault();
            abreMenu({ e: { nome: '', caminho: '', pasta: true }, x: e.clientX, y: e.clientY });
          }
        }}
      >
        <Ramo dir="" nivel={0} menu={(e, x, y) => abreMenu({ e, x, y })} />
      </div>
      <Show when={menu()}>
        {(m) => (
          <div
            class="menu-flut menu-solto"
            role="menu"
            style={{ left: `${Math.min(m().x, innerWidth - 230)}px`, top: `${Math.min(m().y, innerHeight - 440)}px` }}
          >
            <For each={itens(m().e).filter((x) => m().e.caminho || !/Renomear|lixeira|Copiar/.test(x[0]))}>
              {([n, f, q]) => (
                <button
                  type="button"
                  role="menuitem"
                  classList={{ quente: q }}
                  onClick={() => {
                    abreMenu(null);
                    f();
                  }}
                >
                  {n}
                </button>
              )}
            </For>
          </div>
        )}
      </Show>
    </nav>
  );
}
export const criaArquivo = cria;
