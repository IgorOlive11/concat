// O que da para mudar no que esta escolhido. Sem nada escolhido, mostra o slide; com um objeto, o objeto.
import { createEffect, createMemo, createResource, createSignal, For, on, Show, type JSX } from 'solid-js';
import { Botao, BotaoIcone, Escolha, Interruptor, Menu } from '../../partes';
import { Cor, Grupo, Numero } from '../Lateral';
import { Regua } from '../regua';
import type { Oficina } from '../oficina';
import {
  ANIMAS,
  JEITO_ANIMA,
  JEITOS,
  LAYOUT,
  nomeAnima,
  nomeObjeto,
  TEMA,
  TIPO,
  TROCAS,
  type Anima,
  type Estado,
  type Pinta,
} from './nomes';

const CM = 28.3465;
type Tema = { name: string; major: string; minor: string; colors: string[] };
type O = { o: Oficina<Estado> };

/** Cor com as do tema a um clique. Escolher uma do tema guarda o nome dela: trocar o tema troca a cor. */
export function CorDoTema(p: O & { nome: string; valor?: string; vazia?: boolean; muda: (c: string | null) => void }) {
  const tema = () => p.o.e()!.tema;
  return (
    <Cor
      nome={p.nome}
      valor={p.valor}
      vazia={p.vazia}
      prontas={tema().map((t) => t.cor)}
      muda={(c) => p.muda(c === undefined ? null : (tema().find((t) => t.cor.toLowerCase() === c.toLowerCase())?.nome ?? c))}
    />
  );
}
const corDe = (x?: Pinta | null) => (x?.t === 'cor' ? x.cor : undefined);

function Troca(p: O) {
  const s = () => p.o.e()!.slides[p.o.e()!.agora];
  const [jeitos] = createResource(() =>
    p.o.pergunta<{ id: string; options: string[] }[]>('transition.list').then((v) => Object.fromEntries(v.map((x) => [x.id, x.options]))),
  );
  const opcoes = () => (jeitos()?.[s()?.troca?.tipo ?? ''] ?? []).filter((x) => JEITOS[x]);
  return (
    <Grupo nome="Entrada do slide">
      <Escolha
        nome="Transição"
        valor={s()?.troca?.tipo ?? 'none'}
        opcoes={TROCAS}
        muda={(kind) => void p.o.manda('transition.set', { kind })}
      />
      <Show when={s()?.troca} keyed>
        {(t) => (
          <>
            <Show when={opcoes().length > 1}>
              <Escolha
                nome="Direção"
                valor={t.jeito}
                opcoes={opcoes().map((x) => [x, JEITOS[x]] as const)}
                muda={(option) => void p.o.manda('transition.set', { kind: t.tipo, option })}
              />
            </Show>
            <Regua
              nome="Duração"
              un="s"
              casas={1}
              de={0.1}
              ate={5}
              passo={0.1}
              valor={t.dura / 1000}
              solta
              muda={(v) => void p.o.manda('transition.timing', { duration: Math.round(v * 1000) })}
            />
            <Botao compacto onClick={() => void p.o.manda('transition.applyAll')}>
              Usar em todos
            </Botao>
          </>
        )}
      </Show>
      <Interruptor
        ligado={s()?.troca?.depois !== null && s()?.troca?.depois !== undefined}
        texto="Passar sozinho"
        muda={(v) => void p.o.manda('transition.timing', { after: v ? 5000 : null })}
      />
      <Show when={s()?.troca?.depois}>
        {(d) => (
          <Regua
            nome="Depois de"
            un="s"
            de={1}
            ate={60}
            valor={d() / 1000}
            solta
            muda={(v) => void p.o.manda('transition.timing', { after: v * 1000 })}
          />
        )}
      </Show>
    </Grupo>
  );
}
function PainelSlide(p: O) {
  const e = () => p.o.e()!;
  const [temas] = createResource(() => p.o.pergunta<{ themes: Tema[] }>('design.themes').then((x) => x.themes));
  return (
    <>
      <Grupo nome="Slide">
        <Escolha
          nome="Layout"
          valor={e().layout ?? ''}
          opcoes={[...new Set(e().layouts)].map((l) => [l, LAYOUT[l] ?? l] as const)}
          muda={(layout) => void p.o.manda('slide.layout', { layout })}
        />
        <CorDoTema
          o={p.o}
          nome="Fundo"
          valor={corDe(e().fundo)}
          muda={(color) => color && p.o.desliza('fundo', [{ comando: 'design.background', params: { color } }])}
        />
        <div class="acoes">
          <Botao
            compacto
            onClick={async () => {
              const [f] = await p.o.escolheArquivos([{ nome: 'Imagem', fins: ['png', 'jpg', 'jpeg', 'webp'] }], false);
              if (f) await p.o.manda('design.background', { path: f });
            }}
          >
            Imagem no fundo
          </Botao>
          <Botao compacto onClick={() => void p.o.manda('design.background', { reset: true })}>
            Fundo do tema
          </Botao>
        </div>
      </Grupo>
      <Grupo nome="Tema">
        <div class="sl-temas">
          <For each={temas()}>
            {(t) => (
              <button type="button" onClick={() => void p.o.manda('design.theme', { name: t.name })} title={TEMA[t.name] ?? t.name}>
                <span style={{ background: t.colors[1], color: t.colors[0], 'font-family': `'${t.major}', sans-serif` }}>
                  Aa
                  <i>
                    <For each={t.colors.slice(4, 10)}>{(c) => <b style={{ background: c }} />}</For>
                  </i>
                </span>
                <small>{TEMA[t.name] ?? t.name}</small>
              </button>
            )}
          </For>
        </div>
        <Escolha
          nome="Tamanho"
          valor={
            Math.abs(e().w / e().h - 16 / 9) < 0.02
              ? 'widescreen'
              : Math.abs(e().w / e().h - 4 / 3) < 0.02
                ? 'standard'
                : e().w < e().h
                  ? 'pe'
                  : 'outro'
          }
          opcoes={[
            ['widescreen', '16:9'],
            ['standard', '4:3'],
            ['pe', '9:16'],
            ['quadrado', '1:1'],
            ...(Math.abs(e().w / e().h - 16 / 9) >= 0.02 && Math.abs(e().w / e().h - 4 / 3) >= 0.02 && e().w >= e().h
              ? [['outro', 'Do arquivo'] as const]
              : []),
          ]}
          muda={(v) =>
            v !== 'outro' &&
            void p.o.manda(
              'design.slideSize',
              v === 'pe'
                ? { w: 540, h: 960, scale: 'ensureFit' }
                : v === 'quadrado'
                  ? { w: 720, h: 720, scale: 'ensureFit' }
                  : { preset: v, scale: 'ensureFit' },
            )
          }
        />
      </Grupo>
      <Troca o={p.o} />
    </>
  );
}
function Movimento(p: O) {
  const e = () => p.o.e()!;
  const [lista, { refetch }] = createResource(() => p.o.pergunta<Anima[]>('animation.get'));
  createEffect(on([() => e().versao, () => e().agora], () => void refetch(), { defer: true }));
  const nome = (id: number) => nomeObjeto(e().formas.find((f) => f.id === id)) || 'Objeto';
  const COMECO = { onClick: 'No clique', withPrevious: 'Junto', afterPrevious: 'Em seguida' } as const;
  return (
    <>
      <Show when={e().sel.length} fallback={<p class="fraco sl-dica">Escolha um objeto para animar</p>}>
        <For each={ANIMAS}>
          {([grupo, v]) => (
            <Grupo nome={grupo}>
              <div class="sl-opcoes">
                <For each={v}>
                  {([id, n, jeitos]) => (
                    <button
                      type="button"
                      onClick={() => void p.o.manda('animation.add', { effect: id, ...(jeitos ? { option: jeitos[0] } : {}) })}
                    >
                      {n}
                    </button>
                  )}
                </For>
              </div>
            </Grupo>
          )}
        </For>
      </Show>
      <Show when={lista()?.length}>
        <Grupo nome="Ordem neste slide">
          <ol class="sl-animas">
            <For each={lista()}>
              {(a, i) => {
                const jeitos = () => ANIMAS.flatMap((g) => g[1]).find((x) => x[0] === a.effect)?.[2] ?? [];
                return (
                  <li classList={{ sel: e().sel.includes(a.shape) }}>
                    <button type="button" class="cheio" onClick={() => void p.o.manda('edit.select', { ids: [a.shape] })}>
                      <strong>{nomeAnima(a.effect)}</strong> <span class="fraco">{nome(a.shape)}</span>
                    </button>
                    <Menu
                      nome={`Ajustar ${nomeAnima(a.effect)}`}
                      itens={[
                        { nome: 'Começa', titulo: true, faz: () => {} },
                        ...Object.entries(COMECO).map(([k, n]) => ({
                          nome: n,
                          certo: a.start === k,
                          faz: () => void p.o.manda('animation.timing', { index: i(), start: k }),
                        })),
                        ...(jeitos().length ? [{ nome: 'Direção', titulo: true, faz: () => {} }] : []),
                        ...jeitos().map((j) => ({
                          nome: JEITO_ANIMA[j] ?? j,
                          certo: a.option === j,
                          faz: () => void p.o.manda('animation.options', { index: i(), option: j }),
                        })),
                        { nome: 'Dura', titulo: true, faz: () => {} },
                        ...[250, 500, 1000, 2000, 4000].map((d) => ({
                          nome: `${(d / 1000).toLocaleString('pt-BR')} s`,
                          certo: a.durationMs === d,
                          faz: () => void p.o.manda('animation.timing', { index: i(), duration: d }),
                        })),
                      ]}
                    />
                    <BotaoIcone
                      n="desce"
                      nome="Depois"
                      disabled={i() === lista()!.length - 1}
                      onClick={() => void p.o.manda('animation.move', { index: i(), to: i() + 1 })}
                    />
                    <BotaoIcone n="fecha" nome="Tirar" onClick={() => void p.o.manda('animation.remove', { index: i() })} />
                  </li>
                );
              }}
            </For>
          </ol>
        </Grupo>
      </Show>
    </>
  );
}
type Serie = { name: string; values: number[] };
/** Os numeros do grafico, numa tabela que cresce ao escrever na ultima linha ou coluna. */
function DadosDoGrafico(p: O) {
  const g = () => p.o.e()!.cara!.dono as unknown as { categories: string[]; series: Serie[] };
  const manda = (categories: string[], series: Serie[]) => void p.o.manda('chart.data', { categories, series });
  const num = (t: string) => +t.trim().replaceAll('.', '').replace(',', '.') || 0;
  const cats = () => (g().categories ?? []).map((c) => (typeof c === 'string' ? c : String((c as { text?: string })?.text ?? '')));
  const series = () => (g().series ?? []).map((s) => ({ name: s.name ?? '', values: s.values ?? [] }));
  const campo = (nome: string, valor: string, muda: (v: string) => void, x: JSX.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <td>
      <input aria-label={nome} value={valor} onChange={(ev) => muda(ev.currentTarget.value)} {...x} />
    </td>
  );
  return (
    <div class="sl-dados">
      <table>
        <tbody>
          <tr>
            <td />
            <For each={series()}>
              {(s, j) =>
                campo(`Série ${j() + 1}`, s.name, (v) =>
                  manda(
                    cats(),
                    v.trim() ? series().map((x, k) => (k === j() ? { ...x, name: v } : x)) : series().filter((_, k) => k !== j()),
                  ),
                )
              }
            </For>
            {campo('Nova série', '', (v) => v && manda(cats(), [...series(), { name: v, values: cats().map(() => 0) }]), {
              placeholder: 'Série',
            })}
          </tr>
          <For each={cats()}>
            {(c, i) => (
              <tr>
                {campo(`Categoria ${i() + 1}`, c, (v) =>
                  v.trim()
                    ? manda(
                        cats().map((x, k) => (k === i() ? v : x)),
                        series(),
                      )
                    : manda(
                        cats().filter((_, k) => k !== i()),
                        series().map((s) => ({ ...s, values: s.values.filter((_, k) => k !== i()) })),
                      ),
                )}
                <For each={series()}>
                  {(s, j) =>
                    campo(
                      `${s.name}, ${c}`,
                      (s.values[i()] ?? 0).toLocaleString('pt-BR'),
                      (v) =>
                        manda(
                          cats(),
                          series().map((x, k) =>
                            k === j() ? { ...x, values: cats().map((_, q) => (q === i() ? num(v) : (x.values[q] ?? 0))) } : x,
                          ),
                        ),
                      { class: 'num' },
                    )
                  }
                </For>
              </tr>
            )}
          </For>
          <tr>
            {campo(
              'Nova categoria',
              '',
              (v) =>
                v &&
                manda(
                  [...cats(), v],
                  series().map((s) => ({ ...s, values: [...s.values, 0] })),
                ),
              { placeholder: 'Linha' },
            )}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
function PainelObjeto(p: O) {
  const e = () => p.o.e()!;
  const x = createMemo(() => e().formas.find((f) => f.id === e().sel[0]));
  const c = () => e().cara;
  const um = () => e().sel.length === 1;
  const poe = (comando: string, params: Record<string, unknown>, k = comando) => p.o.desliza(k, [{ comando, params }]);
  const tipo = () => x()?.tipo ?? 'outro';
  const temTexto = () => ['texto', 'espaco', 'forma'].includes(tipo());
  const caixa = () => x()!.caixa;
  return (
    <Show when={x()}>
      <Show when={tipo() === 'grafico' && c()?.dono}>
        <Grupo nome="Dados">
          <DadosDoGrafico o={p.o} />
        </Grupo>
      </Show>
      <Show when={tipo() === 'tabela'}>
        <Grupo nome="Tabela">
          <div class="sl-opcoes">
            <button type="button" onClick={() => void p.o.manda('table.insertRowBelow')}>
              Mais uma linha
            </button>
            <button type="button" onClick={() => void p.o.manda('table.insertColumnRight')}>
              Mais uma coluna
            </button>
            <button type="button" onClick={() => void p.o.manda('table.deleteRow')}>
              Apagar linha
            </button>
            <button type="button" onClick={() => void p.o.manda('table.deleteColumn')}>
              Apagar coluna
            </button>
            <button type="button" onClick={() => void p.o.manda('table.distributeRows')}>
              Igualar linhas
            </button>
            <button type="button" onClick={() => void p.o.manda('table.distributeColumns')}>
              Igualar colunas
            </button>
          </div>
          <CorDoTema o={p.o} nome="Fundo da célula" vazia muda={(color) => poe('table.cellFill', color ? { color } : { none: true })} />
          <Menu
            nome="Estilo da tabela"
            classe="comum compacto"
            itens={(
              [
                ['medium2-accent1', 'Destaque 1'],
                ['medium2-accent2', 'Destaque 2'],
                ['light1-accent1', 'Leve'],
                ['dark1-tx1', 'Escuro'],
                ['grid', 'Só linhas'],
                ['none', 'Sem estilo'],
              ] as const
            ).map(([style, nome]) => ({ nome, faz: () => void p.o.manda('table.style', { style }) }))}
          >
            Estilo
          </Menu>
        </Grupo>
      </Show>
      <Show when={c() && !['imagem', 'tabela', 'grafico', 'midia', 'grupo'].includes(tipo())}>
        <Grupo nome="Aparência">
          <Show when={tipo() !== 'linha'}>
            <CorDoTema
              o={p.o}
              nome="Preenchimento"
              vazia
              valor={corDe(c()!.fundo)}
              muda={(color) => poe('shape.fill', color ? { color } : { none: true })}
            />
            <Show when={corDe(c()!.fundo)}>
              <Regua
                nome="Opacidade"
                un="%"
                de={0}
                ate={100}
                valor={Math.round((c()!.fundo.alfa ?? 1) * 100)}
                muda={(v) => poe('shape.fill', { color: corDe(c()!.fundo), transparency: 1 - v / 100 })}
              />
            </Show>
          </Show>
          <CorDoTema
            o={p.o}
            nome={tipo() === 'linha' ? 'Cor' : 'Contorno'}
            vazia={tipo() !== 'linha'}
            valor={corDe(c()!.linha.pinta)}
            muda={(color) => poe('shape.line', color ? { color } : { none: true })}
          />
          <Show when={c()!.linha.pinta.t !== 'nada'}>
            <Regua
              nome="Espessura"
              un="pt"
              de={0.25}
              ate={24}
              passo={0.25}
              casas={2}
              valor={c()!.linha.largura ?? 1}
              muda={(width) => poe('shape.line', { width })}
            />
            <Escolha
              nome="Traço"
              lista
              valor={c()!.linha.traco?.name ?? 'solid'}
              opcoes={[
                ['solid', 'Contínuo'],
                ['dash', 'Tracejado'],
                ['dot', 'Pontilhado'],
                ['dashDot', 'Traço e ponto'],
              ]}
              muda={(dash) => void p.o.manda('shape.line', { dash })}
            />
          </Show>
          <Show when={tipo() === 'linha'}>
            <div class="acoes">
              <Botao compacto onClick={() => void p.o.manda('shape.line', { head: 'triangle' })}>
                Ponta no começo
              </Botao>
              <Botao compacto onClick={() => void p.o.manda('shape.line', { tail: 'triangle' })}>
                Ponta no fim
              </Botao>
              <Botao compacto onClick={() => void p.o.manda('shape.line', { head: 'none', tail: 'none' })}>
                Sem ponta
              </Botao>
            </div>
          </Show>
        </Grupo>
      </Show>
      <Show when={tipo() === 'imagem'}>
        <Grupo nome="Imagem">
          <Regua
            nome="Brilho"
            de={-100}
            ate={100}
            padrao={0}
            valor={ajusteDe(c()?.dono, 'brightness') * 100}
            muda={(v) => poe('picture.adjust', { brightness: v / 100 }, 'brilho')}
          />
          <Regua
            nome="Contraste"
            de={-100}
            ate={100}
            padrao={0}
            valor={ajusteDe(c()?.dono, 'contrast') * 100}
            muda={(v) => poe('picture.adjust', { contrast: v / 100 }, 'contraste')}
          />
          <Regua
            nome="Transparência"
            un="%"
            de={0}
            ate={100}
            padrao={0}
            valor={ajusteDe(c()?.dono, 'transparency') * 100}
            muda={(v) => poe('picture.adjust', { transparency: v / 100 }, 'alfa')}
          />
          <div class="acoes">
            <Botao compacto onClick={() => void p.o.manda('picture.removeBackground')}>
              Tirar o fundo
            </Botao>
            <Botao
              compacto
              onClick={async () => {
                const [path] = await p.o.escolheArquivos([{ nome: 'Imagem', fins: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }], false);
                if (path) await p.o.manda('picture.change', { path });
              }}
            >
              Trocar imagem
            </Botao>
            <Botao compacto onClick={() => void p.o.manda('picture.reset')}>
              Voltar ao original
            </Botao>
          </div>
          <Escolha
            nome="Moldura"
            valor=""
            opcoes={[
              ['', 'Escolher'],
              ['none', 'Sem moldura'],
              ['simpleFrameWhite', 'Branca'],
              ['dropShadowRectangle', 'Sombra'],
              ['softEdgeOval', 'Oval suave'],
              ['roundedDiagonalCornerWhite', 'Cantos cortados'],
            ]}
            muda={(style) => style && void p.o.manda('picture.style', { style })}
          />
        </Grupo>
      </Show>
      <Show when={temTexto() && c()}>
        <Grupo nome="Texto na caixa">
          <Escolha
            nome="Na vertical"
            valor={ANCORA[String(c()!.corpo.anchor ?? '').toLowerCase()] ?? 'top'}
            opcoes={[
              ['top', 'No alto'],
              ['middle', 'No meio'],
              ['bottom', 'Embaixo'],
            ]}
            muda={(anchor) => void p.o.manda('format.anchor', { anchor })}
          />
          <Escolha
            nome="Se não couber"
            valor={
              /shrink|norm/i.test(JSON.stringify(c()!.corpo.autofit ?? ''))
                ? 'shrink'
                : /shape|resize|sp/i.test(JSON.stringify(c()!.corpo.autofit ?? ''))
                  ? 'resize'
                  : 'none'
            }
            opcoes={[
              ['none', 'Deixa passar'],
              ['shrink', 'Diminui a letra'],
              ['resize', 'Cresce a caixa'],
            ]}
            lista
            muda={(mode) => void p.o.manda('format.autofit', { mode })}
          />
        </Grupo>
      </Show>
      <Show when={c()}>
        <Grupo nome="Efeitos">
          <Interruptor
            ligado={c()!.sombra}
            texto="Sombra"
            muda={(v) => void p.o.manda('shape.effects', { shadow: v ? 'outer' : 'none' })}
          />
          <Interruptor
            ligado={c()!.brilho}
            texto="Brilho em volta"
            muda={(v) => void p.o.manda('shape.effects', { glow: v ? { color: 'accent1', radius: 12 } : 'none' })}
          />
          <Interruptor
            ligado={c()!.reflexo}
            texto="Reflexo"
            muda={(v) => void p.o.manda('shape.effects', { reflection: v ? 'half' : 'none' })}
          />
        </Grupo>
      </Show>
      <Show when={um()}>
        <Grupo nome="Posição">
          <div class="par">
            <Numero nome="X" passo={0.1} valor={caixa().x / CM} muda={(v) => void p.o.manda('shape.sizePosition', { x: v * CM })} />
            <Numero nome="Y" passo={0.1} valor={caixa().y / CM} muda={(v) => void p.o.manda('shape.sizePosition', { y: v * CM })} />
            <Numero
              nome="Largura"
              passo={0.1}
              min={0.1}
              valor={caixa().w / CM}
              muda={(v) => void p.o.manda('shape.sizePosition', { w: v * CM })}
            />
            <Numero
              nome="Altura"
              passo={0.1}
              min={0.1}
              valor={caixa().h / CM}
              muda={(v) => void p.o.manda('shape.sizePosition', { h: v * CM })}
            />
            <Numero nome="Giro" valor={caixa().giro} muda={(rot) => void p.o.manda('shape.sizePosition', { rot })} />
          </div>
        </Grupo>
        <Grupo nome="Para quem não vê">
          <input
            class="campo"
            aria-label="Descrição"
            placeholder="Descrição"
            value={c()?.descreve ?? ''}
            onChange={(ev) => void p.o.manda('shape.altText', { text: ev.currentTarget.value })}
          />
        </Grupo>
      </Show>
    </Show>
  );
}
const ANCORA: Record<string, 'top' | 'middle' | 'bottom'> = {
  t: 'top',
  top: 'top',
  ctr: 'middle',
  middle: 'middle',
  center: 'middle',
  b: 'bottom',
  bottom: 'bottom',
};
const ajusteDe = (d: Record<string, unknown> | null | undefined, k: string): number => {
  if (k === 'transparency') return 1 - (typeof d?.alpha === 'number' ? d.alpha : 1);
  const a = (d?.adjust ?? d) as Record<string, number> | null | undefined;
  return typeof a?.[k] === 'number' ? a[k] : 0;
};
type Aba = 'ajuste' | 'movimento' | 'camadas';
export function Painel(p: O) {
  const e = () => p.o.e()!;
  const [aba, poeAba] = createSignal<Aba>('ajuste');
  const titulo = () => {
    if (!e().sel.length) return 'Slide';
    return e().sel.length > 1 ? `${e().sel.length} objetos` : TIPO[e().formas.find((f) => f.id === e().sel[0])?.tipo ?? 'outro'];
  };
  return (
    <aside class="sl-painel" aria-label="Ajustes">
      <div class="sl-abas" role="tablist">
        <For
          each={
            [
              ['ajuste', titulo()],
              ['movimento', 'Animação'],
              ['camadas', 'Objetos'],
            ] as [Aba, string][]
          }
        >
          {([id, nome]) => (
            <button type="button" role="tab" aria-selected={aba() === id} onClick={() => poeAba(id)}>
              {nome}
            </button>
          )}
        </For>
      </div>
      <div class="sl-corpo">
        <Show when={aba() === 'ajuste'}>
          <Show when={e().sel.length} fallback={<PainelSlide o={p.o} />}>
            <PainelObjeto o={p.o} />
          </Show>
        </Show>
        <Show when={aba() === 'movimento'}>
          <Movimento o={p.o} />
        </Show>
        <Show when={aba() === 'camadas'}>
          <ol class="sl-animas">
            <For each={[...e().formas].reverse()}>
              {(f) => (
                <li classList={{ sel: e().sel.includes(f.id) }}>
                  <button type="button" class="cheio" onClick={(ev) => void p.o.manda('edit.select', { ids: [f.id], toggle: ev.ctrlKey })}>
                    {nomeObjeto(f)} <span class="fraco">{f.texto ? TIPO[f.tipo] : ''}</span>
                  </button>
                  <BotaoIcone
                    n={f.preso ? 'cadeado' : 'cadeadoAberto'}
                    nome={f.preso ? 'Soltar' : 'Prender'}
                    onClick={() => void p.o.manda('shape.lock', { ids: [f.id] })}
                  />
                  <BotaoIcone
                    n={f.some ? 'olhoFechado' : 'olho'}
                    nome={f.some ? 'Mostrar' : 'Esconder'}
                    onClick={() => void p.o.manda('shape.visible', { ids: [f.id], visible: f.some })}
                  />
                </li>
              )}
            </For>
          </ol>
          <Show when={!e().formas.length}>
            <p class="fraco sl-dica">Este slide está vazio</p>
          </Show>
        </Show>
      </div>
    </aside>
  );
}
