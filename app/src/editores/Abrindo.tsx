// O arquivo ainda abrindo, ou o motivo de nao ter aberto e o que da para fazer. Uma peca so para todos os editores.
import { Show } from 'solid-js';
import { abas, fechaAba } from '../abas';
import { acentua, lugar, tenta } from '../loja';
import { Botao } from '../partes';
import { abreNoSistema } from '../ponte';

const SUMIU = /no such file|os error [23]\b|cannot find the (file|path)|não pode encontrar/i;
const ESTRAGADO =
  /\bzip\b|EOCD|invalid|malformed|corrupt|signature|magic|unexpected (end|eof)|not a (valid )?|truncated|xref|trailer|unsupported/i;
export function Abrindo(p: { caminho: string; erro?: string; deNovo: () => void }) {
  const nome = () => p.caminho.split('/').at(-1)!,
    sumiu = () => SUMIU.test(p.erro ?? '');
  /** O que deu errado, na lingua da pessoa. O detalhe do motor so aparece quando nao da para resumir. */
  const motivo = () => {
    const t = acentua(p.erro ?? '').replace(/^Não consegui abrir[^:]*: /, '');
    return ESTRAGADO.test(t) ? `Ele está estragado ou não é mesmo um arquivo .${nome().split('.').at(-1)}` : t;
  };
  const fecha = () => {
    const a = abas().find((x) => x.tipo === 'arquivo' && x.caminho === p.caminho);
    if (a) fechaAba(a.id);
  };
  return (
    <div class="espera abrindo" role="status">
      <Show when={p.erro} fallback={`Abrindo ${nome()}`}>
        <div>
          <strong>{sumiu() ? `${nome()} não está mais aqui` : `Não consegui abrir ${nome()}`}</strong>
          <Show when={!sumiu()}>
            <p>{motivo()}</p>
          </Show>
        </div>
        <div class="acoes">
          <Botao onClick={p.deNovo}>Tentar de novo</Botao>
          <Show when={!sumiu() && !lugar().maquina}>
            <button type="button" class="leve" onClick={() => void tenta(abreNoSistema(`${lugar().pasta}/${p.caminho}`))}>
              Abrir em outro programa
            </button>
          </Show>
          <button type="button" class="leve" onClick={fecha}>
            Fechar
          </button>
        </div>
      </Show>
    </div>
  );
}
