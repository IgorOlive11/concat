// Editor de texto rico para Markdown e Word. O Markdown continua limpo, para o Git e os agentes lerem.
import { Editor, Extension } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import { TableKit } from '@tiptap/extension-table';
import TaskItem from '@tiptap/extension-task-item';
import TaskList from '@tiptap/extension-task-list';
import { Markdown } from '@tiptap/markdown';
import StarterKit from '@tiptap/starter-kit';
import { createEffect, createSignal, on, onCleanup, Show } from 'solid-js';
import { abre as abreAba, abreArquivo, chaveSujo, marcaSujo } from '../abas';
import { comandos } from '../comandos';
import { falha, loja, mexida, muda, tenta } from '../loja';
import { Botao, BotaoIcone, Menu, pergunta, type NomeIcone } from '../partes';
import { abreFora, fazPdf, pj } from '../ponte';
import { Barra } from './Barra';
import { deBase64, endereco, guardaMidia, paraBase64 } from './cena';
import type { Foto, No } from './docx';
import { escapaHtml, exporta, fontesCss, semFim } from './exporta';
import { Fiel } from './fiel';
import { Escolhe } from './Imagem';

const pastaDe = (c: string) => c.split('/').slice(0, -1);
/** Caminho de imagem escrito no documento, visto a partir da raiz do projeto. */
const daRaiz = (doc: string, src: string) => {
  const p = src.startsWith('/') ? [] : pastaDe(doc);
  for (const x of decodeURI(src).split('/'))
    if (x === '..') p.pop();
    else if (x && x !== '.') p.push(x);
  return p.join('/');
};
const relativo = (doc: string, alvo: string) => {
  const de = pastaDe(doc);
  const a = alvo.split('/');
  while (de.length && a.length > 1 && de[0] === a[0]) {
    de.shift();
    a.shift();
  }
  return [...de.map(() => '..'), ...a].map(encodeURIComponent).join('/').replaceAll('%2E%2E', '..');
};
const solta = (src: string) => /^(https?|data|blob):/.test(src);
const separaTopo = (t: string): [string, string] => {
  const m = t.match(/^\ufeff?---\r?\n[\s\S]*?\r?\n---\r?\n(\r?\n)?/);
  return m ? [m[0], t.slice(m[0].length)] : ['', t];
};

const extensoes = (caminho: string, projeto: string, guarda: Extension) => [
  guarda,
  StarterKit.configure({ link: { openOnClick: false, autolink: true }, underline: false }),
  Image.extend({
    addNodeView() {
      return ({ node }) => {
        const dom = document.createElement('img');
        dom.alt = String(node.attrs.alt ?? '');
        const src = String(node.attrs.src ?? '');
        if (solta(src)) dom.src = src;
        else
          void Promise.resolve(endereco(projeto, daRaiz(caminho, src))).then((u) => {
            dom.src = u;
          });
        return { dom };
      };
    },
  }).configure({ inline: true, allowBase64: true }),
  TableKit.configure({ table: { resizable: false } }),
  TaskList,
  TaskItem.configure({ nested: true }),
  Placeholder.configure({ placeholder: 'Escreva' }),
  Markdown,
];

export default function Documento(p: { caminho: string }) {
  const projeto = loja.projeto;
  const word = /\.docx$/i.test(p.caminho);
  const nome = semFim(p.caminho);
  const chave = chaveSujo(p.caminho, projeto);
  const [ed, poeEd] = createSignal<Editor | null>(null);
  const [vez, avisa] = createSignal(0, { equals: false });
  const [soTexto, poeSoTexto] = createSignal(false);
  let versao: string | null = null;
  let topo = '';
  let quebra = '\n';
  let relogio = 0;
  let calado = false;
  let fila = Promise.resolve();

  /** Abrir nunca grava. So conta como mudanca o que a pessoa fez aqui. */
  let gravado = '';
  const fiel = new Fiel();
  const texto = (e: Editor) => `${topo}${fiel.texto(e)}`.replace(/\r?\n/g, quebra);
  const guarda = Extension.create({
    name: 'guarda',
    addProseMirrorPlugins: () => [
      new Plugin({
        filterTransaction: (tr) => {
          if (calado || word || !tr.docChanged || fiel.cabe(tr.doc)) return true;
          muda('aviso', 'Este trecho só muda no código.');
          return false;
        },
      }),
    ],
  });
  const casa = (e: Editor, conteudo: string) => {
    if (word) return;
    // Sem mudar nada, o texto tem que sair igual ao do disco. Se nao sai, aqui so se le.
    const bom = fiel.liga(e, conteudo.replace(/\r\n/g, '\n')) && texto(e) === topo + conteudo;
    poeSoTexto(!bom);
    e.setEditable(bom);
    if (bom) gravado = texto(e);
  };
  const poe = (e: Editor, conteudo: string, tipo: 'markdown' | 'html') => {
    calado = true;
    if (word)
      e.chain().setMeta('addToHistory', false).setContent(conteudo, { contentType: tipo, emitUpdate: false }).setTextSelection(1).run();
    else casa(e, conteudo);
    calado = false;
    avisa(0);
  };
  const le = async () => {
    try {
      if (word) {
        const { leDocx } = await import('./docx');
        return { t: leDocx(deBase64(await pj(projeto, 'bytes', { caminho: p.caminho }))), tipo: 'html' as const };
      }
      const a = await pj(projeto, 'ler', { caminho: p.caminho });
      if (a.texto === null || a.versao === versao) return null;
      versao = a.versao;
      quebra = a.texto.includes('\r\n') ? '\r\n' : '\n';
      const [cab, corpo] = separaTopo(a.texto);
      topo = cab;
      return { t: corpo, tipo: 'markdown' as const };
    } catch (e) {
      falha(e);
      return null;
    }
  };
  const grava = async () => {
    const e = ed();
    if (!e || word) return;
    const t = texto(e);
    if (soTexto() || t === gravado) return marcaSujo(chave, false);
    try {
      versao = await pj(projeto, 'gravar', { caminho: p.caminho, texto: t, antes: versao });
      gravado = t;
    } catch (x) {
      if (!/mudou no disco/.test(String(x))) return falha(x);
      if (
        (await pergunta({
          titulo: 'O arquivo mudou no disco',
          texto: `Alguém gravou ${p.caminho} enquanto você editava.`,
          sim: 'Ficar com o meu',
        })) === null
      ) {
        const c = await le();
        if (c) poe(e, c.t, c.tipo);
        return;
      }
      try {
        versao = await pj(projeto, 'gravar', { caminho: p.caminho, texto: t, antes: null });
        gravado = t;
      } catch (y) {
        return falha(y);
      }
    }
    if (!relogio) marcaSujo(chave, false);
  };
  const manda = () => {
    clearTimeout(relogio);
    relogio = 0;
    fila = fila.then(grava);
  };
  const mudou = () => {
    avisa(0);
    const e = ed();
    if (calado || !e || soTexto() || (!word && texto(e) === gravado)) return;
    marcaSujo(chave, true);
    if (word) return;
    clearTimeout(relogio);
    relogio = window.setTimeout(manda, 600);
  };

  const fotos = async (e: Editor) => {
    const m = new Map<string, Foto>();
    const v: string[] = [];
    e.state.doc.descendants((n) => {
      if (n.type.name === 'image') v.push(String(n.attrs.src));
    });
    for (const src of new Set(v)) {
      try {
        const i = document.createElement('img');
        i.crossOrigin = 'anonymous';
        i.src = solta(src) ? src : await endereco(projeto, daRaiz(p.caminho, src));
        await i.decode();
        const t = document.createElement('canvas');
        t.width = i.naturalWidth;
        t.height = i.naturalHeight;
        t.getContext('2d')!.drawImage(i, 0, 0);
        m.set(src, { tipo: 'png', w: t.width, h: t.height, dados: deBase64(t.toDataURL('image/png').split(',')[1]) });
      } catch {
        /* imagem de fora que nao deixa copiar: o documento sai sem ela */
      }
    }
    return m;
  };
  const docx = async () => (await import('./docx')).fazDocx(ed()!.getJSON() as No, await fotos(ed()!), nome);
  const pdf = async () => {
    const e = ed()!;
    const m = await fotos(e);
    const h = new DOMParser().parseFromString(e.getHTML(), 'text/html');
    h.querySelectorAll('img').forEach((i) => {
      const f = m.get(i.getAttribute('src') ?? '');
      if (f) i.setAttribute('src', `data:image/png;base64,${paraBase64(f.dados)}`);
    });
    return fazPdf(
      `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>${escapaHtml(nome)}</title><style>${await fontesCss()}@page{size:A4;margin:22mm 20mm}body{font:11pt/1.55 'Archivo Variable',sans-serif;margin:0;overflow-wrap:anywhere}h1{font-size:23pt;line-height:1.15;margin:0 0 .5em}h2{font-size:16pt;margin:1.3em 0 .4em}h3{font-size:12.5pt;margin:1.2em 0 .3em}h1,h2,h3{break-after:avoid;letter-spacing:-.01em}p{margin:0 0 .75em}ul,ol{padding-left:1.4em;margin:0 0 .75em}li p{margin:0 0 .2em}img{max-width:100%}pre{font:9pt/1.5 'JetBrains Mono Variable',monospace;background:whitesmoke;padding:10px 12px;white-space:pre-wrap;break-inside:avoid}code{font-family:'JetBrains Mono Variable',monospace;font-size:.9em}blockquote{margin:0 0 .75em;padding-left:14px;border-left:3px solid silver}table{border-collapse:collapse;width:100%;margin:0 0 1em}th,td{border:1px solid silver;padding:5px 9px;text-align:left;vertical-align:top}td p,th p{margin:0}tr{break-inside:avoid}ul[data-type=taskList]{list-style:none;padding:0}ul[data-type=taskList] li{display:flex;gap:8px}hr{border:0;border-top:1px solid silver}</style><body>${h.body.innerHTML}</body></html>`,
    );
  };
  /** O Word original pode ter coisa que o editor nao mostra. Por isso o padrao e salvar ao lado. */
  const salvaWord = async () => {
    const n = await pergunta({
      titulo: 'Salvar em Word',
      texto: 'Com o mesmo nome, troca o original. Cabeçalho, comentários e outras coisas que não aparecem aqui se perdem.',
      campo: 'Arquivo',
      valor: p.caminho.replace(/( \(editado\))?\.docx$/i, ' (editado).docx'),
      sim: 'Salvar',
    });
    if (!n) return;
    const c = /\.docx$/i.test(n) ? n : `${n}.docx`;
    if (await tenta(docx().then((b) => pj(projeto, 'gravarBytes', { caminho: c, dados: paraBase64(b) })))) {
      marcaSujo(chave, false);
      if (c !== p.caminho) abreArquivo(c);
    }
  };

  const monta = async (alvo: HTMLDivElement) => {
    const c = await le();
    if (!c) return;
    const e = new Editor({
      element: alvo,
      extensions: extensoes(p.caminho, projeto, guarda),
      content: c.t,
      contentType: c.tipo,
      onUpdate: mudou,
      onSelectionUpdate: () => avisa(0),
      editorProps: {
        attributes: { 'aria-label': p.caminho, class: 'papel-ed', spellcheck: 'true' },
        handlePaste: (_, ev) => recebe([...(ev.clipboardData?.files ?? [])]),
        handleDrop: (_, ev) => recebe([...((ev as DragEvent).dataTransfer?.files ?? [])]),
        handleClick: (_, __, ev) => {
          const a = (ev.target as HTMLElement).closest('a');
          if (a && (ev.ctrlKey || ev.metaKey) && /^https?:/.test(a.href)) {
            void abreFora(a.href);
            return true;
          }
          return false;
        },
      },
    });
    casa(e, c.t);
    poeEd(e);
  };
  const recebe = (f: File[]) => {
    const v = f.filter((x) => x.type.startsWith('image/'));
    if (!v.length) return false;
    void (async () => {
      try {
        for (const x of v) imagem(await guardaMidia(projeto, x.name || 'colada.png', new Uint8Array(await x.arrayBuffer())));
      } catch (e) {
        falha(e);
      }
    })();
    return true;
  };
  const imagem = (c: string) =>
    ed()!
      .chain()
      .focus()
      .setImage({
        src: relativo(p.caminho, c),
        alt: c
          .split('/')
          .at(-1)!
          .replace(/\.\w+$/, ''),
      })
      .run();
  const salvar = () => {
    if (word) void salvaWord();
    else manda();
  };
  comandos.salvar = salvar;
  createEffect(
    on(
      mexida,
      async (m) => {
        if (word || m.projeto !== projeto || (m.caminhos.length && !m.caminhos.includes(p.caminho)) || relogio) return;
        await fila;
        const e = ed();
        const c = await le();
        if (e && c) poe(e, c.t, c.tipo);
      },
      { defer: true },
    ),
  );
  onCleanup(() => {
    if (relogio) manda();
    if (comandos.salvar === salvar) delete comandos.salvar;
    const e = ed();
    void fila.then(() => e?.destroy());
  });

  const ta = (n: string, a?: Record<string, unknown>) => {
    vez();
    return !!ed()?.isActive(n, a);
  };
  const c = () => ed()!.chain().focus();
  const estilo = () =>
    ta('heading', { level: 1 })
      ? 'Título 1'
      : ta('heading', { level: 2 })
        ? 'Título 2'
        : ta('heading', { level: 3 })
          ? 'Título 3'
          : ta('codeBlock')
            ? 'Código'
            : ta('blockquote')
              ? 'Citação'
              : 'Texto';
  const Liga = (q: { n: NomeIcone; nome: string; on: boolean; faz: () => void }) => (
    <BotaoIcone n={q.n} nome={q.nome} aria-pressed={q.on} onClick={q.faz} />
  );
  const Letra = (q: { t: string; nome: string; on: boolean; faz: () => void; classe: string }) => (
    <button type="button" class={`icone-btn ${q.classe}`} aria-label={q.nome} title={q.nome} aria-pressed={q.on} onClick={q.faz}>
      {q.t}
    </button>
  );
  const link = async () => {
    const u = await pergunta({
      titulo: 'Link',
      campo: 'Endereço',
      valor: String(ed()!.getAttributes('link').href ?? 'https://'),
      sim: 'Pôr',
    });
    if (u === null) return;
    if (/^(https?:|mailto:|[\w./#-]+$)/.test(u) && u !== 'https://') c().extendMarkRange('link').setLink({ href: u }).run();
  };
  const comoTexto = () => abreAba({ tipo: 'arquivo', nome: p.caminho.split('/').at(-1)!, caminho: p.caminho, como: 'codigo' });
  return (
    <section class="editor-v">
      <Barra
        d={
          ed() && !soTexto()
            ? {
                desfaz: () => void c().undo().run(),
                refaz: () => void c().redo().run(),
                podeDesfazer: () => {
                  vez();
                  return ed()!.can().undo();
                },
                podeRefazer: () => {
                  vez();
                  return ed()!.can().redo();
                },
              }
            : undefined
        }
        exporta={[
          { nome: 'Word', faz: () => void exporta(`${nome}.docx`, docx, p.caminho) },
          { nome: 'PDF', faz: () => void exporta(`${nome}.pdf`, pdf, p.caminho) },
          word && {
            nome: 'Markdown',
            faz: () => void exporta(`${nome}.md`, async () => new TextEncoder().encode(texto(ed()!)), p.caminho),
          },
        ]}
      >
        <Show when={ed() && !soTexto()}>
          <Menu
            nome="Estilo"
            classe="comum compacto estilo-ed"
            itens={[
              { nome: 'Texto', faz: () => c().setParagraph().run() },
              ...([1, 2, 3] as const).map((level) => ({ nome: `Título ${level}`, faz: () => void c().setHeading({ level }).run() })),
              { nome: 'Citação', faz: () => c().toggleBlockquote().run() },
              { nome: 'Código', faz: () => c().toggleCodeBlock().run() },
            ]}
          >
            {estilo()}
          </Menu>
          <Letra t="N" classe="l-forte" nome="Negrito (Ctrl+B)" on={ta('bold')} faz={() => c().toggleBold().run()} />
          <Letra t="I" classe="l-italico" nome="Itálico (Ctrl+I)" on={ta('italic')} faz={() => c().toggleItalic().run()} />
          <Letra t="S" classe="l-riscado" nome="Riscado" on={ta('strike')} faz={() => c().toggleStrike().run()} />
          <Liga n="codigo" nome="Código na linha" on={ta('code')} faz={() => c().toggleCode().run()} />
          <Liga n="elo" nome="Link" on={ta('link')} faz={() => void (ta('link') ? c().unsetLink().run() : link())} />
          <Liga n="lista" nome="Lista" on={ta('bulletList')} faz={() => c().toggleBulletList().run()} />
          <Liga n="numeros" nome="Lista numerada" on={ta('orderedList')} faz={() => c().toggleOrderedList().run()} />
          <Liga n="tarefa" nome="Lista de tarefas" on={ta('taskList')} faz={() => c().toggleTaskList().run()} />
          <Escolhe n="imagem" nome="Imagem" aceita="image/*" projeto={projeto} escolheu={(v) => v.forEach(imagem)} />
          <Show
            when={ta('table')}
            fallback={
              <BotaoIcone n="tabela" nome="Tabela" onClick={() => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()} />
            }
          >
            <Menu
              nome="Tabela"
              n="tabela"
              itens={[
                { nome: 'Linha abaixo', faz: () => c().addRowAfter().run() },
                { nome: 'Coluna à direita', faz: () => c().addColumnAfter().run() },
                { nome: 'Apagar linha', faz: () => c().deleteRow().run() },
                { nome: 'Apagar coluna', faz: () => c().deleteColumn().run() },
                { nome: 'Apagar tabela', quente: true, faz: () => c().deleteTable().run() },
              ]}
            />
          </Show>
          <Show when={word}>
            <Botao compacto onClick={() => void salvaWord()}>
              Salvar
            </Botao>
          </Show>
        </Show>
      </Barra>
      <Show when={soTexto()}>
        <div class="faixa-aviso">
          <span>Este arquivo tem partes que só aparecem no texto.</span>
          <Botao compacto onClick={comoTexto}>
            Editar como texto
          </Botao>
        </div>
      </Show>
      <div
        class="mesa-ed"
        onClick={(e) => {
          if (e.target === e.currentTarget) ed()?.commands.focus('end');
        }}
      >
        <div class="folha-doc" ref={(e) => void monta(e)} />
      </div>
      <footer class="rodape-ed">
        <span class="num">{(vez(), ed()?.state.doc.textContent.trim().split(/\s+/).filter(Boolean).length ?? 0)} palavras</span>
      </footer>
    </section>
  );
}
