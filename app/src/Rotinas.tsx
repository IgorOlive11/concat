// Trabalho com hora marcada: o que fazer, em que projeto, quando e onde. Na VPS roda com o PC desligado.
import { createMemo, createSignal, For, onMount, Show } from 'solid-js';
import { abreThread, geral, loja, muda, orquestrador, projetos, recarregaRotinas, tenta } from './loja';
import { nomeDaMaquina, useMaquinas } from './Levar';
import { Botao, Icone, Interruptor, Menu, pergunta } from './partes';
import { nucleo, type Rotina } from './ponte';

const DIAS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'],
  NOMES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MODELOS: [string, string, string, number[]][] = [
  ['Resumo da manhã', 'Olhe o quadro e os projetos e diga o que vem primeiro hoje.', '08:20', [1, 2, 3, 4, 5]],
  ['Conferir o projeto', 'Rode os testes e procure o que quebrou desde ontem. Diga só o que precisa de mim.', '07:40', [1, 2, 3, 4, 5]],
  ['Fechar a semana', 'Junte o que foi feito esta semana, em tópicos curtos, e o que ficou para a próxima.', '17:10', [5]],
];
const quando = (r: Rotina) =>
  `${!r.dias.length || r.dias.length === 7 ? 'Todo dia' : r.dias.join() === '1,2,3,4,5' ? 'Dias úteis' : r.dias.map((d) => NOMES[d]).join(', ')}, às ${r.hora}`;
const proxima = (r: Rotina) => {
  if (!r.proxima || r.parada) return '';
  const d = new Date(r.proxima * 1000),
    h = new Date();
  const dias = Math.round((+new Date(d).setHours(0, 0, 0, 0) - +new Date(h).setHours(0, 0, 0, 0)) / 864e5);
  return `${dias === 0 ? 'hoje' : dias === 1 ? 'amanhã' : NOMES[d.getDay()]} às ${r.hora}`;
};

function Editar(p: { r: Rotina; fecha: () => void }) {
  const [r, poe] = createSignal({ ...p.r, dias: [...p.r.dias] }),
    [salvando, vai] = createSignal(false),
    maquinas = useMaquinas();
  const m = (o: Partial<Rotina>) => poe((x) => ({ ...x, ...o }));
  const pr = () => loja.estado.projetos.find((x) => x.id === r().projeto),
    // O agente geral cuida deste computador; e a VPS so sabe rodar sozinha o Claude Code.
    podeLonge = createMemo(
      () =>
        !!pr() &&
        !pr()!.geral &&
        !pr()!.maquina &&
        loja.estado.oficios.find((o) => o.projeto === r().projeto && o.orquestra)?.agente === 'claude' &&
        maquinas().length > 0,
    );
  const salva = async (e: Event) => {
    e.preventDefault();
    vai(true);
    const ok = await tenta(nucleo.guardarRotina({ ...r(), maquina: podeLonge() ? r().maquina || null : null }));
    vai(false);
    if (!ok) return;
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
      <Show when={podeLonge()}>
        <select
          class="config-escolha"
          aria-label="Onde roda"
          value={r().maquina ?? ''}
          onChange={(e) => m({ maquina: e.currentTarget.value || null })}
        >
          <option value="">Neste computador, com o Concat aberto</option>
          <For each={maquinas()}>{(x) => <option value={x}>Em {nomeDaMaquina(x)}, com o PC desligado</option>}</For>
        </select>
      </Show>
      <div class="acoes">
        <Botao principal type="submit" disabled={salvando() || !r().nome.trim() || !r().pedido.trim() || !r().hora}>
          {salvando() ? (r().maquina ? 'Enviando o projeto' : 'Salvando') : 'Salvar'}
        </Botao>
        <Botao onClick={p.fecha} disabled={salvando()}>
          Cancelar
        </Botao>
      </div>
    </form>
  );
}
export default function Rotinas() {
  const [edita, abre] = createSignal<Rotina | null>(null);
  const nova = (o: Partial<Rotina> = {}): Rotina => ({
    id: '',
    nome: '',
    projeto: orquestrador()?.agente === 'claude' ? loja.projeto : (geral()?.id ?? loja.projeto),
    pedido: '',
    hora: '08:20',
    dias: [1, 2, 3, 4, 5],
    parada: false,
    ...o,
  });
  // O que rodou na VPS chega quando a pessoa olha esta tela.
  onMount(() => {
    if (loja.rotinas.some((r) => r.maquina)) void nucleo.buscarRotinas().catch(() => {});
  });
  const roda = async (r: Rotina) => {
    const t = await tenta(nucleo.rotinaJa(r.id));
    if (t === undefined) return;
    if (t) void abreThread(t);
    else muda('aviso', `${r.nome} começou em ${nomeDaMaquina(r.maquina!)}. A conversa aparece aqui quando terminar.`);
  };
  const tira = async (r: Rotina) => {
    if ((await pergunta({ titulo: `Apagar “${r.nome}”?`, texto: 'As conversas que ele já fez ficam.', sim: 'Apagar' })) === null) return;
    await tenta(nucleo.tirarRotina(r.id)).then(recarregaRotinas);
  };
  const vistas = () => [...loja.rotinas].sort((a, b) => Number(a.parada) - Number(b.parada) || (a.proxima ?? 0) - (b.proxima ?? 0));
  return (
    <section class="contas-pagina">
      <div class="contas-tela">
        <div class="cabecalho-tela">
          <h1>Agendados</h1>
          <Show when={!edita() && loja.rotinas.length}>
            <Botao principal onClick={() => abre(nova())}>
              Agendar
            </Botao>
          </Show>
        </div>
        <Show when={edita()} keyed>
          {(r) => <Editar r={r} fecha={() => abre(null)} />}
        </Show>
        <Show when={!edita() && !loja.rotinas.length}>
          <div class="rotinas-modelos">
            <For each={MODELOS}>
              {([nome, pedido, hora, dias]) => (
                <button type="button" onClick={() => abre(nova({ nome, pedido, hora, dias }))}>
                  <strong>{nome}</strong>
                  <span class="fraco">{pedido}</span>
                  <span class="sub num">{quando({ dias, hora } as Rotina)}</span>
                </button>
              )}
            </For>
            <button type="button" class="vazio-rotina" onClick={() => abre(nova())}>
              <Icone n="mais" />
              <strong>Outro</strong>
            </button>
          </div>
        </Show>
        <div class="rotinas">
          <For each={vistas().filter((r) => r.id !== edita()?.id)}>
            {(r) => (
              <div class="rotina" classList={{ parada: r.parada }}>
                <div class="lado-info">
                  <strong class="cheio">{r.nome}</strong>
                  <span class="fraco sub cheio">
                    {quando(r)} · {loja.estado.projetos.find((p) => p.id === r.projeto)?.nome ?? 'projeto fechado'}
                    <Show when={r.maquina}>
                      {' '}
                      · <Icone n="nuvem" t={13} /> {nomeDaMaquina(r.maquina!)}
                    </Show>
                  </span>
                </div>
                <span class="sub num rotina-prox">{r.parada ? 'Pausado' : proxima(r) && `Próximo: ${proxima(r)}`}</span>
                <Show when={loja.estado.threads.some((t) => t.id === r.thread)}>
                  <Botao compacto onClick={() => void abreThread(r.thread!)}>
                    Ver o último
                  </Botao>
                </Show>
                <Interruptor
                  ligado={!r.parada}
                  texto=""
                  nome={r.parada ? `Ligar ${r.nome}` : `Pausar ${r.nome}`}
                  muda={(v) => void tenta(nucleo.guardarRotina({ ...r, parada: !v })).then(recarregaRotinas)}
                />
                <Menu
                  nome={`Ações de ${r.nome}`}
                  itens={[
                    { nome: 'Rodar agora', icone: 'roda', desligado: r.parada && !!r.maquina, faz: () => void roda(r) },
                    { nome: 'Mudar', icone: 'lapis', faz: () => abre(r) },
                    { nome: 'Apagar', icone: 'lixo', quente: true, faz: () => void tira(r) },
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
