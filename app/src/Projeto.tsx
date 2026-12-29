import { createMemo, createResource, createSignal, For, Show } from 'solid-js';
import { abreArquivo, lembra, lembrado } from './abas';
import { abreProjeto, abreTela, aqui, loja, muda, novaConversa, pedeFoco, projeto, projetos, recarrega, tenta } from './loja';
import { AGENTES, INSTALAR_AGENTE, NOME_AGENTE, nucleo, pj, type Agente } from './ponte';
import { Botao, Gato, Icone, IconeAgente, pergunta } from './partes';
import { escolheGato } from './Falas';
import { nomeDaMaquina, useMaquinas } from './Levar';
import { abreVps } from './Vps';

export const abrePasta = async () => {
  const p = await tenta(nucleo.escolherPasta());
  if (typeof p !== 'string') return;
  // Copia de trabalho do Orca ou outra pasta com o mesmo nome: diz antes, para a pessoa nao trabalhar no lugar errado.
  const nome = p.split(/[\\/]/).at(-1)!,
    igual = projetos().find((x) => x.nome.toLowerCase() === nome.toLowerCase() && x.pasta.toLowerCase() !== p.toLowerCase()),
    copia = /[\\/]orca[\\/]workspaces[\\/]/i.test(p);
  if (
    (igual || copia) &&
    (await pergunta({
      titulo: copia ? 'Esta é uma cópia de trabalho do Orca' : `Já existe outro ${nome}`,
      texto: igual ? `Aberto agora: ${igual.pasta}\nEsta pasta: ${p}` : p,
      sim: 'Abrir mesmo assim',
    })) === null
  )
    return;
  const n = await tenta(nucleo.abrirProjeto(p));
  if (n) {
    await recarrega();
    abreProjeto(n.id);
  }
};
export function Novo(p: { fecha?: () => void }) {
  const [nome, poeNome] = createSignal(''),
    [papel, poePapel] = createSignal(''),
    [agente, poeAgente] = createSignal<Agente>(AGENTES.find((a) => loja.estado.tem[a]) ?? 'claude'),
    [meu, poeMeu] = createSignal<number | null>(null),
    g = createMemo(() => meu() ?? escolheGato(`${nome()} ${papel()}`));
  const cria = async (e: Event) => {
    e.preventDefault();
    const t = await tenta(nucleo.novoOficio({ projeto: loja.projeto, agente: agente(), nome: nome(), papel: papel(), gato: g() }));
    if (t) {
      // O agente novo nasce com uma conversa vazia, que a primeira fala preenche.
      await recarrega();
      await tenta(nucleo.tirarThread(t.id));
      await recarrega();
      await novaConversa(t.oficio);
      p.fecha?.();
    }
  };
  return (
    <form class="novo" onSubmit={cria}>
      <button type="button" class="proposta-gato" aria-label="Trocar gato" title="Trocar gato" onClick={() => poeMeu((g() + 1) % 16)}>
        <Gato gato={g()} lado={56} />
      </button>
      <div class="campos">
        <input
          value={nome()}
          onInput={(e) => poeNome(e.currentTarget.value)}
          aria-label="Nome do agente"
          placeholder="Nome, como Back-end"
          autofocus
        />
        <textarea
          rows="2"
          value={papel()}
          onInput={(e) => poePapel(e.currentTarget.value)}
          aria-label="O que ele faz"
          placeholder="O que ele faz"
        />
        <div class="acoes">
          <label class="campo-select">
            <IconeAgente agente={agente()} tamanho={15} />
            <select aria-label="Provedor" value={agente()} onChange={(e) => poeAgente(e.currentTarget.value as Agente)}>
              <For each={AGENTES}>
                {(a) => (
                  <option value={a}>
                    {NOME_AGENTE[a]}
                    {loja.estado.tem[a] || projeto()?.maquina ? '' : ' (não instalado)'}
                  </option>
                )}
              </For>
            </select>
          </label>
          <span class="folga" />
          <Show when={p.fecha}>
            <Botao onClick={p.fecha}>Cancelar</Botao>
          </Show>
          <button type="submit" class="principal" disabled={!nome().trim()}>
            Criar agente
          </button>
        </div>
        <Show when={!loja.estado.tem[agente()] && !projeto()?.maquina}>
          <p class="quente sub">{INSTALAR_AGENTE[agente()]}</p>
        </Show>
      </div>
    </form>
  );
}

/** Projeto novo: a pessoa diz o nome, e a pasta e problema do app. E tambem a primeira tela de quem nao tem nenhum. */
export function NovoProjeto() {
  const [nome, poeNome] = createSignal(''),
    [instrucoes, poeInstrucoes] = createSignal(''),
    [arquivos, poeArquivos] = createSignal<string[]>([]),
    [maquina, poeMaquina] = createSignal(''),
    [dentro, poeDentro] = createSignal(lembrado('concat.projetos-em', '')),
    [padrao] = createResource(() => nucleo.ondeNasce().catch(() => '')),
    [indo, vai] = createSignal(false),
    maquinas = useMaquinas();
  const cria = async (e: Event) => {
    e.preventDefault();
    if (!nome().trim() || indo()) return;
    vai(true);
    const p = await tenta(
      nucleo.novoProjeto({
        nome: nome(),
        instrucoes: instrucoes(),
        arquivos: maquina() ? [] : arquivos(),
        dentro: dentro() || null,
        maquina: maquina() || null,
      }),
    );
    vai(false);
    if (!p) return;
    await recarrega();
    abreProjeto(p.id);
    pedeFoco();
  };
  const junta = async () => {
    const v = await tenta(nucleo.escolherArquivos());
    if (v?.length) poeArquivos((x) => [...new Set([...x, ...v])]);
  };
  // So aparece quando o Orca tem projeto que ainda nao esta aqui. Trouxe, some.
  const [doOrca] = createResource(() =>
    nucleo
      .orcaVer()
      .then((v) => v.filter((a) => !a.tem))
      .catch(() => []),
  );
  const trazDoOrca = async () => {
    const v = doOrca.latest!;
    if ((await pergunta({ titulo: 'Trazer do Orca', texto: v.map((a) => a.pasta).join('\n'), sim: 'Trazer' })) === null) return;
    const n = await tenta(
      nucleo.trazer(
        v.map((a) => a.pasta),
        30,
      ),
    );
    if (n === undefined) return;
    await recarrega();
    muda('aviso', n === 1 ? 'Uma conversa veio junto' : `${n} conversas vieram junto`);
    abreTela('projeto');
  };
  const outroLugar = async () => {
    const p = await tenta(nucleo.escolherPasta());
    if (typeof p !== 'string') return;
    poeDentro(p);
    lembra('concat.projetos-em', p);
  };
  return (
    <section class="projeto liso">
      <form class="nasce" onSubmit={cria}>
        <h1>Novo projeto</h1>
        <label class="campo-n">
          <span>Nome</span>
          <input value={nome()} onInput={(e) => poeNome(e.currentTarget.value)} spellcheck={false} autocomplete="off" autofocus />
        </label>
        <label class="campo-n">
          <span>Instruções para os agentes (opcional)</span>
          <textarea rows="4" value={instrucoes()} onInput={(e) => poeInstrucoes(e.currentTarget.value)} />
        </label>
        <Show when={!maquina()}>
          <div class="nasce-arquivos">
            <For each={arquivos()}>
              {(a) => (
                <span class="anexo" title={a}>
                  <span class="cheio">{a.split(/[\\/]/).at(-1)}</span>
                  <button
                    type="button"
                    class="aba-x"
                    aria-label={`Tirar ${a.split(/[\\/]/).at(-1)}`}
                    onClick={() => poeArquivos((x) => x.filter((y) => y !== a))}
                  >
                    <Icone n="fecha" t={13} />
                  </button>
                </span>
              )}
            </For>
            <button type="button" class="leve" onClick={() => void junta()}>
              <Icone n="arquivo" t={15} />
              Juntar arquivos
            </button>
          </div>
        </Show>
        <div class="nasce-onde">
          <Show when={maquinas().length}>
            <select class="config-escolha" aria-label="Onde fica" value={maquina()} onChange={(e) => poeMaquina(e.currentTarget.value)}>
              <option value="">Neste computador</option>
              <For each={maquinas()}>{(m) => <option value={m}>Em {nomeDaMaquina(m)}</option>}</For>
            </select>
          </Show>
          <Show when={!maquina()} fallback={<span class="mono fraco cheio">~/Projetos</span>}>
            <span class="mono fraco cheio" title={dentro() || padrao()}>
              {dentro() || padrao()}
            </span>
            <button type="button" class="elo sub" onClick={() => void outroLugar()}>
              Mudar
            </button>
          </Show>
        </div>
        <div class="acoes">
          <button type="submit" class="principal" disabled={!nome().trim() || indo()}>
            {indo() ? 'Criando' : 'Criar projeto'}
          </button>
          <Show when={projetos().length}>
            <button type="button" class="leve" onClick={() => abreTela('projeto')}>
              Cancelar
            </button>
          </Show>
        </div>
        <div class="nasce-ja">
          <span class="fraco">Já existe?</span>
          <button type="button" class="elo" onClick={() => void abrePasta()}>
            Abrir pasta
          </button>
          <button type="button" class="elo" onClick={abreVps}>
            Abrir na VPS
          </button>
          <Show when={doOrca.latest?.length}>
            <button type="button" class="elo" onClick={() => void trazDoOrca()}>
              {doOrca.latest!.length === 1 ? 'Trazer 1 do Orca' : `Trazer ${doOrca.latest!.length} do Orca`}
            </button>
          </Show>
        </div>
      </form>
    </section>
  );
}

export const tiraProjeto = async () => {
  const p = projeto()!;
  if (
    (await pergunta({ titulo: `Tirar ${p.nome} do Concat?`, texto: 'As conversas somem. A pasta fica como está.', sim: 'Tirar' })) === null
  )
    return;
  await tenta(nucleo.tirarProjeto(p.id));
  await recarrega();
  abreProjeto(projetos()[0]?.id ?? loja.estado.projetos[0]?.id ?? '');
};
export const renomeiaProjeto = async () => {
  const n = await pergunta({ titulo: 'Nome do projeto', campo: 'Nome', valor: projeto()!.nome, sim: 'Salvar' });
  if (n) await tenta(nucleo.renomearProjeto(loja.projeto, n)).then(recarrega);
};
/** O que todo agente le antes de trabalhar neste projeto. */
export const abreInstrucoes = async () => {
  const p = aqui(),
    raiz = await tenta(pj(p, 'listar', { dir: '' }));
  if (!raiz) return;
  const tem = ['AGENTS.md', 'CLAUDE.md'].find((n) => raiz.some((x) => x.nome === n));
  if (tem) return void abreArquivo(tem);
  if ((await pergunta({ titulo: 'Criar as instruções do projeto?', texto: 'AGENTS.md e CLAUDE.md', sim: 'Criar' })) === null) return;
  const poe = (caminho: string, texto: string) => tenta(pj(p, 'gravar', { caminho, texto, antes: null }).then(() => true));
  if ((await poe('AGENTS.md', `# ${projeto()!.nome}\n\n`)) && (await poe('CLAUDE.md', '@AGENTS.md\n'))) abreArquivo('AGENTS.md');
};
export const trazConversas = async () => {
  const n = await tenta(nucleo.trazerDoClaude(loja.projeto));
  if (n === undefined) return;
  await recarrega();
  muda('aviso', n ? (n === 1 ? 'Uma conversa veio junto' : `${n} conversas vieram junto`) : 'Nenhuma conversa nova para trazer');
};
