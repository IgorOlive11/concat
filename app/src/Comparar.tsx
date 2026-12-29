// O mesmo pedido para mais de um agente, cada um na sua copia do projeto. A pessoa olha lado a lado e fica com um.
import { createResource, createSignal, For, Index, Show } from 'solid-js';
import { abre, abreFerramenta, fechaAba, lembra, lembrado } from './abas';
import {
  abreThread,
  contaAtiva,
  diz,
  loja,
  mexida,
  orquestrador,
  oficioDe,
  para as paraAgente,
  recarrega,
  tenta,
  vivo,
  type Rascunho,
} from './loja';
import { Pergunta, Permissao } from './Falas';
import { Marcado } from './Marcado';
import { Botao, estadoTexto, Gato, IconeAgente, Janela, pergunta } from './partes';
import { NOME_AGENTE, nucleo, pj, type Agente } from './ponte';

type Grupo = { id: string; projeto: string; pedido: string; threads: string[] };
type Quem = { agente: Agente; modelo: string };
const CHAVE = 'concat.comparacoes';
const [grupos, poeGrupos] = createSignal(lembrado<Grupo[]>(CHAVE, []));
const guarda = (v: Grupo[]) => {
  poeGrupos(v);
  lembra(CHAVE, v.slice(0, 30));
};
const [pedindo, poePedindo] = createSignal<Rascunho | null>(null);
export const comparaCom = (m: Rascunho) => poePedindo({ texto: m.texto, anexos: [...m.anexos] });
export const ComparaSeAberta = () => <Show when={pedindo()}>{(m) => <Escolhe m={m()} />}</Show>;

function Escolhe(p: { m: Rascunho }) {
  const tem = () => (Object.keys(NOME_AGENTE) as Agente[]).filter((a) => loja.estado.tem[a] && contaAtiva(a)?.conectada);
  const primeiro = () => orquestrador()?.agente ?? tem()[0] ?? 'claude';
  const [quem, poeQuem] = createSignal<Quem[]>([
      { agente: primeiro(), modelo: '' },
      { agente: tem().find((a) => a !== primeiro()) ?? primeiro(), modelo: '' },
    ]),
    [texto, escreve] = createSignal(p.m.texto),
    [indo, vai] = createSignal('');
  const fecha = () => !indo() && poePedindo(null);
  const troca = (i: number, m: Partial<Quem>) => poeQuem((v) => v.map((x, j) => (j === i ? { ...x, ...m } : x)));
  const modelos = (a: Agente) => (loja.sabe[a]?.modelos ?? []).filter((m) => m.id !== 'default');
  const comeca = async () => {
    const o = orquestrador();
    if (!o || !texto().trim()) return;
    // A janela fecha antes de os pedidos sairem: o que veio dela se guarda agora.
    const anexos = [...p.m.anexos],
      titulo = texto().trim().split('\n')[0].slice(0, 40),
      threads: string[] = [];
    try {
      for (const [i, q] of quem().entries()) {
        vai(`Separando a cópia ${i + 1} de ${quem().length}`);
        const t = await nucleo.novaThread(loja.projeto, o.id),
          conta = contaAtiva(q.agente);
        threads.push(t.id);
        if (conta && q.agente !== t.agente) await nucleo.usarConta(t.id, conta.id);
        await nucleo.mudarThread(t.id, {
          nome: `${NOME_AGENTE[q.agente]}${quem().filter((x) => x.agente === q.agente).length > 1 ? ` ${i + 1}` : ''}: ${titulo}`,
          modelo: q.modelo,
          modo: 'edicoes',
        });
        await nucleo.copiaLevar(t.id, null, [], null);
      }
      await recarrega();
      const g = { id: threads[0], projeto: loja.projeto, pedido: texto().trim(), threads };
      guarda([g, ...grupos()]);
      vai('');
      poePedindo(null);
      await abreThread('');
      abreComparacao(g);
      for (const id of threads) void diz(id, g.pedido, anexos);
    } catch (e) {
      vai('');
      poePedindo(null);
      await tenta(Promise.reject(e));
      // O que ja tinha nascido nao fica para tras.
      for (const id of threads) await nucleo.tirarThread(id).catch(() => {});
      await recarrega();
    }
  };
  return (
    <Janela nome="Comparar agentes" classe="comparar-d" fecha={fecha}>
      <Show
        when={!indo()}
        fallback={
          <div class="vps-meio" role="status">
            <Gato gato={0} vida="trabalha" lado={72} />
            <span>{indo()}</span>
          </div>
        }
      >
        <textarea
          rows={4}
          value={texto()}
          onInput={(e) => escreve(e.currentTarget.value)}
          aria-label="Pedido"
          placeholder="Pedido"
          autofocus
        />
        <Index each={quem()}>
          {(q, i) => (
            <div class="comparar-quem">
              <IconeAgente agente={q().agente} />
              <select
                aria-label="Agente"
                value={q().agente}
                onChange={(e) => troca(i, { agente: e.currentTarget.value as Agente, modelo: '' })}
              >
                <For each={tem().length ? tem() : [primeiro()]}>{(a) => <option value={a}>{NOME_AGENTE[a]}</option>}</For>
              </select>
              <select aria-label="Modelo" value={q().modelo} onChange={(e) => troca(i, { modelo: e.currentTarget.value })}>
                <option value="">Modelo padrão</option>
                <For each={modelos(q().agente)}>{(m) => <option value={m.id}>{m.nome || m.id}</option>}</For>
              </select>
              <Show when={quem().length > 2}>
                <button type="button" class="elo sub" onClick={() => poeQuem((v) => v.filter((_, j) => j !== i))}>
                  Tirar
                </button>
              </Show>
            </div>
          )}
        </Index>
        <div class="acoes fim">
          <Show when={quem().length < 4}>
            <Botao onClick={() => poeQuem((v) => [...v, { agente: primeiro(), modelo: '' }])}>Mais um</Botao>
          </Show>
          <span class="folga" />
          <Botao principal disabled={!texto().trim()} onClick={() => void comeca()}>
            Comparar
          </Botao>
        </div>
      </Show>
    </Janela>
  );
}
const abreComparacao = (g: Grupo) => abre({ id: `comparar:${g.id}`, tipo: 'comparar', nome: 'Comparação', de: g.id });

function Coluna(p: { id: string; fica: () => void; so: boolean }) {
  const t = () => loja.estado.threads.find((x) => x.id === p.id),
    v = () => vivo(p.id),
    ocupado = () => ['trabalha', 'fala', 'espera'].includes(v().vida);
  // Os arquivos da copia contam sozinhos quando mudam: basta ler de novo.
  const onde = () => `${t()?.projeto}~${p.id}`;
  const [git] = createResource(
    () => t()?.copia && ([onde(), v().vida, mexida().projeto === onde() ? mexida() : null] as const),
    ([l]) => pj(l, 'situacao', {}).catch(() => null),
  );
  const [linhas] = createResource(
    // So a conversa aberta guarda as falas: aqui elas sao lidas de novo a cada passo do agente.
    () => (loja.linhas[p.id] ? null : ([p.id, v().vida, v().pedaco === ''] as const)),
    ([id]) => nucleo.historico(id).catch(() => []),
  );
  const fala = () => [...(loja.linhas[p.id] ?? linhas.latest ?? [])].reverse().find((l) => l.de === 'agente' || l.erro)?.texto ?? '';
  const arquivos = () => [...new Set(git.latest?.mudancas.map((m) => m.caminho) ?? [])];
  return (
    <section class="comparar-c" aria-label={t()?.nome}>
      <header>
        <Gato gato={oficioDe(t())?.gato ?? 0} vida={v().vida} lado={30} />
        <strong class="cheio">
          {t()?.nome.match(/^[^:]{1,24}(?=: )/)?.[0] ?? NOME_AGENTE[t()?.agente ?? 'claude']}
          <Show when={t()?.modelo}>
            <span class="fraco"> {t()!.modelo}</span>
          </Show>
        </strong>
        <span class="sub" classList={{ quente: v().vida === 'espera', fraco: v().vida !== 'espera' }}>
          {estadoTexto(v().vida) || (fala() ? 'Terminou' : '')}
        </span>
      </header>
      <div class="comparar-fala">
        <Show
          when={v().pedaco || fala()}
          fallback={
            <Show when={v().vida !== 'espera'}>
              <p class="fraco">{ocupado() ? 'Começando' : 'Ainda sem resposta'}</p>
            </Show>
          }
        >
          <Marcado t={v().pedaco || fala()} />
        </Show>
        <Show when={t()}>
          {(x) => (
            <>
              <For each={v().permissoes}>{(e) => <Permissao t={x()} e={e} />}</For>
              <For each={v().perguntas}>{(e) => <Pergunta t={x()} e={e} />}</For>
            </>
          )}
        </Show>
      </div>
      <div class="comparar-arq">
        <For each={arquivos().slice(0, 12)} fallback={<span class="fraco sub">Nenhum arquivo mudou</span>}>
          {(a) => (
            <span class="mono sub cheio" title={a}>
              {a}
            </span>
          )}
        </For>
        <Show when={arquivos().length > 12}>
          <span class="fraco sub">e mais {arquivos().length - 12}</span>
        </Show>
      </div>
      <footer class="acoes">
        <Botao
          compacto
          onClick={async () => {
            await abreThread(p.id);
            if (arquivos().length) abreFerramenta('versoes');
          }}
        >
          Abrir
        </Botao>
        <span class="folga" />
        <Show when={!p.so}>
          <Show
            when={!ocupado()}
            fallback={
              <Botao compacto onClick={() => paraAgente(p.id)}>
                Parar
              </Botao>
            }
          >
            <Botao compacto disabled={!t()?.copia} onClick={p.fica}>
              Ficar com esta
            </Botao>
          </Show>
        </Show>
      </footer>
    </section>
  );
}
export default function Comparar(p: { id: string }) {
  const g = () => grupos().find((x) => x.id === p.id),
    vivas = () => (g()?.threads ?? []).filter((id) => loja.estado.threads.some((t) => t.id === id));
  const fica = async (id: string) => {
    const outras = vivas().filter((x) => x !== id);
    if (
      (await pergunta({
        titulo: 'Ficar com esta?',
        texto: 'As mudanças dela vão para a pasta do projeto. As outras cópias são jogadas fora.',
        sim: 'Ficar com esta',
      })) === null
    )
      return;
    const v = await tenta(nucleo.copiaTrazer(id));
    if (!v) return;
    for (const x of outras) await tenta(nucleo.tirarThread(x));
    guarda(grupos().filter((x) => x.id !== p.id));
    await recarrega();
    fechaAba(`comparar:${p.id}`);
    await abreThread(id);
    abreFerramenta('versoes');
  };
  return (
    <Show when={g()} fallback={<div class="espera">Esta comparação já terminou</div>}>
      <div class="comparar">
        <p class="comparar-p">{g()!.pedido}</p>
        <div class="comparar-colunas">
          <For each={vivas()}>
            {(id) => (
              <Coluna id={id} so={vivas().length < 2 && !loja.estado.threads.find((t) => t.id === id)?.copia} fica={() => void fica(id)} />
            )}
          </For>
        </div>
      </div>
    </Show>
  );
}
