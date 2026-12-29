import { createMemo, createSignal, For, Show } from 'solid-js';
import { abreArquivo } from './abas';
import { abreProjeto, abreTela, aqui, loja, muda, novaConversa, projeto, projetos, recarrega, tenta } from './loja';
import { AGENTES, INSTALAR_AGENTE, NOME_AGENTE, nucleo, pj, type Agente } from './ponte';
import { Botao, Gato, IconeAgente, pergunta } from './partes';
import { escolheGato } from './Falas';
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

export function SemProjeto() {
  return (
    <section class="projeto">
      <div class="vazio">
        <h1>Abra uma pasta para começar</h1>
        <div class="acoes">
          <Botao principal onClick={() => void abrePasta()}>
            Escolher pasta
          </Botao>
          <Botao onClick={abreVps}>Abrir na VPS</Botao>
          <button type="button" class="elo" onClick={() => abreTela('trazer')}>
            Trazer do Orca
          </button>
        </div>
      </div>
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
