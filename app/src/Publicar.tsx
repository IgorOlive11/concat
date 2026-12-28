import { createEffect, createMemo, createResource, createSignal, For, on, Show } from 'solid-js';
import { abreFerramenta } from './abas';
import { abreThread, conversaCom, diz, falha, gosto, loja, mudaGosto } from './loja';
import { abreFora, pj, type Etapa } from './ponte';
import { Botao, BotaoIcone, pergunta, quanto } from './partes';
import { escolheGato } from './Conversa';

type Estado = Record<string, { como: 'roda' | 'passou' | 'falhou'; ms?: number; saida: string }>;
const [estados, poeEstado] = createSignal<Record<string, Estado>>({});
export default function Publicar() {
  const minhas = () => gosto().etapas?.[loja.projeto];
  const [achadas] = createResource(
    () => loja.projeto,
    async (p) => {
      try {
        const j = JSON.parse((await pj(p, 'ler', { caminho: 'package.json' })).texto ?? '{}').scripts ?? {};
        const v: Etapa[] = [];
        if (j.build) v.push({ nome: 'Compilar', comando: 'npm run build' });
        const t = (await pj(p, 'provas', {}))[0];
        if (t) v.push({ nome: 'Testar', comando: t.comando.replace(/ --(json|reporter=json|test-reporter=tap)/, '') });
        if (j.deploy) v.push({ nome: 'Publicar', comando: 'npm run deploy' });
        return v;
      } catch {
        return [] as Etapa[];
      }
    },
  );
  const etapas = createMemo(() => minhas() ?? achadas.latest ?? []),
    guarda = (v: Etapa[]) => mudaGosto({ etapas: { ...gosto().etapas, [loja.projeto]: v } }),
    est = () => estados()[loja.projeto] ?? {},
    rodando = () => Object.values(est()).some((x) => x.como === 'roda'),
    [aberta, abre] = createSignal(''),
    [edita, poeEdita] = createSignal(false),
    [vez, conta] = createSignal(0);
  const github = () => loja.git[loja.projeto]?.origem?.includes('github.com');
  const [exec] = createResource(
    () => (github() ? ([loja.projeto, vez()] as const) : null),
    ([p]) => pj(p, 'ghExecucoes', {}).catch(() => []),
  );
  createEffect(
    on(
      () => loja.projeto,
      () => {
        abre('');
        poeEdita(false);
      },
    ),
  );
  const roda = async (de = 0, so = false) => {
    const p = loja.projeto,
      v = etapas().slice(de, so ? de + 1 : undefined),
      poe = (n: string, x: Estado[string]) => poeEstado((e) => ({ ...e, [p]: { ...e[p], [n]: x } }));
    if (!so)
      poeEstado((e) => ({ ...e, [p]: Object.fromEntries(Object.entries(e[p] ?? {}).filter(([n]) => !v.some((x) => x.nome === n))) }));
    for (const e of v) {
      if (/public|deploy|produ/i.test(e.nome) && (await pergunta({ titulo: `${e.nome} agora?`, texto: e.comando, sim: e.nome })) === null)
        return;
      poe(e.nome, { como: 'roda', saida: '' });
      try {
        const r = await pj(p, 'rodar', { comando: e.comando });
        poe(e.nome, { como: r.codigo ? 'falhou' : 'passou', ms: r.ms, saida: r.saida });
        if (r.codigo) {
          abre(e.nome);
          return;
        }
      } catch (x) {
        poe(e.nome, { como: 'falhou', saida: String(x) });
        return falha(x);
      }
    }
    conta((n) => n + 1);
  };
  const conserta = async (e: Etapa) => {
    try {
      const t = await conversaCom(
        'Infra',
        'Cuida de compilar, publicar e servidores',
        escolheGato('infra deploy servidor'),
        `${e.nome} falhou`,
      );
      await abreThread(t.id);
      await diz(
        t.id,
        `A etapa ${e.nome} falhou com \`${e.comando}\`. Ache a causa e conserte.\n\n\`\`\`\n${est()[e.nome].saida.slice(-6000)}\n\`\`\``,
      );
    } catch (x) {
      falha(x);
    }
  };
  const muda = (i: number, o: Partial<Etapa>) => void guarda(etapas().map((e, j) => (j === i ? { ...e, ...o } : e)));
  const pronta = () => etapas().length > 0 && etapas().every((e) => est()[e.nome]?.como === 'passou');
  return (
    <section class="tela-ed">
      <div class="cabecalho-tela">
        <h1>{pronta() ? 'Publicado' : 'Publicação'}</h1>
        <div class="acoes">
          <Botao
            onClick={() => {
              if (!minhas()) void guarda(etapas());
              poeEdita(!edita());
            }}
          >
            {edita() ? 'Pronto' : 'Mudar etapas'}
          </Botao>
          <Botao principal disabled={rodando() || !etapas().length || edita()} onClick={() => void roda()}>
            {rodando() ? 'Rodando' : 'Rodar etapas'}
          </Botao>
        </div>
      </div>
      <Show when={etapas().length || edita()} fallback={<p class="fraco">Diga as etapas para publicar este projeto.</p>}>
        <ol class="etapas">
          <For each={etapas()}>
            {(e, i) => {
              const x = () => est()[e.nome];
              return (
                <li data-como={x()?.como ?? 'falta'}>
                  <Show
                    when={!edita()}
                    fallback={
                      <div class="uma-linha">
                        <input value={e.nome} onChange={(v) => muda(i(), { nome: v.currentTarget.value })} aria-label="Nome da etapa" />
                        <input
                          class="mono"
                          value={e.comando}
                          onChange={(v) => muda(i(), { comando: v.currentTarget.value })}
                          aria-label="Comando"
                          spellcheck={false}
                        />
                        <BotaoIcone n="lixo" nome="Tirar etapa" onClick={() => void guarda(etapas().filter((_, j) => j !== i()))} />
                      </div>
                    }
                  >
                    <button
                      type="button"
                      class="etapa-nome"
                      aria-expanded={x()?.saida ? aberta() === e.nome : undefined}
                      onClick={() => abre(aberta() === e.nome ? '' : e.nome)}
                    >
                      <strong>{e.nome}</strong>
                      <code class="fraco cheio">{e.comando}</code>
                      <span class="num" classList={{ quente: x()?.como === 'falhou', fraco: x()?.como !== 'falhou' }}>
                        {x()?.como === 'roda'
                          ? 'Rodando'
                          : x()?.como === 'falhou'
                            ? 'Falhou'
                            : x()?.ms !== undefined
                              ? `${(x()!.ms! / 1000).toFixed(1)} s`
                              : ''}
                      </span>
                    </button>
                    <Botao compacto disabled={rodando()} onClick={() => void roda(i(), true)}>
                      Só esta
                    </Botao>
                  </Show>
                  <Show when={!edita() && aberta() === e.nome && x()?.saida}>
                    <div class="etapa-saida">
                      <pre class="saida">{x()!.saida.slice(-20_000)}</pre>
                      <Show when={x()!.como === 'falhou'}>
                        <div class="acoes">
                          <Botao compacto onClick={() => void conserta(e)}>
                            Mandar para o agente
                          </Botao>
                        </div>
                      </Show>
                    </div>
                  </Show>
                </li>
              );
            }}
          </For>
        </ol>
      </Show>
      <Show when={edita()}>
        <Botao onClick={() => void guarda([...etapas(), { nome: 'Nova etapa', comando: '' }])}>Nova etapa</Botao>
      </Show>
      <Show when={github()}>
        <div class="cabecalho-tela">
          <h2>GitHub Actions</h2>
          <BotaoIcone n="recarrega" nome="Ler de novo" onClick={() => conta((n) => n + 1)} />
        </div>
        <div class="checagens">
          <For each={exec.latest} fallback={<p class="fraco">{exec.loading ? 'Lendo' : 'Nenhuma execução.'}</p>}>
            {(r) => (
              <button type="button" class="checagem" onClick={() => void abreFora(r.url)}>
                <span
                  class="ponto"
                  data-como={
                    r.status !== 'completed'
                      ? 'roda'
                      : r.conclusion === 'success'
                        ? 'passou'
                        : r.conclusion === 'skipped'
                          ? 'pulou'
                          : 'falhou'
                  }
                />
                <span class="cheio">{r.displayTitle}</span>
                <span class="fraco sub cheio">
                  {r.name}, {r.headBranch}, {quanto(+new Date(r.createdAt) / 1000)}
                </span>
              </button>
            )}
          </For>
        </div>
      </Show>
      <button type="button" class="elo" onClick={() => abreFerramenta('versoes')}>
        Versões
      </button>
    </section>
  );
}
