import { createEffect, createMemo, createResource, createSignal, For, on, Show } from 'solid-js';
import { aqui, abreThread, conversaCom, diz, falha, gosto, loja, mudaGosto } from './loja';
import { noGithub, abreFora, pj, type Etapa } from './ponte';
import { BotaoIcone, Icone, pergunta, quanto } from './partes';
import { escolheGato } from './Falas';
import { semRelato } from './Provas';

type Estado = Record<string, { como: 'roda' | 'passou' | 'falhou'; ms?: number; saida: string }>;
const [estados, poeEstado] = createSignal<Record<string, Estado>>({});
export default function Publicar() {
  const minhas = () => gosto().etapas?.[loja.projeto];
  const [achadas] = createResource(
    () => aqui(),
    async (p) => {
      try {
        const j = JSON.parse((await pj(p, 'ler', { caminho: 'package.json' })).texto ?? '{}').scripts ?? {};
        const v: Etapa[] = [];
        if (j.build) v.push({ nome: 'Compilar', comando: 'npm run build' });
        const t = (await pj(p, 'provas', {}))[0];
        if (t) v.push({ nome: 'Testar', comando: semRelato(t.comando) });
        if (j.deploy) v.push({ nome: 'Publicar', comando: 'npm run deploy' });
        return v;
      } catch {
        return [] as Etapa[];
      }
    },
  );
  const etapas = createMemo(() => minhas() ?? achadas.latest ?? []),
    guarda = (v: Etapa[]) => mudaGosto({ etapas: { ...gosto().etapas, [loja.projeto]: v } }),
    est = () => estados()[aqui()] ?? {},
    rodando = () => Object.values(est()).some((x) => x.como === 'roda'),
    [aberta, abre] = createSignal(''),
    [edita, poeEdita] = createSignal(false),
    [vez, conta] = createSignal(0);
  const github = () => !!noGithub(loja.git[aqui()]?.origem);
  const [exec] = createResource(
    () => (github() ? ([aqui(), vez()] as const) : null),
    ([p]) => pj(p, 'ghExecucoes', {}).catch(() => []),
  );
  createEffect(
    on(
      () => aqui(),
      () => {
        abre('');
        poeEdita(false);
      },
    ),
  );
  const roda = async (de = 0, so = false) => {
    const p = aqui(),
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
  const parou = () => etapas().find((e) => est()[e.nome]?.como === 'falhou');
  const passou = (r: { status: string; conclusion: string }) =>
    r.status !== 'completed' ? 'roda' : r.conclusion === 'success' ? 'passou' : r.conclusion === 'skipped' ? 'pulou' : 'falhou';
  const DESENHO = { passou: 'certo', falhou: 'fecha', roda: 'recarrega', pulou: 'menos', falta: 'menos' } as const;
  return (
    <section class="ferr">
      <header class="ferr-cab">
        <span class="cheio" classList={{ quente: !!parou() }} role="status">
          {rodando() ? 'Rodando' : pronta() ? 'Publicado' : parou() ? `Parou em ${parou()!.nome}` : ''}
        </span>
        <span class="folga" />
        <BotaoIcone
          n={edita() ? 'certo' : 'lapis'}
          nome={edita() ? 'Pronto' : 'Mudar etapas'}
          onClick={() => {
            if (!minhas()) void guarda(etapas());
            poeEdita(!edita());
          }}
        />
        <BotaoIcone
          n="roda"
          nome="Publicar: rodar as etapas"
          disabled={rodando() || !etapas().length || edita()}
          onClick={() => void roda()}
        />
      </header>
      <Show when={etapas().length || edita()} fallback={<p class="ferr-nada">Nenhuma etapa ainda</p>}>
        <For each={etapas()}>
          {(e, i) => {
            const x = () => est()[e.nome],
              como = () => (x()?.como ?? 'falta') as keyof typeof DESENHO;
            return (
              <Show
                when={!edita()}
                fallback={
                  <div class="ferr-lin ferr-edita">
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
                <div class="ferr-lin" data-como={como()}>
                  <button
                    type="button"
                    aria-expanded={x()?.saida ? aberta() === e.nome : undefined}
                    onClick={() => abre(aberta() === e.nome ? '' : e.nome)}
                  >
                    <Icone n={DESENHO[como()]} t={15} />
                    <span class="cheio">{e.nome}</span>
                    <code class="fraco cheio">{e.comando}</code>
                  </button>
                  <span class="ferr-faz">
                    <Show when={x()?.como === 'falhou'}>
                      <BotaoIcone n="gato" nome="Pedir ao agente para consertar" onClick={() => void conserta(e)} />
                    </Show>
                    <BotaoIcone n="roda" nome={`Rodar só ${e.nome}`} disabled={rodando()} onClick={() => void roda(i(), true)} />
                  </span>
                  <span class="num fraco sub">
                    {x()?.como === 'roda' ? 'Rodando' : x()?.ms !== undefined ? `${(x()!.ms! / 1000).toFixed(1)} s` : ''}
                  </span>
                </div>
                <Show when={aberta() === e.nome && x()?.saida}>
                  <pre class="ferr-erro">{x()!.saida.slice(-20_000)}</pre>
                </Show>
              </Show>
            );
          }}
        </For>
      </Show>
      <Show when={edita()}>
        <div class="ferr-lin">
          <button type="button" onClick={() => void guarda([...etapas(), { nome: 'Nova etapa', comando: '' }])}>
            <Icone n="mais" t={15} />
            Nova etapa
          </button>
        </div>
      </Show>
      <Show when={github() && !edita()}>
        <div class="ferr-lin ferr-grupo">
          <button type="button" onClick={() => conta((n) => n + 1)} title="Ler de novo">
            No GitHub
          </button>
        </div>
        <For each={exec.latest} fallback={<div class="ferr-lin fraco">{exec.loading ? 'Lendo' : 'Nada rodou ainda'}</div>}>
          {(r) => (
            <div class="ferr-lin" data-como={passou(r)}>
              <button type="button" title="Abrir no GitHub" onClick={() => void abreFora(r.url)}>
                <Icone n={DESENHO[passou(r)]} t={15} />
                <span class="cheio">{r.displayTitle}</span>
                <span class="fraco sub cheio">
                  {r.name}, {r.headBranch}
                </span>
              </button>
              <span class="fraco sub">{quanto(+new Date(r.createdAt) / 1000)}</span>
            </div>
          )}
        </For>
      </Show>
    </section>
  );
}
