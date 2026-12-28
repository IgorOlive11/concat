// Numeros para acompanhar, tirados de um CSV do projeto ou de uma consulta. O painel mora no projeto e o agente tambem sabe mudar.
import { createEffect, createMemo, createResource, createSignal, For, on, Show, onMount } from 'solid-js';
import { abreThread, conversaCom, diz, falha, gosto, loja, mexida } from './loja';
import { pede, pj, type Resposta } from './ponte';
import { Botao, Escolha, Menu, pergunta } from './partes';
import { escolheGato } from './Conversa';
import { leCsv } from './csv';
import { Grafico, numero, type Ponto } from './Grafico';
import { Tabela } from './Tabela';

type Bloco = {
  titulo: string;
  tipo: 'numero' | 'barras' | 'linha' | 'tabela';
  csv?: string;
  banco?: string;
  sql?: string;
  x?: string;
  y?: string;
  conta?: 'soma' | 'media' | 'quantos';
  largo?: boolean;
};
type Dados = { colunas: string[]; linhas: (string | number | null)[][] };
const ARQ = '.concat/painel.json';
const paraNumero = (v: string | number | null) => {
  if (typeof v === 'number') return v;
  const t = (v ?? '').replace(/[^\d,.-]/g, '');
  return +(/,\d{1,2}$/.test(t) ? t.replaceAll('.', '').replace(',', '.') : t.replaceAll(',', '')) || 0;
};
const junta = (d: Dados, b: Bloco): Ponto[] => {
  const i = d.colunas.indexOf(b.x ?? ''),
    j = d.colunas.indexOf(b.y ?? ''),
    m = new Map<string, number[]>();
  for (const l of d.linhas) {
    const k = i < 0 ? 'Total' : String(l[i] ?? 'vazio');
    m.set(k, [...(m.get(k) ?? []), j < 0 ? 1 : paraNumero(l[j])]);
  }
  return [...m].map(([nome, v]) => ({
    nome,
    valor: b.conta === 'quantos' || j < 0 ? v.length : v.reduce((a, n) => a + n, 0) / (b.conta === 'media' ? v.length : 1),
  }));
};
const leDados = async (p: string, b: Bloco): Promise<Dados> => {
  if (b.csv) {
    const l = leCsv((await pj(p, 'ler', { caminho: b.csv })).texto ?? '');
    return { colunas: l[0], linhas: l.slice(1) };
  }
  const k = (gosto().bancos?.[p] ?? []).find((x) => x.nome === b.banco || x.id === b.banco);
  if (!k) throw new Error(`O banco ${b.banco ?? ''} não está ligado`);
  return pede<Resposta>('banco_consultar', { projeto: p, banco: JSON.parse(JSON.stringify(k)), sql: b.sql ?? '' });
};

function Um(p: { b: Bloco; vez: number; menu: () => import('./partes').ItemMenu[] }) {
  const [d] = createResource(
      () => [loja.projeto, JSON.stringify(p.b), p.vez] as const,
      async ([x]) => {
        try {
          return { d: await leDados(x, p.b) };
        } catch (e) {
          return { erro: String(e instanceof Error ? e.message : e) };
        }
      },
    ),
    ok = () => (d.latest && 'd' in d.latest ? d.latest.d : undefined),
    pontos = createMemo(() => (ok() ? junta(ok()!, p.b) : []));
  return (
    <section class="bloco" classList={{ largo: p.b.largo || p.b.tipo === 'tabela' }}>
      <header>
        <h2 class="cheio">{p.b.titulo}</h2>
        <Menu nome={`Ações de ${p.b.titulo}`} itens={p.menu()} />
      </header>
      <Show when={ok()} fallback={<p class="fraco">{d.latest && 'erro' in d.latest ? d.latest.erro : 'Lendo'}</p>}>
        <Show when={p.b.tipo === 'numero'}>
          <strong class="grandao">
            {numero(pontos().reduce((a, x) => a + x.valor, 0) / (p.b.conta === 'media' && pontos().length ? pontos().length : 1))}
          </strong>
        </Show>
        <Show when={p.b.tipo === 'barras' || p.b.tipo === 'linha'}>
          <Grafico tipo={p.b.tipo as 'barras'} pontos={pontos()} nome={p.b.titulo} />
        </Show>
        <Show when={p.b.tipo === 'tabela'}>
          <Tabela nome={p.b.titulo} colunas={ok()!.colunas} linhas={ok()!.linhas} />
        </Show>
      </Show>
    </section>
  );
}
function Fazer(p: { b?: Bloco; fim: (b: Bloco | null) => void }) {
  let cx!: HTMLDialogElement;
  onMount(() => cx.showModal());
  const [b, poe] = createSignal<Bloco>({ titulo: '', tipo: 'barras', conta: 'soma', ...p.b }),
    m = (o: Partial<Bloco>) => poe((x) => ({ ...x, ...o })),
    bancos = () => gosto().bancos?.[loja.projeto] ?? [],
    [csvs] = createResource(() =>
      pj(loja.projeto, 'todos', {})
        .then((v) => v.filter((c) => /\.(csv|tsv)$/i.test(c)))
        .catch(() => []),
    );
  const [cols] = createResource(
    () => (b().csv || (b().banco && b().sql) ? JSON.stringify([b().csv, b().banco, b().sql]) : null),
    () =>
      leDados(loja.projeto, b())
        .then((d) => d.colunas)
        .catch(() => []),
  );
  return (
    <dialog class="dialogo largo" ref={cx} onClose={() => p.fim(null)}>
      <form
        class="campos"
        onSubmit={(e) => {
          e.preventDefault();
          p.fim(b());
        }}
      >
        <h2>{p.b ? 'Mudar bloco' : 'Novo bloco'}</h2>
        <input
          value={b().titulo}
          onInput={(e) => m({ titulo: e.currentTarget.value })}
          aria-label="Título"
          placeholder="Título"
          autofocus
        />
        <Escolha
          nome="Tipo"
          opcoes={
            [
              ['numero', 'Número'],
              ['barras', 'Barras'],
              ['linha', 'Linha'],
              ['tabela', 'Tabela'],
            ] as const
          }
          valor={b().tipo}
          muda={(tipo) => m({ tipo })}
        />
        <div class="grade-campos">
          <label>
            De onde vem
            <select
              value={b().csv ? `c:${b().csv}` : b().banco ? `b:${b().banco}` : ''}
              onChange={(e) => {
                const [k, ...r] = e.currentTarget.value.split(':');
                const v = r.join(':');
                m(k === 'c' ? { csv: v, banco: undefined, sql: undefined } : { csv: undefined, banco: v });
              }}
            >
              <option value="" disabled>
                Escolha
              </option>
              <For each={csvs()}>{(c) => <option value={`c:${c}`}>{c}</option>}</For>
              <For each={bancos()}>{(x) => <option value={`b:${x.nome}`}>{x.nome}</option>}</For>
            </select>
          </label>
          <Show when={b().tipo !== 'tabela'}>
            <Show when={b().tipo !== 'numero'}>
              <label>
                Separar por
                <select value={b().x ?? ''} onChange={(e) => m({ x: e.currentTarget.value })}>
                  <option value="">Escolha</option>
                  <For each={cols()}>{(c) => <option>{c}</option>}</For>
                </select>
              </label>
            </Show>
            <label>
              Contar
              <select value={b().conta} onChange={(e) => m({ conta: e.currentTarget.value as 'soma' })}>
                <option value="soma">Soma</option>
                <option value="media">Média</option>
                <option value="quantos">Quantos</option>
              </select>
            </label>
            <Show when={b().conta !== 'quantos'}>
              <label>
                De
                <select value={b().y ?? ''} onChange={(e) => m({ y: e.currentTarget.value })}>
                  <option value="">Escolha</option>
                  <For each={cols()}>{(c) => <option>{c}</option>}</For>
                </select>
              </label>
            </Show>
          </Show>
        </div>
        <Show when={b().banco}>
          <textarea
            class="mono"
            rows="5"
            value={b().sql ?? ''}
            onChange={(e) => m({ sql: e.currentTarget.value })}
            aria-label="Consulta"
            placeholder="select dia, count(*) as total from pedidos group by dia"
            spellcheck={false}
          />
        </Show>
        <div class="acoes fim">
          <Botao onClick={() => p.fim(null)}>Cancelar</Botao>
          <button class="principal" disabled={!b().titulo.trim() || !(b().csv || (b().banco && b().sql))}>
            Salvar
          </button>
        </div>
      </form>
    </dialog>
  );
}
export default function Painel() {
  const [vez, conta] = createSignal(0),
    [faz, abreFaz] = createSignal<{ i: number; b?: Bloco } | null>(null),
    [blocos] = createResource(
      () => [loja.projeto, vez()] as const,
      async ([p]) => {
        try {
          return (JSON.parse((await pj(p, 'ler', { caminho: ARQ })).texto ?? '{}').blocos ?? []) as Bloco[];
        } catch {
          return [];
        }
      },
    );
  createEffect(
    on(
      mexida,
      (m) => {
        if (
          m.projeto === loja.projeto &&
          (m.caminhos.includes(ARQ) || m.caminhos.some((c) => (blocos.latest ?? []).some((b) => b.csv === c)))
        )
          conta((n) => n + 1);
      },
      { defer: true },
    ),
  );
  const guarda = async (v: Bloco[]) => {
      try {
        await pj(loja.projeto, 'gravar', { caminho: ARQ, texto: `${JSON.stringify({ blocos: v }, null, 2)}\n`, antes: null });
        conta((n) => n + 1);
      } catch (e) {
        falha(e);
      }
    },
    v = () => blocos.latest ?? [];
  const ajuda = async () => {
    const q = await pergunta({ titulo: 'O que você quer acompanhar?', campo: 'Pergunta', sim: 'Pedir' });
    if (!q) return;
    try {
      const t = await conversaCom(
        'Relatórios',
        'Acha os números que importam e monta painéis',
        escolheGato('relatorio analise dados'),
        q.slice(0, 50),
      );
      await abreThread(t.id);
      await diz(
        t.id,
        `Monte o painel em ${ARQ} para responder: ${q}\n\nFormato: { "blocos": [{ "titulo", "tipo": "numero"|"barras"|"linha"|"tabela", "csv": "<caminho no projeto>", "x": "<coluna para separar>", "y": "<coluna do valor>", "conta": "soma"|"media"|"quantos", "largo": true }] }. No lugar de csv, pode ser "banco": "<nome>" e "sql". ${(gosto().bancos?.[loja.projeto] ?? []).map((b) => b.nome).join(', ') ? `Bancos ligados: ${(gosto().bancos?.[loja.projeto] ?? []).map((b) => b.nome).join(', ')}.` : ''} Mantenha os blocos que ja existem. Confira os numeros antes de terminar.`,
      );
    } catch (e) {
      falha(e);
    }
  };
  return (
    <section class="tela-ed painel-tela">
      <div class="cabecalho-tela">
        <h1>Painel</h1>
        <div class="acoes">
          <Botao onClick={() => void ajuda()}>Pedir ao agente</Botao>
          <Botao principal onClick={() => abreFaz({ i: -1 })}>
            Novo bloco
          </Botao>
        </div>
      </div>
      <div class="blocos">
        <For
          each={v()}
          fallback={
            <Show when={!blocos.loading}>
              <p class="fraco">Nenhum número ainda.</p>
            </Show>
          }
        >
          {(b, i) => (
            <Um
              b={b}
              vez={vez()}
              menu={() => [
                { nome: 'Mudar', faz: () => abreFaz({ i: i(), b }) },
                i() > 0 && {
                  nome: 'Mover para antes',
                  faz: () => {
                    const x = [...v()];
                    x.splice(i() - 1, 0, x.splice(i(), 1)[0]);
                    void guarda(x);
                  },
                },
                {
                  nome: b.largo ? 'Deixar estreito' : 'Deixar largo',
                  faz: () => void guarda(v().map((x, j) => (j === i() ? { ...x, largo: !x.largo } : x))),
                },
                { nome: 'Tirar', quente: true, faz: () => void guarda(v().filter((_, j) => j !== i())) },
              ]}
            />
          )}
        </For>
      </div>
      <Show when={faz()} keyed>
        {(f) => (
          <Fazer
            b={f.b}
            fim={(b) => {
              abreFaz(null);
              if (b) void guarda(f.i < 0 ? [...v(), b] : v().map((x, j) => (j === f.i ? b : x)));
            }}
          />
        )}
      </Show>
    </section>
  );
}
