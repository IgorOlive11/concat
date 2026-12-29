// Trazer do Orca: os projetos que ele conhece e as conversas do Claude Code de cada um.
import { createResource, createSignal, For, Show } from 'solid-js';
import { abreTela, falha, muda, recarrega, tenta } from './loja';
import { nucleo } from './ponte';
import { Botao } from './partes';

export default function Trazer() {
  const [achados] = createResource(() =>
      nucleo.orcaVer().catch((e) => {
        falha(e);
        return [];
      }),
    ),
    [fora, poeFora] = createSignal<string[]>([]),
    [indo, vai] = createSignal(false);
  const quais = () => (achados() ?? []).filter((a) => !a.tem && !fora().includes(a.pasta)),
    // Dois com o mesmo nome quase sempre sao o projeto e uma copia de trabalho dele: o caminho aparece para a pessoa decidir.
    repetido = (n: string) => (achados() ?? []).filter((a) => a.nome === n).length > 1;
  const traz = async () => {
    vai(true);
    const n = await tenta(
      nucleo.trazer(
        quais().map((a) => a.pasta),
        30,
      ),
    );
    vai(false);
    if (n === undefined) return;
    await recarrega();
    muda('aviso', n === 1 ? 'Uma conversa veio junto' : `${n} conversas vieram junto`);
    abreTela('projeto');
  };
  return (
    <section class="contas-pagina">
      <div class="contas-tela">
        <div class="cabecalho-tela">
          <h1>Trazer do Orca</h1>
          <Botao principal disabled={indo() || !quais().length} onClick={() => void traz()}>
            {indo() ? 'Trazendo' : quais().length === 1 ? 'Trazer 1 projeto' : `Trazer ${quais().length} projetos`}
          </Botao>
        </div>
        <div class="rotinas">
          <For
            each={achados()}
            fallback={<p class="fraco">{achados.loading ? 'Procurando' : 'Não achei projetos do Orca nesta máquina.'}</p>}
          >
            {(a) => (
              <label class="rotina">
                <input
                  type="checkbox"
                  disabled={a.tem}
                  checked={a.tem || !fora().includes(a.pasta)}
                  onChange={(e) => poeFora(e.currentTarget.checked ? fora().filter((x) => x !== a.pasta) : [...fora(), a.pasta])}
                />
                <span class="lado-info">
                  <strong class="cheio">{a.nome}</strong>
                  <span class="sub cheio" classList={{ quente: repetido(a.nome), fraco: !repetido(a.nome) }} title={a.pasta}>
                    {a.pasta}
                  </span>
                </span>
                <span class="num fraco">
                  <Show when={!a.tem} fallback="Já está aqui">
                    {a.conversas === 1 ? '1 conversa' : `${a.conversas} conversas`}
                  </Show>
                </span>
              </label>
            )}
          </For>
        </div>
      </div>
    </section>
  );
}
