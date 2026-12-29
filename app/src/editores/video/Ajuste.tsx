// O painel de quem esta escolhido: posicao, cor, movimento, efeitos, som. So aparece o que serve para ele.
import { createEffect, createMemo, createResource, createSignal, For, on, Show, type JSX } from 'solid-js';
import { Botao, BotaoIcone, Escolha, Icone, Menu } from '../../partes';
import { Cor, Grupo } from '../Lateral';
import { param, type Efeito, type Param, type Passo, type Valor } from './filme';
import { ICONE } from './Linha';
import type { Mesa } from './mesa';
import { EFEITOS, EFEITOS_SOM, MISTURAS, nomeAjuste, nomeEfeito, TROCAS } from './nomes';
import { lugarDe } from './Visor';

const br = (n: number, casas = 1) => (+n.toFixed(casas)).toLocaleString('pt-BR');
const doBr = (t: string) => {
  const n = +t
    .trim()
    .replace(/\s|%|°/g, '')
    .replace(',', '.');
  return t.trim() && Number.isFinite(n) ? n : null;
};
/** Um ajuste com regua, numero e, quando da para animar, o losango das chaves. */
function Regua(p: {
  nome: string;
  valor: number;
  de: number;
  ate: number;
  passo?: number;
  un?: string;
  casas?: number;
  padrao?: number;
  muda: (n: number, arrasto?: string) => void;
  chave?: JSX.Element;
  /** So vale quando a pessoa solta: para o que demora ou refaz a linha do tempo. */
  solta?: boolean;
}) {
  let k = 0,
    pega = false;
  const [indo, poeIndo] = createSignal<number | null>(null);
  // Enquanto a pessoa arrasta, a regua segue a mao, e nao a resposta do motor, que chega um pouco depois.
  createEffect(
    on(
      () => p.valor,
      () => !pega && poeIndo(null),
      { defer: true },
    ),
  );
  const agora = () => indo() ?? p.valor;
  const pct = () => `${Math.max(0, Math.min(100, ((agora() - p.de) / (p.ate - p.de)) * 100))}%`;
  return (
    <div class="vd-regua-a">
      <span
        class="vd-rotulo"
        title={p.padrao === undefined ? undefined : 'Dois cliques voltam ao começo'}
        onDblClick={() => p.padrao !== undefined && p.muda(p.padrao)}
      >
        {p.nome}
      </span>
      {p.chave}
      <span class="vd-valor">
        <input
          class="num"
          aria-label={p.nome}
          value={br(agora(), p.casas ?? 0)}
          onFocus={(e) => e.currentTarget.select()}
          onKeyDown={(e) => {
            const d = { ArrowUp: 1, ArrowDown: -1 }[e.key];
            if (e.key === 'Enter') e.currentTarget.blur();
            if (d) {
              e.preventDefault();
              p.muda(+(p.valor + d * (p.passo ?? 1) * (e.shiftKey ? 10 : 1)).toFixed(4));
            }
          }}
          onChange={(e) => {
            const n = doBr(e.currentTarget.value);
            if (n === null) e.currentTarget.value = br(p.valor, p.casas ?? 0);
            else p.muda(n);
          }}
        />
        <small>{p.un}</small>
      </span>
      <input
        type="range"
        aria-label={p.nome}
        min={p.de}
        max={p.ate}
        step={p.passo ?? 1}
        value={agora()}
        style={{ '--pct': pct() }}
        onPointerDown={() => {
          k++;
          pega = true;
        }}
        onInput={(e) => {
          poeIndo(+e.currentTarget.value);
          if (!p.solta) p.muda(+e.currentTarget.value, `r${k}`);
        }}
        onChange={(e) => {
          pega = false;
          if (p.solta) p.muda(+e.currentTarget.value);
        }}
      />
    </div>
  );
}
/** O losango: vazio nao anda; cheio tem chave neste quadro. */
function Chave(p: { m: Mesa; efeito: string | number; x: Param }) {
  const c = () => p.m.primeiro();
  const aqui = () => p.x.chaves.find((k) => c() && k.q === Math.round(p.m.agora()) - c()!.de);
  const vizinha = (d: 1 | -1) => {
    const q = Math.round(p.m.agora()) - (c()?.de ?? 0),
      v = p.x.chaves.filter((k) => (d > 0 ? k.q > q : k.q < q));
    const k = d > 0 ? v[0] : v.at(-1);
    if (k && c()) p.m.vai(c()!.de + k.q);
  };
  const clica = () => {
    const base = { clip: c()!.id, effect: p.efeito, param: p.x.id };
    const k = aqui();
    if (!k)
      return void p.m.manda('effects.setParam', {
        ...base,
        value: p.x.valor,
        time: { q: Math.round(p.m.agora()) },
        keyframe: true,
        interp: 'autoBezier',
      });
    void p.m.manda('effects.deleteKeyframe', { ...base, mediaTime: k.t });
  };
  return (
    <span class="vd-chaves">
      <Show when={p.x.chaves.length}>
        <button type="button" aria-label="Chave anterior" title="Chave anterior" onClick={() => vizinha(-1)}>
          <Icone n="volta" t={12} />
        </button>
      </Show>
      <button
        type="button"
        class="vd-losango"
        classList={{ cheia: !!aqui(), anda: p.x.chaves.length > 0 }}
        aria-pressed={!!aqui()}
        aria-label={aqui() ? 'Tirar a chave deste quadro' : 'Pôr uma chave: o valor passa a mudar com o tempo'}
        title={aqui() ? 'Tirar a chave' : 'Animar a partir daqui'}
        onClick={clica}
      >
        <Icone n="chave" t={13} />
      </button>
      <Show when={p.x.chaves.length}>
        <button type="button" aria-label="Próxima chave" title="Próxima chave" onClick={() => vizinha(1)}>
          <Icone n="lado" t={12} />
        </button>
      </Show>
    </span>
  );
}
const par = (v: Valor): [number, number] => (Array.isArray(v) ? [v[0] ?? 0, v[1] ?? 0] : [0, 0]);
/** Qualquer parametro do motor, com o controle que combina com ele. */
function Um(p: { m: Mesa; efeito: Efeito; x: Param; nome?: string; de?: number; ate?: number; passo?: number; opcoes?: string[] }) {
  const alvo = () => (p.efeito.fixo || /^graphic_/.test(p.efeito.id) || p.efeito.id === 'lumetri' ? p.efeito.id : p.efeito.n);
  const poe = (v: Valor, k?: string) => p.m.ajusta(alvo(), p.x.id, v, k);
  const nome = () => p.nome ?? nomeAjuste(p.x.nome);
  const chave = () => (p.x.anima ? <Chave m={p.m} efeito={p.efeito.n} x={p.x} /> : undefined);
  const t = () => p.x.tipo;
  return (
    <Show
      when={t().t === 'numero' && (t() as Extract<Param['tipo'], { t: 'numero' }>)}
      fallback={
        <Show
          when={t().t === 'liga'}
          fallback={
            <Show
              when={t().t === 'cor'}
              fallback={
                <Show
                  when={t().t === 'escolha' && (t() as Extract<Param['tipo'], { t: 'escolha' }>)}
                  fallback={
                    <Show when={t().t === 'ponto'}>
                      <div class="vd-ponto">
                        <span class="vd-rotulo">{nome()}</span>
                        {chave()}
                        <For each={[0, 1] as const}>
                          {(i) => (
                            <label>
                              <small>{i ? 'Y' : 'X'}</small>
                              <input
                                class="num"
                                aria-label={`${nome()} ${i ? 'Y' : 'X'}`}
                                value={br(par(p.x.valor)[i], 0)}
                                onKeyDown={(e) => {
                                  const d = { ArrowUp: 1, ArrowDown: -1 }[e.key];
                                  if (e.key === 'Enter') e.currentTarget.blur();
                                  if (!d) return;
                                  e.preventDefault();
                                  const v = par(p.x.valor);
                                  v[i] += d * (e.shiftKey ? 10 : 1);
                                  poe([...v] as [number, number]);
                                }}
                                onChange={(e) => {
                                  const n = doBr(e.currentTarget.value.replaceAll('.', ''));
                                  if (n === null) return;
                                  const v = [...par(p.x.valor)] as [number, number];
                                  v[i] = n;
                                  poe(v);
                                }}
                              />
                            </label>
                          )}
                        </For>
                      </div>
                    </Show>
                  }
                >
                  {(o) => (
                    <label class="vd-escolhe">
                      <span class="vd-rotulo">{nome()}</span>
                      <select value={String(p.x.valor)} onChange={(e) => poe(+e.currentTarget.value)}>
                        <For each={p.opcoes ?? o().opcoes}>{(n, i) => <option value={i()}>{nomeAjuste(n)}</option>}</For>
                      </select>
                    </label>
                  )}
                </Show>
              }
            >
              <Cor nome={nome()} valor={String(p.x.valor)} muda={(c) => c && poe(c, 'cor')} />
            </Show>
          }
        >
          <label class="vd-liga">
            <span class="vd-rotulo">{nome()}</span>
            <input type="checkbox" checked={!!p.x.valor} onChange={(e) => poe(e.currentTarget.checked)} />
          </label>
        </Show>
      }
    >
      {(n) => (
        <Regua
          nome={nome()}
          valor={+(p.x.valor ?? 0)}
          de={p.de ?? n().de}
          ate={p.ate ?? n().ate}
          passo={p.passo ?? (n().ate - n().de <= 2 ? 0.01 : n().ate - n().de <= 20 ? 0.1 : 1)}
          casas={n().ate - n().de <= 2 ? 2 : n().ate - n().de <= 20 ? 1 : n().casas && 1}
          un={n().un}
          padrao={p.x.padrao === null ? undefined : +p.x.padrao!}
          muda={poe}
          chave={chave()}
        />
      )}
    </Show>
  );
}

/** Entradas e saidas prontas: cada uma e um conjunto de chaves nas pontas do clipe. */
const MOVES = ['Nenhuma', 'Aparecer', 'Subir', 'Descer', 'Da esquerda', 'Da direita', 'Crescer', 'Pulo', 'Girar'] as const;
type Move = (typeof MOVES)[number];
const anima = async (m: Mesa, ponta: 'entra' | 'sai', qual: Move, dura: number) => {
  const c = m.primeiro(),
    i = m.inteiro(),
    e = m.e()!;
  if (!c || !i) return;
  const d = Math.max(2, Math.min(Math.round(dura * e.fps), Math.floor(c.dura / 2))),
    ult = c.dura - 1,
    [a, b] = ponta === 'entra' ? [0, d] : [ult - d, ult];
  const v: Passo[] = [];
  const mexe: [string, string][] = [
    ['motion', 'position'],
    ['motion', 'scale'],
    ['motion', 'rotation'],
    ['opacity', 'opacity'],
  ];
  // O repouso e o valor no meio do clipe. As chaves velhas dessa ponta saem antes.
  const repouso = new Map<string, Valor>();
  for (const [ef, id] of mexe) {
    const p = param(i, ef, id)!;
    const meio = p.chaves.filter((k) => k.q >= d && k.q <= ult - d);
    const borda =
      ponta === 'entra'
        ? (p.chaves.find((k) => k.q >= d) ?? p.chaves.at(-1))
        : (p.chaves.filter((k) => k.q <= ult - d).at(-1) ?? p.chaves[0]);
    repouso.set(id, (meio[0] ?? borda)?.valor ?? p.valor);
    const saem = p.chaves.filter((k) => (ponta === 'entra' ? k.q <= d : k.q >= ult - d));
    for (const k of saem) v.push({ comando: 'effects.deleteKeyframe', params: { clip: c.id, effect: ef, param: id, mediaTime: k.t } });
    if (saem.length && saem.length === p.chaves.length)
      v.push({ comando: 'effects.setParam', params: { clip: c.id, effect: ef, param: id, value: repouso.get(id) } });
  }
  const poe = (ef: string, id: string, q: number, valor: Valor, jeito: string) =>
    v.push({
      comando: 'effects.setParam',
      params: { clip: c.id, effect: ef, param: id, value: valor, time: { q: c.de + q }, keyframe: true, interp: jeito },
    });
  const vai = (ef: string, id: string, longe: Valor, meio?: Valor) => {
    const r = repouso.get(id)!;
    if (ponta === 'entra') {
      poe(ef, id, a, longe, 'easeOut');
      if (meio !== undefined) poe(ef, id, a + Math.round(d * 0.65), meio, 'easeOut');
      poe(ef, id, b, r, 'linear');
    } else {
      poe(ef, id, a, r, 'easeIn');
      if (meio !== undefined) poe(ef, id, a + Math.round(d * 0.35), meio, 'easeIn');
      poe(ef, id, b, longe, 'linear');
    }
  };
  const [x, y] = par(repouso.get('position')!),
    s = +(repouso.get('scale') ?? 100),
    lado = ponta === 'entra' ? 1 : -1;
  if (qual !== 'Nenhuma') vai('opacity', 'opacity', 0);
  if (qual === 'Subir') vai('motion', 'position', [x, y + e.h * 0.12 * lado]);
  if (qual === 'Descer') vai('motion', 'position', [x, y - e.h * 0.12 * lado]);
  if (qual === 'Da esquerda') vai('motion', 'position', [x - e.w * 0.6, y]);
  if (qual === 'Da direita') vai('motion', 'position', [x + e.w * 0.6, y]);
  if (qual === 'Crescer') vai('motion', 'scale', s * 0.6);
  if (qual === 'Pulo') vai('motion', 'scale', s * 0.3, s * 1.15);
  if (qual === 'Girar') vai('motion', 'rotation', +(repouso.get('rotation') ?? 0) - 90 * lado);
  await m.passos(v);
};
const zoomLento = (m: Mesa, k: number) => {
  const c = m.primeiro(),
    i = m.inteiro();
  if (!c || !i) return;
  const p = param(i, 'motion', 'scale')!,
    s = +(p.chaves[0]?.valor ?? p.valor ?? 100),
    [a, b] = k > 1 ? [s, s * k] : [s / k, s];
  void m.passos([
    ...p.chaves.map((x) => ({
      comando: 'effects.deleteKeyframe',
      params: { clip: c.id, effect: 'motion', param: 'scale', mediaTime: x.t },
    })),
    {
      comando: 'effects.setParam',
      params: { clip: c.id, effect: 'motion', param: 'scale', value: a, time: { q: c.de }, keyframe: true, interp: 'linear' },
    },
    {
      comando: 'effects.setParam',
      params: { clip: c.id, effect: 'motion', param: 'scale', value: b, time: { q: c.de + c.dura - 1 }, keyframe: true, interp: 'linear' },
    },
  ]);
};
const VISUAIS = ['Nenhum', 'Azul e laranja', 'Filme quente', 'Azul frio', 'Prata', 'Lavado', 'Preto e branco', 'Fim de tarde', 'Noite'];
const COR: [string, string, number?, number?][] = [
  ['exposure', 'Exposição'],
  ['contrast', 'Contraste'],
  ['saturation', 'Saturação', 0, 200],
  ['temperature', 'Temperatura'],
  ['tint', 'Matiz'],
  ['highlights', 'Luzes'],
  ['shadows', 'Sombras'],
  ['whites', 'Brancos'],
  ['blacks', 'Pretos'],
  ['vibrance', 'Vivacidade'],
  ['sharpen', 'Nitidez'],
  ['faded_film', 'Filme lavado'],
  ['vignette_amount', 'Cantos escuros'],
];

export type Aba = 'basico' | 'cor' | 'movimento' | 'efeitos' | 'som';
export function Ajuste(p: { m: Mesa; foco: () => number }) {
  const m = p.m;
  const c = () => m.primeiro(),
    i = () => m.inteiro();
  const som = () => c()?.tipo === 'som',
    texto = () => c()?.tipo === 'texto';
  const [aba, poeAba] = createSignal<Aba>('basico');
  const abas = createMemo<[Aba, string][]>(() =>
    som()
      ? [
          ['basico', 'Som'],
          ['efeitos', 'Efeitos'],
        ]
      : [
          ['basico', texto() ? 'Texto' : 'Básico'],
          ...(texto() ? [] : ([['cor', 'Cor']] as [Aba, string][])),
          ['movimento', 'Movimento'],
          ['efeitos', 'Efeitos'],
        ],
  );
  createEffect(() => {
    if (!abas().some((a) => a[0] === aba())) poeAba('basico');
  });
  createEffect(on(p.foco, () => poeAba('basico'), { defer: true }));
  const fx = (id: string) => i()?.efeitos.find((e) => e.id === id);
  const P = (q: { ef: string; id: string; nome?: string; de?: number; ate?: number; opcoes?: string[] }) => (
    <Show when={fx(q.ef)?.params.find((x) => x.id === q.id)}>
      {(x) => <Um m={m} efeito={fx(q.ef)!} x={x()} nome={q.nome} de={q.de} ate={q.ate} opcoes={q.opcoes} />}
    </Show>
  );
  const nome = () => (m.escolhidos().length > 1 ? `${m.escolhidos().length} clipes` : (c()?.nome.split('\n')[0] ?? ''));
  return (
    <aside class="vd-ajuste" aria-label="Ajustes">
      <Show when={c() && i()} fallback={<Outros m={m} />}>
        <header>
          <Icone n={ICONE[c()!.tipo]} t={16} />
          <h2 class="cheio">{nome()}</h2>
          <BotaoIcone n="fecha" nome="Fechar ajustes" onClick={() => m.poeSel({ clipes: [], troca: null, fala: null })} />
        </header>
        <nav class="vd-sub" role="tablist" aria-label="Ajustes do clipe">
          <For each={abas()}>
            {([a, n]) => (
              <button type="button" role="tab" aria-selected={aba() === a} onClick={() => poeAba(a)}>
                {n}
              </button>
            )}
          </For>
        </nav>
        <div class="vd-ajuste-corpo">
          <Show when={aba() === 'basico' && texto()}>
            <Texto m={m} P={P} foco={p.foco} />
          </Show>
          <Show when={aba() === 'basico' && c()!.tipo === 'forma'}>
            <Grupo nome="Forma">
              <P ef="graphic_shape" id="fill_color" nome="Cor" />
              <P ef="graphic_shape" id="corner_radius" nome="Cantos" ate={300} />
              <P ef="graphic_shape" id="stroke" nome="Borda" />
              <Show when={param(i(), 'graphic_shape', 'stroke')?.valor}>
                <P ef="graphic_shape" id="stroke_color" nome="Cor da borda" />
                <P ef="graphic_shape" id="stroke_width" nome="Largura da borda" />
              </Show>
            </Grupo>
          </Show>
          <Show when={aba() === 'basico' && !som()}>
            <Grupo nome="Posição">
              <Show when={!texto() && c()!.tipo !== 'forma' && c()!.tipo !== 'ajuste'}>
                <div class="vd-dois">
                  <Botao compacto onClick={() => void m.manda('clip.fitToFrame', { clips: m.sel().clipes })}>
                    Caber
                  </Botao>
                  <Botao compacto onClick={() => void m.manda('clip.fillFrame', { clips: m.sel().clipes })}>
                    Preencher
                  </Botao>
                </div>
              </Show>
              <P ef={lugarDe(i()!)} id="position" nome="Lugar" />
              <P ef={lugarDe(i()!)} id="scale" nome="Tamanho" ate={300} />
              <P ef={lugarDe(i()!)} id="rotation" nome="Giro" />
            </Grupo>
            <Grupo nome="Mistura">
              <P ef="opacity" id="opacity" nome="Opacidade" />
              <P ef="opacity" id="blend" nome="Modo" opcoes={MISTURAS} />
            </Grupo>
          </Show>
          <Show when={aba() === 'basico' && som()}>
            <Som m={m} P={P} />
          </Show>
          <Show when={aba() === 'basico' && (c()!.tipo === 'video' || som())}>
            <Velocidade m={m} />
          </Show>
          <Show when={aba() === 'cor'}>
            <Show
              when={fx('lumetri')}
              fallback={
                <Grupo nome="Cor">
                  <Botao compacto onClick={() => void m.manda('effects.apply', { clips: m.sel().clipes, effect: 'lumetri' })}>
                    Ajustar a cor
                  </Botao>
                </Grupo>
              }
            >
              <Grupo nome="Visual pronto">
                <div class="vd-visuais" role="group" aria-label="Visual pronto">
                  <For each={VISUAIS}>
                    {(n, k) => (
                      <button
                        type="button"
                        aria-pressed={param(i(), 'lumetri', 'look')?.valor === k()}
                        onClick={() => m.ajusta('lumetri', 'look', k())}
                      >
                        {n}
                      </button>
                    )}
                  </For>
                </div>
                <Show when={param(i(), 'lumetri', 'look')?.valor}>
                  <P ef="lumetri" id="look_intensity" nome="Força" de={0} ate={100} />
                </Show>
              </Grupo>
              <Grupo nome="Ajuste fino">
                <For each={COR}>{([id, n, de, ate]) => <P ef="lumetri" id={id} nome={n} de={de} ate={ate} />}</For>
                <Botao compacto onClick={() => void m.manda('effects.remove', { clip: c()!.id, index: fx('lumetri')!.n })}>
                  Voltar à cor original
                </Botao>
              </Grupo>
            </Show>
          </Show>
          <Show when={aba() === 'movimento'}>
            <Movimento m={m} />
          </Show>
          <Show when={aba() === 'efeitos'}>
            <Efeitos m={m} />
          </Show>
        </div>
      </Show>
    </aside>
  );
}
type PP = (q: { ef: string; id: string; nome?: string; de?: number; ate?: number; opcoes?: string[] }) => JSX.Element;
function Texto(p: { m: Mesa; P: PP; foco: () => number }) {
  const m = p.m,
    P = p.P,
    T = 'graphic_text';
  let campo!: HTMLTextAreaElement;
  const v = (id: string) => param(m.inteiro(), T, id)?.valor;
  const [fontes] = createResource(
    async () => (await m.manda<{ family: string; styles: string[] }[]>('fonts.list', { system: true })) ?? [],
  );
  const estilos = () => fontes()?.find((f) => f.family === v('font'))?.styles ?? [String(v('font_style') ?? 'Regular')];
  createEffect(
    on(
      p.foco,
      () =>
        queueMicrotask(() => {
          campo?.focus();
          campo?.select();
        }),
      { defer: true },
    ),
  );
  // Quem escreve manda no campo: a resposta do motor so entra quando ele nao esta em uso.
  createEffect(() => {
    const t = String(v('text') ?? '');
    m.primeiro();
    queueMicrotask(() => {
      if (campo && document.activeElement !== campo) campo.value = t;
    });
  });
  let k = 0;
  return (
    <>
      <Grupo nome="Texto">
        <textarea
          ref={campo}
          rows={3}
          class="vd-escreve"
          aria-label="Texto"
          onFocus={() => k++}
          onInput={(e) =>
            m.desliza(`texto${k}`, [{ comando: 'graphics.setText', params: { clip: m.primeiro()!.id, text: e.currentTarget.value } }])
          }
        />
        <label class="vd-escolhe">
          <span class="vd-rotulo">Letra</span>
          <select
            value={String(v('font') ?? '')}
            onChange={(e) => {
              const f = e.currentTarget.value,
                s = fontes()?.find((x) => x.family === f)?.styles ?? [];
              void m.passos(
                m
                  .escolhidos()
                  .filter((c) => c.tipo === 'texto')
                  .map((c) => ({
                    comando: 'graphics.set',
                    params: { clip: c.id, props: { font: f, font_style: s.includes('Regular') ? 'Regular' : (s[0] ?? 'Regular') } },
                  })),
              );
            }}
          >
            <Show when={!fontes()?.some((f) => f.family === v('font'))}>
              <option value={String(v('font') ?? '')}>{String(v('font') ?? '')}</option>
            </Show>
            <For each={fontes()}>{(f) => <option value={f.family}>{f.family}</option>}</For>
          </select>
        </label>
        <Show when={estilos().length > 1}>
          <label class="vd-escolhe">
            <span class="vd-rotulo">Peso</span>
            <select value={String(v('font_style'))} onChange={(e) => m.ajusta(T, 'font_style', e.currentTarget.value)}>
              <For each={estilos()}>{(s) => <option value={s}>{s}</option>}</For>
            </select>
          </label>
        </Show>
        <P ef={T} id="size" nome="Tamanho da letra" />
        <Escolha
          nome="Alinhar"
          valor={String(v('align') ?? 1) as '0' | '1' | '2'}
          opcoes={
            [
              ['0', 'Esquerda'],
              ['1', 'Centro'],
              ['2', 'Direita'],
            ] as const
          }
          muda={(a) => m.ajusta(T, 'align', +a)}
        />
        <P ef={T} id="fill_color" nome="Cor" />
        <P ef={T} id="tracking" nome="Espaço entre letras" de={-100} ate={400} />
        <P ef={T} id="leading" nome="Espaço entre linhas" de={-60} ate={120} />
      </Grupo>
      <Grupo nome="Contorno">
        <P ef={T} id="stroke" nome="Ligado" />
        <Show when={v('stroke')}>
          <P ef={T} id="stroke_color" nome="Cor" />
          <P ef={T} id="stroke_width" nome="Largura" ate={60} />
        </Show>
      </Grupo>
      <Grupo nome="Tarja">
        <P ef={T} id="background" nome="Ligada" />
        <Show when={v('background')}>
          <P ef={T} id="background_color" nome="Cor" />
          <P ef={T} id="background_opacity" nome="Opacidade" />
          <P ef={T} id="background_size" nome="Folga" ate={120} />
          <P ef={T} id="background_radius" nome="Cantos" ate={120} />
        </Show>
      </Grupo>
      <Grupo nome="Sombra">
        <P ef={T} id="shadow" nome="Ligada" />
        <Show when={v('shadow')}>
          <P ef={T} id="shadow_color" nome="Cor" />
          <P ef={T} id="shadow_distance" nome="Distância" />
          <P ef={T} id="shadow_blur" nome="Maciez" />
          <P ef={T} id="shadow_opacity" nome="Opacidade" />
        </Show>
      </Grupo>
    </>
  );
}
function Som(p: { m: Mesa; P: PP }) {
  const m = p.m;
  const c = () => m.primeiro()!;
  /** Entrada e saida do som: a passagem que ja existe em cada ponta, em segundos. */
  const ponta = (de: 'in' | 'out') => {
    const t = m
      .clipes()
      .get(c().id)
      ?.t.trocas.find((x) => (de === 'in' ? x.b === c().id && x.a === null : x.a === c().id && x.b === null));
    return { t, s: t ? t.dura / m.fps() : 0 };
  };
  const poe = async (de: 'in' | 'out', s: number) => {
    const { t } = ponta(de),
      q = Math.round(s * m.fps());
    if (t && !q) return m.manda('sequence.removeTransition', { transitions: [t.id] });
    if (t) return m.manda('sequence.setTransition', { transition: t.id, frames: q });
    if (q)
      return m.manda('sequence.applyAudioTransition', {
        clip: c().id,
        effect: 'constant_power',
        edge: de,
        frames: q,
        align: de === 'in' ? 'start' : 'end',
      });
  };
  return (
    <>
      <Grupo nome="Volume">
        <p.P ef="volume" id="level" nome="Volume" de={-60} ate={12} />
        <Regua
          nome="Começa subindo"
          valor={ponta('in').s}
          de={0}
          ate={5}
          passo={0.1}
          casas={1}
          un="s"
          padrao={0}
          solta
          muda={(s) => void poe('in', s)}
        />
        <Regua
          nome="Termina descendo"
          valor={ponta('out').s}
          de={0}
          ate={5}
          passo={0.1}
          casas={1}
          un="s"
          padrao={0}
          solta
          muda={(s) => void poe('out', s)}
        />
        <Botao compacto onClick={() => void m.manda('clip.audioGain', { clips: m.sel().clipes, mode: 'normalizeAll', db: -1 })}>
          Nivelar o volume
        </Botao>
      </Grupo>
      <Grupo nome="Este som é">
        <Papel m={m} />
      </Grupo>
    </>
  );
}
/** Dizer o que e fala e o que e musica deixa a musica baixar sozinha quando alguem fala. */
function Papel(p: { m: Mesa }) {
  const m = p.m;
  const [tipo, { refetch }] = createResource(
    () => `${m.primeiro()?.id}:${m.e()?.versao}`,
    async () => {
      const id = m.primeiro()?.id;
      if (!id) return '';
      const r = await m
        .fala<{ resposta: { clips?: { type?: string }[] } }>('comando', { comando: 'essentialSound.inspect', params: { clips: [id] } })
        .catch(() => null);
      return r?.resposta?.clips?.[0]?.type ?? '';
    },
  );
  const poe = async (t: string) => {
    await m.manda('essentialSound.setType', { clips: m.sel().clipes, type: t });
    void refetch();
  };
  return (
    <>
      <Escolha
        nome="Este som é"
        valor={String(tipo() ?? '').toLowerCase()}
        opcoes={[
          ['dialogue', 'Fala'],
          ['music', 'Música'],
          ['sfx', 'Efeito'],
        ]}
        muda={(t) => void poe(t)}
      />
      <Show when={String(tipo()).toLowerCase() === 'music'}>
        <Botao compacto onClick={() => void m.manda('essentialSound.generateDucking', { clips: m.sel().clipes })}>
          Baixar quando alguém fala
        </Botao>
      </Show>
    </>
  );
}
function Velocidade(p: { m: Mesa }) {
  const m = p.m;
  const i = () => m.inteiro()!;
  const poe = (o: { vel?: number; volta?: boolean; tom?: boolean }) => {
    const c = m.primeiro()!,
      vel = o.vel ?? i().vel,
      fila = m.naFila(c.id),
      // Mais devagar fica mais comprido: abre espaco antes, e a fila encosta depois.
      falta = Math.ceil((c.dura * i().vel) / vel) - c.dura;
    void m.passos([
      ...(fila && falta > 0 ? [{ comando: 'fila.abre', params: { em: c.de + c.dura, quadros: (falta + 2) * m.sel().clipes.length } }] : []),
      {
        comando: 'clip.speedDuration',
        params: {
          clips: m.comPar(m.sel().clipes),
          speed: Math.round(vel * 10000) / 100,
          reverse: o.volta ?? i().volta,
          ripple: false,
          maintainPitch: o.tom ?? i().tom,
        },
      },
      ...m.encosta(m.sel().clipes),
    ]);
  };
  return (
    <Grupo nome="Velocidade">
      <div class="vd-visuais" role="group" aria-label="Velocidade">
        <For each={[0.25, 0.5, 1, 1.5, 2, 4]}>
          {(v) => (
            <button type="button" aria-pressed={Math.abs(i().vel - v) < 0.005} onClick={() => poe({ vel: v })}>
              {br(v, 2)}x
            </button>
          )}
        </For>
      </div>
      <Regua
        nome="Velocidade"
        valor={i().vel}
        de={0.1}
        ate={8}
        passo={0.05}
        casas={2}
        un="x"
        padrao={1}
        solta
        muda={(v) => poe({ vel: Math.max(0.05, Math.min(100, v)) })}
      />
      <label class="vd-liga">
        <span class="vd-rotulo">De trás para a frente</span>
        <input type="checkbox" checked={i().volta} onChange={(e) => poe({ volta: e.currentTarget.checked })} />
      </label>
      <label class="vd-liga">
        <span class="vd-rotulo">Manter o tom da voz</span>
        <input type="checkbox" checked={i().tom} onChange={(e) => poe({ tom: e.currentTarget.checked })} />
      </label>
      <Show when={m.primeiro()?.tipo === 'video' && i().vel < 1}>
        <Botao compacto onClick={() => void m.manda('clip.setTimeInterpolation', { clips: m.sel().clipes, mode: 'opticalFlow' })}>
          Suavizar a câmera lenta
        </Botao>
      </Show>
    </Grupo>
  );
}
function Movimento(p: { m: Mesa }) {
  const m = p.m;
  const [dura, poeDura] = createSignal(0.5);
  /** Se ha chave na ponta, ali ja tem movimento. */
  const tem = (ponta: 'entra' | 'sai') => {
    const c = m.primeiro(),
      o = param(m.inteiro(), 'opacity', 'opacity');
    if (!c || !o) return false;
    return ponta === 'entra'
      ? o.chaves[0]?.q === 0 && o.chaves[0].valor === 0
      : (o.chaves.at(-1)?.q ?? -9) >= c.dura - 2 && o.chaves.at(-1)!.valor === 0;
  };
  const Ponta = (q: { ponta: 'entra' | 'sai'; nome: string }) => (
    <Grupo nome={q.nome}>
      <div class="vd-visuais" role="group" aria-label={q.nome}>
        <For each={MOVES}>
          {(n) => (
            <button
              type="button"
              aria-pressed={n === 'Nenhuma' && !tem(q.ponta)}
              onClick={() => void anima(m, q.ponta, n, dura()).then(() => mostra(q.ponta))}
            >
              {n}
            </button>
          )}
        </For>
      </div>
    </Grupo>
  );
  /** Toca so a ponta que mudou, para a pessoa ver o que escolheu. */
  const mostra = (ponta: 'entra' | 'sai') => {
    const c = m.primeiro();
    if (!c) return;
    m.vai(ponta === 'entra' ? c.de : Math.max(c.de, c.de + c.dura - Math.round((dura() + 0.4) * m.fps())));
    m.toca();
    setTimeout(() => m.para(), (dura() + 0.6) * 1000);
  };
  return (
    <>
      <Grupo nome="Duração">
        <Regua nome="Entrada e saída" valor={dura()} de={0.1} ate={2} passo={0.1} casas={1} un="s" padrao={0.5} muda={poeDura} />
      </Grupo>
      <Ponta ponta="entra" nome="Entrada" />
      <Ponta ponta="sai" nome="Saída" />
      <Show when={m.primeiro()?.tipo === 'video' || m.primeiro()?.tipo === 'foto'}>
        <Grupo nome="Câmera">
          <div class="vd-visuais" role="group" aria-label="Câmera">
            <button type="button" onClick={() => zoomLento(m, 1.2)}>
              Aproximar devagar
            </button>
            <button type="button" onClick={() => zoomLento(m, 1 / 1.2)}>
              Afastar devagar
            </button>
            <button type="button" onClick={() => void m.poeEfeito('camera_shake')}>
              Tremer
            </button>
          </div>
        </Grupo>
      </Show>
    </>
  );
}
function Efeitos(p: { m: Mesa }) {
  const m = p.m;
  const v = () => m.inteiro()?.efeitos.filter((e) => !e.fixo && !/^graphic_|^lumetri$/.test(e.id)) ?? [];
  const som = () => m.primeiro()?.tipo === 'som';
  const [aberto, abre] = createSignal(-1);
  createEffect(
    on(
      () => v().length,
      (n, a) => n > (a ?? n) && abre(v().at(-1)?.n ?? -1),
    ),
  );
  return (
    <Grupo nome="Efeitos deste clipe">
      <Menu
        nome="Pôr efeito"
        classe="comum compacto"
        itens={(som() ? EFEITOS_SOM : EFEITOS).flatMap(([g, w]) => [
          { nome: g, titulo: true, faz: () => {} },
          ...w.map(([id, n]) => ({ nome: n, faz: () => void m.poeEfeito(id) })),
        ])}
      >
        <Icone n="mais" t={16} />
        Pôr efeito
      </Menu>
      <For each={v().map((e) => e.n)}>
        {(n) => {
          const e = () => v().find((x) => x.n === n)!;
          return (
            <Show when={e()}>
              <section class="vd-fx" classList={{ apagado: !e().liga }}>
                <header>
                  <button type="button" class="vd-fx-nome" aria-expanded={aberto() === n} onClick={() => abre(aberto() === n ? -1 : n)}>
                    <Icone n={aberto() === n ? 'baixo' : 'lado'} t={14} />
                    <span class="cheio">{nomeEfeito(e().id, e().nome)}</span>
                  </button>
                  <BotaoIcone
                    n={e().liga ? 'olho' : 'olhoFechado'}
                    nome={e().liga ? 'Desligar para comparar' : 'Ligar'}
                    onClick={() => void m.manda('effects.toggleEnabled', { clip: m.primeiro()!.id, index: n })}
                  />
                  <BotaoIcone
                    n="lixo"
                    nome="Tirar efeito"
                    onClick={() => void m.manda('effects.remove', { clip: m.primeiro()!.id, index: n })}
                  />
                </header>
                <Show when={aberto() === n}>
                  <div class="vd-fx-corpo">
                    <Show when={e().id === 'warp_stabilizer'}>
                      <Botao compacto onClick={() => void m.manda('effects.stabilize', { clip: m.primeiro()!.id, effect: n, wait: true })}>
                        Analisar o tremor
                      </Botao>
                    </Show>
                    <For each={e().params.map((x) => x.id)}>
                      {(id) => <Show when={e().params.find((x) => x.id === id)}>{(x) => <Um m={m} efeito={e()} x={x()} />}</Show>}
                    </For>
                    <Botao compacto onClick={() => void m.manda('effects.reset', { clip: m.primeiro()!.id, index: n })}>
                      Voltar ao começo
                    </Botao>
                  </div>
                </Show>
              </section>
            </Show>
          );
        }}
      </For>
      <Show when={!v().length}>
        <p class="fraco">Nenhum ainda.</p>
      </Show>
    </Grupo>
  );
}
/** O que nao e clipe: a troca entre dois ou a aparencia das legendas. */
function Outros(p: { m: Mesa }) {
  const m = p.m;
  const est = (k: string) => m.e()?.legendas[0]?.estilo[k];
  const hex = (v: unknown) =>
    Array.isArray(v)
      ? `#${v
          .slice(0, 3)
          .map((n: number) => n.toString(16).padStart(2, '0'))
          .join('')}`
      : '#ffffff';
  const estilo = (o: Record<string, unknown>) => void m.manda('captions.setStyle', { track: m.e()!.legendas[0].id, ...o });
  return (
    <>
      <Show when={m.troca()}>
        {(t) => (
          <>
            <header>
              <Icone n="troca" t={16} />
              <h2 class="cheio">{nomeEfeito(t().efeito)}</h2>
              <BotaoIcone n="fecha" nome="Fechar ajustes" onClick={() => m.poeSel({ clipes: [], troca: null, fala: null })} />
            </header>
            <div class="vd-ajuste-corpo">
              <Grupo nome="Troca">
                <Regua
                  nome="Duração"
                  valor={t().dura / m.fps()}
                  de={0.1}
                  ate={3}
                  passo={0.1}
                  casas={1}
                  un="s"
                  solta
                  muda={(s) => void m.manda('sequence.setTransition', { transition: t().id, frames: Math.max(1, Math.round(s * m.fps())) })}
                />
                <label class="vd-escolhe">
                  <span class="vd-rotulo">Tipo</span>
                  <select
                    value={t().efeito}
                    onChange={(e) => void m.manda('sequence.setTransition', { transition: t().id, effect: e.currentTarget.value })}
                  >
                    <For each={TROCAS}>
                      {([g, v]) => (
                        <optgroup label={g}>
                          <For each={v}>{([id, n]) => <option value={id}>{n}</option>}</For>
                        </optgroup>
                      )}
                    </For>
                  </select>
                </label>
                <Botao compacto onClick={() => void m.apaga()}>
                  Tirar a troca
                </Botao>
              </Grupo>
            </div>
          </>
        )}
      </Show>
      <Show when={m.falaSel()}>
        {(f) => (
          <>
            <header>
              <Icone n="legenda" t={16} />
              <h2 class="cheio">Legenda</h2>
              <BotaoIcone n="fecha" nome="Fechar ajustes" onClick={() => m.poeSel({ clipes: [], troca: null, fala: null })} />
            </header>
            <div class="vd-ajuste-corpo">
              <Grupo nome="Texto">
                <textarea
                  rows={3}
                  class="vd-escreve"
                  aria-label="Texto da legenda"
                  value={f().texto}
                  onChange={(e) => void m.manda('captions.setText', { caption: f().id, text: e.currentTarget.value })}
                />
              </Grupo>
              <Grupo nome="Aparência de todas">
                <Regua nome="Tamanho" valor={+(est('size') ?? 48)} de={16} ate={160} padrao={48} solta muda={(n) => estilo({ size: n })} />
                <Cor nome="Cor" valor={hex(est('color'))} muda={(c) => c && estilo({ color: c })} />
                <label class="vd-liga">
                  <span class="vd-rotulo">Tarja</span>
                  <input type="checkbox" checked={!!est('background')} onChange={(e) => estilo({ background: e.currentTarget.checked })} />
                </label>
                <Regua
                  nome="Contorno"
                  valor={+(est('outline') ?? 0)}
                  de={0}
                  ate={12}
                  passo={0.5}
                  casas={1}
                  padrao={0}
                  solta
                  muda={(n) => estilo({ outline: n })}
                />
                <Escolha
                  nome="Lugar"
                  valor={String(est('anchor') ?? 'bottom').toLowerCase()}
                  opcoes={[
                    ['top', 'Em cima'],
                    ['middle', 'No meio'],
                    ['bottom', 'Embaixo'],
                  ]}
                  muda={(a) => estilo({ anchor: a })}
                />
                <Regua
                  nome="Distância da borda"
                  valor={+(est('margin') ?? 0.08) * 100}
                  de={0}
                  ate={45}
                  un="%"
                  padrao={8}
                  solta
                  muda={(n) => estilo({ margin: n / 100 })}
                />
              </Grupo>
            </div>
          </>
        )}
      </Show>
    </>
  );
}
