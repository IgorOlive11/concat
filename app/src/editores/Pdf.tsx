// PDF: ler, comentar, preencher, assinar, trocar texto e mexer nas paginas. O desenho e as mudancas sao do motor.
import { tinta } from './midia';
import { createEffect, createMemo, createSignal, For, on, Show } from 'solid-js';
import { falha } from '../loja';
import { Botao, Icone, Menu, pergunta, type ItemMenu } from '../partes';
import { Abrindo } from './Abrindo';
import { usaLargura } from './medida';
import { Assinaturas } from './pdf/Assinatura';
import { Cabeca } from './Cabeca';
import { usaOficina } from './oficina';
import { Folhas } from './pdf/Folhas';
import { MODOS, TIPO, type Estado, type Modo, type Titulo } from './pdf/nomes';
import { Paginas } from './pdf/Paginas';
import { Gaveta } from './Gaveta';
import { Acha, aoBuscar, Pilula, Seta, Zoom } from './Pilula';
import './slides/slides.css';
import './papel/papel.css';
import './pdf/pdf.css';

const CORES = ['gold', 'lightgreen', 'skyblue', 'lightpink', 'crimson', 'black'].map(tinta);

/** O que se usa toda hora fica a mostra; o resto mora no mais. */
const DE_FORA: Modo[] = ['ler', 'editar', 'marca', 'nota', 'caneta', 'assinar'];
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
    [busca, poeBusca] = createSignal<string | null>(null),
    [achados, poeAchados] = createSignal<{ page: number; rects: [number, number, number, number][] }[]>([]),
    [qual, poeQual] = createSignal(0);
  const { mede, menorQue } = usaLargura(),
    estreito = createMemo(() => menorQue(860)),
    lateral = () => querLado() ?? (estreito() || (o.e()?.paginas.length ?? 0) < 2 ? '' : 'paginas');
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
  aoBuscar(() => poeBusca(busca() ?? ''));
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
          mais={() => [
            { nome: 'PDF', titulo: true, faz: () => {} },
            { nome: 'Buscar', icone: 'busca', atalho: 'Ctrl+F', faz: () => poeBusca('') },
            {
              nome: 'Miniaturas',
              icone: 'imagem',
              certo: lateral() === 'paginas',
              faz: () => poeLateral(lateral() === 'paginas' ? '' : 'paginas'),
            },
            !!e().indice?.length && {
              nome: 'Índice',
              icone: 'lista',
              certo: lateral() === 'indice',
              faz: () => poeLateral(lateral() === 'indice' ? '' : 'indice'),
            },
            { nome: 'Marca d’água', icone: 'texto', faz: () => void marca() },
            {
              nome: 'Numerar as páginas',
              icone: 'numero',
              faz: () => void o.manda('doc_header_footer', { footer_center: '<<1 de n>>', font_size: 9 }),
            },
            { nome: 'Tirar número e marca', icone: 'fecha', faz: () => void o.manda('doc_remove_marks', {}) },
            { nome: 'Fixar comentários na folha', icone: 'alfinete', faz: () => void o.manda('doc_flatten') },
            { nome: e().senha ? 'Tirar a senha' : 'Pôr senha', icone: 'cadeado', faz: () => void senha() },
          ]}
        />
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
            <Pilula nome="Ferramentas do PDF" caminho={p.caminho} curta={menorQue(620)}>
              <For each={MODOS.filter(([id]) => DE_FORA.includes(id))}>
                {([id, nome, icone]) => (
                  <button
                    type="button"
                    class="pil"
                    aria-pressed={modo() === id}
                    aria-label={nome}
                    title={nome}
                    disabled={id !== 'ler' && !e().edita}
                    onClick={() => poeModo(id)}
                  >
                    <Icone n={icone} t={17} />
                  </button>
                )}
              </For>
              <Menu
                nome="Mais ferramentas"
                classe="pil"
                desligado={!e().edita}
                itens={MODOS.filter(([id]) => !DE_FORA.includes(id)).map(([id, nome, icone]) => ({
                  nome,
                  icone,
                  certo: modo() === id,
                  faz: () => poeModo(id),
                }))}
              >
                <Icone n={DE_FORA.includes(modo()) ? 'mais' : MODOS.find(([id]) => id === modo())![2]} t={17} />
                <Seta />
              </Menu>
              <Show when={['texto', 'marca', 'nota', 'caneta', 'retangulo', 'seta'].includes(modo())}>
                <Gaveta nome="Cor" classe="pil" icone={<i class="pil-tinta" style={{ background: cor() }} />}>
                  {(fecha) => (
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
                            onClick={() => (poeCor(c), fecha())}
                          />
                        )}
                      </For>
                    </span>
                  )}
                </Gaveta>
              </Show>
              <Show when={e().tarjas}>
                <button
                  type="button"
                  class="pil quente"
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
                </button>
              </Show>
            </Pilula>
            <Show when={busca() !== null}>
              <Acha
                texto={busca()!}
                poe={procura}
                anda={anda}
                volta
                conta={busca() ? (achados().length ? `${qual() + 1}/${achados().length}` : '0') : ''}
                fecha={() => (procura(''), poeBusca(null))}
              />
            </Show>
            <Show when={!menorQue(860)}>
              <Menu nome="Páginas" classe="canto num" itens={daPagina()} desligado={!e().edita}>
                Página {vista()} de {e().paginas.length}
              </Menu>
              <Zoom escala={escala()} fixo={zoom()} poe={poeZoom} cheio={4 / 3} caber="Caber na largura" />
            </Show>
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
