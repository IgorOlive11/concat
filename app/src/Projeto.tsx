import { createMemo, createSignal, For, Show } from 'solid-js';
import { abreProjeto, abreThread, loja, oficioDe, oficios, orquestrador, projeto, recarrega, tenta, threads, vivo } from './loja';
import { AGENTES, INSTALAR_AGENTE, NOME_AGENTE, nucleo, type Agente } from './ponte';
import { Botao, Dialogos, estadoTexto, Gato, IconeAgente, Menu, pergunta } from './partes';
import { escolheGato } from './Conversa';
import { Miniatura } from './Miniatura';
import { abreVps } from './Vps';
void Dialogos;

export const abrePasta = async () => {
  const p = await tenta(nucleo.escolherPasta());
  if (typeof p !== 'string') return;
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
      await recarrega();
      await abreThread(t.id);
      p.fecha?.();
    }
  };
  return (
    <form class="novo" onSubmit={cria}>
      <button type="button" class="proposta-gato" aria-label="Trocar gato" title="Trocar gato" onClick={() => poeMeu((g() + 1) % 16)}>
        <Gato gato={g()} lado={88} />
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
        </div>
      </div>
    </section>
  );
}

export default function Projeto() {
  const [novo, abreNovo] = createSignal(false),
    minhas = createMemo(() =>
      threads()
        .filter((t) => t.oficio !== orquestrador()?.id)
        .sort((a, b) => Number(vivo(b.id).vida === 'espera') - Number(vivo(a.id).vida === 'espera')),
    );
  const tira = async () => {
    if (
      (await pergunta({
        titulo: `Tirar ${projeto()!.nome} do Concat?`,
        texto: 'As conversas somem. A pasta fica como está.',
        sim: 'Tirar',
      })) === null
    )
      return;
    await tenta(nucleo.tirarProjeto(loja.projeto));
    await recarrega();
    abreProjeto(loja.estado.projetos[0]?.id ?? '');
  };
  const renomeia = async () => {
    const n = await pergunta({ titulo: 'Nome do projeto', campo: 'Nome', valor: projeto()!.nome, sim: 'Salvar' });
    if (n) {
      await tenta(nucleo.renomearProjeto(loja.projeto, n));
      await recarrega();
    }
  };
  return (
    <section class="projeto inicio">
      <div class="cabecalho-tela">
        <h1>{projeto()!.nome}</h1>
        <Menu
          nome="Ações do projeto"
          itens={[
            { nome: 'Renomear', faz: () => void renomeia() },
            { nome: 'Tirar do Concat', quente: true, faz: () => void tira() },
          ]}
        />
      </div>
      <div class="agentes">
        <For each={minhas()}>
          {(t) => (
            <button type="button" class="cartao" onClick={() => void abreThread(t.id)}>
              <Miniatura t={t} grande />
              <span class="cartao-gato">
                <Gato gato={oficioDe(t)?.gato ?? 0} vida={vivo(t.id).vida} lado={40} />
              </span>
              <strong>{oficioDe(t)?.nome}</strong>
              <span class="duas">{t.nome}</span>
              <span class="sub" classList={{ quente: vivo(t.id).vida === 'espera', fraco: vivo(t.id).vida !== 'espera' }}>
                {estadoTexto(vivo(t.id).vida) || 'Parada'}
              </span>
            </button>
          )}
        </For>
      </div>
      <Show
        when={novo() || (!oficios().length && !minhas().length)}
        fallback={
          <Botao principal onClick={() => abreNovo(true)}>
            Novo agente
          </Botao>
        }
      >
        <Novo fecha={oficios().length ? () => abreNovo(false) : undefined} />
      </Show>
    </section>
  );
}
