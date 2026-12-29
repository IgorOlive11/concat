// Os ajustes da camada escolhida. Arrastar um controle mostra na hora e deixa um desfazer so.
import { tinta } from '../midia';
import { createMemo, createResource, createSignal, For, Show } from 'solid-js';
import { Botao, BotaoIcone, Escolha, Interruptor, Menu } from '../../partes';
import type { Oficina, Passo } from '../oficina';
import { Cor, Grupo, Numero } from '../Lateral';
import { Regua } from '../regua';
import { Curva } from './Curva';
import { AJUSTES, EFEITOS, FILTROS, inicio, MESCLA, passo, todas, type Controle, type Efeito, type Estado, type P } from './nomes';

export type Filtrando = { id: string; valores: Record<string, number> } | null;
type O = { o: Oficina<Estado> };
/** Enquanto a mao arrasta e previa; quando para, fica. */
export const aoVivo = (o: Oficina<Estado>) => {
  let t = 0;
  return (...passos: Passo[]) => {
    o.gesto({ g: 'previa', passos });
    clearTimeout(t);
    t = window.setTimeout(() => o.gesto({ g: 'firma' }), 350);
  };
};
function Controles(p: { v: Controle[]; valores: Record<string, unknown>; muda: (k: string, n: number) => void }) {
  return (
    <For each={p.v}>
      {([k, nome, de, ate, padrao, passo]) => (
        <Regua
          nome={nome}
          de={de}
          ate={ate}
          passo={passo ?? 1}
          casas={passo ? 2 : 0}
          padrao={padrao}
          valor={Number(p.valores[k] ?? padrao)}
          muda={(n) => p.muda(k, n)}
        />
      )}
    </For>
  );
}
function Ajuste(p: O & { id: number; kind: string; params: Record<string, unknown> }) {
  const vivo = aoVivo(p.o);
  const a = () => AJUSTES[p.kind];
  const poe = (m: Record<string, unknown>) => vivo(passo('layer.setAdjustment', { layer: p.id, ...p.params, ...m }));
  const degrade = () => (p.params.stops as [number, string][] | undefined) ?? [];
  return (
    <Show when={a()}>
      <Grupo nome={a().nome}>
        <Show when={a().curva}>
          <Curva
            pontos={
              (p.params.points as P[]) ?? [
                [0, 0],
                [255, 255],
              ]
            }
            muda={(points) => poe({ points })}
          />
        </Show>
        <Show when={a().cor}>
          <Cor nome="Cor" valor={String(p.params.color ?? '')} muda={(color) => color && poe({ color })} />
        </Show>
        <Show when={p.kind === 'gradientMap' && degrade().length > 1}>
          <Cor
            nome="Escuro"
            valor={degrade()[0][1]}
            muda={(c) => c && poe({ stops: [[0, c], ...degrade().slice(1)], source: undefined })}
          />
          <Cor
            nome="Claro"
            valor={degrade().at(-1)![1]}
            muda={(c) => c && poe({ stops: [...degrade().slice(0, -1), [1, c]], source: undefined })}
          />
        </Show>
        <Controles v={a().controles} valores={p.params} muda={(k, n) => poe({ [k]: n })} />
        <Show when={p.kind === 'hueSaturation'}>
          <Interruptor ligado={!!p.params.colorize} texto="Colorir" muda={(colorize) => poe({ colorize })} />
        </Show>
        <Show when={a().controles.length}>
          <div class="acoes">
            <Botao compacto onClick={() => void p.o.manda('layer.setAdjustment', { layer: p.id, ...p.params, ...inicio(a().controles) })}>
              Zerar
            </Botao>
          </div>
        </Show>
      </Grupo>
    </Show>
  );
}
function Letra(p: O & { id: number }) {
  const vivo = aoVivo(p.o);
  const [fontes] = createResource(() => p.o.pergunta<string[]>('fontes'));
  const l = () => p.o.e()!.letra!;
  const poe = (m: Record<string, unknown>, arrasta = false) => {
    const e = p.o.e()!.escreve,
      range = e && e.de !== e.ate ? [Math.min(e.de, e.ate), Math.max(e.de, e.ate)] : undefined;
    const q = passo('type.setStyle', { layer: p.id, ...(range ? { range } : {}), ...m });
    if (arrasta) vivo(q);
    else void p.o.passos([q]);
  };
  return (
    <Grupo nome="Texto">
      <input
        class="im-fonte"
        aria-label="Fonte"
        list="im-fontes"
        value={l().fonte}
        onFocus={(ev) => ev.currentTarget.select()}
        onChange={(ev) => {
          const f = fontes()?.find((x) => x.toLowerCase() === ev.currentTarget.value.trim().toLowerCase());
          if (f) poe({ font: f });
          else ev.currentTarget.value = l().fonte;
        }}
      />
      <datalist id="im-fontes">
        <For each={fontes()}>{(f) => <option value={f} />}</For>
      </datalist>
      <div class="im-letra">
        <button
          type="button"
          class="icone-btn sl-n"
          aria-label="Negrito"
          aria-pressed={l().peso >= 600}
          onClick={() => poe({ weight: l().peso >= 600 ? 400 : 700 })}
        >
          N
        </button>
        <button
          type="button"
          class="icone-btn sl-i"
          aria-label="Itálico"
          aria-pressed={l().italico}
          onClick={() => poe({ italic: !l().italico })}
        >
          I
        </button>
        <button
          type="button"
          class="icone-btn sl-s"
          aria-label="Sublinhado"
          aria-pressed={l().sublinhado}
          onClick={() => poe({ underline: !l().sublinhado })}
        >
          S
        </button>
        <button
          type="button"
          class="icone-btn"
          aria-label="Maiúsculas"
          aria-pressed={l().maiusculas}
          onClick={() => poe({ caps: l().maiusculas ? 'normal' : 'all' })}
        >
          AA
        </button>
        <span class="folga" />
        <select aria-label="Peso" value={String(l().peso)} onChange={(ev) => poe({ weight: +ev.currentTarget.value })}>
          <For each={[100, 200, 300, 400, 500, 600, 700, 800, 900]}>{(n) => <option value={n}>{n}</option>}</For>
        </select>
      </div>
      <div class="im-letra">
        <For
          each={
            [
              ['left', 'Alinhar à esquerda', 'alinha'],
              ['center', 'Centralizar', 'alinhaMeio'],
              ['right', 'Alinhar à direita', 'alinhaFim'],
              ['justify', 'Alinhar dos dois lados', 'alinhaTudo'],
            ] as const
          }
        >
          {([align, nome, icone]) => (
            <BotaoIcone n={icone} nome={nome} aria-pressed={l().alinha === align} onClick={() => poe({ align })} />
          )}
        </For>
      </div>
      <Cor nome="Cor" valor={l().cor} muda={(color) => color && poe({ color }, true)} />
      <Regua nome="Tamanho" de={4} ate={400} valor={l().tamanho} casas={0} muda={(size, a) => poe({ size: Math.max(1, size) }, !!a)} />
      <Regua nome="Entre letras" de={-200} ate={800} padrao={0} valor={l().espaco} muda={(tracking, a) => poe({ tracking }, !!a)} />
      <Regua
        nome="Entre linhas"
        de={4}
        ate={500}
        valor={l().entrelinha ?? l().tamanho * 1.2}
        muda={(leading, a) => poe({ leading }, !!a)}
      />
    </Grupo>
  );
}
function Forma(p: O & { id: number }) {
  const vivo = aoVivo(p.o);
  const f = () => p.o.e()!.forma!;
  const poe = (m: Record<string, unknown>) => vivo(passo('shape.edit', { layer: p.id, ...m }));
  return (
    <Show
      when={f().tipo !== 'preenche'}
      fallback={
        <Show when={f().cor}>
          <Grupo nome="Cor">
            <Cor nome="Cor" valor={f().cor!} muda={(color) => color && vivo(passo('layer.fill.solidColor.set', { layer: p.id, color }))} />
          </Grupo>
        </Show>
      }
    >
      <Grupo nome="Forma">
        <Cor nome="Cor" valor={f().cor ?? undefined} vazia muda={(c) => poe({ fill: c ?? null })} />
        <Cor
          nome="Borda"
          valor={f().borda?.color}
          vazia
          muda={(color) => poe({ stroke: color ? { width: f().borda?.width || 4, color } : null })}
        />
        <Show when={f().borda}>
          {(b) => <Regua nome="Largura da borda" de={1} ate={100} valor={b().width} muda={(width) => poe({ stroke: { width } })} />}
        </Show>
        <Show when={f().raio !== null}>
          <Regua
            nome="Cantos"
            de={0}
            ate={300}
            padrao={0}
            valor={f().raio!}
            muda={(r) => poe(f().tipo === 'rect' ? { kind: 'roundedRect', radii: r } : { cornerRadius: r })}
          />
        </Show>
      </Grupo>
    </Show>
  );
}
function Efeitos(p: O & { id: number }) {
  const vivo = aoVivo(p.o);
  const v = () => p.o.e()!.efeitos;
  const tem = (t: string) => v().some((x) => x.tipo === t);
  /** A lista inteira de novo: assim um efeito nunca apaga o vizinho. */
  const poe = (n: Efeito[], arrasta = false) => {
    const q = passo('layer.layerStyle.replace', { layer: p.id, effects: n.map((x) => ({ kind: x.tipo, params: limpa(x.valores) })) });
    if (arrasta) vivo(q);
    else void p.o.passos([q]);
  };
  const limpa = (x: Efeito['valores']) => Object.fromEntries(Object.entries(x).filter(([, n]) => n !== null && n !== undefined));
  return (
    <Grupo nome="Efeitos">
      <For each={v().map((_, i) => i)}>
        {(i) => {
          const x = () => v()[i],
            m = () => EFEITOS[x()?.tipo];
          const muda = (k: string, n: unknown, arrasta = true) =>
            poe(
              v().map((y, j) => (j === i ? { ...y, valores: { ...y.valores, [k]: n as number } } : y)),
              arrasta,
            );
          return (
            <Show when={x() && m()}>
              <details class="im-efeito" open>
                <summary>
                  <span>{m().nome}</span>
                  <BotaoIcone
                    n={x().valores.enabled ? 'olho' : 'olhoFechado'}
                    nome={x().valores.enabled ? 'Desligar' : 'Ligar'}
                    onClick={(ev) => (ev.preventDefault(), muda('enabled', !x().valores.enabled, false))}
                  />
                  <BotaoIcone n="lixo" nome="Tirar" onClick={(ev) => (ev.preventDefault(), poe(v().filter((_, j) => j !== i)))} />
                </summary>
                <For each={m().cores}>
                  {([k, nome]) => <Cor nome={nome} valor={String(x()?.valores[k] ?? '')} muda={(c) => c && muda(k, c)} />}
                </For>
                <Controles v={m().controles} valores={x().valores} muda={muda} />
              </details>
            </Show>
          );
        }}
      </For>
      <Menu
        nome="Pôr efeito"
        classe="comum compacto"
        itens={Object.entries(EFEITOS)
          .filter(([k]) => !tem(k))
          .map(([k, x]) => ({
            nome: x.nome,
            faz: () =>
              poe([
                ...v(),
                {
                  tipo: k,
                  valores: {
                    enabled: true,
                    ...inicio(x.controles),
                    ...(k === 'gradientOverlay'
                      ? { from: p.o.e()!.cores.frente, to: p.o.e()!.cores.fundo }
                      : k.includes('hadow')
                        ? { color: tinta('black') }
                        : k === 'bevelEmboss'
                          ? {}
                          : { color: p.o.e()!.cores.frente }),
                  },
                },
              ]),
          }))}
      >
        Pôr efeito
      </Menu>
    </Grupo>
  );
}
export function Filtro(p: O & { f: Exclude<Filtrando, null>; fim: () => void }) {
  const m = () => FILTROS[p.f.id];
  const [valores, poe] = createSignal(p.f.valores);
  const mostra = () => p.o.gesto({ g: 'previa', passos: [passo(p.f.id, { ...m().mais, ...valores() })] });
  mostra();
  return (
    <Grupo nome={m().nome}>
      <Controles v={m().controles} valores={valores()} muda={(k, n) => (poe((x) => ({ ...x, [k]: n })), mostra())} />
      <div class="acoes">
        <Botao compacto principal onClick={() => (p.o.gesto({ g: 'firma' }), p.fim())}>
          Aplicar
        </Botao>
        <Botao compacto onClick={() => (p.o.gesto({ g: 'larga' }), p.fim())}>
          Cancelar
        </Botao>
      </div>
    </Grupo>
  );
}
export function Painel(p: O & { filtrando: Filtrando; poeFiltro: (f: Filtrando) => void; tamanho: () => void }) {
  const e = () => p.o.e()!;
  const c = createMemo(() => todas(e().camadas).find((x) => x.id === e().ativa));
  const vivo = aoVivo(p.o);
  const foto = () => ['Pixel', 'Smart Object'].includes(c()?.kind ?? '');
  const leva = (m: Partial<Record<'x' | 'y' | 'w' | 'h', number>>) => {
    const b = c()!.bounds!,
      [x, y, w, h] = b,
      nw = m.w ?? (m.h ? (w * m.h) / h : w),
      nh = m.h ?? (m.w ? (h * m.w) / w : h),
      nx = m.x ?? x,
      ny = m.y ?? y;
    void p.o.manda('edit.transform', {
      rect: [x, y, x + w, y + h],
      quad: [
        [nx, ny],
        [nx + nw, ny],
        [nx + nw, ny + nh],
        [nx, ny + nh],
      ],
    });
  };
  const alinha = (qual: string) => void p.o.passos([passo('select.all'), passo(`layer.align.${qual}`), passo('select.deselect')]);
  return (
    <div class="sl-corpo im-painel">
      <Show
        when={!p.filtrando && c()}
        keyed={false}
        fallback={
          <Show
            when={p.filtrando}
            keyed
            fallback={
              <Grupo nome="Imagem">
                <span class="fraco num">
                  {e().w} x {e().h}
                </span>
                <Botao compacto onClick={p.tamanho}>
                  Mudar o tamanho
                </Botao>
              </Grupo>
            }
          >
            {(f) => <Filtro o={p.o} f={f} fim={() => p.poeFiltro(null)} />}
          </Show>
        }
      >
        <Show when={c()!.adjustment}>{(a) => <Ajuste o={p.o} id={c()!.id} kind={a().kind} params={a().params} />}</Show>
        <Show when={e().letra}>
          <Letra o={p.o} id={c()!.id} />
        </Show>
        <Show when={e().forma}>
          <Forma o={p.o} id={c()!.id} />
        </Show>
        <Show when={foto()}>
          <Grupo nome="Foto">
            <div class="im-acoes">
              <Botao compacto onClick={() => void p.o.manda('layer.removeBackground')}>
                Tirar o fundo
              </Botao>
              <Botao compacto onClick={() => void p.o.manda('select.subject')}>
                Escolher o assunto
              </Botao>
              <Menu
                nome="Filtro"
                classe="comum compacto"
                itens={Object.entries(FILTROS).map(([id, f]) => ({
                  nome: f.nome,
                  faz: () => p.poeFiltro({ id, valores: inicio(f.controles) }),
                }))}
              >
                Filtro
              </Menu>
            </div>
            <For each={c()!.smartFilters}>
              {(f, i) => (
                <div class="im-filtro">
                  <span>{FILTROS[f.command]?.nome ?? f.command.split('.').at(-1)}</span>
                  <BotaoIcone
                    n={f.visible ? 'olho' : 'olhoFechado'}
                    nome={f.visible ? 'Desligar' : 'Ligar'}
                    onClick={() => void p.o.manda('layer.smartFilter.setVisible', { layer: c()!.id, index: i(), visible: !f.visible })}
                  />
                  <BotaoIcone
                    n="lixo"
                    nome="Tirar"
                    onClick={() => void p.o.manda('layer.smartFilter.delete', { layer: c()!.id, index: i() })}
                  />
                </div>
              )}
            </For>
          </Grupo>
        </Show>
        <Grupo nome="Camada">
          <Show when={c()!.name !== 'Background'}>
            <Escolha
              nome="Mesclagem"
              valor={c()!.blend}
              opcoes={[...(c()!.kind === 'Group' ? ([['Pass Through', 'Passar direto']] as [string, string][]) : []), ...MESCLA]}
              muda={(blend) => void p.o.manda('layer.setProps', { layer: c()!.id, blend })}
            />
            <Regua
              nome="Opacidade"
              un="%"
              de={0}
              ate={100}
              padrao={100}
              valor={Math.round(c()!.opacity * 100)}
              muda={(n) => vivo(passo('layer.setProps', { layer: c()!.id, opacity: n / 100 }))}
            />
          </Show>
          <Show when={c()!.name !== 'Background' && !c()!.adjustment && c()!.kind !== 'Fill' && c()!.bounds}>
            {(b) => (
              <>
                <div class="par">
                  <Numero nome="X" valor={b()[0]} muda={(x) => leva({ x })} />
                  <Numero nome="Y" valor={b()[1]} muda={(y) => leva({ y })} />
                </div>
                <div class="par">
                  <Numero nome="Largura" valor={b()[2]} min={1} muda={(w) => leva({ w })} />
                  <Numero nome="Altura" valor={b()[3]} min={1} muda={(h) => leva({ h })} />
                </div>
                <div class="im-alinha">
                  <BotaoIcone n="centroX" nome="Centralizar na largura" onClick={() => alinha('horizontalCenters')} />
                  <BotaoIcone n="centroY" nome="Centralizar na altura" onClick={() => alinha('verticalCenters')} />
                  <BotaoIcone n="gira" nome="Girar 90 graus" onClick={() => void p.o.manda('edit.transform', { rotate: 90 })} />
                  <BotaoIcone n="troca" nome="Espelhar" onClick={() => void p.o.manda('edit.transform', { scaleX: -100, scaleY: 100 })} />
                </div>
              </>
            )}
          </Show>
        </Grupo>
        <Show when={!c()!.adjustment && c()!.name !== 'Background'}>
          <Efeitos o={p.o} id={c()!.id} />
        </Show>
      </Show>
    </div>
  );
}
