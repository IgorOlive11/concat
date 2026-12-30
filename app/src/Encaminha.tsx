// O cartao de encaminhar: tarefas e pedido para um agente que ja existe. A pessoa troca o destino e decide.
import { createMemo, createSignal, For, Show } from 'solid-js';
import { createStore } from 'solid-js/store';
import { abreThread, loja, recarrega, tenta } from './loja';
import { nucleo, type Linha } from './ponte';
import { Botao, Gato, Icone, Menu, type ItemMenu } from './partes';

/** O destino que a pessoa escolheu, pelo id do cartao: trocar de aba monta o cartao de novo, e a escolha fica. */
const [escolhas, escolhe] = createStore<Record<string, { oficio: string; conversa: string | null }>>({});

export function Encaminha(p: { l: Linha; thread: string }) {
  const x = () => p.l.encaminha!,
    id = p.l.id!,
    fim = createMemo(() => (loja.linhas[p.thread] ?? []).find((l) => l.de === 'encaminhaFim' && l.id === id)),
    [indo, vai] = createSignal(false);
  const quem = () => loja.estado.threads.find((t) => t.id === p.thread)?.oficio,
    escolha = () => escolhas[id] ?? x(),
    para = () => loja.estado.oficios.find((o) => o.id === escolha().oficio),
    conversas = () =>
      loja.estado.threads
        .filter((t) => t.oficio === para()?.id && t.id !== p.thread && (!t.arquivada || t.id === escolha().conversa))
        .sort((a, b) => (b.mexida ?? 0) - (a.mexida ?? 0)),
    conversa = () => conversas().find((t) => t.id === escolha().conversa),
    projeto = () => loja.estado.projetos.find((k) => k.id === para()?.projeto)?.nome;
  const destinos = (): ItemMenu[] =>
    loja.estado.projetos.flatMap((k) => {
      const v = loja.estado.oficios.filter((o) => o.projeto === k.id && o.id !== quem());
      return v.length
        ? [
            { nome: k.nome, titulo: true, faz: () => {} },
            ...v.map((o) => ({
              nome: o.nome,
              certo: o.id === para()?.id,
              faz: () => void (o.id !== para()?.id && escolhe(id, { oficio: o.id, conversa: null })),
            })),
          ]
        : [];
    });
  const poe = (c: string | null) => escolhe(id, { oficio: para()!.id, conversa: c });
  const decide = async (sim: boolean) => {
    vai(true);
    await tenta(nucleo.decidirEncaminhamento(p.thread, id, sim, para()?.id ?? '', conversa()?.id ?? null));
    vai(false);
    await recarrega();
  };
  const n = () => x().tarefas.length;
  return (
    <div class="proposta">
      <Gato gato={para()?.gato ?? 0} lado={44} />
      <div class="proposta-info">
        <strong>{n() ? `Encaminhar ${n() === 1 ? 'uma tarefa' : `${n()} tarefas`}` : 'Encaminhar pedido'}</strong>
        <span>{x().titulo}</span>
      </div>
      <Show when={n()}>
        <ul class="encaminha-tarefas">
          <For each={x().tarefas}>{(t) => <li>{t.titulo}</li>}</For>
        </ul>
      </Show>
      <details class="passos-juntos encaminha-pedido">
        <summary>
          <Icone n="lado" t={13} />
          Ver o pedido
        </summary>
        <p>{x().pedido}</p>
      </details>
      <Show
        when={!fim()}
        fallback={
          <Show when={fim()!.sim} fallback={<span class="fraco sub">Recusado</span>}>
            <div class="acoes">
              <span class="fraco sub">Foi para {fim()!.nome}</span>
              <Show when={loja.estado.threads.some((t) => t.id === fim()!.conversa)}>
                <button type="button" class="elo" onClick={() => void abreThread(fim()!.conversa!)}>
                  Abrir conversa
                </button>
              </Show>
            </div>
          </Show>
        }
      >
        <div class="encaminha-para">
          <Menu classe="mudou-arq" nome={`Agente que recebe: ${para()?.nome ?? 'nenhum'}`} itens={destinos()} desligado={indo()}>
            <span class="cheio">
              <Show when={para()} fallback="Escolha quem recebe">
                {(o) => (
                  <>
                    {o().nome} <span class="fraco">{projeto()}</span>
                  </>
                )}
              </Show>
            </span>
            <Icone n="baixo" t={14} />
          </Menu>
          <Show when={para()}>
            <Menu
              classe="mudou-arq"
              nome={`Conversa que recebe: ${conversa()?.nome ?? 'nova'}`}
              desligado={indo()}
              itens={[
                { nome: 'Conversa nova', icone: 'mais', certo: !conversa(), faz: () => poe(null) },
                ...conversas().map((t) => ({ nome: t.nome, certo: t.id === conversa()?.id, faz: () => poe(t.id) })),
              ]}
            >
              <span class="cheio">{conversa()?.nome ?? 'Conversa nova'}</span>
              <Icone n="baixo" t={14} />
            </Menu>
          </Show>
        </div>
        <div class="acoes">
          <Botao principal compacto disabled={indo() || !para()} onClick={() => void decide(true)}>
            Encaminhar
          </Botao>
          <Botao compacto disabled={indo()} onClick={() => void decide(false)}>
            Agora não
          </Botao>
        </div>
      </Show>
    </div>
  );
}
