import { For } from 'solid-js';
import { abreTela, loja, muda, tenta } from './loja';
import { pede, type Cartao } from './ponte';
import { Botao, Gato } from './partes';
export default function Lembretes() {
  const some = (c: Cartao) => muda('avisos', (a) => a.filter((x) => x.id !== c.id));
  const feito = async (c: Cartao) => {
    some(c);
    const f = loja.quadro.colunas.find((x) => x.tipo === 'feito');
    if (f) await tenta(pede('quadro_mover', { cartao: c.id, coluna: f.id, antesDe: null }));
  };
  return (
    <div class="lembretes" aria-live="assertive">
      <For each={loja.avisos}>
        {(c) => (
          <div class="lembrete" role="alert">
            <Gato gato={0} vida="espera" lado={44} />
            <div class="lado-info">
              <button
                type="button"
                class="elo cheio"
                onClick={() => {
                  some(c);
                  if (loja.tela !== 'quadro') abreTela('quadro');
                }}
              >
                {c.titulo}
              </button>
              <span class="fraco sub">{c.hora ? `Agora, ${c.hora.slice(0, 5)}` : 'Para hoje'}</span>
            </div>
            <div class="acoes">
              <Botao
                compacto
                onClick={() => {
                  some(c);
                  void tenta(pede('quadro_adiar', { cartao: c.id, minutos: 10 }));
                }}
              >
                Adiar 10 min
              </Botao>
              <Botao compacto onClick={() => void feito(c)}>
                Feito
              </Botao>
            </div>
          </div>
        )}
      </For>
    </div>
  );
}
