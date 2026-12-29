// O painel da conversa: as abertas em cima, o fio no meio e a caixa de escrever embaixo.
import { createEffect, createMemo, createResource, createSignal, For, on, onCleanup, onMount, Show } from 'solid-js';
import { abreArquivo } from './abas';
import { Conversas } from './Conversas';
import Compositor from './Compositor';
import { calada, Fala, Passos, Pergunta, Permissao, veMudanca } from './Falas';
import {
  aqui,
  abreThread,
  atual,
  deNovo,
  loja,
  mexida,
  muda,
  mudaRascunho,
  novaConversa,
  noGeral,
  oficioDe,
  oficios,
  orquestrador,
  pedeFoco,
  recarrega,
  tenta,
  threads,
  vivo,
} from './loja';
import { FaixaDoLugar } from './Levar';
import { Marcado } from './Marcado';
import { nucleo, pj, type Linha } from './ponte';
import { BotaoIcone, Divisa, estadoTexto, Gato, Icone, Menu, rodaDeLado } from './partes';

const MAX_ABERTAS = 8;
const duracao = (s: number) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}`);

/** Quanto tempo ele esta nisso. O relogio so existe enquanto o agente trabalha. */
function Trabalhando(p: { desde: number; texto: string }) {
  const [agora, anda] = createSignal(Date.now());
  const r = setInterval(() => anda(Date.now()), 1000);
  onCleanup(() => clearInterval(r));
  return (
    <span>
      {p.texto}
      <Show when={p.desde && agora() - p.desde > 3000}> há {duracao(Math.round((agora() - p.desde) / 1000))}</Show>
    </span>
  );
}
/** A especificacao que esta conversa escreve ou segue: os tres documentos e quanto ja foi feito. */
function Especificacao(p: { linhas: Linha[] }) {
  const nome = createMemo(
      () =>
        [...p.linhas]
          .reverse()
          .map((l) =>
            l.de === 'acao' && /^(Edit|Write|MultiEdit|Read)$/.test(l.nome ?? '')
              ? l.texto?.match(/\.concat[\\/]specs[\\/]([^\\/]+)[\\/]/)?.[1]
              : null,
          )
          .find(Boolean) ?? '',
    ),
    [vez, conta] = createSignal(0);
  createEffect(
    on(
      mexida,
      (m) => {
        if (m.caminhos.some((c) => c.startsWith('.concat/specs/'))) conta((n) => n + 1);
      },
      { defer: true },
    ),
  );
  const [s] = createResource(
    () => (nome() ? ([aqui(), nome(), vez()] as const) : null),
    ([pr, n]) => pj(pr, 'especificacao', { nome: n }).catch(() => null),
  );
  const partes = (): [string, string, string | null | undefined][] => [
    ['Requisitos', 'requisitos.md', s.latest?.requisitos],
    ['Desenho', 'desenho.md', s.latest?.desenho],
    ['Tarefas', 'tarefas.md', s.latest?.tarefasMd],
  ];
  const feitas = () => s.latest?.tarefas.filter((t) => t.feita).length ?? 0;
  return (
    <Show when={s.latest}>
      {(x) => (
        <div class="espec">
          <div class="espec-cab">
            <Icone n="spec" />
            <strong class="cheio">{x().requisitos?.match(/^#\s+(.+)/m)?.[1] ?? x().nome}</strong>
            <Show when={x().tarefas.length}>
              <span class="num fraco">
                {feitas()} de {x().tarefas.length}
              </span>
            </Show>
          </div>
          <Show when={x().tarefas.length}>
            <span class="uso largo" aria-hidden="true">
              <span style={{ transform: `scaleX(${feitas() / x().tarefas.length})` }} />
            </span>
          </Show>
          <div class="espec-docs">
            <For each={partes().filter((d) => d[2])}>
              {([n, a]) => (
                <button type="button" class="elo sub" onClick={() => abreArquivo(`.concat/specs/${x().nome}/${a}`)}>
                  {n}
                </button>
              )}
            </For>
          </div>
        </div>
      )}
    </Show>
  );
}

const NO_PROJETO = ['Explica este projeto', 'O que mudou por último?', 'Roda os testes e conserta o que falhar'];
/** Pasta que acabou de nascer: o comeco da frase, para a pessoa terminar. */
const DO_ZERO = ['Monta uma apresentação sobre ', 'Cria uma planilha para ', 'Faz um site para '];
const SUGESTOES = ['O que faço primeiro?', 'Organiza as minhas tarefas de hoje', 'O que ficou parado nos projetos?'];
function Vazia() {
  const todos = () => [orquestrador()!, ...oficios()].filter(Boolean),
    o = () => todos().find((x) => x.id === loja.oficioNovo) ?? todos()[0],
    [raiz] = createResource(
      () => !noGeral() && aqui(),
      (p) => pj(p, 'listar', { dir: '' }).catch(() => null),
    ),
    doZero = () => raiz()?.every((x) => /^(\.|AGENTS\.md$|CLAUDE\.md$)/.test(x.nome)),
    ideias = () => (noGeral() ? SUGESTOES : raiz.loading ? [] : doZero() ? DO_ZERO : NO_PROJETO);
  return (
    <div class="vazia">
      <Gato gato={o()?.gato ?? 0} lado={104} />
      <Show when={todos().length > 1} fallback={<strong>{o()?.nome}</strong>}>
        <div class="escolhe-agente" role="radiogroup" aria-label="Com quem falar">
          <For each={todos()}>
            {(x) => (
              <button type="button" role="radio" aria-checked={x.id === o()?.id} onClick={() => muda('oficioNovo', x.id)}>
                {x.nome}
              </button>
            )}
          </For>
        </div>
      </Show>
      <Show when={noGeral() || !threads().length}>
        <div class="sugestoes">
          <For each={ideias()}>
            {(s) => (
              <button
                type="button"
                onClick={() => {
                  mudaRascunho({ texto: s });
                  pedeFoco();
                }}
              >
                {s.trim()}
              </button>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}

type Pedaco = { passos: Linha[] } | { l: Linha };
export default function Conversa() {
  const t = atual,
    id = () => t()?.id ?? '',
    o = () => oficioDe(t()) ?? orquestrador(),
    gato = () => o()?.gato ?? 0,
    v = () => vivo(id());
  const [lista, abreLista] = createSignal(false),
    [noFim, poeNoFim] = createSignal(true);
  let rolo!: HTMLDivElement;
  // A acao so conta como feita se ninguem esta esperando por ela nem foi recusada.
  const linhas = createMemo(() => {
    const l = (loja.linhas[id()] ?? []).filter((x) => !calada(x)),
      espera = new Set(v().permissoes.map((p) => p.alvo));
    return l.filter(
      (x, i) =>
        !(x.de === 'acao' && ((espera.has(x.texto) && i > l.length - 4) || (l[i + 1]?.de === 'resposta' && !l[i + 1]!.sim))) &&
        // "Voce deixou" ja esta dito pelo passo que vem junto.
        !(x.de === 'resposta' && x.sim),
    );
  });
  const pedacos = createMemo<Pedaco[]>((antes) => {
    const v: Pedaco[] = [];
    for (const l of linhas()) {
      const u = v.at(-1);
      if (l.de !== 'acao') v.push({ l });
      else if (u && 'passos' in u) u.passos.push(l);
      else v.push({ passos: [l] });
    }
    // Reaproveita o que nao mudou, para so o novo aparecer com movimento.
    return v.map((x, i) => {
      const a = antes?.[i];
      if (!a) return x;
      if ('l' in x) return 'l' in a && a.l === x.l ? a : x;
      return 'passos' in a && a.passos.length === x.passos.length && a.passos[0] === x.passos[0] ? a : x;
    });
  });
  const ocupado = () => ['trabalha', 'fala', 'espera'].includes(v().vida),
    ultima = () => linhas().at(-1),
    // Parou por erro, ou a ultima fala e da pessoa e ninguem esta cuidando dela.
    parada = () => !!id() && !ocupado() && (ultima()?.erro || ultima()?.de === 'voce'),
    vazia = () => !linhas().length && !v().pedaco && !v().permissoes.length && !v().perguntas.length;
  const abertas = createMemo(() =>
    threads()
      .filter((x) => !x.arquivada)
      .sort((a, b) => Number(!!vivo(b.id).vida) - Number(!!vivo(a.id).vida) || (b.mexida ?? 0) - (a.mexida ?? 0))
      .slice(0, MAX_ABERTAS)
      .sort((a, b) => (a.id < b.id ? -1 : 1)),
  );
  const vaiAoFim = (suave = false) => rolo.scrollTo({ top: rolo.scrollHeight, behavior: suave ? 'smooth' : 'auto' });
  createEffect(
    on([() => linhas().length, () => v().pedaco, () => v().permissoes.length, () => v().perguntas.length], () => {
      if (noFim()) queueMicrotask(() => vaiAoFim());
    }),
  );
  createEffect(
    on(id, () => {
      poeNoFim(true);
      abreLista(false);
      queueMicrotask(() => vaiAoFim());
    }),
  );
  // A mudanca que espera a pessoa ja abre ao lado.
  createEffect(
    on(
      () => v().permissoes.find((p) => p.mudancas?.length)?.id,
      (x) => {
        const p = v().permissoes.find((y) => y.id === x);
        if (p && t()) veMudanca(t()!, p);
      },
    ),
  );
  const origem = () => loja.estado.threads.find((x) => x.id === t()?.origem);
  let fios!: HTMLDivElement;
  // A conversa aberta fica sempre a vista, tambem quando a coluna estreita.
  const mostraFio = () => fios.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  onMount(() => {
    const olha = new ResizeObserver(mostraFio);
    olha.observe(fios);
    onCleanup(() => olha.disconnect());
  });
  createEffect(on([id, () => abertas().length], () => requestAnimationFrame(mostraFio), { defer: true }));
  return (
    <aside class="conversa" aria-label={`Conversa com ${o()?.nome ?? 'o agente'}`}>
      <Divisa nome="Largura da conversa" guarda="l-conversa" padrao={400} min={320} max={760} inverte />
      <header>
        <BotaoIcone n="lista" nome="Conversas" aria-expanded={lista()} onClick={() => abreLista(!lista())} />
        <div class="fios" role="tablist" aria-label="Conversas abertas" ref={fios} onWheel={rodaDeLado}>
          <For each={abertas()}>
            {(x) => (
              <button
                type="button"
                role="tab"
                class="fio-aba"
                aria-selected={x.id === id()}
                title={x.nome}
                onClick={() => void abreThread(x.id)}
              >
                <Gato gato={oficioDe(x)?.gato ?? 0} vida={vivo(x.id).vida} lado={24} />
                <span class="cheio">{x.nome}</span>
                <Show when={vivo(x.id).vida === 'espera' || loja.novas.includes(x.id)}>
                  <i
                    class="nova-resposta"
                    classList={{ chama: vivo(x.id).vida === 'espera' }}
                    role="img"
                    aria-label={vivo(x.id).vida === 'espera' ? 'Espera você' : 'Resposta nova'}
                  />
                </Show>
              </button>
            )}
          </For>
        </div>
        <BotaoIcone n="mais" nome="Nova conversa" onClick={() => void novaConversa()} />
        <Show when={t()}>
          <Menu
            nome="Ações da conversa"
            itens={[
              origem() && { nome: `Voltar para ${origem()!.nome}`, icone: 'volta', faz: () => void abreThread(origem()!.id) },
              {
                nome: t()!.fixada ? 'Desafixar' : 'Fixar',
                icone: 'alfinete',
                faz: () => void tenta(nucleo.mudarThread(id(), { fixada: !t()!.fixada })).then(recarrega),
              },
              {
                nome: 'Arquivar',
                icone: 'caixa',
                faz: () =>
                  void tenta(nucleo.mudarThread(id(), { arquivada: true }))
                    .then(recarrega)
                    .then(() => abreThread('')),
              },
            ]}
          />
        </Show>
      </header>
      <Show when={v().longe}>
        <div class="faixa-aviso" role="status">
          <Icone n="nuvem" />
          Sem conexão com a VPS. O agente continua lá.
        </div>
      </Show>
      <FaixaDoLugar />
      <div class="conversa-meio">
        <Show when={lista()}>
          <Conversas fecha={() => abreLista(false)} />
        </Show>
        <div
          class="rolo"
          ref={rolo}
          role="log"
          tabindex="0"
          aria-label="Mensagens"
          onScroll={() => poeNoFim(rolo.scrollHeight - rolo.scrollTop - rolo.clientHeight < 60)}
        >
          <Show when={!vazia()} fallback={<Vazia />}>
            <div class="falas">
              <For each={pedacos()}>
                {(p, i) =>
                  'passos' in p ? (
                    <Passos v={p.passos} viva={ocupado() && i() === pedacos().length - 1} />
                  ) : (
                    <Fala l={p.l} thread={id()} deNovo={parada() && p.l === ultima() && p.l.erro ? () => void deNovo(id()) : undefined} />
                  )
                }
              </For>
              <Show when={v().pedaco}>
                <div class="fala dele">
                  <Marcado t={v().pedaco} />
                </div>
              </Show>
              <Especificacao linhas={linhas()} />
              <For each={v().permissoes}>{(p) => <Permissao t={t()!} e={p} />}</For>
              <For each={v().perguntas}>{(p) => <Pergunta t={t()!} e={p} />}</For>
              <Show when={ocupado() && v().vida !== 'espera'}>
                <div class="nota com-ponto" role="status">
                  <Gato gato={gato()} vida={v().vida} lado={30} />
                  <Trabalhando desde={v().desde} texto={estadoTexto(v().vida)} />
                </div>
              </Show>
              <Show when={parada() && ultima()?.de === 'voce'}>
                <button type="button" class="elo sub" onClick={() => void deNovo(id())}>
                  Tentar de novo
                </button>
              </Show>
            </div>
          </Show>
        </div>
        <Show when={!noFim() && !vazia()}>
          <button type="button" class="ao-fim" aria-label="Ir para o fim" title="Ir para o fim" onClick={() => vaiAoFim(true)}>
            <Icone n="desce" />
          </button>
        </Show>
      </div>
      <Compositor />
    </aside>
  );
}
