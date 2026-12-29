import { createEffect, createMemo, createResource, createSignal, For, on, onCleanup, onMount, Show } from 'solid-js';
import { createStore } from 'solid-js/store';
import { abreArquivo } from './abas';
import { aqui, abreThread, conversaCom, diz, falha, gosto, loja, mudaGosto, projeto, tenta } from './loja';
import { pede, pj, type Banco as B, type Resposta } from './ponte';
import { Botao, Escolha, Icone, Menu, pergunta } from './partes';
import { escolheGato } from './Falas';
import { monaco, OPCOES } from './codigo/monaco';
import { comoCsv, Tabela } from './Tabela';

const meus = () => gosto().bancos?.[loja.projeto] ?? [],
  guarda = (v: B[]) => mudaGosto({ bancos: { ...gosto().bancos, [loja.projeto]: v } });
const [textos, poeTexto] = createSignal<Record<string, string>>({}),
  [respostas, poeResposta] = createSignal<Record<string, Resposta>>({});
/** O que a pessoa ja escreveu no formulario continua la se ela trocar de aba. A senha nao: some junto. */
const [meio, poeMeio] = createStore<Record<string, Partial<B>>>({});
function Ligar(p: { b?: B; fecha?: () => void }) {
  const ch = `${aqui()}:${p.b?.id ?? 'novo'}`,
    campo = <K extends keyof B>(k: K, padrao: B[K]) =>
      [() => (meio[ch]?.[k] as B[K]) ?? p.b?.[k] ?? padrao, (v: B[K]) => poeMeio(ch, (x) => ({ ...x, [k]: v }))] as const;
  const [tipo, poeTipo] = campo('tipo', 'postgres'),
    [nome, poeNome] = campo('nome', ''),
    [onde, poeOnde] = campo('onde', ''),
    [senha, poeSenha] = createSignal(''),
    [escreve, deixa] = campo('escreve', false),
    [indo, vai] = createSignal(false);
  const [arqs] = createResource(() =>
    pj(aqui(), 'todos', {})
      .then((v) => v.filter((c) => /\.(db|sqlite3?|db3)$/i.test(c)))
      .catch(() => []),
  );
  const liga = async (e: Event) => {
    e.preventDefault();
    vai(true);
    try {
      let o = onde()
        .trim()
        .replace(/^postgres(ql)?:\/\//, '');
      const m = o.match(/^([^:@/]+):([^@]*)@(.*)$/);
      let s = senha();
      if (m) {
        o = `${m[1]}@${m[3]}`;
        s ||= decodeURIComponent(m[2]);
      }
      const b: B = {
        id: p.b?.id ?? `b${Date.now().toString(36)}`,
        nome: nome().trim() || o.split('/').at(-1)!,
        tipo: tipo(),
        onde: o,
        escreve: escreve(),
      };
      if (tipo() === 'postgres' && s) await pede('banco_senha', { id: b.id, senha: s });
      await pede('banco_tabelas', { projeto: aqui(), banco: b });
      await guarda([...meus().filter((x) => x.id !== b.id), b]);
      poeMeio(ch, undefined!);
      p.fecha?.();
    } catch (x) {
      falha(x);
    }
    vai(false);
  };
  return (
    <form class="banco-novo" onSubmit={liga}>
      <h1>Ligar um banco</h1>
      <Escolha
        nome="Tipo"
        opcoes={
          [
            ['postgres', 'PostgreSQL'],
            ['sqlite', 'SQLite'],
          ] as const
        }
        valor={tipo()}
        muda={poeTipo}
      />
      <div class="campos">
        <input value={nome()} onInput={(e) => poeNome(e.currentTarget.value)} aria-label="Nome" placeholder="Nome, como Homologação" />
        <input
          value={onde()}
          onInput={(e) => poeOnde(e.currentTarget.value)}
          aria-label="Onde fica"
          placeholder={tipo() === 'sqlite' ? 'dados/app.db' : 'pessoa@maquina:5432/base'}
          spellcheck={false}
        />
        <Show when={tipo() === 'sqlite' && arqs()?.length}>
          <div class="opcoes">
            <For each={arqs()!.slice(0, 6)}>
              {(a) => (
                <button type="button" aria-pressed={onde() === a} onClick={() => poeOnde(a)}>
                  <span class="mono cheio">{a}</span>
                </button>
              )}
            </For>
          </div>
        </Show>
        <Show when={tipo() === 'postgres'}>
          <input
            type="password"
            value={senha()}
            onInput={(e) => poeSenha(e.currentTarget.value)}
            aria-label="Senha"
            placeholder="Senha"
            autocomplete="off"
          />
        </Show>
        <label class="marca-campo">
          <input type="checkbox" checked={escreve()} onChange={(e) => deixa(e.currentTarget.checked)} />
          Deixar mudar dados
        </label>
      </div>
      <div class="acoes">
        <button class="principal" disabled={indo() || !onde().trim()}>
          {indo() ? 'Ligando' : 'Ligar'}
        </button>
        <Show when={p.fecha}>
          <Botao onClick={p.fecha}>Cancelar</Botao>
        </Show>
      </div>
    </form>
  );
}
export default function Banco() {
  const [qual, vai] = createSignal(''),
    [ligar, abreLigar] = createSignal<true | B | null>(null),
    [indo, anda] = createSignal(false),
    b = () => meus().find((x) => x.id === qual()) ?? meus()[0];
  let alvo!: HTMLDivElement, ed: monaco.editor.IStandaloneCodeEditor | undefined;
  const [tabs] = createResource(
    () => (b() ? ([aqui(), b()!.id] as const) : null),
    async ([p]) => {
      try {
        const r = await pede<Resposta>('banco_tabelas', { projeto: p, banco: JSON.parse(JSON.stringify(b())) });
        const m = new Map<string, [string, string][]>();
        for (const [t, c, k] of r.linhas as string[][]) m.set(t, [...(m.get(t) ?? []), [c, k]]);
        return [...m];
      } catch (e) {
        falha(e);
        return [];
      }
    },
  );
  const roda = async (sql?: string) => {
    const x = b();
    if (!x || indo()) return;
    const s = ed?.getSelection(),
      t = sql ?? (s && !s.isEmpty() ? ed!.getModel()!.getValueInRange(s) : (ed?.getValue() ?? ''));
    if (!t.trim()) return;
    if (
      x.escreve &&
      !/^\s*(select|with|explain|show|pragma|values)\b/i.test(t) &&
      (await pergunta({ titulo: `Mudar dados em ${x.nome}?`, texto: t.slice(0, 400), sim: 'Rodar' })) === null
    )
      return;
    anda(true);
    const r = await tenta(pede<Resposta>('banco_consultar', { projeto: aqui(), banco: JSON.parse(JSON.stringify(x)), sql: t }));
    if (r) poeResposta((v) => ({ ...v, [x.id]: r }));
    anda(false);
  };
  const r = createMemo(() => (b() ? respostas()[b()!.id] : undefined)),
    poe = (t: string) => {
      ed?.setValue(t);
      void roda(t);
    };
  const monta = (e: HTMLDivElement) => {
    alvo = e;
    ed = monaco.editor.create(alvo, {
      ...OPCOES,
      language: 'sql',
      value: textos()[b()!.id] ?? '',
      placeholder: 'select * from …',
      minimap: { enabled: false },
      lineNumbers: 'off',
      folding: false,
      stickyScroll: { enabled: false },
    });
    ed.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => void roda());
    ed.onDidChangeModelContent(() => poeTexto((v) => ({ ...v, [b()!.id]: ed!.getValue() })));
    const c = monaco.languages.registerCompletionItemProvider('sql', {
      triggerCharacters: ['.'],
      provideCompletionItems: (m, p) => {
        const w = m.getWordUntilPosition(p),
          range = new monaco.Range(p.lineNumber, w.startColumn, p.lineNumber, w.endColumn);
        return {
          suggestions: (tabs.latest ?? []).flatMap(([t, cs]) => [
            { label: t, insertText: t, kind: monaco.languages.CompletionItemKind.Struct, range },
            ...cs.map(([n, k]) => ({
              label: { label: n, description: t },
              detail: k,
              insertText: n,
              kind: monaco.languages.CompletionItemKind.Field,
              range,
            })),
          ]),
        };
      },
    });
    onCleanup(() => {
      c.dispose();
      ed?.dispose();
      ed = undefined;
    });
  };
  createEffect(
    on(
      () => b()?.id,
      (i) => {
        if (i && ed && ed.getValue() !== (textos()[i] ?? '')) ed.setValue(textos()[i] ?? '');
      },
      { defer: true },
    ),
  );
  const exporta = async () => {
    const n = await pergunta({ titulo: 'Salvar resultado', campo: 'Arquivo', valor: 'consulta.csv', sim: 'Salvar' });
    if (!n) return;
    if (await tenta(pj(aqui(), 'gravar', { caminho: n, texto: comoCsv(r()!.colunas, r()!.linhas), antes: null }))) abreArquivo(n);
  };
  const ajuda = async () => {
    const q = await pergunta({ titulo: 'O que você quer saber?', campo: 'Pergunta', sim: 'Pedir' });
    if (!q) return;
    try {
      const t = await conversaCom('Banco', 'Escreve consultas e cuida do banco', escolheGato('banco dados sql'), q.slice(0, 50));
      await abreThread(t.id);
      await diz(
        t.id,
        `Escreva uma consulta ${b()!.tipo === 'sqlite' ? 'SQLite' : 'PostgreSQL'} que responda: ${q}\n\nSo leitura. Devolva a consulta num bloco de codigo e uma frase do que ela conta. Tabelas:\n${(
          tabs.latest ?? []
        )
          .slice(0, 80)
          .map(([n, c]) => `${n}(${c.map((x) => x[0]).join(', ')})`)
          .join('\n')}`,
      );
    } catch (e) {
      falha(e);
    }
  };
  onMount(() => void projeto);
  return (
    <Show
      when={b() && !ligar()}
      fallback={
        <div class="meio">
          <Ligar
            b={typeof ligar() === 'object' ? ((ligar() as B) ?? undefined) : undefined}
            fecha={meus().length ? () => abreLigar(null) : undefined}
          />
        </div>
      }
    >
      <section class="banco">
        <div class="banco-lado">
          <Menu
            nome="Trocar de banco"
            classe="ramo"
            itens={[
              ...meus().map((x) => ({ nome: x.nome, faz: () => vai(x.id) })),
              { nome: 'Ligar outro', faz: () => abreLigar(true) },
              { nome: 'Mudar este', faz: () => abreLigar(b()!) },
              {
                nome: 'Desligar este',
                quente: true,
                faz: () => {
                  const i = b()!.id;
                  void pede('banco_senha', { id: i, senha: null });
                  void guarda(meus().filter((x) => x.id !== i));
                },
              },
            ]}
          >
            <Icone n="banco" />
            <span class="cheio">{b()!.nome}</span>
            <Icone n="baixo" t={13} />
          </Menu>
          <div class="banco-tabelas">
            <For each={tabs.latest}>
              {([n, c]) => (
                <details>
                  <summary>
                    <span class="cheio">{n}</span>
                    <button
                      type="button"
                      class="elo sub"
                      onClick={(e) => {
                        e.preventDefault();
                        poe(`select * from ${n} limit 200`);
                      }}
                    >
                      Ver dados
                    </button>
                  </summary>
                  <For each={c}>
                    {([x, k]) => (
                      <div class="banco-col">
                        <span class="cheio">{x}</span>
                        <span class="fraco sub cheio">{k}</span>
                      </div>
                    )}
                  </For>
                </details>
              )}
            </For>
          </div>
        </div>
        <div class="banco-meio">
          <div class="banco-sql" ref={monta} />
          <div class="barra-ed">
            <Botao compacto principal disabled={indo()} onClick={() => void roda()}>
              {indo() ? 'Rodando' : 'Executar'}
            </Botao>
            <Show when={!b()!.escreve}>
              <span class="fraco sub">Só leitura</span>
            </Show>
            <span class="folga" />
            <Botao compacto onClick={() => void ajuda()}>
              Pedir ao agente
            </Botao>
            <Show when={r()}>
              <Botao compacto onClick={() => void exporta()}>
                Salvar em CSV
              </Botao>
            </Show>
          </div>
          <Show
            when={r()}
            fallback={
              <Show when={!indo()}>
                <p class="espera">{tabs.loading ? 'Lendo as tabelas' : 'Escolha uma tabela ou escreva uma consulta'}</p>
              </Show>
            }
          >
            {(x) => (
              <>
                <Show when={x().colunas.length} fallback={<div class="espera">{x().mudou ?? 0} linhas mudaram</div>}>
                  <Tabela nome="Resultado" colunas={x().colunas} linhas={x().linhas} />
                </Show>
                <footer class="rodape-ed">
                  <span class="num">
                    {x().linhas.length} {x().linhas.length === 1 ? 'linha' : 'linhas'}
                    {x().cortou ? ', cortado aqui' : ''}
                  </span>
                  <span class="num">{x().ms} ms</span>
                </footer>
              </>
            )}
          </Show>
        </div>
      </section>
    </Show>
  );
}
