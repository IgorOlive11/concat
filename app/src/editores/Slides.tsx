// Slides: miniaturas, a pagina e os ajustes. O arquivo e o do PowerPoint, do comeco ao fim.
import { createMemo, createResource, createSignal, For, Show } from 'solid-js';
import { Portal } from 'solid-js/web';
import { BotaoIcone, Icone, Menu, type ItemMenu } from '../partes';
import { Abrindo } from './Abrindo';
import { usaLargura } from './medida';
import { Cabeca } from './Cabeca';
import { Gaveta } from './Gaveta';
import { usaOficina } from './oficina';
import { Folha } from './slides/Folha';
import { Mostra } from './slides/Mostra';
import { DIAGRAMAS, FORMAS, GRAFICOS, LINHAS, type Estado } from './slides/nomes';
import { CorDoTema, Painel } from './slides/Painel';
import { Tiras } from './slides/Tiras';
import { Pilula, Seta, Zoom } from './Pilula';
import { TamanhoTabela } from './TamanhoTabela';
import { focaTeclado } from './Teclado';
import './slides/slides.css';

const FOTOS = [{ nome: 'Imagem', fins: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg', 'tif', 'tiff'] }];
const TAMANHOS = [10, 12, 14, 18, 20, 24, 28, 32, 40, 48, 60, 72, 96, 120];

export default function Slides(p: { caminho: string }) {
  const o = usaOficina<Estado>(p.caminho);
  const e = () => o.e()!;
  const [zoom, poeZoom] = createSignal<number | null>(null),
    [escala, poeEscala] = createSignal(1),
    [mostra, poeMostra] = createSignal<number | null>(null),
    [notas, poeNotas] = createSignal(false);
  const [galeria] = createResource(() =>
    o.pergunta<{ formas: Record<string, string>; icones: { nome: string; d: string }[] }>('galeria', {
      formas: FORMAS.flatMap((g) => g[1].map((f) => f[0])),
    }),
  );
  const [fontes] = createResource(() => o.pergunta<string[]>('fontes'));
  const { mede, menorQue } = usaLargura(),
    estreito = createMemo(() => menorQue(900));
  const [quer, poePainel] = createSignal<boolean | null>(null),
    painel = () => !!quer();
  const volta = focaTeclado;
  const ferramenta = (qual: string, mais = {}) => {
    o.gesto({ g: 'ferramenta', qual, ...mais });
    volta();
  };
  const muda = (comando: string, params: Record<string, unknown> = {}) => void o.manda(comando, params).then(volta);
  const f = () => e().formato;
  const algo = () => e().sel.length > 0 || !!e().texto;
  const comTexto = () => algo() && !['imagem', 'linha', 'midia'].includes(e().formas.find((x) => x.id === e().sel[0])?.tipo ?? '');
  const imagem = async () => {
    for (const path of await o.escolheArquivos(FOTOS, true)) await o.manda('insert.picture', { path });
    volta();
  };
  const menu = (): ItemMenu[] =>
    e().sel.length
      ? [
          { nome: 'Recortar', atalho: 'Ctrl+X', faz: () => document.execCommand('cut') },
          { nome: 'Copiar', icone: 'frente', atalho: 'Ctrl+C', faz: () => document.execCommand('copy') },
          { nome: 'Duplicar', atalho: 'Ctrl+D', faz: () => muda('edit.duplicate') },
          { nome: 'Ordem', titulo: true, faz: () => {} },
          { nome: 'Trazer para a frente', icone: 'frente', faz: () => muda('arrange.bringToFront') },
          { nome: 'Levar para trás', icone: 'tras', faz: () => muda('arrange.sendToBack') },
          e().sel.length > 1 && { nome: 'Agrupar', atalho: 'Ctrl+G', faz: () => muda('arrange.group') },
          e().sel.length === 1 && e().cara?.fundo && ['grupo', 'diagrama'].includes(e().formas.find((x) => x.id === e().sel[0])?.tipo ?? '')
            ? { nome: 'Desagrupar', atalho: 'Ctrl+Shift+G', faz: () => muda('arrange.ungroup') }
            : null,
          { nome: 'Apagar', icone: 'lixo', quente: true, atalho: 'Delete', faz: () => muda('edit.delete') },
        ]
      : [
          { nome: 'Colar', atalho: 'Ctrl+V', faz: () => muda('edit.paste') },
          { nome: 'Selecionar tudo', atalho: 'Ctrl+A', faz: () => muda('edit.selectAll') },
          { nome: 'Novo slide', icone: 'mais', faz: () => muda('slide.new') },
        ];
  const alinha = (edge: string) => () => muda('arrange.align', { edge });
  return (
    <Show when={o.e()} fallback={<Abrindo caminho={p.caminho} erro={o.falhou()} deNovo={() => void o.abre()} />}>
      <section class="editor-v sl" classList={{ estreito: estreito() }} ref={mede}>
        <Cabeca
          o={o}
          exporta={[
            { nome: 'PDF', faz: () => void o.exporta('pdf') },
            { nome: 'PDF com anotações', faz: () => void o.exporta('pdf', { layout: 'notes' }) },
            { nome: 'Este slide em PNG', faz: () => void o.exporta('png', { slide: e().agora, scale: 2 }) },
            { nome: 'Este slide em JPEG', faz: () => void o.exporta('jpg', { slide: e().agora, scale: 2 }) },
            { nome: 'GIF animado', faz: () => void o.exporta('gif') },
            { nome: 'Cópia em PowerPoint', faz: () => void o.exporta('pptx') },
          ]}
          mais={() => [
            { nome: 'Apresentação', titulo: true, faz: () => {} },
            { nome: 'Anotações', icone: 'texto', certo: notas(), faz: () => poeNotas(!notas()) },
          ]}
        >
          <BotaoIcone n="ajustes" nome="Ajustes" aria-pressed={painel()} onClick={() => poePainel(!painel())} />
          <BotaoIcone n="roda" nome="Apresentar" disabled={!e().slides.length} onClick={() => poeMostra(e().agora)} />
        </Cabeca>
        <Show when={e().faltam.length}>
          <p class="sl-falta" role="status">
            Sem estas letras no computador, o texto usa outra parecida: {e().faltam.slice(0, 4).join(', ')}
          </p>
        </Show>
        <div class="sl-area">
          <Tiras o={o} />
          <div class="sl-miolo">
            <Folha o={o} zoom={zoom()} poeZoom={poeZoom} poeEscala={poeEscala} menu={menu} />
            <Show when={notas()}>
              <textarea
                class="sl-notas"
                aria-label="Anotações do apresentador"
                placeholder="Anotações"
                value={e().anotacoes}
                onChange={(ev) => void o.manda('slide.notes', { text: ev.currentTarget.value })}
              />
            </Show>
            <Pilula nome="Pôr no slide" caminho={p.caminho} curta={menorQue(560)}>
              <Show
                when={comTexto()}
                fallback={
                  <>
                    <button
                      type="button"
                      class="pil"
                      title="Texto"
                      aria-label="Texto"
                      aria-pressed={e().ferramenta === 'texto'}
                      onClick={() => ferramenta(e().ferramenta === 'texto' ? '' : 'texto')}
                    >
                      <Icone n="texto" t={17} />
                    </button>
                    <Gaveta nome="Forma" classe="pil" icone={<Icone n="forma" t={17} />}>
                      {(fecha) => (
                        <>
                          <h3>Linhas</h3>
                          <div class="sl-galeria">
                            <For each={LINHAS}>
                              {([id, nome, d]) => (
                                <button type="button" title={nome} aria-label={nome} onClick={() => (fecha(), ferramenta(id))}>
                                  <svg viewBox="0 0 24 24" aria-hidden="true">
                                    <path d={d} fill="none" />
                                  </svg>
                                </button>
                              )}
                            </For>
                          </div>
                          <For each={FORMAS}>
                            {([grupo, v]) => (
                              <>
                                <h3>{grupo}</h3>
                                <div class="sl-galeria">
                                  <For each={v}>
                                    {([id, nome]) => (
                                      <button type="button" title={nome} aria-label={nome} onClick={() => (fecha(), ferramenta(id))}>
                                        <svg viewBox="-2 -4 24 24" aria-hidden="true">
                                          <path d={galeria()?.formas[id]} />
                                        </svg>
                                      </button>
                                    )}
                                  </For>
                                </div>
                              </>
                            )}
                          </For>
                          <h3>Ícones</h3>
                          <div class="sl-galeria">
                            <For each={galeria()?.icones}>
                              {(i) => (
                                <button type="button" aria-label={i.nome} onClick={() => (fecha(), muda('insert.icon', { name: i.nome }))}>
                                  <svg viewBox="0 0 24 24" aria-hidden="true">
                                    <path d={i.d} fill="none" />
                                  </svg>
                                </button>
                              )}
                            </For>
                          </div>
                        </>
                      )}
                    </Gaveta>
                    <button type="button" class="pil" title="Imagem" aria-label="Imagem" onClick={() => void imagem()}>
                      <Icone n="imagem" t={17} />
                    </button>
                    <Gaveta nome="Tabela" classe="pil" icone={<Icone n="tabela" t={17} />}>
                      {(fecha) => <TamanhoTabela escolhe={(rows, cols) => (fecha(), muda('insert.table', { rows, cols }))} />}
                    </Gaveta>
                    <Menu
                      nome="Gráfico ou diagrama"
                      classe="pil"
                      itens={[
                        { nome: 'Gráfico', titulo: true, faz: () => {} },
                        ...GRAFICOS.map(([type, nome]) => ({
                          nome,
                          faz: () =>
                            muda('insert.chart', {
                              type,
                              title: nome,
                              categories: ['Jan', 'Fev', 'Mar', 'Abr'],
                              series: [{ name: 'Série 1', values: [4, 6, 5, 8] }],
                            }),
                        })),
                        { nome: 'Diagrama', titulo: true, faz: () => {} },
                        ...DIAGRAMAS.map(([kind, nome]) => ({
                          nome,
                          faz: () => muda('insert.smartArt', { kind, items: ['Primeiro', 'Segundo', 'Terceiro'] }),
                        })),
                      ]}
                    >
                      <Icone n="grafico" t={17} />
                      <Seta />
                    </Menu>
                  </>
                }
              >
                <Gaveta
                  nome="Letra"
                  classe="pil"
                  icone={
                    <>
                      <span class="sl-cor" style={{ 'border-color': e().corTexto ?? 'currentColor' }}>
                        A
                      </span>
                      <Seta />
                    </>
                  }
                >
                  {() => (
                    <div class="pil-letra">
                      <div class="par-letra">
                        <input
                          class="campo sl-fonte"
                          list="sl-fontes"
                          aria-label="Letra"
                          value={f().font}
                          onChange={(ev) => ev.currentTarget.value.trim() && muda('format.font', { family: ev.currentTarget.value.trim() })}
                        />
                        <datalist id="sl-fontes">
                          <For each={fontes()}>{(n) => <option value={n} />}</For>
                        </datalist>
                        <input
                          class="campo sl-tam num"
                          list="sl-tamanhos"
                          aria-label="Tamanho da letra"
                          value={f().size ?? ''}
                          onChange={(ev) => {
                            const n = +ev.currentTarget.value.replace(',', '.');
                            if (n > 0) muda('format.size', { size: Math.min(n, 1000) });
                          }}
                        />
                        <datalist id="sl-tamanhos">
                          <For each={TAMANHOS}>{(n) => <option value={n} />}</For>
                        </datalist>
                      </div>
                      <CorDoTema
                        o={o}
                        nome="Letra"
                        valor={e().corTexto ?? undefined}
                        muda={(color) => color && o.desliza('letra', [{ comando: 'format.color', params: { color } }])}
                      />
                    </div>
                  )}
                </Gaveta>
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
                <Menu
                  nome="Parágrafo"
                  classe="pil"
                  itens={[
                    { nome: 'Marcadores', icone: 'lista', certo: f().bullets, faz: () => muda('format.bullets') },
                    { nome: 'Numeração', icone: 'numeros', certo: f().numbering, faz: () => muda('format.numbering') },
                    { nome: 'Alinhar', titulo: true, faz: () => {} },
                    ...(
                      [
                        ['left', 'À esquerda', ['l', 'left', null], 'alinha'],
                        ['center', 'No centro', ['ctr', 'center'], 'alinhaMeio'],
                        ['right', 'À direita', ['r', 'right'], 'alinhaFim'],
                        ['justify', 'Justificado', ['just', 'justify'], 'alinhaTudo'],
                      ] as const
                    ).map(([align, nome, x, icone]) => ({
                      nome,
                      icone,
                      certo: (x as readonly (string | null)[]).includes(f().align),
                      faz: () => muda('format.align', { align }),
                    })),
                  ]}
                >
                  <Icone n="lista" t={17} />
                  <Seta />
                </Menu>
              </Show>
              <Show when={e().sel.length && !e().texto}>
                <Menu
                  nome="Alinhar e distribuir"
                  classe="pil"
                  itens={[
                    { nome: e().sel.length > 1 ? 'Alinhar entre si' : 'Alinhar no slide', titulo: true, faz: () => {} },
                    { nome: 'Esquerda', faz: alinha('left') },
                    { nome: 'Centro', faz: alinha('center') },
                    { nome: 'Direita', faz: alinha('right') },
                    { nome: 'Alto', faz: alinha('top') },
                    { nome: 'Meio', faz: alinha('middle') },
                    { nome: 'Base', faz: alinha('bottom') },
                    e().sel.length > 2 && {
                      nome: 'Espaços iguais na horizontal',
                      faz: () => muda('arrange.distribute', { dir: 'horizontal' }),
                    },
                    e().sel.length > 2 && {
                      nome: 'Espaços iguais na vertical',
                      faz: () => muda('arrange.distribute', { dir: 'vertical' }),
                    },
                  ]}
                >
                  <Icone n="centroX" t={17} />
                  <Seta />
                </Menu>
              </Show>
            </Pilula>
            <Show when={!menorQue(860)}>
              <span class="canto num">
                {e().agora + 1} de {e().slides.length}
              </span>
              <Zoom escala={escala()} fixo={zoom()} poe={poeZoom} cheio={4 / 3} caber="Caber na tela" />
            </Show>
          </div>
          <Show when={painel()}>
            <Painel o={o} />
          </Show>
        </div>
        <Show when={mostra() !== null}>
          <Portal>
            <Mostra
              o={o}
              de={mostra()!}
              fecha={(n) => {
                poeMostra(null);
                void o.manda('slide.go', { index: n }).then(volta);
              }}
            />
          </Portal>
        </Show>
      </section>
    </Show>
  );
}
