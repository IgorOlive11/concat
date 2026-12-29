// PDF: ler, comentar, preencher, assinar, trocar texto e mexer nas paginas. O desenho e as mudancas sao do motor.
import { tinta } from './midia';
import { createEffect, createMemo, createSignal, For, on, Show } from 'solid-js';
import { falha } from '../loja';
import { Botao, BotaoIcone, Icone, Menu, pergunta, type ItemMenu } from '../partes';
import { Abrindo } from './Abrindo';
import { usaLargura } from './medida';
import { Assinaturas } from './pdf/Assinatura';
import { Cabeca } from './Cabeca';
import { usaOficina } from './oficina';
import { Folhas } from './pdf/Folhas';
import { MODOS, TIPO, type Estado, type Modo, type Titulo } from './pdf/nomes';
import { Paginas } from './pdf/Paginas';
import './slides/slides.css';
import './papel/papel.css';
import './pdf/pdf.css';

const CORES = ['gold', 'lightgreen', 'skyblue', 'lightpink', 'crimson', 'black'].map(tinta);

export default function Pdf(p: { caminho: string }) {
  const o = usaOficina<Estado>(p.caminho, { desfaz: 'edit_undo', refaz: 'edit_redo' });
  const e = () => o.e()!;
  const [zoom, poeZoom] = createSignal<number | null>(null),
    [escala, poeEscala] = createSignal(1),
    [modo, poeModo] = createSignal<Modo>('ler'),
    [cor, poeCor] = createSignal(CORES[0]),
    [vista, poeVista] = createSignal(1),
    [paginas, escolhePaginas] = createSignal<number[]>([]),
    [sel, poeSel] = createSignal<{ page: number; index: number } | null>(null),
    [vai, irPara] = createSignal<number>(1, { equals: false }),
    [querLado, poeLateral] = createSignal<'' | 'paginas' | 'indice' | null>(null),
    [busca, poeBusca] = createSignal(''),
    [achados, poeAchados] = createSignal<{ page: number; rects: [number, number, number, number][] }[]>([]),
    [qual, poeQual] = createSignal(0);
  const { mede, menorQue } = usaLargura(),
    estreito = createMemo(() => menorQue(860)),
    lateral = () => querLado() ?? (estreito() ? '' : 'paginas');
  const comentario = createMemo(() => e() && e().comentarios.find((c) => c.page === sel()?.page && c.index === sel()?.index));
  const alvo = () => (paginas().length ? paginas() : [vista()]);
  let relogio = 0;
  const procura = (t: string) => {
    poeBusca(t);
    clearTimeout(relogio);
    if (!t.trim()) return void poeAchados([]);
    relogio = window.setTimeout(async () => {
      try {
        const r = await o.pergunta<{ matches: { page: number; rects: [number, number, number, number][] }[] }>('text_find', {
          query: t,
          limit: 200,
        });
        if (busca() !== t) return;
        poeAchados(r.matches ?? []);
        poeQual(0);
        if (r.matches?.[0]) irPara(r.matches[0].page);
      } catch (x) {
        falha(x);
      }
    }, 250);
  };
  const anda = (d: number) => {
    if (!achados().length) return;
    poeQual((q) => (q + d + achados().length) % achados().length);
    irPara(achados()[qual()].page);
  };
  createEffect(on(modo, () => poeSel(null), { defer: true }));

  const traz = async () => {
    const [path] = await o.escolheArquivos([{ nome: 'PDF ou imagem', fins: ['pdf', 'png', 'jpg', 'jpeg'] }], false);
    if (path) await o.manda('page_insert_file', { path, at: Math.max(...alvo()) + 1 });
  };
  const senha = async () => {
    if (e().senha) return void o.manda('doc_unprotect');
    const s = await pergunta({ titulo: 'Senha para abrir', campo: 'Senha', sim: 'Proteger' });
    if (s) await o.manda('doc_protect', { open_password: s });
  };
  const marca = async () => {
    const text = await pergunta({ titulo: 'Marca d’água', campo: 'Texto', valor: 'RASCUNHO', sim: 'Pôr' });
    if (text) await o.manda('doc_watermark', { text, opacity: 0.25, replace: true });
  };
  const daPagina = (): ItemMenu[] => [
    { nome: alvo().length > 1 ? `${alvo().length} páginas` : `Página ${alvo()[0]}`, titulo: true, faz: () => {} },
    { nome: 'Girar para a direita', icone: 'gira', faz: () => void o.manda('page_rotate', { pages: alvo(), degrees: 90 }) },
    { nome: 'Girar para a esquerda', faz: () => void o.manda('page_rotate', { pages: alvo(), degrees: -90 }) },
    { nome: 'Duplicar', icone: 'frente', faz: () => void o.manda('page_duplicate', { pages: alvo() }) },
    { nome: 'Página em branco depois', icone: 'mais', faz: () => void o.manda('page_insert_blank', { at: Math.max(...alvo()) + 1 }) },
    { nome: 'Pôr páginas de outro arquivo', faz: () => void traz() },
    { nome: 'Salvar como outro PDF', icone: 'baixa', faz: () => void o.exporta('pdf', { paginas: alvo() }) },
    {
      nome: 'Apagar',
      icone: 'lixo',
      quente: true,
      desligado: alvo().length >= e().paginas.length,
      faz: () => void o.manda('page_delete', { pages: alvo() }).then(() => escolhePaginas([])),
    },
  ];
  const Indice = (q: { v: Titulo[]; nivel: number }) => (
    <For each={q.v}>
      {(t) => (
        <>
          <button
            type="button"
            style={{ 'padding-left': `${12 + q.nivel * 14}px` }}
            title={t.title}
            onClick={() => t.page && irPara(t.page)}
          >
            {t.title}
          </button>
          <Show when={t.children?.length}>
            <Indice v={t.children!} nivel={q.nivel + 1} />
          </Show>
        </>
      )}
    </For>
  );
  return (
    <Show
      when={o.e()}
      fallback={
        <Abrindo
          caminho={p.caminho}
          erro={o.falhou().includes('SENHA') ? 'Ele tem senha. Tire a senha em outro programa para usar aqui.' : o.falhou()}
          deNovo={() => void o.abre()}
        />
      }
    >
      <section class="editor-v sl" classList={{ estreito: estreito() }} ref={mede}>
        <Cabeca
          o={o}
          exporta={[
            { nome: 'PDF mais leve', faz: () => void o.exporta('pdf', { menor: true }) },
            { nome: 'Word', faz: () => void o.exporta('docx') },
            { nome: 'PowerPoint', faz: () => void o.exporta('pptx') },
            { nome: 'Página da web', faz: () => void o.exporta('html') },
            { nome: 'Markdown', faz: () => void o.exporta('md') },
            { nome: 'Só o texto', faz: () => void o.exporta('txt') },
            { nome: 'Páginas em PNG', faz: () => void o.exporta('png', paginas().length ? { paginas: paginas() } : {}) },
          ]}
        />
        <div class="barra-ed sl-barra" role="toolbar" aria-label="Ferramentas do PDF">
          <div class="pd-modos" role="radiogroup" aria-label="Ferramenta">
            <For each={MODOS}>
              {([id, nome, icone]) => (
                <button
                  type="button"
                  role="radio"
                  aria-checked={modo() === id}
                  aria-label={nome}
                  title={nome}
                  disabled={id !== 'ler' && !e().edita}
                  onClick={() => poeModo(id)}
                >
                  <Icone n={icone} t={17} />
                  <Show when={modo() === id}>
                    <span>{nome}</span>
                  </Show>
                </button>
              )}
            </For>
          </div>
          <Show when={['texto', 'marca', 'nota', 'caneta', 'retangulo', 'seta'].includes(modo())}>
            <span class="amostras" role="radiogroup" aria-label="Cor">
              <For each={CORES}>
                {(c) => (
                  <button
                    type="button"
                    class="amostra"
                    role="radio"
                    aria-checked={cor() === c}
                    aria-pressed={cor() === c}
                    aria-label={c}
                    style={{ background: c }}
                    onClick={() => poeCor(c)}
                  />
                )}
              </For>
            </span>
          </Show>
          <Show when={e().tarjas}>
            <Botao
              compacto
              onClick={async () => {
                const sim = await pergunta({
                  titulo: 'Aplicar as tarjas',
                  texto: 'O que está embaixo some do arquivo de vez depois de salvar.',
                  sim: 'Aplicar',
                  perigo: true,
                });
                if (sim !== null) await o.manda('redact_apply');
              }}
            >
              Aplicar {e().tarjas} {e().tarjas === 1 ? 'tarja' : 'tarjas'}
            </Botao>
          </Show>
          <span class="folga" />
          <label class="busca-c pd-busca">
            <Icone n="busca" t={15} />
            <input
              type="search"
              aria-label="Buscar no PDF"
              placeholder="Buscar"
              value={busca()}
              onInput={(ev) => procura(ev.currentTarget.value)}
              onKeyDown={(ev) => ev.key === 'Enter' && (ev.preventDefault(), anda(ev.shiftKey ? -1 : 1))}
            />
            <Show when={busca()}>
              <span class="num fraco">{achados().length ? `${qual() + 1}/${achados().length}` : '0'}</span>
            </Show>
          </label>
          <Menu nome="Páginas" classe="comum compacto" itens={daPagina()} desligado={!e().edita}>
            Páginas
          </Menu>
          <Menu
            nome="Documento"
            itens={[
              { nome: 'Marca d’água', faz: () => void marca() },
              {
                nome: 'Numerar as páginas',
                icone: 'numero',
                faz: () => void o.manda('doc_header_footer', { footer_center: '<<1 of n>>'.replace(' of ', ' de '), font_size: 9 }),
              },
              { nome: 'Tirar número e marca', faz: () => void o.manda('doc_remove_marks', {}) },
              { nome: 'Fixar comentários e campos na folha', faz: () => void o.manda('doc_flatten') },
              { nome: e().senha ? 'Tirar a senha' : 'Pôr senha', icone: 'cadeado', faz: () => void senha() },
            ]}
          />
        </div>
        <Show when={!e().edita}>
          <p class="sl-falta" role="status">
            Este PDF não deixa mudar o conteúdo
          </p>
        </Show>
        <div class="sl-area">
          <Show when={lateral() === 'paginas'}>
            <Paginas o={o} vista={vista()} escolhidas={paginas()} escolhe={escolhePaginas} vai={irPara} menu={daPagina} />
          </Show>
          <Show when={lateral() === 'indice'}>
            <nav class="pp-indice" aria-label="Índice">
              <Indice v={e().indice ?? []} nivel={0} />
            </nav>
          </Show>
          <div class="sl-miolo">
            <Folhas
              o={o}
              zoom={zoom()}
              poeZoom={poeZoom}
              poeEscala={poeEscala}
              modo={modo()}
              poeModo={poeModo}
              cor={cor()}
              sel={sel()}
              poeSel={poeSel}
              vista={poeVista}
              vai={vai}
              achados={achados()}
              qual={qual()}
            />
            <footer class="sl-pe">
              <span class="num">
                Página {vista()} de {e().paginas.length}
              </span>
              <button
                type="button"
                aria-pressed={lateral() === 'paginas'}
                onClick={() => poeLateral(lateral() === 'paginas' ? '' : 'paginas')}
              >
                Miniaturas
              </button>
              <Show when={e().indice?.length}>
                <button
                  type="button"
                  aria-pressed={lateral() === 'indice'}
                  onClick={() => poeLateral(lateral() === 'indice' ? '' : 'indice')}
                >
                  Índice
                </button>
              </Show>
              <span class="folga" />
              <BotaoIcone n="menos" nome="Afastar" onClick={() => poeZoom(Math.max(0.2, escala() / 1.2))} />
              <button type="button" class="num" title="Caber na largura" onClick={() => poeZoom(null)}>
                {Math.round(escala() * 75)}%
              </button>
              <BotaoIcone n="mais" nome="Aproximar" onClick={() => poeZoom(Math.min(5, escala() * 1.2))} />
            </footer>
          </div>
          <Show when={e().comentarios.length && !estreito()}>
            <aside class="sl-painel" aria-label="Comentários">
              <div class="sl-corpo pd-comentarios">
                <h2>
                  Comentários <span class="num fraco">{e().comentarios.length}</span>
                </h2>
                <For each={e().comentarios}>
                  {(c) => (
                    <article classList={{ sel: comentario() === c }}>
                      <button type="button" onClick={() => (poeSel({ page: c.page, index: c.index }), irPara(c.page))}>
                        <i style={{ background: c.color ?? 'transparent' }} />
                        <strong>{TIPO[c.type] ?? c.type}</strong>
                        <span class="fraco num">p. {c.page}</span>
                      </button>
                      <Show when={comentario() === c} fallback={<Show when={c.contents}>{<p>{c.contents}</p>}</Show>}>
                        <textarea
                          aria-label="Texto do comentário"
                          placeholder="Escreva"
                          value={c.contents}
                          onChange={(ev) =>
                            void o.manda('comment_edit', { page: c.page, index: c.index, contents: ev.currentTarget.value })
                          }
                        />
                        <div class="acoes">
                          <Botao
                            compacto
                            onClick={() => void o.manda('comment_delete', { page: c.page, index: c.index }).then(() => poeSel(null))}
                          >
                            Apagar
                          </Botao>
                        </div>
                      </Show>
                    </article>
                  )}
                </For>
              </div>
            </aside>
          </Show>
        </div>
        <Assinaturas />
      </section>
    </Show>
  );
}
