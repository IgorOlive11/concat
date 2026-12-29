import { createEffect, createResource, createSignal, For, on, Show } from 'solid-js';
import { abaAtual, abre, abreArquivo, lembra, lembrado, poeAoLado, renomeiaAbas } from '../abas';
import { comandos } from '../comandos';
import { aqui, falha, juntaNaMensagem, loja, lugar, mexida, projeto, tenta } from '../loja';
import { abreNoSistema, mostraNaPasta, pede, pj, type Entrada, type Mudanca } from '../ponte';
import { FERRAMENTA, jeitos, nomeVisivel, tipoMime, type Como } from '../abrir';
import { BotaoIcone, Icone, Itens, Menu, pergunta, type ItemMenu } from '../partes';

const [abertas, abrePastas] = createSignal<Record<string, boolean>>(lembrado('concat.pastas', {}));
const chave = (c: string) => `${aqui()}:${c}`,
  aberta = (c: string) => !!abertas()[chave(c)];
const alterna = (c: string, v = !aberta(c)) => {
  abrePastas((x) => ({ ...x, [chave(c)]: v }));
  lembra('concat.pastas', abertas());
};
const [vez, conta] = createSignal(0);
const MODELOS: [string, string, string][] = [
  ['Novo documento', 'documento.docx', ''],
  ['Nova nota', 'nota.md', ''],
  ['Nova planilha', 'planilha.xlsx', ''],
  ['Nova apresentação', 'apresentacao.pptx', ''],
  ['Nova imagem', 'imagem.psd', ''],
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
    if (!pasta && /\.xlsx$/i.test(c)) await pede('planilha', { projeto: aqui(), caminho: c, pedido: { faz: 'nova' } });
    else if (!pasta && /\.(pptx|docx|psd|pdf)$/i.test(c)) await pede('oficina', { projeto: aqui(), caminho: c, pedido: { faz: 'novo' } });
    else await pj(aqui(), 'criar', { caminho: c, pasta });
    if (texto) await pj(aqui(), 'gravar', { caminho: c, texto, antes: null });
    if (dir) alterna(dir, true);
    conta((x) => x + 1);
    if (pasta) alterna(c, true);
    else abreArquivo(c);
  } catch (e) {
    falha(e);
  }
};
const pastaDaAba = () => abaAtual()?.caminho?.split('/').slice(0, -1).join('/') ?? '';
comandos.novoArquivo = () => void cria(pastaDaAba(), false);
for (const [i, [, s, t]] of MODELOS.entries()) comandos[`novo${i}`] = () => void cria(pastaDaAba(), false, s, t);
const renomeia = async (e: Entrada) => {
  const n = await pergunta({ titulo: 'Renomear ou mover', campo: 'Caminho', valor: e.caminho, sim: 'Renomear' });
  if (!n || n === e.caminho) return;
  try {
    await pj(aqui(), 'renomear', { de: e.caminho, para: n });
    renomeiaAbas(e.caminho, n);
    conta((x) => x + 1);
  } catch (x) {
    falha(x);
  }
};
const apaga = async (e: Entrada) => {
  if ((await pergunta({ titulo: `Mandar ${e.nome} para a lixeira?`, sim: 'Mandar' })) === null) return;
  try {
    await pj(aqui(), 'apagar', { caminho: e.caminho });
    renomeiaAbas(e.caminho, null);
    conta((x) => x + 1);
  } catch (x) {
    falha(x);
  }
};
/** A marca do Git ao lado do nome: a letra do arquivo, ou um ponto na pasta que tem mudanca dentro. */
const marca = (e: Entrada): Mudanca | undefined =>
  loja.git[aqui()]?.mudancas.find((m) => m.caminho === e.caminho || (e.pasta && m.caminho.startsWith(`${e.caminho}/`)));

/** Nome comprido corta no meio: o comeco e o fim, que e onde os nomes parecidos mudam. */
function Nome(p: { n: string }) {
  const fim = () => (p.n.length > 22 ? p.n.slice(-11) : '');
  return (
    <span class="nome-corta">
      <span class="cheio">{fim() ? p.n.slice(0, -11) : p.n}</span>
      <span>{fim()}</span>
    </span>
  );
}
function Ramo(p: { dir: string; nivel: number; menu: (e: Entrada, x: number, y: number) => void }) {
  const [v] = createResource(
    () => [aqui(), p.dir, vez()] as const,
    async ([pr, dir], { value }: { value: Entrada[] | undefined }): Promise<Entrada[]> => {
      try {
        // Quem continua igual fica com a mesma linha: refazer a lista a cada gravacao fazia a arvore piscar e fechar os ramos.
        const antes = new Map((value ?? []).map((e) => [`${e.pasta}:${e.caminho}`, e]));
        return (await pj(pr, 'listar', { dir })).map((e) => antes.get(`${e.pasta}:${e.caminho}`) ?? e);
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
            title={e.caminho}
            onDragStart={(ev) => {
              ev.dataTransfer?.setData('text/plain', e.caminho);
              ev.dataTransfer?.setData('text/x-concat', e.caminho);
            }}
            onKeyDown={(ev) => teclas(ev, e)}
            onClick={() => (e.pasta ? alterna(e.caminho) : abreArquivo(e.caminho))}
            onContextMenu={(ev) => {
              ev.preventDefault();
              p.menu(e, ev.clientX, ev.clientY);
            }}
          >
            <Show when={e.pasta} fallback={<Icone n={FERRAMENTA[jeitos(e.caminho)[0]][1]} />}>
              <span class="gira" classList={{ aberto: aberta(e.caminho) }}>
                <Icone n="lado" t={12} />
              </span>
            </Show>
            <Nome n={nomeVisivel(e.nome)} />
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
  createEffect(
    on(
      mexida,
      (m) => {
        if (m.projeto === aqui() && m.caminhos.length) conta((n) => n + 1);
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
  const abreCom = (e: Entrada, como: Como) => {
    if (como === 'outro') return void tenta(abreNoSistema(`${lugar().pasta}/${e.caminho}`));
    abre({ tipo: 'arquivo', nome: nomeVisivel(e.nome), caminho: e.caminho, como });
  };
  const itens = (e: Entrada): ItemMenu[] => {
    const d = e.pasta ? e.caminho : e.caminho.split('/').slice(0, -1).join('/'),
      inteiro = `${lugar().pasta}/${e.caminho}`,
      j = e.pasta ? [] : jeitos(e.caminho);
    return [
      ...(e.pasta
        ? []
        : [
            { nome: 'Abrir com', titulo: true, faz: () => {} },
            ...j.map((c) => ({ nome: FERRAMENTA[c][0], icone: FERRAMENTA[c][1], faz: () => abreCom(e, c) })),
            !lugar().maquina &&
              !j.includes('outro') && { nome: 'Outro programa', icone: 'externo' as const, faz: () => abreCom(e, 'outro') },
            {
              nome: 'Abrir ao lado',
              icone: 'tabela' as const,
              faz: () => {
                abreArquivo(e.caminho);
                poeAoLado(abaAtual()!.id);
              },
            },
            {
              nome: 'Juntar à mensagem',
              icone: 'conversa' as const,
              faz: () => juntaNaMensagem({ nome: e.nome, caminho: inteiro, tipo: tipoMime(e.caminho) }),
            },
          ]),
      e.pasta && { nome: 'Novo arquivo', icone: 'arquivo', faz: () => void cria(d, false) },
      e.pasta && { nome: 'Nova pasta', icone: 'pasta', faz: () => void cria(d, true) },
      ...(e.pasta ? MODELOS.map(([n, s, t]) => ({ nome: n, icone: 'mais' as const, faz: () => void cria(d, false, s, t) })) : []),
      !!e.caminho && { nome: 'Renomear ou mover', icone: 'lapis', faz: () => void renomeia(e) },
      !!e.caminho && { nome: 'Copiar caminho', icone: 'frente', faz: () => void navigator.clipboard.writeText(e.caminho) },
      !lugar().maquina && { nome: 'Mostrar na pasta', icone: 'externo', faz: () => void mostraNaPasta(inteiro) },
      !!e.caminho && { nome: 'Mandar para a lixeira', icone: 'lixo', quente: true, faz: () => void apaga(e) },
    ];
  };
  return (
    <nav class="arvore" aria-label="Arquivos">
      <div class="arvore-cab">
        <span class="cheio">{projeto()?.nome}</span>
        <BotaoIcone n="busca" nome="Buscar no projeto" onClick={() => comandos.buscar?.()} />
        <Menu
          nome="Novo"
          n="mais"
          itens={[
            { nome: 'Novo arquivo', faz: () => comandos.novoArquivo() },
            { nome: 'Nova pasta', faz: () => void cria(pastaDaAba(), true) },
            ...MODELOS.map(([nome, s, t]) => ({ nome, faz: () => void cria(pastaDaAba(), false, s, t) })),
          ]}
        />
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
      <Show when={menu()} keyed>
        {(m) => <Itens em={() => ({ left: m.x, right: m.x, top: m.y, bottom: m.y })} itens={itens(m.e)} fecha={() => abreMenu(null)} />}
      </Show>
    </nav>
  );
}
export const criaArquivo = cria;
