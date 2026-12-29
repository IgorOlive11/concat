// Trabalho com hora marcada: o que fazer, em que projeto, a que horas e em que dias.
import { createSignal, For, Show } from 'solid-js';
import { abreThread, loja, projetos, recarregaRotinas, geral, tenta } from './loja';
import { nucleo, type Rotina } from './ponte';
import { Botao, BotaoIcone, Interruptor, Menu } from './partes';

const DIAS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'],
  NOMES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const diz = (r: Rotina) =>
  `${!r.dias.length || r.dias.length === 7 ? 'Todo dia' : r.dias.join() === '1,2,3,4,5' ? 'Dias úteis' : r.dias.map((d) => NOMES[d]).join(', ')}, às ${r.hora}`;

function Editar(p: { r: Rotina; fecha: () => void }) {
  const [r, poe] = createSignal({ ...p.r, dias: [...p.r.dias] });
  const m = (o: Partial<Rotina>) => poe((x) => ({ ...x, ...o }));
  const salva = async (e: Event) => {
    e.preventDefault();
    if (!(await tenta(nucleo.guardarRotina(r())))) return;
    await recarregaRotinas();
    p.fecha();
  };
  return (
    <form class="campos rotina-ed" onSubmit={salva}>
      <input value={r().nome} onInput={(e) => m({ nome: e.currentTarget.value })} aria-label="Nome" placeholder="Nome" autofocus />
      <textarea
        rows="4"
        value={r().pedido}
        onInput={(e) => m({ pedido: e.currentTarget.value })}
        aria-label="O que fazer"
        placeholder="O que fazer"
      />
      <div class="linha-form">
        <select aria-label="Projeto" value={r().projeto} onChange={(e) => m({ projeto: e.currentTarget.value })}>
          <For each={[geral()!, ...projetos()].filter(Boolean)}>{(x) => <option value={x.id}>{x.nome}</option>}</For>
        </select>
        <input type="time" value={r().hora} onInput={(e) => m({ hora: e.currentTarget.value })} aria-label="Hora" required />
        <span class="escolha dias" aria-label="Dias">
          <For each={DIAS}>
            {(d, i) => (
              <button
                type="button"
                aria-label={NOMES[i()]}
                aria-pressed={r().dias.includes(i())}
                onClick={() => m({ dias: r().dias.includes(i()) ? r().dias.filter((x) => x !== i()) : [...r().dias, i()].sort() })}
              >
                {d}
              </button>
            )}
          </For>
        </span>
      </div>
      <div class="acoes">
        <button class="principal" disabled={!r().nome.trim() || !r().pedido.trim() || !r().hora}>
          Salvar
        </button>
        <Botao onClick={p.fecha}>Cancelar</Botao>
      </div>
    </form>
  );
}
export default function Rotinas() {
  const [edita, abre] = createSignal<Rotina | null>(null);
  const nova = (): Rotina => ({ id: '', nome: '', projeto: loja.projeto, pedido: '', hora: '08:30', dias: [1, 2, 3, 4, 5], parada: false });
  return (
    <section class="contas-pagina">
      <div class="contas-tela">
        <div class="cabecalho-tela">
          <h1>Agendados</h1>
          <Show when={!edita()}>
            <Botao principal onClick={() => abre(nova())}>
              Agendar
            </Botao>
          </Show>
        </div>
        <Show when={edita()} keyed>
          {(r) => <Editar r={r} fecha={() => abre(null)} />}
        </Show>
        <div class="rotinas">
          <For each={loja.rotinas.filter((r) => r.id !== edita()?.id)}>
            {(r) => (
              <div class="rotina" classList={{ parada: r.parada }}>
                <div class="lado-info">
                  <strong class="cheio">{r.nome}</strong>
                  <span class="fraco sub cheio">
                    {diz(r)} · {loja.estado.projetos.find((p) => p.id === r.projeto)?.nome}
                  </span>
                </div>
                <Show when={loja.estado.threads.some((t) => t.id === r.thread)}>
                  <BotaoIcone n="conversa" nome="Ver a última vez" onClick={() => void abreThread(r.thread!)} />
                </Show>
                <Interruptor
                  ligado={!r.parada}
                  texto=""
                  muda={(v) => void tenta(nucleo.guardarRotina({ ...r, parada: !v })).then(recarregaRotinas)}
                />
                <Menu
                  nome={`Ações de ${r.nome}`}
                  itens={[
                    { nome: 'Mudar', icone: 'lapis', faz: () => abre(r) },
                    { nome: 'Apagar', icone: 'lixo', quente: true, faz: () => void tenta(nucleo.tirarRotina(r.id)).then(recarregaRotinas) },
                  ]}
                />
              </div>
            )}
          </For>
        </div>
      </div>
    </section>
  );
}
