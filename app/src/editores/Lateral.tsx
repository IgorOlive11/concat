// O painel de quem esta escolhido: posicao, letra, cor, imagem. Serve para imagem, slide e video.
import { createMemo, For, Show, type JSX } from 'solid-js';
import { BotaoIcone, Escolha } from '../partes';
import { alturaTexto, cores, FONTES, nomeFonte, type Cena, type Item } from './cena';

export function Numero(p: { nome: string; valor: number; muda: (n: number) => void; min?: number; max?: number; passo?: number }) {
  const vale = (t: string) => {
    const n = +t.replace(',', '.');
    if (t.trim() && Number.isFinite(n)) p.muda(Math.min(p.max ?? 1e5, Math.max(p.min ?? -1e5, n)));
  };
  return (
    <label class="campo-n">
      <span>{p.nome}</span>
      <input
        type="number"
        value={+p.valor.toFixed(2)}
        min={p.min}
        max={p.max}
        step={p.passo ?? 1}
        onChange={(e) => vale(e.currentTarget.value)}
      />
    </label>
  );
}
export function Deslize(p: { nome: string; valor: number; muda: (n: number) => void; min: number; max: number; passo?: number }) {
  return (
    <label class="deslize">
      <span>{p.nome}</span>
      <input type="range" min={p.min} max={p.max} step={p.passo ?? 1} value={p.valor} onInput={(e) => p.muda(+e.currentTarget.value)} />
      <output class="num">{+p.valor.toFixed(2)}</output>
    </label>
  );
}
/** Cor livre, com as do tema a um clique. */
export function Cor(p: { nome: string; valor?: string; muda: (c: string | undefined) => void; vazia?: boolean }) {
  const prontas = createMemo(() => {
    const c = cores();
    return [...new Set([c.fundo, c.painel, c.texto, c.realce, c.segundo, c.destaque])];
  });
  return (
    <div class="cor-ed" role="group" aria-label={p.nome}>
      <span>{p.nome}</span>
      <span class="amostras">
        <For each={prontas()}>
          {(c) => (
            <button
              type="button"
              class="amostra"
              aria-label={c}
              aria-pressed={p.valor === c}
              style={{ background: c }}
              onClick={() => p.muda(c)}
            />
          )}
        </For>
        <Show when={p.vazia}>
          <button
            type="button"
            class="amostra nenhuma"
            aria-label="Sem cor"
            title="Sem cor"
            aria-pressed={!p.valor}
            onClick={() => p.muda(undefined)}
          />
        </Show>
        <input
          type="color"
          aria-label={`${p.nome}, outra cor`}
          value={(p.valor ?? cores().texto).slice(0, 7)}
          onInput={(e) => p.muda(e.currentTarget.value)}
        />
      </span>
    </div>
  );
}
export function Grupo(p: { nome: string; children: JSX.Element }) {
  return (
    <section class="grupo-ed">
      <h2>{p.nome}</h2>
      {p.children}
    </section>
  );
}

export function Lateral(p: {
  cena: Cena;
  sel: string[];
  muda: (f: (v: Item[]) => Item[], junta?: string) => void;
  escolhe: (v: string[]) => void;
  vazio?: JSX.Element;
  extra?: JSX.Element;
}) {
  const v = createMemo(() => p.cena.itens.filter((i) => p.sel.includes(i.id)));
  const i = () => v()[0];
  const todos = (t: Item['tipo']) => v().length > 0 && v().every((x) => x.tipo === t);
  const poe = (m: Partial<Item> | ((x: Item) => Partial<Item>), junta = '') =>
    p.muda(
      (w) =>
        w.map((x) => {
          if (!p.sel.includes(x.id)) return x;
          const n = { ...x, ...(typeof m === 'function' ? m(x) : m) };
          if (n.tipo === 'texto') n.h = Math.max(n.h, alturaTexto(n));
          return n;
        }),
      junta && `${junta}:${p.sel.join()}`,
    );
  const ordem = (d: 'frente' | 'tras' | 1 | -1) =>
    p.muda((w) => {
      const s = w.filter((x) => p.sel.includes(x.id));
      const r = w.filter((x) => !p.sel.includes(x.id));
      if (d === 'frente') return [...r, ...s];
      if (d === 'tras') return [...s, ...r];
      const n = Math.max(0, Math.min(r.length, w.findIndex((x) => x.id === s[0].id) + d));
      return [...r.slice(0, n), ...s, ...r.slice(n)];
    });
  const alinha = (e: 'x' | 'y', onde: 0 | 0.5 | 1) => {
    const t = e === 'x' ? 'w' : 'h';
    poe((x) => ({ [e]: Math.round((p.cena[t] - x[t]) * onde) }));
  };
  return (
    <aside class="lateral-ed" aria-label="Ajustes">
      <Show when={i()} fallback={p.vazio}>
        <header class="lateral-topo">
          <BotaoIcone n="frente" nome="Trazer para a frente" onClick={() => ordem('frente')} />
          <BotaoIcone n="tras" nome="Mandar para trás" onClick={() => ordem('tras')} />
          <BotaoIcone n="centroX" nome="Centralizar na largura" onClick={() => alinha('x', 0.5)} />
          <BotaoIcone n="centroY" nome="Centralizar na altura" onClick={() => alinha('y', 0.5)} />
          <BotaoIcone
            n="cadeado"
            nome={i()!.preso ? 'Soltar' : 'Prender no lugar'}
            aria-pressed={!!i()!.preso}
            onClick={() => poe({ preso: !i()!.preso })}
          />
          <span class="folga" />
          <BotaoIcone
            n="lixo"
            nome="Apagar"
            onClick={() => {
              p.muda((w) => w.filter((x) => !p.sel.includes(x.id)));
              p.escolhe([]);
            }}
          />
        </header>
        {p.extra}
        <Show when={todos('texto')}>
          <Grupo nome="Texto">
            <select aria-label="Fonte" value={i()!.fonte ?? FONTES[0]} onChange={(e) => poe({ fonte: e.currentTarget.value })}>
              <For each={FONTES}>{(f) => <option value={f}>{nomeFonte(f)}</option>}</For>
            </select>
            <div class="par">
              <Numero nome="Tamanho" valor={i()!.tamanho ?? 32} min={4} max={800} muda={(tamanho) => poe({ tamanho })} />
              <label class="campo-n">
                <span>Peso</span>
                <select value={String(i()!.peso ?? 400)} onChange={(e) => poe({ peso: +e.currentTarget.value })}>
                  <For
                    each={[
                      ['400', 'Normal'],
                      ['600', 'Médio'],
                      ['700', 'Forte'],
                      ['900', 'Extra'],
                    ]}
                  >
                    {([n, t]) => <option value={n}>{t}</option>}
                  </For>
                </select>
              </label>
            </div>
            <Escolha
              nome="Alinhamento"
              opcoes={
                [
                  ['left', 'Esq.'],
                  ['center', 'Centro'],
                  ['right', 'Dir.'],
                ] as const
              }
              valor={i()!.alinha ?? 'left'}
              muda={(alinha) => poe({ alinha })}
            />
            <Escolha
              nome="Altura"
              opcoes={
                [
                  ['topo', 'Topo'],
                  ['meio', 'Meio'],
                  ['base', 'Base'],
                ] as const
              }
              valor={i()!.vertical ?? 'topo'}
              muda={(vertical) => poe({ vertical })}
            />
            <Deslize
              nome="Entrelinha"
              valor={i()!.entrelinha ?? 1.2}
              min={0.8}
              max={2.4}
              passo={0.05}
              muda={(entrelinha) => poe({ entrelinha }, 'entrelinha')}
            />
            <Cor nome="Cor" valor={i()!.cor} muda={(cor) => poe({ cor }, 'cor')} />
            <Cor nome="Fundo" valor={i()!.fundo} vazia muda={(fundo) => poe({ fundo }, 'fundo')} />
          </Grupo>
        </Show>
        <Show when={todos('forma')}>
          <Grupo nome="Forma">
            <Show when={i()!.forma !== 'linha'}>
              <Cor nome="Cor" valor={i()!.fundo} vazia muda={(fundo) => poe({ fundo }, 'fundo')} />
            </Show>
            <Cor
              nome={i()!.forma === 'linha' ? 'Cor' : 'Borda'}
              valor={i()!.borda}
              muda={(borda) => poe((x) => ({ borda, bordaL: x.bordaL || 4 }), 'borda')}
            />
            <Deslize nome="Espessura" valor={i()!.bordaL ?? 0} min={0} max={40} muda={(bordaL) => poe({ bordaL }, 'bordaL')} />
          </Grupo>
        </Show>
        <Show when={todos('imagem') || todos('video')}>
          <Grupo nome={i()!.tipo === 'video' ? 'Vídeo' : 'Imagem'}>
            <Escolha
              nome="Encaixe"
              opcoes={
                [
                  ['cobre', 'Preencher'],
                  ['cabe', 'Inteira'],
                ] as const
              }
              valor={i()!.encaixe ?? 'cobre'}
              muda={(encaixe) => poe({ encaixe })}
            />
            <Show when={i()!.encaixe !== 'cabe'}>
              <Deslize nome="Aproximar" valor={i()!.zoom ?? 1} min={1} max={5} passo={0.05} muda={(zoom) => poe({ zoom }, 'zoom')} />
              <Deslize nome="Lado" valor={i()!.focoX ?? 0.5} min={0} max={1} passo={0.01} muda={(focoX) => poe({ focoX }, 'focoX')} />
              <Deslize nome="Altura" valor={i()!.focoY ?? 0.5} min={0} max={1} passo={0.01} muda={(focoY) => poe({ focoY }, 'focoY')} />
            </Show>
            <For
              each={
                [
                  ['brilho', 'Brilho', 0, 200, 100],
                  ['contraste', 'Contraste', 0, 200, 100],
                  ['saturacao', 'Saturação', 0, 200, 100],
                  ['desfoque', 'Desfoque', 0, 40, 0],
                ] as const
              }
            >
              {([k, n, a, b, z]) => (
                <Deslize
                  nome={n}
                  valor={i()!.filtros?.[k] ?? z}
                  min={a}
                  max={b}
                  muda={(x) => poe((y) => ({ filtros: { ...y.filtros, [k]: x } }), k)}
                />
              )}
            </For>
          </Grupo>
        </Show>
        <Grupo nome="Caixa">
          <Show when={v().length === 1}>
            <div class="par">
              <Numero nome="X" valor={i()!.x} muda={(x) => poe({ x })} />
              <Numero nome="Y" valor={i()!.y} muda={(y) => poe({ y })} />
            </div>
            <div class="par">
              <Numero nome="Largura" valor={i()!.w} min={1} muda={(w) => poe({ w })} />
              <Numero nome="Altura" valor={i()!.h} min={1} muda={(h) => poe({ h })} />
            </div>
          </Show>
          <Deslize nome="Giro" valor={i()!.giro ?? 0} min={0} max={360} muda={(giro) => poe({ giro }, 'giro')} />
          <Deslize nome="Opacidade" valor={i()!.opacidade ?? 100} min={0} max={100} muda={(opacidade) => poe({ opacidade }, 'opacidade')} />
          <Show when={i()!.forma !== 'elipse' && i()!.forma !== 'linha'}>
            <Deslize nome="Cantos" valor={i()!.raio ?? 0} min={0} max={200} muda={(raio) => poe({ raio }, 'raio')} />
          </Show>
          <label class="marca-campo">
            <input type="checkbox" checked={!!i()!.sombra} onChange={(e) => poe({ sombra: e.currentTarget.checked })} />
            Sombra
          </label>
        </Grupo>
      </Show>
    </aside>
  );
}
/** Itens novos no meio da pagina, com as cores do tema. */
export const novoItem = (que: 'titulo' | 'texto' | 'retangulo' | 'elipse' | 'linha', c: Cena): Partial<Item> => {
  const k = cores();
  const u = Math.min(c.w, c.h) / 720;
  const meio = (w: number, h: number) => ({
    w: Math.round(w),
    h: Math.round(h),
    x: Math.round((c.w - w) / 2),
    y: Math.round((c.h - h) / 2),
  });
  if (que === 'titulo')
    return {
      tipo: 'texto',
      texto: 'Título',
      tamanho: Math.round(84 * u),
      peso: 700,
      entrelinha: 1.05,
      cor: k.texto,
      ...meio(c.w * 0.7, 90 * u),
    };
  if (que === 'texto') return { tipo: 'texto', texto: 'Texto', tamanho: Math.round(34 * u), cor: k.texto, ...meio(c.w * 0.5, 44 * u) };
  if (que === 'linha')
    return { tipo: 'forma', forma: 'linha', borda: k.realce, bordaL: Math.max(2, Math.round(5 * u)), ...meio(320 * u, 12) };
  return { tipo: 'forma', forma: que, fundo: k.realce, ...meio(260 * u, 260 * u) };
};
