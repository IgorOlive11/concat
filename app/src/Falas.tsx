// O que aparece no fio da conversa: falas, passos, permissoes, perguntas e propostas.
import { comMenu, copia } from './direito';
import { createMemo, createSignal, For, Match, Show, Switch } from 'solid-js';
import { GATOS, pontos } from '../../tema/nucleo.js';
import { abre, abreArquivo, abreFerramenta, fechaAba } from './abas';
import { comoAbre, FERRAMENTA, nomeVisivel } from './abrir';
import {
  abreThread,
  falha,
  loja,
  lugar,
  mudaProposto,
  oficios,
  recarrega,
  responde,
  respondePergunta,
  tenta,
  juntaNaMensagem,
  muda,
} from './loja';
import { Encaminha } from './Encaminha';
import { MudouDeLugar } from './Levar';
import { Marcado } from './Marcado';
import { mesmoNome, parecido } from './parecido';
import { nucleo, type Evento, type Linha, type Thread, pede } from './ponte';
import { Botao, BotaoIcone, Gato, horaCurta, Icone, type NomeIcone } from './partes';

/** Como cada ferramenta do agente vira uma frase: o que ele fez, o que ele quer fazer e o desenho. */
const FEZ: Record<string, [string, string, NomeIcone]> = {
  Bash: ['Rodou', 'Quer rodar', 'terminal'],
  PowerShell: ['Rodou', 'Quer rodar', 'terminal'],
  Read: ['Leu', 'Quer ler', 'arquivo'],
  Edit: ['Mudou', 'Quer mudar', 'lapis'],
  Write: ['Escreveu', 'Quer escrever', 'lapis'],
  MultiEdit: ['Mudou', 'Quer mudar', 'lapis'],
  NotebookEdit: ['Mudou', 'Quer mudar', 'lapis'],
  Grep: ['Procurou', 'Quer procurar', 'busca'],
  Glob: ['Procurou', 'Quer procurar', 'busca'],
  LS: ['Olhou a pasta', 'Quer olhar a pasta', 'pasta'],
  WebFetch: ['Abriu', 'Quer abrir', 'navegador'],
  WebSearch: ['Pesquisou', 'Quer pesquisar', 'busca'],
  Task: ['Pediu ajuda', 'Quer pedir ajuda', 'pessoas'],
  Agent: ['Pediu ajuda', 'Quer pedir ajuda', 'pessoas'],
  Skill: ['Usou uma habilidade', 'Quer usar uma habilidade', 'spec'],
  ExitPlanMode: ['Terminou o plano', 'O plano está pronto', 'spec'],
};
/** Trabalho interno do agente: nao diz nada para quem le. */
const CALADAS =
  /^(ToolSearch|TodoWrite|TodoRead|Task(Create|Update|List|Get|Output|Stop)|BashOutput|KillShell|EnterPlanMode|ExitPlanMode|mcp__concat__)/;
export const calada = (l: Linha) => l.de === 'acao' && CALADAS.test(l.nome ?? '');
/** `mcp__claude_ai_Gmail__search_threads` vira "Gmail, search threads". */
const deFora = (n: string) => {
  const m = n.match(/^mcp__(.+?)__(.+)$/);
  return m ? `${m[1].replace(/^claude_ai_/, '').replaceAll('_', ' ')}, ${m[2].replaceAll('_', ' ')}` : n;
};
const frase = (n = '', quer = false): [string, string, NomeIcone] => {
  const f = FEZ[n];
  return f ? [f[quer ? 1 : 0], '', f[2]] : [quer ? 'Quer usar' : 'Usou', deFora(n), 'ajustes'];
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
export const curto = (c: string) => {
  const r = lugar().pasta.replaceAll('\\', '/'),
    x = c.replaceAll('\\', '/');
  if (r && x.toLowerCase().startsWith(r.toLowerCase())) return x.slice(r.length).replace(/^\//, '');
  // O que foi feito numa copia continua sendo do projeto depois que ela volta.
  return x.replace(/^.*\/\.concat\/copias\/(?:[^/]+\/(?=[^/]+\/)|)[^/]+\//, '');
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
  const id = p.l.id!,
    // O projeto vem pelo nome; sem ele, e o desta conversa.
    onde = () => {
      const n = x().projeto?.trim().toLowerCase(),
        daqui = loja.estado.threads.find((t) => t.id === p.thread)?.projeto;
      return loja.estado.projetos.find((k) => (n ? k.nome.toLowerCase() === n || k.id === x().projeto?.trim() : k.id === daqui));
    },
    gente = () => loja.estado.oficios.filter((o) => o.projeto === onde()?.id),
    igual = () => gente().find((o) => !o.orquestra && mesmoNome(o.nome, x().nome)),
    perto = () => (igual() ? undefined : parecido(x().nome, gente())),
    gato = () => igual()?.gato ?? loja.propostos[id] ?? 0,
    [indo, vai] = createSignal(false);
  // Escolhe uma vez so: trocar de aba monta o cartao de novo, e a escolha depende de quem ja esta em uso.
  if (loja.propostos[id] === undefined) mudaProposto(id, escolheGato(`${x().nome} ${x().papel}`));
  const decide = async (sim: boolean, usa: string | null = null) => {
    vai(true);
    const n = await tenta(nucleo.decidirProposta(p.thread, id, sim, gato(), usa));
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
        disabled={!!fim() || !!igual()}
        onClick={() => mudaProposto(id, (gato() + 1) % GATOS.length)}
      >
        <Gato gato={gato()} lado={44} />
      </button>
      <div class="proposta-info">
        <strong>{x().nome}</strong>
        <span>{x().titulo}</span>
        <span class="fraco sub">{x().projeto ? `${x().papel} · ${x().projeto}` : x().papel}</span>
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
        <p class="sub">
          <Show
            when={perto()}
            fallback={igual() ? `Abre uma conversa nova com ${igual()!.nome}` : `Vai criar um agente em ${onde()?.nome ?? x().projeto}`}
          >
            {(o) => (
              <>
                Vai criar um agente em {onde()!.nome}. Já existe {o().nome}.{' '}
                <button type="button" class="elo" disabled={indo()} onClick={() => void decide(true, o().id)}>
                  Usar {o().nome}
                </button>
              </>
            )}
          </Show>
        </p>
        <div class="acoes">
          <Botao principal compacto disabled={indo()} onClick={() => void decide(true)}>
            {igual() ? 'Abrir conversa' : 'Criar agente'}
          </Botao>
          <Botao compacto disabled={indo()} onClick={() => void decide(false)}>
            Agora não
          </Botao>
        </div>
      </Show>
    </div>
  );
}

const ARQUIVOS = ['Edit', 'Write', 'MultiEdit', 'Read', 'NotebookEdit'];
const TESTA = /\b(npm (run )?test|npx (vitest|jest|playwright)|node --test|vitest|jest|pytest|cargo test|go test|bun test)\b/;
/** Uma coisa que o agente fez. Clicar mostra onde: o arquivo, os testes, a pagina. */
function Passo(p: { l: Linha }) {
  const f = () => frase(p.l.nome),
    alvo = () => p.l.texto ?? '',
    vai = () =>
      ARQUIVOS.includes(p.l.nome ?? '') && alvo()
        ? () => abreArquivo(curto(alvo().split(', ')[0]))
        : p.l.nome === 'Bash' && TESTA.test(alvo())
          ? () => abreFerramenta('provas')
          : undefined;
  const dentro = () => (
    <>
      <Icone n={f()[2]} />
      <span class="cheio">
        {f()[0]} {f()[1]}{' '}
        <Show when={alvo()}>
          <code>{curto(alvo()).replace(/\s+/g, ' ')}</code>
        </Show>
      </span>
    </>
  );
  return (
    <Show when={vai()} fallback={<div class="passo">{dentro()}</div>}>
      <button type="button" class="passo" title={alvo()} onClick={() => vai()!()}>
        {dentro()}
      </button>
    </Show>
  );
}
/** Passos seguidos viram uma linha so depois que ele segue em frente; os ultimos ficam a vista enquanto trabalha. */
export function Passos(p: { v: Linha[]; viva: boolean }) {
  const resumo = () => {
    const n = (r: string[]) => p.v.filter((l) => r.includes(l.nome ?? '')).length,
      diz = (q: number, um: string, varios: string) => (q ? [q === 1 ? um : `${q} ${varios}`] : []);
    const v = [
      ...diz(n(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']), 'mudou um arquivo', 'mudanças'),
      ...diz(n(['Bash', 'PowerShell']), 'rodou um comando', 'comandos'),
      ...diz(n(['Read', 'Grep', 'Glob', 'LS']), 'leu um arquivo', 'leituras'),
      ...diz(n(['WebFetch', 'WebSearch']), 'pesquisou', 'pesquisas'),
    ].join(', ');
    return v ? v[0].toUpperCase() + v.slice(1) : `${p.v.length} passos`;
  };
  return (
    <Show when={p.v.length > 3 && !p.viva} fallback={<For each={p.viva ? p.v.slice(-4) : p.v}>{(l) => <Passo l={l} />}</For>}>
      <details class="passos-juntos">
        <summary>
          <Icone n="lado" t={13} />
          {resumo()}
        </summary>
        <For each={p.v}>{(l) => <Passo l={l} />}</For>
      </details>
    </Show>
  );
}

const dita = (s?: number | null) =>
  s
    ? new Date(s * 1000).toDateString() === new Date().toDateString()
      ? horaCurta(s)
      : new Date(s * 1000).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    : '';
export function Anexos(p: { v: Linha['anexos']; tira?: (i: number) => void }) {
  return (
    <div class="anexos">
      <For each={p.v}>
        {(a, i) => (
          <span class="anexo" title={a.texto?.slice(0, 400) ?? a.nome}>
            <Show when={a.miniatura} fallback={<Icone n={a.texto ? 'codigo' : 'arquivo'} />}>
              <img src={a.miniatura} alt="" />
            </Show>
            <span class="cheio">{a.nome}</span>
            <Show when={p.tira}>
              <button type="button" aria-label={`Tirar ${a.nome}`} onClick={() => p.tira!(i())}>
                <Icone n="fecha" t={13} />
              </button>
            </Show>
          </span>
        )}
      </For>
    </div>
  );
}
const daFala = (l: Linha) =>
  comMenu(() => [
    { nome: 'Copiar a mensagem', icone: 'frente', faz: () => copia(l.texto ?? '') },
    {
      nome: 'Citar na mensagem',
      icone: 'conversa',
      faz: () => juntaNaMensagem({ nome: (l.texto ?? '').replace(/\s+/g, ' ').slice(0, 40), texto: l.texto ?? '' }),
    },
    {
      nome: 'Virar tarefa',
      icone: 'quadro',
      faz: () =>
        void tenta(pede('quadro_anotar', { texto: (l.texto ?? '').split('\n')[0].slice(0, 200), coluna: null })).then(
          (v) => v && muda('aviso', 'Foi para o quadro'),
        ),
    },
  ]);
/** A hora e o copiar: aparecem com o mouse ou o foco na fala. */
function Copia(p: { l: Linha }) {
  const [foi, poeFoi] = createSignal(false);
  return (
    <span class="fala-pe">
      <time>{dita(p.l.quando)}</time>
      <Show when={p.l.texto}>
        <BotaoIcone
          n={foi() ? 'certo' : 'frente'}
          nome="Copiar"
          onClick={async () => {
            await navigator.clipboard.writeText(p.l.texto!).catch(falha);
            poeFoi(true);
            setTimeout(() => poeFoi(false), 1500);
          }}
        />
      </Show>
    </span>
  );
}
export function Fala(p: { l: Linha; thread: string; deNovo?: () => void }) {
  return (
    <Switch>
      <Match when={p.l.de === 'aviso'}>
        <div class="nota aviso">
          <span>{p.l.texto}</span>
          <Show when={p.deNovo}>
            <Botao compacto onClick={p.deNovo}>
              Tentar de novo
            </Botao>
          </Show>
        </div>
      </Match>
      <Match when={p.l.de === 'voce'}>
        <div class="fala minha" ref={daFala(p.l)}>
          <Show when={p.l.anexos?.length}>
            <Anexos v={p.l.anexos} />
          </Show>
          <Show when={p.l.texto}>
            <p>{p.l.texto}</p>
          </Show>
          <Copia l={p.l} />
        </div>
      </Match>
      <Match when={p.l.de === 'agente'}>
        <div class="fala dele" ref={daFala(p.l)}>
          <Marcado t={p.l.texto ?? ''} />
          <Copia l={p.l} />
        </div>
      </Match>
      <Match when={p.l.de === 'arquivo'}>
        <button type="button" class="arquivo-feito" onClick={() => abreArquivo(p.l.texto!)}>
          <Icone n={FERRAMENTA[comoAbre({ caminho: p.l.texto! })][1]} t={20} />
          <span class="cheio">
            <strong>{nomeVisivel(p.l.texto!.split('/').at(-1)!)}</strong>
            <span class="fraco sub">{FERRAMENTA[comoAbre({ caminho: p.l.texto! })][0]}</span>
          </span>
          <span class="elo sub">Abrir</span>
        </button>
      </Match>
      <Match when={p.l.de === 'resposta'}>
        <div class="passo">
          <Icone n={p.l.sim ? 'certo' : 'fecha'} />
          <span class="cheio">
            {p.l.sim ? 'Você deixou' : 'Você recusou'} <code>{curto(p.l.texto ?? '').replace(/\s+/g, ' ')}</code>
          </span>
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
      <Match when={p.l.de === 'encaminha'}>
        <Encaminha l={p.l} thread={p.thread} />
      </Match>
      <Match when={p.l.de === 'mandou'}>
        <div class="nota">
          Pediu para{' '}
          <button type="button" class="elo" onClick={() => void abreThread(p.l.id!)}>
            {p.l.nome}
          </button>
        </div>
      </Match>
      <Match when={p.l.de === 'lugar'}>
        <MudouDeLugar l={p.l} />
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
    quem: t.oficio,
  });
export function Permissao(p: { t: Thread; e: Evento }) {
  const n = createMemo(() => conta(p.e)),
    tem = () => !!p.e.mudancas?.length,
    plano = () => p.e.nome === 'ExitPlanMode',
    f = () => frase(p.e.nome, true);
  const decide = (sim: boolean, sempre = false) => {
    if (tem()) fechaAba(abaDe(p.e));
    responde(p.t.id, p.e, sim, sempre);
  };
  return (
    <div class="permissao" role="alertdialog" aria-label="Permissão">
      <div>
        {f()[0]} {f()[1]}
      </div>
      <Switch
        fallback={
          <Show when={p.e.alvo}>
            <pre>{p.e.alvo}</pre>
          </Show>
        }
      >
        <Match when={plano()}>
          <Marcado t={p.e.alvo ?? ''} />
        </Match>
        <Match when={tem()}>
          <button type="button" class="mudou-arq" onClick={() => veMudanca(p.t, p.e)}>
            <Icone n="arquivo" />
            <span class="cheio">{p.e.mudancas!.map((m) => curto(m.arquivo)).join(', ')}</span>
            <span class="num">
              <span class="soma">+{n().mais}</span> <span class="tira">-{n().menos}</span>
            </span>
          </button>
        </Match>
      </Switch>
      <Show when={p.e.motivo}>
        <p class="fraco sub">{p.e.motivo}</p>
      </Show>
      <div class="acoes">
        <Botao principal onClick={() => decide(true)}>
          {plano() ? 'Seguir o plano' : tem() ? 'Aceitar' : 'Deixar'}
        </Botao>
        <Botao onClick={() => decide(false)}>{plano() ? 'Ajustar' : 'Recusar'}</Botao>
        <Show when={p.e.sempre && !plano()}>
          <button type="button" class="elo sub" onClick={() => decide(true, true)}>
            Sempre nesta conversa
          </button>
        </Show>
      </div>
    </div>
  );
}
export function Pergunta(p: { t: Thread; e: Evento }) {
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
