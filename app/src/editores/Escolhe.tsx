// O botao que traz uma imagem, som ou video: do projeto ou do computador.
import { createSignal, Show } from 'solid-js';
import { tipoMime } from '../abrir';
import { falha } from '../loja';
import { BotaoIcone, Itens } from '../partes';
import { pj } from '../ponte';
import { guardaMidia } from './midia';

export function Escolhe(p: {
  aceita: string;
  nome: string;
  n: 'imagem' | 'video' | 'som';
  escolheu: (caminhos: string[]) => void;
  projeto: string;
}) {
  let campo!: HTMLInputElement;
  const veio = async () => {
    try {
      const v: string[] = [];
      for (const f of campo.files ?? []) v.push(await guardaMidia(p.projeto, f.name, new Uint8Array(await f.arrayBuffer())));
      campo.value = '';
      if (v.length) p.escolheu(v);
    } catch (e) {
      falha(e);
    }
  };
  // O que ja esta no projeto vem primeiro; procurar no computador e a segunda opcao.
  const [aqui, poeAqui] = createSignal<string[] | null>(null);
  let botao!: HTMLSpanElement;
  const tipos = () => p.aceita.split(',').map((t) => t.replace('/*', '/'));
  const abre = async () => {
    const v = await pj(p.projeto, 'todos', {}).catch(() => [] as string[]);
    const serve = v.filter((c) => tipos().some((t) => tipoMime(c).startsWith(t))).slice(0, 40);
    if (serve.length) poeAqui(serve);
    else campo.click();
  };
  return (
    <span ref={botao}>
      <BotaoIcone n={p.n} nome={p.nome} aria-haspopup="menu" aria-expanded={!!aqui()} onClick={() => void abre()} />
      <input type="file" hidden multiple accept={p.aceita} ref={campo} onChange={() => void veio()} />
      <Show when={aqui()}>
        {(v) => (
          <Itens
            em={() => botao.getBoundingClientRect()}
            fecha={() => poeAqui(null)}
            itens={[
              { nome: 'Do computador', icone: 'pasta', faz: () => campo.click() },
              { nome: 'Do projeto', titulo: true, faz: () => {} },
              ...v().map((c) => ({ nome: c, faz: () => p.escolheu([c]) })),
            ]}
          />
        )}
      </Show>
    </span>
  );
}
