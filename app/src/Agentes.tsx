// Os agentes do projeto na lateral, com as conversas de cada um: quem trabalha, quem espera e quem terminou.
import { createMemo, createSignal, For, Show } from 'solid-js';
import { lembra, lembrado } from './abas';
import { Fio } from './Fio';
import { abreTela, loja, novaConversa, oficios, orquestrador, recarrega, tenta, threads, vivo } from './loja';
import { BotaoIcone, Divisa, Gato, Icone, Menu, pergunta } from './partes';
import { nucleo, type Oficio } from './ponte';
import { Novo } from './Projeto';

const POUCAS = 3;
function Um(p: { o: Oficio }) {
  const [todas, veTodas] = createSignal(false);
  const minhas = createMemo(() =>
    threads()
      .filter((t) => t.oficio === p.o.id && !t.arquivada)
      .sort((a, b) => Number(!!b.fixada) - Number(!!a.fixada) || (b.mexida ?? 0) - (a.mexida ?? 0)),
  );
  // O que esta vivo, aberto ou com resposta nova nunca fica escondido.
  const vistas = createMemo(() =>
    minhas().filter((t, i) => todas() || i < POUCAS || t.id === loja.thread || vivo(t.id).vida || loja.novas.includes(t.id)),
  );
  const vida = () => {
    const v = minhas().map((t) => vivo(t.id).vida);
    return v.includes('espera') ? 'espera' : (v.find(Boolean) ?? '');
  };
  const muda = async (k: 'nome' | 'papel') => {
    const n = await pergunta({
      titulo: k === 'nome' ? 'Nome do agente' : 'O que ele faz',
      campo: k === 'nome' ? 'Nome' : 'O que ele faz',
      valor: p.o[k],
      sim: 'Salvar',
    });
    if (n !== null) await tenta(nucleo.mudarOficio({ ...p.o, [k]: n })).then(recarrega);
  };
  const tira = async () => {
    if (
      (await pergunta({
        titulo: `Tirar ${p.o.nome} do projeto?`,
        texto: 'As conversas dele somem do Concat. Os arquivos ficam.',
        sim: 'Tirar',
      })) === null
    )
      return;
    await tenta(nucleo.tirarOficio(p.o.id)).then(recarrega);
  };
  return (
    <section aria-label={p.o.nome}>
      <div class="fio-c agente" data-menu>
        <button type="button" title={p.o.papel || p.o.nome} onClick={() => void novaConversa(p.o.id)}>
          <Gato gato={p.o.gato} vida={vida()} lado={26} />
          <span class="cheio">{p.o.nome}</span>
        </button>
        <BotaoIcone n="mais" nome={`Nova conversa com ${p.o.nome}`} onClick={() => void novaConversa(p.o.id)} />
        <Menu
          nome={`Ações de ${p.o.nome}`}
          itens={[
            { nome: 'Nova conversa', icone: 'conversa', faz: () => void novaConversa(p.o.id) },
            { nome: 'Renomear', icone: 'lapis', faz: () => void muda('nome') },
            { nome: 'Mudar o que ele faz', icone: 'texto', faz: () => void muda('papel') },
            { nome: 'Trocar gato', icone: 'imagem', faz: () => abreTela('gatos') },
            !p.o.orquestra && { nome: 'Tirar do projeto', icone: 'lixo', quente: true, faz: () => void tira() },
          ]}
        />
      </div>
      <div class="agente-fios">
        <For each={vistas()}>{(t) => <Fio t={t} semGato />}</For>
        <Show when={vistas().length < minhas().length || todas()}>
          <button type="button" class="elo sub" onClick={() => veTodas(!todas())}>
            {todas() ? 'Menos' : `Mais ${minhas().length - vistas().length}`}
          </button>
        </Show>
      </div>
    </section>
  );
}
export function Agentes() {
  const [aberto, abre] = createSignal(lembrado('concat.agentes', true)),
    [novo, abreNovo] = createSignal(false);
  const poe = (v: boolean) => {
    abre(v);
    lembra('concat.agentes', v);
  };
  const todos = createMemo(() => [orquestrador(), ...oficios()].filter((o) => !!o));
  /** Recolhida, a parte ainda conta quem espera a pessoa. */
  const esperam = () => threads().filter((t) => vivo(t.id).vida === 'espera').length;
  return (
    <>
      <nav class="agentes-lado" aria-label="Agentes">
        <div class="arvore-cab">
          <button type="button" class="recolhe" aria-expanded={aberto()} onClick={() => poe(!aberto())}>
            <Icone n={aberto() ? 'baixo' : 'lado'} t={14} />
            <span class="cheio">Agentes</span>
            <Show when={!aberto() && esperam()}>
              <span class="sub quente">{esperam() === 1 ? '1 espera você' : `${esperam()} esperam você`}</span>
            </Show>
          </button>
          <BotaoIcone
            n={novo() ? 'fecha' : 'mais'}
            nome={novo() ? 'Cancelar' : 'Novo agente'}
            onClick={() => {
              poe(true);
              abreNovo(!novo());
            }}
          />
        </div>
        <Show when={aberto()}>
          <div class="agentes-lista">
            <Show when={novo()}>
              <Novo fecha={() => abreNovo(false)} />
            </Show>
            <For each={todos()}>{(o) => <Um o={o} />}</For>
          </div>
        </Show>
      </nav>
      <Show when={aberto()}>
        <div class="agentes-fim">
          <Divisa nome="Altura dos agentes" guarda="l-agentes" padrao={Math.round(innerHeight * 0.42)} min={110} max={640} deitada />
        </div>
      </Show>
    </>
  );
}
