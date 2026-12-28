import { createMemo, createSignal, For, Show } from 'solid-js';
import { abaAtual, abreFerramenta, inicio, lembra, lembrado, NOMES, type TipoAba } from './abas';
import {
  abreTela,
  abreThread,
  atual,
  contaAtiva,
  contaLimitada,
  loja,
  novaConversa,
  oficios,
  orquestrador,
  projeto,
  recarrega,
  tenta,
  threads,
  vivo,
} from './loja';
import { Miniatura } from './Miniatura';
import { AGENTES, nucleo, type Oficio } from './ponte';
import { BotaoIcone, Divisa, estadoTexto, Gato, Icone, IconeAgente, Menu, pergunta, type NomeIcone } from './partes';
import { UsoPopover } from './UsoPopover';

const FERRAMENTAS: [TipoAba, NomeIcone][] = [
  ['specs', 'spec'],
  ['versoes', 'versoes'],
  ['pedidos', 'pedido'],
  ['provas', 'provas'],
  ['navegador', 'navegador'],
  ['banco', 'banco'],
  ['publicar', 'foguete'],
  ['atende', 'conversa'],
  ['painel', 'painel'],
];
const SEMPRE = 2;

function Agente(p: { o: Oficio }) {
  const minhas = createMemo(() => threads().filter((t) => t.oficio === p.o.id));
  const apaga = async () => {
    if (
      (await pergunta({
        titulo: `Tirar ${p.o.nome} do projeto?`,
        texto: minhas().length ? 'As conversas dele somem do Concat. Os arquivos ficam.' : undefined,
        sim: 'Tirar',
      })) === null
    )
      return;
    await tenta(nucleo.tirarOficio(p.o.id));
    await recarrega();
  };
  const muda = async (k: 'nome' | 'papel') => {
    const n = await pergunta({
      titulo: k === 'nome' ? 'Nome do agente' : 'O que ele faz',
      campo: k === 'nome' ? 'Nome' : 'O que ele faz',
      valor: p.o[k],
      sim: 'Salvar',
    });
    if (n !== null) {
      await tenta(nucleo.mudarOficio({ ...p.o, [k]: n }));
      await recarrega();
    }
  };
  return (
    <section class="oficio" aria-label={p.o.nome}>
      <div class="oficio-cab">
        <Gato
          gato={p.o.gato}
          vida={
            minhas()
              .map((t) => vivo(t.id).vida)
              .find(Boolean) ?? ''
          }
          lado={26}
        />
        <span class="cheio">{p.o.nome}</span>
        <BotaoIcone n="mais" nome={`Nova conversa com ${p.o.nome}`} onClick={() => void novaConversa(p.o.id)} />
        <Menu
          nome={`Ações de ${p.o.nome}`}
          itens={[
            { nome: 'Renomear', faz: () => void muda('nome') },
            { nome: 'Mudar o que ele faz', faz: () => void muda('papel') },
            { nome: 'Trocar gato', faz: () => abreTela('gatos') },
            { nome: 'Tirar do projeto', quente: true, faz: () => void apaga() },
          ]}
        />
      </div>
      <For each={minhas()}>
        {(t) => (
          <button type="button" class="fio" aria-pressed={t.id === loja.thread} onClick={() => void abreThread(t.id)}>
            <Miniatura t={t} />
            <span class="lado-info">
              <span class="cheio">{t.nome}</span>
              <span class="sub" classList={{ quente: vivo(t.id).vida === 'espera', fraco: vivo(t.id).vida !== 'espera' }}>
                {estadoTexto(vivo(t.id).vida) || 'Parada'}
              </span>
            </span>
          </button>
        )}
      </For>
    </section>
  );
}

export default function Lado(p: { uso: boolean; mudaUso: (v: boolean) => void }) {
  const [mais, abreMais] = createSignal(lembrado('concat.mais', false)),
    g = () => loja.git[loja.projeto],
    o = () => orquestrador();
  const conta = (t: TipoAba) => (t === 'versoes' ? new Set(g()?.mudancas.map((m) => m.caminho)).size || '' : ''),
    espera = () =>
      threads()
        .filter((t) => t.oficio === o()?.id)
        .some((t) => vivo(t.id).vida === 'espera');
  const resumo = createMemo(() =>
    AGENTES.filter((a) => loja.estado.tem[a])
      .slice(0, 3)
      .map((a) => {
        const c = contaAtiva(a);
        return { agente: a, lim: contaLimitada(c), pct: c?.usado ?? null };
      }),
  );
  return (
    <aside class="lado">
      <Divisa nome="Largura da lista" guarda="l-lado" padrao={272} min={210} max={440} />
      <nav class="lado-lista" aria-label="Projeto">
        <button type="button" class="nome" aria-pressed={!abaAtual() && loja.tela === 'projeto'} onClick={inicio}>
          <span class="cheio">{projeto()!.nome}</span>
          <Show when={projeto()!.maquina}>
            <span class="maquina" title={projeto()!.maquina!}>
              <Icone n="nuvem" t={14} />
              {projeto()!.maquina!.split('@').at(-1)}
            </span>
          </Show>
        </button>
        <button
          type="button"
          class="item"
          aria-pressed={atual()?.oficio === o()?.id || !loja.thread}
          onClick={() =>
            void abreThread(
              threads()
                .filter((t) => t.oficio === o()?.id)
                .at(-1)?.id ?? '',
            )
          }
        >
          <Gato gato={0} vida={espera() ? 'espera' : ''} lado={22} />
          <span class="cheio">Orquestrador</span>
          <Show when={espera()}>
            <span class="quente sub">Espera você</span>
          </Show>
        </button>
        <For each={FERRAMENTAS.slice(0, mais() ? undefined : SEMPRE)}>
          {([t, n]) => (
            <button
              type="button"
              class="item"
              aria-pressed={abaAtual()?.tipo === t && loja.tela === 'projeto'}
              onClick={() => abreFerramenta(t)}
            >
              <Icone n={n} t={18} />
              <span class="cheio">{NOMES[t]}</span>
              <span class="num fraco">{conta(t)}</span>
            </button>
          )}
        </For>
        <button
          type="button"
          class="item fraco"
          aria-expanded={mais()}
          onClick={() => {
            abreMais(!mais());
            lembra('concat.mais', mais());
          }}
        >
          <Icone n={mais() ? 'baixo' : 'lado'} t={18} />
          <span>{mais() ? 'Menos' : 'Mais'}</span>
        </button>
        <For each={oficios()}>{(x) => <Agente o={x} />}</For>
      </nav>
      <div class="lado-rodape">
        <Show when={p.uso}>
          <div class="lado-pop">
            <UsoPopover fecha={() => p.mudaUso(false)} />
          </div>
        </Show>
        <button type="button" class="uso-chip" aria-expanded={p.uso} onClick={() => p.mudaUso(!p.uso)}>
          <span class="fraco">Uso</span>
          <span class="uso-chips">
            <For each={resumo()}>
              {(r) => (
                <span class="uso-mini" classList={{ quente: r.lim }}>
                  <IconeAgente agente={r.agente} tamanho={14} />
                  <Show
                    when={r.lim}
                    fallback={
                      <Show when={r.pct !== null}>
                        <span class="num">{r.pct}%</span>
                      </Show>
                    }
                  >
                    <span>!</span>
                  </Show>
                </span>
              )}
            </For>
          </span>
        </button>
      </div>
    </aside>
  );
}
