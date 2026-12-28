import { createEffect, createMemo, createResource, createSignal, For, on, Show } from 'solid-js';
import { abreArquivo } from './abas';
import { abreThread, diz, falha, loja, mexida, tenta, vivo } from './loja';
import { pj, type Spec } from './ponte';
import { Botao, Escolha, Icone } from './partes';
import { chaveObra, comeca, guardaEstado, obras, para, PASTA, PEDE, roda } from './specs';

type Fase = 'requisitos' | 'desenho' | 'tarefas';
const FASES: [Fase, string][] = [
  ['requisitos', 'Requisitos'],
  ['desenho', 'Desenho'],
  ['tarefas', 'Tarefas'],
];
/** Markdown simples para ler. O texto nunca vira HTML. */
const Prosa = (p: { t: string }) => (
  <For each={p.t.replace(/```\w*\n([\s\S]*?)```/g, (_, c: string) => c.replace(/^/gm, '\t')).split('\n')}>
    {(l) =>
      l.startsWith('\t') ? (
        <pre class="prosa-cod">{l.slice(1) || ' '}</pre>
      ) : /^#{1,2} /.test(l) ? (
        <h2>{l.replace(/^#+ /, '')}</h2>
      ) : /^#{3,} /.test(l) ? (
        <h3>{l.replace(/^#+ /, '')}</h3>
      ) : /^\s*[-*] /.test(l) ? (
        <p class="ponto-lista">
          {l
            .replace(/^\s*[-*] /, '')
            .replaceAll('**', '')
            .replaceAll('`', '')}
        </p>
      ) : l.trim() ? (
        <p>{l.replaceAll('**', '').replaceAll('`', '')}</p>
      ) : null
    }
  </For>
);

function Nova(p: { usados: string[]; feito: (n: string) => void; fecha?: () => void }) {
  const [pedido, escreve] = createSignal(''),
    [modo, poeModo] = createSignal<'passo' | 'direto'>('direto'),
    [tipo, poeTipo] = createSignal<'novo' | 'conserto'>('novo'),
    [indo, vai] = createSignal(false);
  const cria = async (e: Event) => {
    e.preventDefault();
    vai(true);
    try {
      const n = await comeca(pedido().trim(), modo(), tipo() === 'conserto', p.usados);
      if (n) p.feito(n);
    } catch (x) {
      falha(x);
    }
    vai(false);
  };
  return (
    <form class="spec-nova" onSubmit={cria}>
      <h1>Nova especificação</h1>
      <textarea
        rows="6"
        value={pedido()}
        onInput={(e) => escreve(e.currentTarget.value)}
        aria-label="O que você quer"
        placeholder="O que você quer"
        autofocus
      />
      <div class="linha-form">
        <Escolha
          nome="Tipo"
          opcoes={
            [
              ['novo', 'Algo novo'],
              ['conserto', 'Conserto'],
            ] as const
          }
          valor={tipo()}
          muda={poeTipo}
        />
        <Escolha
          nome="Como acompanhar"
          opcoes={
            [
              ['direto', 'Receber tudo pronto'],
              ['passo', 'Aprovar cada fase'],
            ] as const
          }
          valor={modo()}
          muda={poeModo}
        />
      </div>
      <div class="acoes">
        <button class="principal" disabled={indo() || !pedido().trim()}>
          Começar
        </button>
        <Show when={p.fecha}>
          <Botao onClick={p.fecha}>Cancelar</Botao>
        </Show>
      </div>
    </form>
  );
}

function Uma(p: { s: Spec; le: () => void }) {
  const s = () => p.s,
    tem = (f: Fase) => (f === 'tarefas' ? !!s().tarefasMd : !!s()[f]),
    aceito = (f: Fase) =>
      s().estado.modo !== 'passo' ||
      !!s().estado.aceitos?.includes(f) ||
      (f === 'requisitos' ? tem('desenho') : f === 'desenho' ? tem('tarefas') : false),
    ultima = createMemo<Fase>(() => (tem('tarefas') ? 'tarefas' : tem('desenho') ? 'desenho' : 'requisitos')),
    [vista, ve] = createSignal<Fase | ''>(''),
    fase = () => vista() || ultima();
  createEffect(
    on(
      () => s().nome,
      () => ve(''),
    ),
  );
  const t = () => s().estado.thread ?? '',
    escrevendo = () => ['trabalha', 'fala'].includes(vivo(t()).vida),
    espera = () => vivo(t()).vida === 'espera',
    obra = () => obras[chaveObra(loja.projeto, s().nome)],
    feitas = () => s().tarefas.filter((x) => x.feita).length,
    rodando = () => Object.values(obra()?.rodando ?? {}).filter(Boolean).length;
  const aprova = async () => {
    const f = fase();
    await tenta(guardaEstado(loja.projeto, s(), { aceitos: [...new Set([...(s().estado.aceitos ?? []), f])] }));
    p.le();
    ve('');
    await diz(t(), f === 'requisitos' ? PEDE.desenho(s().nome) : PEDE.tarefas(s().nome));
  };
  const estado = (f: Fase) =>
    !tem(f)
      ? escrevendo() && (f === 'requisitos' || tem(FASES[FASES.findIndex((x) => x[0] === f) - 1]?.[0]))
        ? 'anda'
        : 'falta'
      : f === 'tarefas'
        ? feitas() === s().tarefas.length && feitas()
          ? 'feito'
          : 'anda'
        : aceito(f)
          ? 'feito'
          : 'espera';
  const onda = createMemo(() => {
      const m = new Map<string, number>();
      s().ondas.forEach((o, i) => o.forEach((x) => m.set(x, i + 1)));
      return m;
    }),
    grupos = createMemo(() => {
      const m = new Map<number, Spec['tarefas']>();
      for (const x of s().tarefas) {
        const k = x.feita ? 0 : (onda().get(x.id) ?? 99);
        m.set(k, [...(m.get(k) ?? []), x]);
      }
      return [...m].sort((a, b) => a[0] - b[0]);
    });
  return (
    <article class="spec">
      <header class="cabecalho-tela">
        <h1>{s().estado.titulo ?? s().nome}</h1>
        <Show when={t()}>
          <button type="button" class="elo" onClick={() => void abreThread(t())}>
            Conversa
          </button>
        </Show>
      </header>
      <ol class="fases">
        <For each={FASES}>
          {([f, n]) => (
            <li data-estado={estado(f)}>
              <button type="button" aria-current={fase() === f ? 'step' : undefined} disabled={!tem(f)} onClick={() => ve(f)}>
                {n}
              </button>
            </li>
          )}
        </For>
      </ol>
      <Show when={espera()}>
        <button type="button" class="faixa-aviso" onClick={() => void abreThread(t())}>
          O agente tem uma pergunta para você
        </button>
      </Show>
      <Show when={escrevendo() && !tem(fase())}>
        <div class="espera" role="status">
          Escrevendo
        </div>
      </Show>
      <Show when={fase() === 'requisitos' && s().requisitos}>
        <div class="spec-corpo">
          <Show when={s().criterios.length} fallback={<Prosa t={s().requisitos!} />}>
            <For each={s().requisitos!.split('\n')}>
              {(l) => {
                const c = s().criterios.find((x) => l.trim().startsWith(`- ${x.id} `));
                return c ? (
                  <div class="criterio" classList={{ coberto: s().tarefas.some((x) => x.feita && x.cobre.includes(c.id)) }}>
                    <span class="num">{c.id}</span>
                    <p>
                      <b>Quando</b> {c.quando}, <b>o sistema deve</b> {c.deve}.
                    </p>
                  </div>
                ) : /^# /.test(l) ? null : (
                  <Prosa t={l} />
                );
              }}
            </For>
          </Show>
        </div>
      </Show>
      <Show when={fase() === 'desenho' && s().desenho}>
        <div class="spec-corpo">
          <Prosa t={s().desenho!} />
        </div>
      </Show>
      <Show when={fase() === 'tarefas' && s().tarefasMd}>
        <div class="spec-corpo">
          <Show when={s().problemas.length}>
            <div class="faixa-aviso">
              <div>
                <For each={s().problemas}>
                  {(x) => <p>{x.replace('criterio', 'critério').replace('nao', 'não').replace('circulo', 'círculo')}</p>}
                </For>
              </div>
              <Botao compacto onClick={() => void diz(t(), `Conserte ${PASTA}/${s().nome}/tarefas.md:\n${s().problemas.join('\n')}`)}>
                Pedir conserto
              </Botao>
            </div>
          </Show>
          <For each={grupos()}>
            {([k, v]) => (
              <section class="onda">
                <h2>
                  {k === 0 ? 'Prontas' : k === 99 ? 'Presas' : `Onda ${k}`}
                  <Show when={k > 0 && k < 99 && v.length > 1}>
                    <span class="fraco sub">ao mesmo tempo</span>
                  </Show>
                </h2>
                <For each={v}>
                  {(x) => {
                    const anda = () => obra()?.rodando[x.id],
                      travou = () => obra()?.travou[x.id];
                    return (
                      <div class="tarefa" classList={{ feita: x.feita }}>
                        <span class="tarefa-marca" data-como={x.feita ? 'passou' : travou() ? 'falhou' : anda() ? 'roda' : 'pulou'}>
                          <Show when={x.feita}>
                            <Icone n="certo" t={13} />
                          </Show>
                        </span>
                        <div class="lado-info">
                          <span>
                            {x.texto}
                            <Show when={x.opcional}>
                              <span class="fraco"> opcional</span>
                            </Show>
                          </span>
                          <span class="fraco sub cheio">
                            {[x.agente, x.cobre.length ? `critérios ${x.cobre.join(', ')}` : '', x.arquivos.join(', ')]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                          <Show when={travou()}>
                            <span class="quente sub">{travou()}</span>
                          </Show>
                        </div>
                        <Show
                          when={anda()}
                          fallback={
                            <Show when={!x.feita && k === 1}>
                              <Botao compacto onClick={() => void roda(s().nome, false, x.id)}>
                                {travou() ? 'Tentar de novo' : 'Rodar'}
                              </Botao>
                            </Show>
                          }
                        >
                          <button type="button" class="elo" onClick={() => void abreThread(anda()!)}>
                            Ver
                          </button>
                        </Show>
                      </div>
                    );
                  }}
                </For>
              </section>
            )}
          </For>
        </div>
      </Show>
      <Show when={tem(fase()) && !escrevendo()}>
        <footer class="spec-pe">
          <Show when={fase() === 'tarefas'}>
            <Show
              when={rodando()}
              fallback={
                <Botao principal disabled={!s().ondas.length || !!s().problemas.length} onClick={() => void roda(s().nome, true)}>
                  Rodar tudo
                </Botao>
              }
            >
              <Botao onClick={() => para(s().nome)}>Parar</Botao>
            </Show>
            <span class="num fraco">
              {feitas()} de {s().tarefas.length}
            </span>
          </Show>
          <Show when={!aceito(fase()) && fase() !== 'tarefas'}>
            <Botao principal onClick={() => void aprova()}>
              {fase() === 'requisitos' ? 'Aprovar requisitos' : 'Aprovar desenho'}
            </Botao>
          </Show>
          <Show when={fase() === 'requisitos'}>
            <Botao onClick={() => void diz(t(), PEDE.analisa(s().nome)).then(() => abreThread(t()))}>Procurar falhas</Botao>
          </Show>
          <button type="button" class="leve" onClick={() => abreArquivo(`${PASTA}/${s().nome}/${fase()}.md`)}>
            Editar texto
          </button>
        </footer>
      </Show>
    </article>
  );
}
export default function Specs() {
  const [vez, conta] = createSignal(0),
    [qual, vai] = createSignal(''),
    [nova, abreNova] = createSignal(false),
    [lista] = createResource(
      () => [loja.projeto, vez()] as const,
      ([p]) =>
        pj(p, 'especificacoes', {}).catch((e) => {
          falha(e);
          return [] as Spec[];
        }),
    ),
    le = () => conta((n) => n + 1),
    esta = createMemo(() => (lista.latest ?? []).find((s) => s.nome === qual()) ?? (lista.latest ?? []).at(-1));
  createEffect(
    on(
      mexida,
      (m) => {
        if (m.projeto === loja.projeto && m.caminhos.some((c) => c.startsWith(PASTA))) le();
      },
      { defer: true },
    ),
  );
  createEffect(on(() => esta()?.estado.thread && vivo(esta()!.estado.thread!).vida, le, { defer: true }));
  return (
    <Show
      when={lista.latest?.length && !nova()}
      fallback={
        <Show when={!lista.loading || nova()}>
          <div class="meio">
            <Nova
              usados={(lista.latest ?? []).map((s) => s.nome)}
              fecha={lista.latest?.length ? () => abreNova(false) : undefined}
              feito={(n) => {
                abreNova(false);
                vai(n);
                le();
              }}
            />
          </div>
        </Show>
      }
    >
      <section class="pedidos">
        <div class="pedidos-lista">
          <Botao onClick={() => abreNova(true)}>Nova especificação</Botao>
          <For each={[...(lista.latest ?? [])].reverse()}>
            {(s) => (
              <button type="button" class="pr-item" aria-pressed={esta()?.nome === s.nome} onClick={() => vai(s.nome)}>
                <span class="lado-info">
                  <span class="duas">{s.estado.titulo ?? s.nome}</span>
                  <span class="fraco sub">
                    {s.tarefas.length
                      ? `${s.tarefas.filter((t) => t.feita).length} de ${s.tarefas.length} tarefas`
                      : s.desenho
                        ? 'Desenho'
                        : s.requisitos
                          ? 'Requisitos'
                          : 'Começando'}
                  </span>
                </span>
              </button>
            )}
          </For>
        </div>
        <div class="pedidos-um">
          <Show when={esta()}>{(s) => <Uma s={s()} le={le} />}</Show>
        </div>
      </section>
    </Show>
  );
}
