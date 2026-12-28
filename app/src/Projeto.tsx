import { createMemo, createSignal, For, Show } from 'solid-js';
import { GATOS, pontos } from '../../tema/nucleo.js';
import { abreProjeto, abreThread, loja, projeto, recarrega, tenta, threads, vivo } from './loja';
import { AGENTES, INSTALAR_AGENTE, NOME_AGENTE, nucleo, type Agente } from './ponte';
import { Botao, estadoTexto, Gato, IconeAgente } from './partes';

/** O gato que mais combina com a funcao. Empate fica com o que ainda nao esta em uso. */
const escolheGato = (funcao: string) => {
  const usados = new Set(threads().map((t) => t.gato));
  let m = 0;
  let nota = -1;
  GATOS.forEach((g, i) => {
    const n = pontos(g, funcao) * 2 + (usados.has(i) ? 0 : 1) - (i === 0 ? 0.5 : 0);
    if (n > nota) { m = i; nota = n; }
  });
  return m;
};

function Novo(p: { fecha?: () => void }) {
  const primeiroInstalado = () => AGENTES.find((a) => loja.estado.tem[a]) ?? 'claude';
  const [nome, poeNome] = createSignal('');
  const [papel, poePapel] = createSignal('');
  const [agente, poeAgente] = createSignal<Agente>(primeiroInstalado());
  const g = createMemo(() => escolheGato(`${nome()} ${papel()}`));

  const cria = async (e: Event) => {
    e.preventDefault();
    const t = await tenta(nucleo.novaThread({ projeto: loja.projeto, agente: agente(), nome: nome(), papel: papel(), gato: g() }));
    if (t) {
      await recarrega();
      await abreThread(t.id);
    }
  };

  return (
    <form class="novo" onSubmit={cria}>
      <Gato gato={g()} lado={88} />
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
            <select
              aria-label="Provedor"
              value={agente()}
              onChange={(e) => poeAgente(e.currentTarget.value as Agente)}
            >
              <For each={AGENTES}>
                {(a) => (
                  <option value={a}>
                    {NOME_AGENTE[a]}{loja.estado.tem[a] ? '' : ' (não instalado)'}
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
        <Show when={!loja.estado.tem[agente()]}>
          <p class="quente sub">{INSTALAR_AGENTE[agente()]}</p>
        </Show>
      </div>
    </form>
  );
}

export default function Projeto() {
  const [novo, abreNovo] = createSignal(false);
  const escolhe = async () => {
    const p = await tenta(nucleo.escolherProjeto());
    if (p) {
      await recarrega();
      abreProjeto(p.id);
    }
  };

  return (
    <section class="projeto">
      <Show
        when={projeto()}
        fallback={
          <div class="vazio">
            <h1>Abra uma pasta para começar</h1>
            <Botao principal onClick={escolhe}>Escolher pasta</Botao>
          </div>
        }
      >
        {(p) => (
          <>
            <div class="cabecalho-tela">
              <h1>{p().nome}</h1>
              <Show when={threads().length && !novo()}>
                <Botao principal onClick={() => abreNovo(true)}>Novo agente</Botao>
              </Show>
            </div>
            <div class="agentes">
              <For each={threads()}>
                {(t) => (
                  <button type="button" class="cartao" onClick={() => abreThread(t.id)}>
                    <div class="cartao-topo">
                      <Gato gato={t.gato} vida={vivo(t.id).vida} lado={60} />
                      <span class="cartao-prov fraco">
                        <IconeAgente agente={t.agente} tamanho={14} />
                        {NOME_AGENTE[t.agente]}
                      </span>
                    </div>
                    <strong>{t.nome}</strong>
                    <span class="fraco sub">{t.papel || NOME_AGENTE[t.agente]}</span>
                    <span class="sub" classList={{ quente: vivo(t.id).vida === 'espera', fraco: vivo(t.id).vida !== 'espera' }}>
                      {estadoTexto(vivo(t.id).vida) || 'Pronto'}
                    </span>
                  </button>
                )}
              </For>
            </div>
            <Show when={novo() || !threads().length}>
              <Novo fecha={threads().length ? () => abreNovo(false) : undefined} />
            </Show>
          </>
        )}
      </Show>
    </section>
  );
}
