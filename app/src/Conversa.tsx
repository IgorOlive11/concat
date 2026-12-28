import { createEffect, createMemo, createSignal, For, Match, on, Show, Switch } from 'solid-js';
import { abre, abreArquivo, fechaAba } from './abas';
import { GATOS, pontos } from '../../tema/nucleo.js';
import {
  abreThread,
  atual,
  contaAtiva,
  contaLimitada,
  conversaDoOrquestrador,
  diz,
  loja,
  novaConversa,
  oficioDe,
  oficios,
  orquestrador,
  projeto,
  recarrega,
  responde,
  respondePergunta,
  rotuloCurtoConta,
  tenta,
  vivo,
} from './loja';
import { NOME_AGENTE, nucleo, type Evento, type Linha, type Thread } from './ponte';
import { Botao, BotaoIcone, estadoTexto, Gato, horaCurta, Icone, IconeAgente, Menu, pergunta, Texto } from './partes';
import { UsoPopover } from './UsoPopover';

const VERBO: Record<string, string> = {
  Bash: 'Rodou',
  Read: 'Leu',
  Edit: 'Mudou',
  Write: 'Escreveu',
  MultiEdit: 'Mudou',
  Grep: 'Procurou',
  Glob: 'Procurou',
  WebFetch: 'Abriu',
  WebSearch: 'Pesquisou',
};
const QUER: Record<string, string> = {
  Bash: 'Quer rodar',
  Edit: 'Quer mudar',
  Write: 'Quer escrever',
  MultiEdit: 'Quer mudar',
  WebFetch: 'Quer abrir',
  WebSearch: 'Quer pesquisar',
};
/** O gato que mais combina com a funcao. Empate fica com o que ainda nao esta em uso. */
export const escolheGato = (funcao: string) => {
  const usados = new Set(oficios().map((t) => t.gato));
  let m = 0,
    nota = -1;
  GATOS.forEach((g, i) => {
    const n = pontos(g, funcao) * 2 + (usados.has(i) ? 0 : 1) - (i === 0 ? 0.5 : 0);
    if (n > nota) {
      m = i;
      nota = n;
    }
  });
  return m;
};
const curto = (c: string) => {
  const r = (projeto()?.pasta ?? '').replaceAll('\\', '/'),
    x = c.replaceAll('\\', '/');
  return r && x.startsWith(r) ? x.slice(r.length).replace(/^\//, '') : x;
};
const conta = (p: Evento) => {
  let mais = 0,
    menos = 0;
  for (const m of p.mudancas ?? []) {
    for (const [a, b] of m.trocas) {
      menos += a ? a.split('\n').length : 0;
      mais += b ? b.split('\n').length : 0;
    }
    if (m.inteiro) mais += m.inteiro.split('\n').length;
    for (const l of m.remendo?.split('\n') ?? []) {
      if (/^\+(?!\+\+)/.test(l)) mais++;
      else if (/^-(?!--)/.test(l)) menos++;
    }
  }
  return { mais, menos };
};

function Proposta(p: { l: Linha; thread: string }) {
  const x = () => p.l.proposta!,
    fim = createMemo(() => (loja.linhas[p.thread] ?? []).find((l) => l.de === 'propostaFim' && l.id === p.l.id));
  const [gato, troca] = createSignal(escolheGato(`${x().nome} ${x().papel}`)),
    [indo, vai] = createSignal(false);
  const decide = async (sim: boolean) => {
    vai(true);
    const n = await tenta(nucleo.decidirProposta(p.thread, p.l.id!, sim, gato()));
    vai(false);
    await recarrega();
    if (n) await abreThread(n);
  };
  return (
    <div class="proposta">
      <button
        type="button"
        class="proposta-gato"
        aria-label="Trocar gato"
        title="Trocar gato"
        disabled={!!fim()}
        onClick={() => troca((gato() + 1) % GATOS.length)}
      >
        <Gato gato={gato()} lado={44} />
      </button>
      <div class="proposta-info">
        <strong>{x().nome}</strong>
        <span>{x().titulo}</span>
        <span class="fraco sub">{x().papel}</span>
      </div>
      <Show
        when={!fim()}
        fallback={
          <Show when={fim()!.sim} fallback={<span class="fraco sub">Recusada</span>}>
            <button type="button" class="elo" onClick={() => void abreThread(fim()!.conversa!)}>
              Abrir conversa
            </button>
          </Show>
        }
      >
        <div class="acoes">
          <Botao principal compacto disabled={indo()} onClick={() => void decide(true)}>
            Criar agente
          </Botao>
          <Botao compacto disabled={indo()} onClick={() => void decide(false)}>
            Agora não
          </Botao>
        </div>
      </Show>
    </div>
  );
}

function Fala(p: { l: Linha; nome: string; gato: number; thread: string }) {
  const edita = () => ['Edit', 'Write', 'MultiEdit', 'Read'].includes(p.l.nome ?? '') && !!p.l.texto;
  return (
    <Switch
      fallback={
        <Show when={p.l.de === 'aviso'}>
          <div class="nota aviso">{p.l.texto}</div>
        </Show>
      }
    >
      <Match when={p.l.de === 'voce'}>
        <div class="fala minha">
          <b>Você</b>
          <p>{p.l.texto}</p>
        </div>
      </Match>
      <Match when={p.l.de === 'agente'}>
        <div class="fala com-gato">
          <Gato gato={p.gato} lado={30} />
          <div class="fala-corpo">
            <b>{p.nome}</b>
            <Texto t={p.l.texto ?? ''} />
          </div>
        </div>
      </Match>
      <Match when={p.l.de === 'acao'}>
        <div class="nota">
          {VERBO[p.l.nome!] ?? p.l.nome}{' '}
          <Show when={edita()} fallback={<code>{p.l.texto}</code>}>
            <button type="button" class="elo mono" onClick={() => abreArquivo(curto(p.l.texto!.split(', ')[0]))}>
              {curto(p.l.texto!)}
            </button>
          </Show>
        </div>
      </Match>
      <Match when={p.l.de === 'resposta'}>
        <div class="nota">
          {p.l.sim ? 'Você deixou' : 'Você recusou'} <code>{curto(p.l.texto ?? '')}</code>
        </div>
      </Match>
      <Match when={p.l.de === 'escolha'}>
        <div class="fala minha">
          <span class="fraco sub">{p.l.nome}</span>
          <p>{p.l.texto}</p>
        </div>
      </Match>
      <Match when={p.l.de === 'proposta'}>
        <Proposta l={p.l} thread={p.thread} />
      </Match>
      <Match when={p.l.de === 'mandou'}>
        <div class="nota">
          Pediu para{' '}
          <button type="button" class="elo" onClick={() => void abreThread(p.l.id!)}>
            {p.l.nome}
          </button>
        </div>
      </Match>
      <Match when={p.l.de === 'troca'}>
        <div class="nota aviso">A conta acabou. Continuando em {p.l.texto}.</div>
      </Match>
      <Match when={p.l.de === 'limite'}>
        <div class="nota aviso">
          Todas as contas estão no limite{horaCurta(p.l.volta) && `. A primeira volta às ${horaCurta(p.l.volta)}`}.
        </div>
      </Match>
    </Switch>
  );
}

const abaDe = (p: Evento) => `mudanca:${p.id}`;
export const veMudanca = (t: Thread, p: Evento) =>
  abre({
    id: abaDe(p),
    tipo: 'mudanca',
    nome: curto(p.mudancas![0].arquivo).split('/').at(-1)!,
    caminho: curto(p.mudancas![0].arquivo),
    permissao: `${t.id}|${p.id}`,
  });
function Permissao(p: { t: Thread; e: Evento }) {
  const n = createMemo(() => conta(p.e)),
    tem = () => !!p.e.mudancas?.length;
  const decide = (sim: boolean) => {
    if (tem()) fechaAba(abaDe(p.e));
    responde(p.t.id, p.e, sim);
  };
  return (
    <div class="permissao" role="alertdialog" aria-label="Permissão">
      <div>{QUER[p.e.nome!] ?? `Quer usar ${p.e.nome}`}</div>
      <Show
        when={tem()}
        fallback={
          <Show when={p.e.alvo}>
            <pre>{p.e.alvo}</pre>
          </Show>
        }
      >
        <button type="button" class="mudou-arq" onClick={() => veMudanca(p.t, p.e)}>
          <Icone n="arquivo" />
          <span class="cheio">{p.e.mudancas!.map((m) => curto(m.arquivo)).join(', ')}</span>
          <span class="num">
            <span class="soma">+{n().mais}</span> <span class="tira">-{n().menos}</span>
          </span>
        </button>
      </Show>
      <Show when={p.e.motivo}>
        <p class="fraco">{p.e.motivo}</p>
      </Show>
      <div class="acoes">
        <Botao principal onClick={() => decide(true)}>
          {tem() ? 'Aceitar' : 'Deixar'}
        </Botao>
        <Botao onClick={() => decide(false)}>Recusar</Botao>
      </div>
    </div>
  );
}
function Pergunta(p: { t: Thread; e: Evento }) {
  const [texto, escreve] = createSignal('');
  return (
    <div class="permissao" role="alertdialog" aria-label="Pergunta">
      <div>{p.e.texto}</div>
      <Show when={p.e.opcoes?.length}>
        <div class="opcoes">
          <For each={p.e.opcoes}>
            {(o) => (
              <button type="button" onClick={() => respondePergunta(p.t.id, p.e, o)}>
                {o}
              </button>
            )}
          </For>
        </div>
      </Show>
      <form
        class="uma-linha"
        onSubmit={(e) => {
          e.preventDefault();
          if (texto().trim()) respondePergunta(p.t.id, p.e, texto().trim());
        }}
      >
        <input value={texto()} onInput={(e) => escreve(e.currentTarget.value)} aria-label="Outra resposta" placeholder="Outra resposta" />
        <BotaoIcone n="envia" nome="Responder" type="submit" />
      </form>
    </div>
  );
}

export default function Conversa() {
  const t = (): Thread | undefined => atual(),
    id = () => t()?.id ?? '',
    o = () => oficioDe(t()) ?? orquestrador(),
    nome = () => o()?.nome ?? 'Orquestrador',
    gato = () => o()?.gato ?? 0;
  const [texto, escreve] = createSignal(''),
    [contas, abreContas] = createSignal(false);
  let rolo!: HTMLDivElement,
    campo!: HTMLTextAreaElement,
    colado = true;
  const v = () => vivo(id());
  // A acao so conta como feita se ninguem esta esperando por ela nem foi recusada.
  const linhas = createMemo(() => {
    const l = loja.linhas[id()] ?? [],
      espera = new Set(v().permissoes.map((p) => p.alvo));
    return l.filter(
      (x, i) => !(x.de === 'acao' && ((espera.has(x.texto) && i > l.length - 4) || (l[i + 1]?.de === 'resposta' && !l[i + 1]!.sim))),
    );
  });
  const ocupado = () => ['trabalha', 'fala', 'espera'].includes(v().vida),
    agente = () => t()?.agente ?? o()?.agente ?? 'claude',
    contaAtual = () => loja.estado.contas.find((c) => c.id === t()?.conta) ?? contaAtiva(agente()),
    vazia = () => !linhas().length && !v().pedaco && !v().permissoes.length && !v().perguntas.length;
  const origem = () => loja.estado.threads.find((x) => x.id === t()?.origem),
    filhas = () => loja.estado.threads.filter((x) => x.origem === id() && id());
  createEffect(
    on([() => linhas().length, () => v().pedaco, () => v().permissoes.length, () => v().perguntas.length], () => {
      if (colado) rolo.scrollTop = rolo.scrollHeight;
    }),
  );
  createEffect(
    on(id, () => {
      colado = true;
      abreContas(false);
    }),
  );
  // A mudanca que espera a pessoa ja abre no meio da tela.
  createEffect(
    on(
      () => v().permissoes.find((p) => p.mudancas?.length)?.id,
      (x) => {
        const p = v().permissoes.find((y) => y.id === x);
        if (p && t()) veMudanca(t()!, p);
      },
    ),
  );
  const manda = async () => {
    const x = texto().trim();
    if (!x) return;
    escreve('');
    colado = true;
    let alvo = id();
    if (!alvo) {
      alvo = (await conversaDoOrquestrador()) ?? '';
      if (alvo) await abreThread(alvo);
    }
    if (!alvo || !(await diz(alvo, x))) escreve(x);
  };
  const renomeia = async () => {
    const n = await pergunta({ titulo: 'Nome da conversa', campo: 'Nome', valor: t()!.nome, sim: 'Salvar' });
    if (n) {
      await tenta(nucleo.mudarThread(id(), { nome: n }));
      await recarrega();
    }
  };
  const apaga = async () => {
    if (
      (await pergunta({ titulo: `Apagar “${t()!.nome}”?`, texto: 'A conversa some do Concat. Os arquivos ficam.', sim: 'Apagar' })) === null
    )
      return;
    await tenta(nucleo.tirarThread(id()));
    await abreThread('');
    await recarrega();
  };
  return (
    <aside class="conversa" aria-label={`Conversa com ${nome()}`}>
      <Divisa2 />
      <header>
        <div class="conversa-tit">
          <h1 class="cheio">{o()?.orquestra ? 'Orquestrador' : (t()?.nome ?? nome())}</h1>
          <Show when={origem()}>
            <button type="button" class="elo sub" onClick={() => void abreThread(origem()!.id)}>
              <Icone n="volta" t={13} />
              {oficioDe(origem())?.orquestra ? 'Orquestrador' : origem()!.nome}
            </button>
          </Show>
          <For each={filhas().slice(-2)}>
            {(f) => (
              <button type="button" class="elo sub" onClick={() => void abreThread(f.id)}>
                {f.nome}
                <Icone n="lado" t={13} />
              </button>
            )}
          </For>
        </div>
        <Show when={t()}>
          <Menu
            nome="Ações da conversa"
            itens={[
              { nome: 'Nova conversa', faz: () => void novaConversa(t()!.oficio) },
              { nome: 'Renomear', faz: () => void renomeia() },
              {
                nome: t()!.solto ? 'Perguntar antes de mudar arquivos' : 'Mudar arquivos sem perguntar',
                faz: () => void tenta(nucleo.mudarThread(id(), { solto: !t()!.solto })).then(recarrega),
              },
              {
                nome: 'Escolher modelo',
                faz: async () => {
                  const m = await pergunta({
                    titulo: 'Modelo',
                    texto: 'Vazio usa o padrão do agente.',
                    campo: ' ',
                    valor: t()!.modelo ?? '',
                    sim: 'Usar',
                  });
                  if (m !== null) await tenta(nucleo.mudarThread(id(), { modelo: m })).then(recarrega);
                },
              },
              { nome: 'Apagar', quente: true, faz: () => void apaga() },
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
      <div
        class="rolo"
        ref={rolo}
        role="log"
        tabindex="0"
        aria-label="Mensagens"
        onScroll={() => {
          colado = rolo.scrollHeight - rolo.scrollTop - rolo.clientHeight < 60;
        }}
      >
        <div class="falas" classList={{ vazia: vazia() }}>
          <Show when={vazia()}>
            <Gato gato={gato()} lado={84} />
          </Show>
          <For each={linhas()}>{(l) => <Fala l={l} nome={nome()} gato={gato()} thread={id()} />}</For>
          <Show when={v().pedaco}>
            <div class="fala com-gato">
              <Gato gato={gato()} vida="fala" lado={30} />
              <div class="fala-corpo">
                <b>{nome()}</b>
                <Texto t={v().pedaco} />
              </div>
            </div>
          </Show>
          <Show when={v().vida === 'trabalha' && !v().pedaco}>
            <div class="nota com-ponto" role="status">
              <Gato gato={gato()} vida="trabalha" lado={30} />
              {estadoTexto('trabalha')}
            </div>
          </Show>
          <For each={v().permissoes}>{(p) => <Permissao t={t()!} e={p} />}</For>
          <For each={v().perguntas}>{(p) => <Pergunta t={t()!} e={p} />}</For>
        </div>
      </div>
      <div class="pe">
        <Show when={contas() && t()}>
          <div class="pe-pop">
            <UsoPopover fecha={() => abreContas(false)} emConversa={{ threadId: id(), agenteAtual: agente() }} />
          </div>
        </Show>
        <form
          class="caixa"
          onSubmit={(e) => {
            e.preventDefault();
            void manda();
          }}
        >
          <textarea
            ref={campo}
            rows="2"
            value={texto()}
            onInput={(e) => escreve(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
                e.preventDefault();
                void manda();
              }
            }}
            aria-label={`Mensagem para ${nome()}`}
            placeholder="Mensagem"
          />
          <div class="barra">
            <button
              type="button"
              class="seletor-conta"
              disabled={!t()}
              aria-expanded={contas()}
              aria-label={`Agente e conta: ${NOME_AGENTE[agente()]}, ${rotuloCurtoConta(contaAtual())}`}
              onClick={() => abreContas(!contas())}
            >
              <IconeAgente agente={agente()} tamanho={15} />
              <span>{NOME_AGENTE[agente()]}</span>
              <span class="cheio" classList={{ quente: contaLimitada(contaAtual()), fraco: !contaLimitada(contaAtual()) }}>
                {projeto()?.maquina ?? rotuloCurtoConta(contaAtual())}
              </span>
              <Icone n="baixo" t={14} />
            </button>
            <Show when={ocupado()}>
              <BotaoIcone n="para" nome="Parar" onClick={() => void tenta(nucleo.parar(id()))} />
            </Show>
            <button type="submit" class="enviar-btn" aria-label="Enviar" title="Enviar" disabled={!texto().trim()}>
              <Icone n="envia" t={18} />
            </button>
          </div>
        </form>
      </div>
    </aside>
  );
}
import { Divisa } from './partes';
const Divisa2 = () => <Divisa nome="Largura da conversa" guarda="l-conversa" padrao={372} min={300} max={720} inverte />;
