// Documento do Word: folhas de verdade, com a mesma quebra de pagina que sai na impressora.
import { createMemo, createResource, createSignal, For, Show } from 'solid-js';
import { Botao, BotaoIcone, Escolha, Icone, Interruptor, Menu, pergunta, type ItemMenu, palavras } from '../partes';
import { Abrindo } from './Abrindo';
import { usaLargura } from './medida';
import { Cabeca } from './Cabeca';
import { Gaveta } from './Gaveta';
import { Cor, Grupo, Numero } from './Lateral';
import { usaOficina } from './oficina';
import { Folhas } from './papel/Folhas';
import { FOLHAS, MARGENS, nomeEstilo, REALCES, type Estado } from './papel/nomes';
import { TamanhoTabela } from './TamanhoTabela';
import { focaTeclado } from './Teclado';
import './slides/slides.css';
import './papel/papel.css';

const TAMANHOS = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48, 72];
const CM = 28.3465;

export default function Papel(p: { caminho: string }) {
  const o = usaOficina<Estado>(p.caminho);
  const e = () => o.e()!;
  const [zoom, poeZoom] = createSignal<number | null>(null),
    [escala, poeEscala] = createSignal(1),
    [indice, poeIndice] = createSignal(true);
  const [fontes] = createResource(() => o.pergunta<string[]>('fontes'));
  const { mede, menorQue } = usaLargura(),
    estreito = createMemo(() => menorQue(900));
  // Numa janela estreita os ajustes comecam fechados, mas a um clique.
  const [quer, poePainel] = createSignal<boolean | null>(null),
    painel = () => quer() ?? !menorQue(900);
  const muda = (comando: string, params: Record<string, unknown> = {}) => void o.manda(comando, params).then(focaTeclado);
  const f = () => e().formato;
  const hex = (c: string | null) => (c && c !== 'auto' ? `#${c}` : undefined);
  const imagem = async () => {
    const v = await o.escolheArquivos([{ nome: 'Imagem', fins: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg', 'tif', 'tiff'] }], true);
    for (const path of v) await o.manda('insert.picture', { path });
    focaTeclado();
  };
  const link = async () => {
    const url = await pergunta({ titulo: 'Link', campo: 'Endereço', valor: 'https://', sim: 'Pôr' });
    if (url && url !== 'https://') muda('insert.link', { url });
  };
  const acha = async () => {
    const text = await pergunta({ titulo: 'Localizar', campo: 'Texto', sim: 'Localizar' });
    if (text) muda('edit.findNext', { text });
  };
  const troca = async () => {
    const text = await pergunta({ titulo: 'Substituir em todo o documento', campo: 'Trocar isto', sim: 'Continuar' });
    if (!text) return;
    const por = await pergunta({ titulo: `Trocar “${text}”`, campo: 'Por isto', sim: 'Substituir' });
    if (por !== null) muda('edit.replaceAll', { text, with: por });
  };
  const alinha = () => String(e().paragrafo?.alinha ?? 'left').toLowerCase();
  const objeto = () => e().objeto;
  const menu = (): ItemMenu[] => [
    e().trecho && { nome: 'Recortar', atalho: 'Ctrl+X', faz: () => document.execCommand('cut') },
    e().trecho && { nome: 'Copiar', icone: 'frente', atalho: 'Ctrl+C', faz: () => document.execCommand('copy') },
    { nome: 'Colar', atalho: 'Ctrl+V', faz: () => muda('edit.paste') },
    e().trecho && !objeto() && { nome: 'Pôr link', icone: 'elo', faz: () => void link() },
    e().trecho &&
      !objeto() && {
        nome: 'Comentar',
        icone: 'conversa',
        faz: async () => {
          const text = await pergunta({ titulo: 'Comentário', campo: 'Texto', longo: true, sim: 'Comentar' });
          if (text) muda('review.newComment', { text });
        },
      },
    ...(e().tabela
      ? ([
          { nome: 'Tabela', titulo: true, faz: () => {} },
          { nome: 'Linha abaixo', faz: () => muda('table.insertRowBelow') },
          { nome: 'Coluna à direita', faz: () => muda('table.insertColumnRight') },
          { nome: 'Apagar linha', quente: true, faz: () => muda('table.deleteRow') },
          { nome: 'Apagar coluna', quente: true, faz: () => muda('table.deleteColumn') },
        ] satisfies ItemMenu[])
      : []),
  ];
  const folha = () => {
    const s = e().secao;
    if (!s) return 'outro';
    const [a, b] = [Math.min(s.w, s.h), Math.max(s.w, s.h)];
    return FOLHAS.find((x) => Math.abs(x[2] - a) < 2 && Math.abs(x[3] - b) < 2)?.[0] ?? 'outro';
  };
  return (
    <Show when={o.e()} fallback={<Abrindo caminho={p.caminho} erro={o.falhou()} deNovo={() => void o.abre()} />}>
      <section class="editor-v sl" classList={{ estreito: estreito() }} ref={mede}>
        <Cabeca
          o={o}
          exporta={[
            { nome: 'PDF', faz: () => void o.exporta('pdf') },
            { nome: 'Word', faz: () => void o.exporta('docx') },
            { nome: 'OpenDocument', faz: () => void o.exporta('odt') },
            { nome: 'Página da web', faz: () => void o.exporta('html') },
            { nome: 'Markdown', faz: () => void o.exporta('md') },
            { nome: 'Só o texto', faz: () => void o.exporta('txt') },
          ]}
        />
        <div class="barra-ed sl-barra" classList={{ encolhe: menorQue(1180) }} role="toolbar" aria-label="Formato do texto">
          <Escolha
            nome="Estilo"
            valor={f().style}
            opcoes={[
              ...e().estilos.map((x) => [x.id, nomeEstilo(x.nome)] as const),
              ...(e().estilos.some((x) => x.id === f().style) ? [] : [[f().style, nomeEstilo(f().styleName)] as const]),
            ]}
            muda={(style) => muda('para.style', { style })}
          />
          <input
            class="campo sl-fonte"
            list="pp-fontes"
            aria-label="Letra"
            value={f().font ?? ''}
            onChange={(ev) => ev.currentTarget.value.trim() && muda('format.font', { name: ev.currentTarget.value.trim() })}
          />
          <datalist id="pp-fontes">
            <For each={fontes()}>{(n) => <option value={n} />}</For>
          </datalist>
          <input
            class="campo sl-tam num"
            list="pp-tamanhos"
            aria-label="Tamanho da letra"
            value={f().size ?? ''}
            onChange={(ev) => {
              const n = +ev.currentTarget.value.replace(',', '.');
              if (n > 0) muda('format.size', { size: Math.min(n, 1638) });
            }}
          />
          <datalist id="pp-tamanhos">
            <For each={TAMANHOS}>{(n) => <option value={n} />}</For>
          </datalist>
          <button
            type="button"
            class="icone-btn sl-n"
            aria-label="Negrito"
            title="Negrito (Ctrl+B)"
            aria-pressed={f().bold}
            onClick={() => muda('format.bold')}
          >
            N
          </button>
          <button
            type="button"
            class="icone-btn sl-i"
            aria-label="Itálico"
            title="Itálico (Ctrl+I)"
            aria-pressed={f().italic}
            onClick={() => muda('format.italic')}
          >
            I
          </button>
          <button
            type="button"
            class="icone-btn sl-s"
            aria-label="Sublinhado"
            title="Sublinhado (Ctrl+U)"
            aria-pressed={f().underline}
            onClick={() => muda('format.underline')}
          >
            S
          </button>
          <Gaveta
            nome="Cor da letra"
            classe="icone-btn"
            icone={
              <span class="sl-cor" style={{ 'border-color': hex(f().color) ?? 'currentColor' }}>
                A
              </span>
            }
          >
            {() => (
              <Cor
                nome="Letra"
                vazia
                valor={hex(f().color)}
                muda={(c) => o.desliza('letra', [{ comando: 'format.color', params: { color: c ? c.slice(1).toUpperCase() : 'auto' } }])}
              />
            )}
          </Gaveta>
          <Menu
            nome="Realce"
            n="balde"
            itens={[
              ...REALCES.map(([color, nome]) => ({ nome, faz: () => muda('format.highlight', { color }) })),
              { nome: 'Sem realce', faz: () => muda('format.highlight', { color: 'none' }) },
            ]}
          />
          <span class="sl-risco" />
          <Menu
            nome="Alinhamento"
            n="alinha"
            itens={(
              [
                ['left', 'À esquerda', 'Ctrl+L'],
                ['center', 'No centro', 'Ctrl+E'],
                ['right', 'À direita', 'Ctrl+R'],
                ['justify', 'Justificado', 'Ctrl+J'],
              ] as const
            ).map(([value, nome, atalho]) => ({ nome, atalho, certo: alinha() === value, faz: () => muda('para.align', { value }) }))}
          />
          <BotaoIcone n="lista" nome="Marcadores" onClick={() => muda('para.bullets')} />
          <BotaoIcone n="numeros" nome="Numeração" onClick={() => muda('para.numbering')} />
          <Menu
            nome="Espaço entre linhas"
            n="entrelinha"
            itens={[
              ...[1, 1.15, 1.5, 2].map((value) => ({
                nome: value.toLocaleString('pt-BR'),
                faz: () => muda('para.lineSpacing', { value }),
              })),
              { nome: 'Entre parágrafos', titulo: true, faz: () => {} },
              { nome: 'Sem espaço', faz: () => muda('para.spacing', { before: 0, after: 0 }) },
              { nome: 'Depois, 8 pt', faz: () => muda('para.spacing', { after: 8 }) },
              { nome: 'Antes, 12 pt', faz: () => muda('para.spacing', { before: 12 }) },
            ]}
          />
          <span class="sl-risco" />
          <button type="button" class="comum compacto" title="Imagem" aria-label="Imagem" onClick={() => void imagem()}>
            <Icone n="imagem" t={16} />
            Imagem
          </button>
          <Gaveta
            nome="Tabela"
            icone={
              <>
                <Icone n="tabela" t={16} />
                Tabela
              </>
            }
          >
            {(fecha) => <TamanhoTabela escolhe={(rows, cols) => (fecha(), muda('insert.table', { rows, cols }))} />}
          </Gaveta>
          <Menu
            nome="Mais para pôr"
            classe="comum compacto"
            itens={[
              { nome: 'Link', icone: 'elo', faz: () => void link() },
              { nome: 'Quebra de página', atalho: 'Ctrl+Enter', faz: () => muda('text.pageBreak') },
              { nome: 'Sumário', icone: 'lista', faz: () => muda('references.toc', { title: 'Sumário' }) },
              { nome: 'Nota de rodapé', faz: () => muda('references.footnote') },
              { nome: 'Cabeçalho', faz: () => muda('insert.editHeader', { page: e().agora }) },
              { nome: 'Rodapé', faz: () => muda('insert.editFooter', { page: e().agora }) },
              { nome: 'Número da página', icone: 'numero', faz: () => muda('insert.pageNumber', { position: 'bottom', align: 'right' }) },
              { nome: 'Caixa de texto', faz: () => muda('insert.textBox', { text: '' }) },
              { nome: 'Linha horizontal', icone: 'linha', faz: () => muda('insert.horizontalLine') },
              { nome: 'Data de hoje', faz: () => muda('insert.dateTime', { format: 'dd/MM/yyyy', language: 'pt-BR' }) },
            ]}
          >
            <Icone n="mais" t={16} />
            Inserir
          </Menu>
          <Menu
            nome="Localizar e substituir"
            n="busca"
            itens={[
              { nome: 'Localizar', faz: () => void acha() },
              { nome: 'Próximo', atalho: 'F3', faz: () => muda('edit.findNext') },
              { nome: 'Substituir tudo', faz: () => void troca() },
            ]}
          />
        </div>
        <Show when={e().cabecalho}>
          <div class="pp-cabecalho" role="status">
            <span>Cabeçalho e rodapé</span>
            <Botao compacto onClick={() => muda('insert.closeHeader')}>
              Voltar ao texto
            </Botao>
          </div>
        </Show>
        <div class="sl-area">
          <Show when={indice() && !estreito() && e().titulos.length > 1}>
            <nav class="pp-indice" aria-label="Títulos do documento">
              <For each={e().titulos}>
                {(t) => (
                  <button
                    type="button"
                    style={{ 'padding-left': `${12 + t.nivel * 14}px` }}
                    title={t.texto}
                    onClick={() => muda('caret.set', { pos: t.pos })}
                  >
                    {t.texto}
                  </button>
                )}
              </For>
            </nav>
          </Show>
          <div class="sl-miolo">
            <Folhas o={o} zoom={zoom()} poeZoom={poeZoom} poeEscala={poeEscala} menu={menu} />
            <footer class="sl-pe">
              <span class="num">
                Página {e().agora + 1} de {e().paginas.length}
              </span>
              <span class="num fraco">{palavras(e().palavras)}</span>
              <Show when={e().titulos.length > 1 && !estreito()}>
                <button type="button" aria-pressed={indice()} onClick={() => poeIndice(!indice())}>
                  Títulos
                </button>
              </Show>
              <button type="button" aria-pressed={e().alteracoes} onClick={() => muda('review.trackChanges')}>
                Marcar alterações
              </button>
              <Show when={e().alteracoes}>
                <button type="button" onClick={() => muda('review.acceptAll')}>
                  Aceitar todas
                </button>
                <button type="button" onClick={() => muda('review.rejectAll')}>
                  Recusar todas
                </button>
              </Show>
              <span class="folga" />
              <BotaoIcone n="menos" nome="Afastar" onClick={() => poeZoom(Math.max(0.2, escala() / 1.2))} />
              <button type="button" class="num" title="Caber na largura" onClick={() => poeZoom(null)}>
                {Math.round(escala() * 75)}%
              </button>
              <BotaoIcone n="mais" nome="Aproximar" onClick={() => poeZoom(Math.min(5, escala() * 1.2))} />
              <BotaoIcone n="ajustes" nome="Ajustes" aria-pressed={painel()} onClick={() => poePainel(!painel())} />
            </footer>
          </div>
          <Show when={painel() || objeto() || e().tabela}>
            <aside class="sl-painel" aria-label="Ajustes">
              <div class="sl-corpo">
                <Show when={objeto()} keyed>
                  {(x) => (
                    <Grupo nome={x.tipo === 'imagem' ? 'Imagem' : x.tipo === 'caixa' ? 'Caixa de texto' : 'Forma'}>
                      <div class="par">
                        <Numero
                          nome="Largura"
                          passo={0.1}
                          min={0.2}
                          valor={x.w / CM}
                          muda={(v) => muda(x.tipo === 'imagem' ? 'picture.size' : 'shape.size', { width: v * CM })}
                        />
                        <Numero
                          nome="Altura"
                          passo={0.1}
                          min={0.2}
                          valor={x.h / CM}
                          muda={(v) => muda(x.tipo === 'imagem' ? 'picture.size' : 'shape.size', { height: v * CM })}
                        />
                      </div>
                      <Escolha
                        nome="Texto em volta"
                        valor={x.solto ? (x.atras ? 'behindText' : 'square') : 'inline'}
                        opcoes={[
                          ['inline', 'Na linha do texto'],
                          ['square', 'Dos lados'],
                          ['topAndBottom', 'Em cima e embaixo'],
                          ['behindText', 'Atrás do texto'],
                          ['inFrontOfText', 'Na frente do texto'],
                        ]}
                        muda={(wrap) => muda('arrange.wrap', { wrap })}
                      />
                      <Show when={x.solto}>
                        <div class="acoes">
                          <Botao compacto onClick={() => muda('arrange.align', { value: 'left' })}>
                            Esquerda
                          </Botao>
                          <Botao compacto onClick={() => muda('arrange.align', { value: 'center' })}>
                            Centro
                          </Botao>
                          <Botao compacto onClick={() => muda('arrange.align', { value: 'right' })}>
                            Direita
                          </Botao>
                        </div>
                      </Show>
                      <Show when={x.tipo === 'imagem'}>
                        <div class="acoes">
                          <Botao compacto onClick={() => muda('picture.removeBackground')}>
                            Tirar o fundo
                          </Botao>
                          <Botao compacto onClick={() => muda('picture.reset')}>
                            Voltar ao original
                          </Botao>
                        </div>
                        <Botao
                          compacto
                          onClick={async () => {
                            const text = await pergunta({ titulo: 'Descrição da imagem', campo: 'Descrição', sim: 'Salvar' });
                            if (text !== null) muda('picture.altText', { text });
                          }}
                        >
                          Descrever para quem não vê
                        </Botao>
                      </Show>
                    </Grupo>
                  )}
                </Show>
                <Show when={e().tabela && !objeto()}>
                  <Grupo nome="Tabela">
                    <div class="sl-opcoes">
                      <For
                        each={[
                          ['table.insertRowAbove', 'Linha acima'],
                          ['table.insertRowBelow', 'Linha abaixo'],
                          ['table.insertColumnLeft', 'Coluna antes'],
                          ['table.insertColumnRight', 'Coluna depois'],
                          ['table.deleteRow', 'Apagar linha'],
                          ['table.deleteColumn', 'Apagar coluna'],
                          ['table.merge', 'Juntar células'],
                          ['table.split', 'Dividir célula'],
                          ['table.distributeColumns', 'Igualar colunas'],
                          ['table.deleteTable', 'Apagar tabela'],
                        ]}
                      >
                        {([c, nome]) => (
                          <button type="button" onClick={() => muda(c)}>
                            {nome}
                          </button>
                        )}
                      </For>
                    </div>
                    <Cor
                      nome="Fundo da célula"
                      vazia
                      muda={(c) =>
                        o.desliza('celula', [{ comando: 'table.shading', params: { color: c ? c.slice(1).toUpperCase() : null } }])
                      }
                    />
                    <Escolha
                      nome="Bordas"
                      valor=""
                      opcoes={[
                        ['', 'Escolher'],
                        ['all', 'Todas'],
                        ['outside', 'Só em volta'],
                        ['inside', 'Só dentro'],
                        ['none', 'Nenhuma'],
                      ]}
                      muda={(kind) => kind && muda('table.borders', { kind })}
                    />
                  </Grupo>
                </Show>
                <Show when={!objeto() && !e().tabela && e().secao}>
                  {(s) => (
                    <>
                      <Grupo nome="Folha">
                        <Escolha
                          nome="Tamanho"
                          valor={folha()}
                          opcoes={[
                            ...FOLHAS.map((x) => [x[0], x[1]] as const),
                            ...(folha() === 'outro' ? [['outro', 'Do arquivo'] as const] : []),
                          ]}
                          muda={(name) => name !== 'outro' && muda('layout.size', { name })}
                        />
                        <Interruptor
                          ligado={s().deitada}
                          texto="Folha deitada"
                          muda={(v) => muda('layout.orientation', { value: v ? 'landscape' : 'portrait' })}
                        />
                        <Escolha
                          nome="Colunas"
                          valor={String(s().colunas?.count ?? 1)}
                          opcoes={[
                            ['1', 'Uma'],
                            ['2', 'Duas'],
                            ['3', 'Três'],
                          ]}
                          muda={(v) => muda('layout.columns', { count: +v })}
                        />
                      </Grupo>
                      <Grupo nome="Margens">
                        <Escolha
                          nome="Prontas"
                          valor=""
                          opcoes={[['', 'Escolher'], ...MARGENS]}
                          muda={(preset) => preset && muda('layout.margins', { preset })}
                        />
                        <div class="par">
                          <For
                            each={
                              [
                                ['top', 'Alto', 0],
                                ['bottom', 'Pé', 2],
                                ['left', 'Esquerda', 3],
                                ['right', 'Direita', 1],
                              ] as const
                            }
                          >
                            {([lado, nome, i]) => (
                              <Numero
                                nome={nome}
                                passo={0.1}
                                min={0}
                                valor={s().margens[i] / CM}
                                muda={(v) => muda('layout.margins', { [lado]: v * CM })}
                              />
                            )}
                          </For>
                        </div>
                      </Grupo>
                      <Grupo nome="Parágrafo">
                        <div class="par">
                          <Numero
                            nome="Recuo"
                            passo={0.25}
                            valor={(e().paragrafo?.esquerda ?? 0) / CM}
                            muda={(v) => muda('para.indents', { left: v * CM })}
                          />
                          <Numero
                            nome="1ª linha"
                            passo={0.25}
                            valor={(e().paragrafo?.primeira ?? 0) / CM}
                            muda={(v) => muda('para.indents', { firstLine: v * CM })}
                          />
                        </div>
                        <Botao compacto onClick={() => muda('format.clear')}>
                          Limpar formato
                        </Botao>
                      </Grupo>
                    </>
                  )}
                </Show>
              </div>
            </aside>
          </Show>
        </div>
      </section>
    </Show>
  );
}
