// Pull requests sem sair do Concat: criar, ler, comentar na linha, conferir as checagens, aprovar e juntar.
import { createEffect, createMemo, createResource, createSignal, For, on, onCleanup, Show } from 'solid-js';
import { aqui, falha, loja, projeto, recarregaGit, tenta } from './loja';
import { abreFora, pj, type ChecagemGh, type LinhaGh, type PedidoGh } from './ponte';
import { Botao, BotaoIcone, Escolha, Icone, Menu, pergunta, quanto } from './partes';
import { Marcado } from './Marcado';
import { abreTerminal } from './Terminal';

const quando = (s: string) => quanto(+new Date(s) / 1000);
const como = (c: ChecagemGh): 'passou' | 'falhou' | 'roda' | 'pulou' => {
  const x = (c.conclusion || c.state || c.status || '').toUpperCase();
  return ['SUCCESS', 'NEUTRAL'].includes(x)
    ? 'passou'
    : x === 'SKIPPED'
      ? 'pulou'
      : ['FAILURE', 'ERROR', 'CANCELLED', 'TIMED_OUT', 'ACTION_REQUIRED', 'STARTUP_FAILURE'].includes(x)
        ? 'falhou'
        : 'roda';
};
const resumo = (p: PedidoGh) => {
  const v = (p.statusCheckRollup ?? []).map(como);
  return v.includes('falhou') ? 'falhou' : v.includes('roda') ? 'roda' : v.length ? 'passou' : 'pulou';
};
const DIZ = { passou: 'Passou', falhou: 'Falhou', roda: 'Rodando', pulou: 'Pulou' };
type Parte = {
  arquivo: string;
  linhas: { t: string; velha?: number; nova?: number; tipo: '+' | '-' | ' ' | '@' }[];
  mais: number;
  menos: number;
};
export const leDiferenca = (d: string): Parte[] =>
  d
    .split(/^diff --git /m)
    .slice(1)
    .map((b) => {
      const arquivo = b.match(/^\+\+\+ b\/(.+)$/m)?.[1] ?? b.match(/^--- a\/(.+)$/m)?.[1] ?? b.match(/ b\/(.+)$/m)?.[1] ?? '',
        linhas: Parte['linhas'] = [];
      let v = 0,
        n = 0,
        dentro = false,
        mais = 0,
        menos = 0;
      for (const t of b.split('\n')) {
        const m = t.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)/);
        if (m) {
          v = +m[1];
          n = +m[2];
          dentro = true;
          linhas.push({ t: m[3].trim(), tipo: '@' });
        } else if (dentro && t[0] === '+') {
          linhas.push({ t: t.slice(1), nova: n++, tipo: '+' });
          mais++;
        } else if (dentro && t[0] === '-') {
          linhas.push({ t: t.slice(1), velha: v++, tipo: '-' });
          menos++;
        } else if (dentro && t[0] === ' ') linhas.push({ t: t.slice(1), velha: v++, nova: n++, tipo: ' ' });
      }
      return { arquivo, linhas, mais, menos };
    });

function Criar(p: { fecha: () => void; feito: () => void }) {
  const g = () => loja.git[aqui()],
    [titulo, poeTitulo] = createSignal(''),
    [corpo, poeCorpo] = createSignal(''),
    [base, poeBase] = createSignal('main'),
    [indo, vai] = createSignal(false);
  const [ramos] = createResource(() => pj(aqui(), 'ramos', {}).catch(() => []));
  void pj(aqui(), 'historico', { quantas: 20, pula: 0, arquivo: null, tudo: false })
    .then(async (v) => {
      if (!titulo()) poeTitulo(v[0]?.titulo ?? '');
      const i = v.findIndex((x) => x.marcas.some((m) => /(^|\/)(main|master)$/.test(m.replace('HEAD -> ', '')) && !m.startsWith('HEAD')));
      const minhas = v.slice(0, i < 0 ? 1 : i);
      if (!corpo()) {
        let modelo = '';
        try {
          modelo = (await pj(aqui(), 'ler', { caminho: '.github/pull_request_template.md' })).texto ?? '';
        } catch {
          /* sem modelo */
        }
        poeCorpo(modelo || minhas.map((x) => `- ${x.titulo}`).join('\n'));
      }
    })
    .catch(() => {});
  const bases = createMemo(() =>
    [
      ...new Set((ramos() ?? []).filter((r) => r.nome !== g()?.branch).map((r) => (r.remoto ? r.nome.replace(/^[^/]+\//, '') : r.nome))),
    ].filter((r) => r !== g()?.branch),
  );
  createEffect(() => {
    const b = bases();
    if (b.length && !b.includes(base())) poeBase(b.find((x) => x === 'main' || x === 'master') ?? b[0]);
  });
  const cria = async (rascunho: boolean) => {
    vai(true);
    try {
      if (g()?.naFrente || !g()?.remota) await pj(aqui(), 'enviar', {});
      await pj(aqui(), 'ghCriar', { titulo: titulo(), corpo: corpo(), base: base(), rascunho });
      await recarregaGit();
      p.feito();
      p.fecha();
    } catch (e) {
      falha(e);
    }
    vai(false);
  };
  return (
    <form
      class="pr-criar"
      onSubmit={(e) => {
        e.preventDefault();
        void cria(false);
      }}
    >
      <h1>Abrir pull request</h1>
      <p class="linha-ramos">
        <span class="marca-ramo atual">{g()?.branch}</span>entra em
        <select aria-label="Branch que recebe" value={base()} onChange={(e) => poeBase(e.currentTarget.value)}>
          <For each={bases()}>{(b) => <option>{b}</option>}</For>
        </select>
      </p>
      <input value={titulo()} onInput={(e) => poeTitulo(e.currentTarget.value)} aria-label="Título" placeholder="Título" />
      <textarea rows="12" value={corpo()} onInput={(e) => poeCorpo(e.currentTarget.value)} aria-label="Descrição" placeholder="Descrição" />
      <div class="acoes">
        <button class="principal" disabled={indo() || !titulo().trim()}>
          {indo() ? 'Abrindo' : 'Abrir pull request'}
        </button>
        <Botao disabled={indo() || !titulo().trim()} onClick={() => void cria(true)}>
          Abrir como rascunho
        </Botao>
        <button type="button" class="leve" onClick={p.fecha}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function Um(p: { n: number; mudou: () => void }) {
  const [vez, conta] = createSignal(0),
    [vista, ve] = createSignal<'conversa' | 'arquivos' | 'checagens'>('conversa'),
    [texto, escreve] = createSignal(''),
    [indo, vai] = createSignal(false),
    [na, comentaNa] = createSignal('');
  const [d, { refetch }] = createResource(
      () => [aqui(), p.n, vez()] as const,
      ([x, n]) =>
        pj(x, 'ghPedido', { numero: n }).catch((e) => {
          falha(e);
          return null;
        }),
    ),
    [dif] = createResource(
      () => (vista() === 'arquivos' ? ([aqui(), p.n, vez()] as const) : null),
      ([x, n]) =>
        pj(x, 'ghDiferenca', { numero: n })
          .then(leDiferenca)
          .catch((e) => {
            falha(e);
            return [] as Parte[];
          }),
    ),
    [presos] = createResource(
      () => [aqui(), p.n, vez()] as const,
      ([x, n]) => pj(x, 'ghLinhas', { numero: n }).catch(() => [] as LinhaGh[]),
    );
  // Enquanto ha checagem rodando e a tela esta aberta, olha de novo a cada 15 segundos.
  createEffect(() => {
    if (!d.latest || resumo(d.latest) !== 'roda') return;
    const t = setTimeout(() => {
      if (!document.hidden) void refetch();
    }, 15_000);
    onCleanup(() => clearTimeout(t));
  });
  const faz = async (f: () => Promise<unknown>) => {
    vai(true);
    const ok = await tenta(f().then(() => true));
    vai(false);
    if (ok) {
      conta((n) => n + 1);
      p.mudou();
    }
    return ok;
  };
  const falas = createMemo(() =>
    [
      ...(d.latest?.comments ?? []).map((c) => ({ quem: c.author.login, t: c.body, q: c.createdAt, s: '' })),
      ...(d.latest?.reviews ?? [])
        .filter((r) => r.body || r.state !== 'COMMENTED')
        .map((r) => ({ quem: r.author.login, t: r.body, q: r.submittedAt, s: r.state })),
      ...(presos.latest ?? []).map((c) => ({
        quem: c.user.login,
        t: c.body,
        q: c.created_at,
        s: `${c.path}:${c.line ?? c.original_line ?? ''}`,
      })),
    ].sort((a, b) => +new Date(a.q) - +new Date(b.q)),
  );
  const SITUA: Record<string, string> = {
    APPROVED: 'aprovou',
    CHANGES_REQUESTED: 'pediu mudanças',
    DISMISSED: 'teve a revisão dispensada',
  };
  const pode = () => d.latest?.state === 'OPEN' && d.latest.mergeable !== 'CONFLICTING';
  const revisa = async (c: string) => {
    if (await faz(() => pj(aqui(), 'ghRevisar', { numero: p.n, como: c, texto: texto() || (c === 'aprovar' ? '' : 'Pedi mudanças.') })))
      escreve('');
  };
  const registro = async (c: ChecagemGh) => {
    const id = c.detailsUrl?.match(/runs\/(\d+)/)?.[1];
    if (!id) return void abreFora(c.detailsUrl ?? c.targetUrl ?? '');
    const t = await tenta(pj(aqui(), 'ghRegistro', { id: +id }));
    if (t !== undefined) poeLog({ nome: c.name ?? '', t: t || 'Sem registro de falha.' });
  };
  const [log, poeLog] = createSignal<{ nome: string; t: string } | null>(null);
  const manda = (t: string) => {
    const c = document.querySelector<HTMLTextAreaElement>('.conversa textarea');
    if (c) {
      c.value = t;
      c.dispatchEvent(new Event('input', { bubbles: true }));
      c.focus();
    }
  };
  return (
    <Show when={d.latest} fallback={<div class="espera">Lendo</div>}>
      {(x) => (
        <article class="pr">
          <header class="pr-cab">
            <div>
              <h1>
                {x().title} <span class="fraco">#{x().number}</span>
              </h1>
              <p class="linha-ramos">
                <span class="marca-ramo atual">{x().headRefName}</span>entra em<span class="marca-ramo">{x().baseRefName}</span>
                <span class="fraco sub">
                  {x().author.login}, {quando(x().updatedAt)}
                </span>
                <span class="num">
                  <span class="soma">+{x().additions}</span> <span class="tira">-{x().deletions}</span>
                </span>
              </p>
            </div>
            <Menu
              nome="Ações do pull request"
              itens={[
                {
                  nome: 'Trazer para esta pasta',
                  faz: () => void faz(() => pj(aqui(), 'ghAbrirAqui', { numero: p.n })).then(() => recarregaGit()),
                },
                { nome: 'Abrir no GitHub', faz: () => void abreFora(x().url!) },
                {
                  nome: 'Fechar sem juntar',
                  quente: true,
                  faz: async () => {
                    if ((await pergunta({ titulo: `Fechar o #${p.n}?`, sim: 'Fechar' })) !== null)
                      await faz(() => pj(aqui(), 'ghFechar', { numero: p.n }));
                  },
                },
              ]}
            />
          </header>
          <Escolha
            nome="Parte do pull request"
            opcoes={
              [
                ['conversa', 'Conversa'],
                ['arquivos', `Arquivos${x().files ? ` ${x().files!.length}` : ''}`],
                ['checagens', `Checagens${x().statusCheckRollup?.length ? ` ${x().statusCheckRollup!.length}` : ''}`],
              ] as const
            }
            valor={vista()}
            muda={ve}
          />
          <Show when={vista() === 'conversa'}>
            <div class="pr-falas">
              <Show when={x().body}>
                <div class="pr-fala">
                  <Marcado t={x().body!} />
                </div>
              </Show>
              <For each={falas()}>
                {(f) => (
                  <div class="pr-fala">
                    <p class="sub">
                      <b>{f.quem}</b>{' '}
                      <span class="fraco">
                        {SITUA[f.s] ?? f.s} {quando(f.q)}
                      </span>
                    </p>
                    <Show when={f.t}>
                      <Marcado t={f.t} />
                    </Show>
                    <Show when={f.s.includes(':')}>
                      <button
                        type="button"
                        class="elo sub"
                        onClick={() => manda(`Resolva este comentário do pull request, em ${f.s}:\n${f.t}`)}
                      >
                        Mandar para o agente
                      </button>
                    </Show>
                  </div>
                )}
              </For>
              <Show when={x().state === 'OPEN'}>
                <textarea
                  rows="3"
                  value={texto()}
                  onInput={(e) => escreve(e.currentTarget.value)}
                  aria-label="Comentário"
                  placeholder="Comentário"
                />
                <div class="acoes">
                  <Botao
                    compacto
                    disabled={indo() || !texto().trim()}
                    onClick={async () => {
                      if (await faz(() => pj(aqui(), 'ghComentar', { numero: p.n, texto: texto() }))) escreve('');
                    }}
                  >
                    Comentar
                  </Botao>
                  <Menu
                    nome="Revisar"
                    classe="leve"
                    desligado={indo()}
                    itens={[
                      { nome: 'Aprovar', icone: 'certo', faz: () => void revisa('aprovar') },
                      { nome: 'Pedir mudanças', icone: 'lapis', desligado: !texto().trim(), faz: () => void revisa('pedir') },
                    ]}
                  >
                    Revisar
                    <Icone n="baixo" t={13} />
                  </Menu>
                </div>
              </Show>
            </div>
          </Show>
          <Show when={vista() === 'arquivos'}>
            <Show when={dif.latest} fallback={<div class="espera">Lendo</div>}>
              <For each={dif.latest}>
                {(a) => (
                  <details class="dif" open={dif.latest!.length < 12}>
                    <summary>
                      <span class="cheio mono">{a.arquivo}</span>
                      <span class="num">
                        <span class="soma">+{a.mais}</span> <span class="tira">-{a.menos}</span>
                      </span>
                    </summary>
                    <div class="dif-linhas mono">
                      <For each={a.linhas}>
                        {(l) => {
                          const k = `${a.arquivo}:${l.nova}`;
                          return (
                            <>
                              <div class="dif-linha" data-tipo={l.tipo}>
                                <span class="num fraco">{l.velha ?? ''}</span>
                                <span class="num fraco">{l.nova ?? ''}</span>
                                <Show when={l.nova && x().state === 'OPEN'} fallback={<span />}>
                                  <button
                                    type="button"
                                    class="dif-mais"
                                    aria-label={`Comentar na linha ${l.nova}`}
                                    onClick={() => comentaNa(na() === k ? '' : k)}
                                  >
                                    +
                                  </button>
                                </Show>
                                <code>{l.t || ' '}</code>
                              </div>
                              <For each={(presos.latest ?? []).filter((c) => l.nova && c.path === a.arquivo && c.line === l.nova)}>
                                {(c) => (
                                  <div class="dif-fala">
                                    <b>{c.user.login}</b>
                                    <Marcado t={c.body} />
                                  </div>
                                )}
                              </For>
                              <Show when={na() === k}>
                                <form
                                  class="dif-fala"
                                  onSubmit={async (e) => {
                                    e.preventDefault();
                                    const t = new FormData(e.currentTarget).get('t') as string;
                                    if (
                                      t.trim() &&
                                      (await faz(() =>
                                        pj(aqui(), 'ghComentarLinha', { numero: p.n, arquivo: a.arquivo, linha: l.nova!, texto: t }),
                                      ))
                                    )
                                      comentaNa('');
                                  }}
                                >
                                  <textarea name="t" rows="2" aria-label="Comentário na linha" autofocus />
                                  <div class="acoes">
                                    <Botao compacto type="submit" disabled={indo()}>
                                      Comentar
                                    </Botao>
                                    <button type="button" class="leve" onClick={() => comentaNa('')}>
                                      Cancelar
                                    </button>
                                  </div>
                                </form>
                              </Show>
                            </>
                          );
                        }}
                      </For>
                    </div>
                  </details>
                )}
              </For>
            </Show>
          </Show>
          <Show when={vista() === 'checagens'}>
            <div class="checagens">
              <For each={x().statusCheckRollup ?? []} fallback={<p class="fraco">Nenhuma checagem.</p>}>
                {(c) => (
                  <div class="checagem">
                    <span class="ponto" data-como={como(c)} />
                    <span class="cheio">{c.name ?? c.context}</span>
                    <span classList={{ quente: como(c) === 'falhou', fraco: como(c) !== 'falhou' }}>{DIZ[como(c)]}</span>
                    <Show when={como(c) === 'falhou'}>
                      <button type="button" class="elo" onClick={() => void registro(c)}>
                        Ver erro
                      </button>
                    </Show>
                  </div>
                )}
              </For>
              <Show when={log()}>
                {(l) => (
                  <div class="registro">
                    <div class="acoes">
                      <b>{l().nome}</b>
                      <span class="folga" />
                      <Botao
                        compacto
                        onClick={() =>
                          manda(
                            `A checagem ${l().nome} falhou no pull request ${p.n}. Ache a causa e corrija:\n\n\`\`\`\n${l().t.slice(-6000)}\n\`\`\``,
                          )
                        }
                      >
                        Mandar para o agente
                      </Botao>
                      <button type="button" class="leve" onClick={() => poeLog(null)}>
                        Fechar
                      </button>
                    </div>
                    <pre>{l().t.slice(-20_000)}</pre>
                  </div>
                )}
              </Show>
            </div>
          </Show>
          <Show when={x().state === 'OPEN'} fallback={<p class="fraco">{x().state === 'MERGED' ? 'Já entrou.' : 'Fechado.'}</p>}>
            <footer class="pr-juntar">
              <span class="ponto" data-como={x().mergeable === 'CONFLICTING' ? 'falhou' : resumo(x())} />
              <span>
                {x().mergeable === 'CONFLICTING'
                  ? `Conflito com ${x().baseRefName}`
                  : resumo(x()) === 'falhou'
                    ? 'Uma checagem falhou'
                    : resumo(x()) === 'roda'
                      ? 'Checagens rodando'
                      : x().mergeStateStatus === 'BLOCKED'
                        ? 'Falta uma aprovação ou checagem'
                        : 'Pronto para entrar'}
              </span>
              <span class="folga" />
              <Show when={x().mergeable === 'CONFLICTING'}>
                <Botao
                  onClick={async () => {
                    if (await faz(() => pj(aqui(), 'ghAbrirAqui', { numero: p.n }))) {
                      await tenta(pj(aqui(), 'buscarRemoto', {}));
                      try {
                        await pj(aqui(), 'juntar', { ramo: `origin/${x().baseRefName}` });
                      } catch {
                        /* o conflito aparece em Versoes */
                      }
                      await recarregaGit();
                      (await import('./abas')).abreFerramenta('versoes');
                    }
                  }}
                >
                  Resolver aqui
                </Botao>
              </Show>
              <Show when={pode()}>
                <Show
                  when={resumo(x()) === 'passou' || resumo(x()) === 'pulou'}
                  fallback={
                    <Botao
                      disabled={indo() || !!x().autoMergeRequest}
                      onClick={() => void faz(() => pj(aqui(), 'ghJuntar', { numero: p.n, jeito: 'squash', quandoPassar: true }))}
                    >
                      {x().autoMergeRequest ? 'Entra quando passar' : 'Entrar quando passar'}
                    </Botao>
                  }
                >
                  <Botao
                    principal
                    disabled={indo()}
                    onClick={() => void faz(() => pj(aqui(), 'ghJuntar', { numero: p.n, jeito: 'squash', quandoPassar: false }))}
                  >
                    Juntar em {x().baseRefName}
                  </Botao>
                </Show>
                <Menu
                  nome="Outros jeitos de juntar"
                  itens={[
                    {
                      nome: 'Manter todas as versões (merge)',
                      faz: () => void faz(() => pj(aqui(), 'ghJuntar', { numero: p.n, jeito: 'merge', quandoPassar: false })),
                    },
                    {
                      nome: 'Refazer em cima (rebase)',
                      faz: () => void faz(() => pj(aqui(), 'ghJuntar', { numero: p.n, jeito: 'rebase', quandoPassar: false })),
                    },
                  ]}
                />
              </Show>
            </footer>
          </Show>
        </article>
      )}
    </Show>
  );
}

export default function Pedidos() {
  const [estado, poeEstado] = createSignal<'open' | 'merged' | 'closed'>('open'),
    [vez, conta] = createSignal(0),
    [qual, vai] = createSignal(0),
    [novo, abreNovo] = createSignal(false),
    [semLogin, poeSem] = createSignal(''),
    g = () => loja.git[aqui()];
  const [lista] = createResource(
    () => [aqui(), estado(), vez()] as const,
    async ([p, e]) => {
      poeSem('');
      try {
        const v = await pj(p, 'ghPedidos', { estado: e });
        if (!qual() || !v.some((x) => x.number === qual())) vai((v.find((x) => x.headRefName === g()?.branch) ?? v[0])?.number ?? 0);
        return v;
      } catch (x) {
        poeSem(String(x));
        return [];
      }
    },
  );
  createEffect(
    on(
      () => aqui(),
      () => {
        vai(0);
        abreNovo(false);
      },
      { defer: true },
    ),
  );
  return (
    <Show
      when={!semLogin()}
      fallback={
        <div class="espera">
          <p>{/Entre no GitHub/.test(semLogin()) ? 'Entre no GitHub para ver os pull requests.' : semLogin().replace('nao', 'não')}</p>
          <div class="acoes">
            <Show when={/Entre no GitHub/.test(semLogin())}>
              <Botao
                principal
                onClick={() => void abreTerminal({ nome: 'Entrar no GitHub', comando: 'gh auth login --web --git-protocol https' })}
              >
                Entrar
              </Botao>
            </Show>
            <Show when={/Instale/.test(semLogin())}>
              <Botao onClick={() => void abreFora('https://cli.github.com')}>Baixar o GitHub CLI</Botao>
            </Show>
            <Botao onClick={() => conta((n) => n + 1)}>Tentar de novo</Botao>
          </div>
        </div>
      }
    >
      <section class="pedidos">
        <div class="pedidos-lista">
          <div class="acoes">
            <Escolha
              nome="Quais"
              opcoes={
                [
                  ['open', 'Abertos'],
                  ['merged', 'Entraram'],
                  ['closed', 'Fechados'],
                ] as const
              }
              valor={estado()}
              muda={poeEstado}
            />
            <BotaoIcone n="recarrega" nome="Ler de novo" onClick={() => conta((n) => n + 1)} />
            <Show
              when={
                g()?.branch &&
                !g()?.solta &&
                !(lista.latest ?? []).some((p) => p.headRefName === g()!.branch) &&
                !['main', 'master'].includes(g()!.branch) &&
                estado() === 'open'
              }
            >
              <BotaoIcone n="mais" nome="Novo pull request" onClick={() => abreNovo(true)} />
            </Show>
          </div>
          <For each={lista.latest} fallback={<p class="fraco">{lista.loading ? 'Lendo' : 'Nenhum pull request.'}</p>}>
            {(p) => (
              <button
                type="button"
                class="pr-item"
                aria-pressed={qual() === p.number && !novo()}
                onClick={() => {
                  abreNovo(false);
                  vai(p.number);
                }}
              >
                <span class="ponto" data-como={resumo(p)} title={DIZ[resumo(p) as 'passou']} />
                <span class="lado-info">
                  <span class="duas">{p.title}</span>
                  <span class="fraco sub">
                    #{p.number} {p.author.login}, {quando(p.updatedAt)}
                    {p.isDraft ? ', rascunho' : ''}
                  </span>
                </span>
              </button>
            )}
          </For>
        </div>
        <div class="pedidos-um">
          <Show when={!novo()} fallback={<Criar fecha={() => abreNovo(false)} feito={() => conta((n) => n + 1)} />}>
            <Show when={qual()} keyed>
              {(n) => <Um n={n} mudou={() => conta((x) => x + 1)} />}
            </Show>
          </Show>
        </div>
      </section>
    </Show>
  );
}
void projeto;
void Icone;
