import { createEffect, createMemo, createSignal, For, Match, on, Show, Switch } from 'solid-js';
import { atual, contaAtiva, contaLimitada, diz, loja, responde, rotuloCurtoConta, tenta, vivo } from './loja';
import { NOME_AGENTE, nucleo, type Linha } from './ponte';
import { Botao, estadoTexto, Gato, horaCurta, IconeAgente, Texto } from './partes';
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

function Fala(p: { l: Linha; nome: string; gato: number }) {
  return (
    <Switch fallback={<div class="nota aviso">{p.l.texto}</div>}>
      <Match when={p.l.de === 'voce'}>
        <div class="fala minha">
          <b>Você</b>
          <p>{p.l.texto}</p>
        </div>
      </Match>
      <Match when={p.l.de === 'agente'}>
        <div class="fala com-gato">
          <Gato gato={p.gato} lado={34} />
          <div class="fala-corpo">
            <b>{p.nome}</b>
            <Texto t={p.l.texto ?? ''} />
          </div>
        </div>
      </Match>
      <Match when={p.l.de === 'acao'}>
        <div class="nota">
          {VERBO[p.l.nome!] ?? p.l.nome} <code>{p.l.texto}</code>
        </div>
      </Match>
      <Match when={p.l.de === 'resposta'}>
        <div class="nota">
          {p.l.sim ? 'Você deixou' : 'Você recusou'} <code>{p.l.texto}</code>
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

export default function Conversa() {
  const t = () => atual()!;
  const [texto, escreve] = createSignal('');
  const [contas, abreContas] = createSignal(false);
  let rolo!: HTMLDivElement;
  let campo!: HTMLTextAreaElement;
  let colado = true;

  const v = () => vivo(t().id);
  // A acao so conta como feita se ninguem esta esperando por ela nem foi recusada.
  const linhas = createMemo(() => {
    const l = loja.linhas[t().id] ?? [];
    const espera = new Set(v().permissoes.map((p) => p.alvo));
    return l.filter(
      (x, i) =>
        !(
          x.de === 'acao' &&
          ((espera.has(x.texto) && i > l.length - 4) || (l[i + 1]?.de === 'resposta' && !l[i + 1]!.sim))
        ),
    );
  });
  const ocupado = () => ['trabalha', 'fala', 'espera'].includes(v().vida);
  const contaAtual = () => loja.estado.contas.find((c) => c.id === t().conta) ?? contaAtiva(t().agente);

  createEffect(
    on([() => linhas().length, () => v().pedaco, () => v().permissoes.length], () => {
      if (colado) rolo.scrollTop = rolo.scrollHeight;
    }),
  );
  createEffect(
    on(
      () => t().id,
      () => {
        colado = true;
        abreContas(false);
        campo.focus();
      },
    ),
  );

  const manda = async () => {
    const x = texto().trim();
    if (!x) return;
    escreve('');
    colado = true;
    if (!(await diz(t().id, x))) escreve(x);
  };

  return (
    <section class="conversa" aria-label={t().nome}>
      <header>
        <Gato gato={t().gato} vida={v().vida} lado={40} />
        <div class="conversa-tit">
          <h1>{t().nome}</h1>
          <Show when={t().papel}>
            <span class="fraco sub cheio">{t().papel}</span>
          </Show>
        </div>
        <span class="fraco estado-cab" classList={{ quente: v().vida === 'espera' }} role="status">
          {estadoTexto(v().vida)}
        </span>
      </header>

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
        <div class="coluna">
          <Show
            when={linhas().length || v().pedaco || v().permissoes.length}
            fallback={
              <div class="conversa-vazia">
                <Gato gato={t().gato} lado={68} />
                <p class="fraco">Escreva uma mensagem para começar com {t().nome}.</p>
              </div>
            }
          >
            <For each={linhas()}>{(l) => <Fala l={l} nome={t().nome} gato={t().gato} />}</For>
            <Show when={v().pedaco}>
              <div class="fala com-gato">
                <Gato gato={t().gato} vida="fala" lado={34} />
                <div class="fala-corpo">
                  <b>{t().nome}</b>
                  <Texto t={v().pedaco} />
                </div>
              </div>
            </Show>
            <For each={v().permissoes}>
              {(p) => (
                <div class="permissao" role="alertdialog" aria-label="Permissão">
                  <div>{QUER[p.nome!] ?? `Quer usar ${p.nome}`}</div>
                  <Show when={p.alvo}>
                    <pre>{p.alvo}</pre>
                  </Show>
                  <Show when={p.motivo}>
                    <p class="fraco">{p.motivo}</p>
                  </Show>
                  <div class="acoes">
                    <Botao principal onClick={() => responde(t().id, p, true)}>Deixar</Botao>
                    <Botao onClick={() => responde(t().id, p, false)}>Recusar</Botao>
                  </div>
                </div>
              )}
            </For>
          </Show>
        </div>
      </div>

      <div class="coluna pe">
        <Show when={contas()}>
          <div class="pe-pop">
            <UsoPopover fecha={() => abreContas(false)} emConversa={{ threadId: t().id, agenteAtual: t().agente }} />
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
            aria-label={`Mensagem para ${t().nome}`}
            placeholder="Mensagem"
          />
          <div class="barra">
            <button
              type="button"
              class="seletor-conta"
              aria-expanded={contas()}
              aria-label={`Agente e conta: ${NOME_AGENTE[t().agente]}, ${rotuloCurtoConta(contaAtual())}`}
              onClick={() => abreContas(!contas())}
            >
              <IconeAgente agente={t().agente} tamanho={15} />
              <span>{NOME_AGENTE[t().agente]}</span>
              <span class="cheio" classList={{ quente: contaLimitada(contaAtual()), fraco: !contaLimitada(contaAtual()) }}>
                {rotuloCurtoConta(contaAtual())}
              </span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M6 9l6 6 6-6" />
              </svg>
            </button>

            <Show
              when={ocupado()}
              fallback={
                <button type="submit" class="enviar-btn" aria-label="Enviar" title="Enviar" disabled={!texto().trim()}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M12 20V4M5 11l7-7 7 7" />
                  </svg>
                </button>
              }
            >
              <Botao compacto onClick={() => void tenta(nucleo.parar(t().id))}>Parar</Botao>
            </Show>
          </div>
        </form>
      </div>
    </section>
  );
}
