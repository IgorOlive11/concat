// Onde a conversa roda: nesta pasta, numa copia separada ou numa VPS, que continua com o PC desligado. Levar e trazer.
import { createEffect, createMemo, createResource, createSignal, For, on, onMount, Show } from 'solid-js';
import { abreFerramenta } from './abas';
import { abreThread, acentua, atual, falha, gosto, loja, mudaGosto, nasceConversa, projeto, recarrega, tenta, vivo } from './loja';
import { Botao, BotaoIcone, Escolha, Gato, Icone, Menu, pergunta } from './partes';
import { NOME_AGENTE, nucleo, ouve, type Linha, type Modo, type VpsVer } from './ponte';
import { TerminalAqui } from './Terminal';
import { explica } from './Vps';

/** `eu@casa.exemplo:22` vira `casa.exemplo`. */
export const nomeDaMaquina = (m: string) => m.split('@').at(-1)!.replace(/:\d+$/, '');
/** As VPS que o Concat ja conhece: as usadas, as dos projetos de la e as do SSH da pessoa. */
export const useMaquinas = () => {
  const [doSsh] = createResource(() => nucleo.maquinas().catch(() => [] as string[]));
  return createMemo(() => [
    ...new Set([...(gosto().maquinas ?? []), ...loja.estado.projetos.flatMap((x) => x.maquina ?? []), ...(doSsh() ?? [])]),
  ]);
};
const [levando, poeLevando] = createSignal(''),
  [passo, poePasso] = createSignal<{ thread: string; passo: string }>({ thread: '', passo: '' });
void ouve<{ thread: string; passo: string }>('copia', poePasso);
export const passoDe = (id: string) => (passo().thread === id ? passo().passo : '');
export const LevarSeAberta = () => (
  <Show when={levando()} keyed>
    {(id) => <Levar thread={id} />}
  </Show>
);
const ocupada = (id: string) => ['trabalha', 'fala', 'espera'].includes(vivo(id).vida);

/** A conversa vazia nasce aqui, para ter o que levar. */
const garante = async () => {
  const id = atual()?.id ?? (await nasceConversa());
  if (id && id !== loja.thread) await abreThread(id);
  return id;
};
const separa = async () => {
  const id = await garante();
  if (!id) return;
  const t = atual()!;
  if (!t.mexida || t.nome === 'Nova conversa') {
    const nome = await pergunta({ titulo: 'Cópia separada', texto: 'O ramo e a pasta levam este nome.', campo: 'Nome', sim: 'Separar' });
    if (!nome?.trim()) return;
    await tenta(nucleo.mudarThread(id, { nome: nome.trim() }));
  }
  await tenta(nucleo.copiaLevar(id, null, [], null));
  await recarrega();
};
const traz = async () => {
  const t = atual()!,
    c = t.copia!;
  if (
    ocupada(t.id) &&
    (await pergunta({
      titulo: 'O agente ainda está trabalhando',
      texto: c.maquina
        ? 'Ele para lá, tudo volta para este computador e ele continua daqui.'
        : 'Ele para, tudo volta para a pasta do projeto e ele continua de lá.',
      sim: 'Trazer agora',
    })) === null
  )
    return;
  const v = await tenta(nucleo.copiaTrazer(t.id));
  await recarrega();
  if (v?.conflitos.length) abreFerramenta('versoes');
};
const larga = async () => {
  const t = atual()!;
  if (
    (await pergunta({
      titulo: 'Jogar fora a cópia?',
      texto: 'O que o agente fez nela se perde. A pasta do projeto fica como está.',
      sim: 'Jogar fora',
    })) === null
  )
    return;
  await tenta(nucleo.copiaLargar(t.id));
  await recarrega();
};

/** O botao da caixa de escrever: diz onde a conversa roda e muda isso. */
export function OndeRoda() {
  const c = () => atual()?.copia,
    fixo = () => !!projeto()?.maquina;
  return (
    <Show when={!projeto()?.geral && !fixo()}>
      <Menu
        nome={c() ? (c()!.maquina ? `Roda em ${nomeDaMaquina(c()!.maquina!)}` : 'Roda numa cópia separada') : 'Roda neste computador'}
        classe="icone-btn onde-roda"
        itens={
          c()
            ? [
                { nome: 'Trazer de volta', icone: 'volta', faz: () => void traz() },
                { nome: 'Jogar fora a cópia', icone: 'lixo', quente: true, faz: () => void larga() },
              ]
            : [
                { nome: 'Onde esta conversa roda', titulo: true, faz: () => {} },
                { nome: 'Na pasta do projeto', certo: true, faz: () => {} },
                { nome: 'Numa cópia separada', icone: 'versoes', faz: () => void separa() },
                { nome: 'Na VPS, com o PC desligado', icone: 'nuvem', faz: () => void garante().then((id) => id && poeLevando(id)) },
              ]
        }
      >
        <Icone n={c() ? (c()!.maquina ? 'nuvem' : 'versoes') : 'monitor'} t={17} />
      </Menu>
    </Show>
  );
}
/** A faixa em cima da conversa que esta longe da pasta do projeto. */
export function FaixaDoLugar() {
  const t = atual,
    c = () => t()?.copia,
    p = () => passoDe(t()?.id ?? '');
  return (
    <>
      <Show when={p()}>
        <div class="faixa-lugar" role="status">
          <Gato gato={0} vida="trabalha" lado={26} />
          <span class="cheio">{p()}</span>
        </div>
      </Show>
      <Show when={!p() && c()} keyed>
        {(x) => (
          <div class="faixa-lugar">
            <Icone n={x.maquina ? 'nuvem' : 'versoes'} t={16} />
            <span class="cheio" title={x.pasta}>
              <strong>{x.maquina ? nomeDaMaquina(x.maquina) : 'Cópia separada'}</strong> <span class="fraco">{x.ramo}</span>
            </span>
            <Botao compacto onClick={() => void traz()}>
              Trazer de volta
            </Botao>
          </div>
        )}
      </Show>
    </>
  );
}
/** A linha que fica na conversa quando ela muda de lugar. */
export function MudouDeLugar(p: { l: Linha }) {
  const onde = () => (p.l.maquina ? nomeDaMaquina(p.l.maquina) : '');
  const conta = () =>
    [
      p.l.commits && `${p.l.commits} ${p.l.commits > 1 ? 'commits' : 'commit'}`,
      p.l.arquivos ? `${p.l.arquivos} ${p.l.arquivos > 1 ? 'arquivos' : 'arquivo'}` : !p.l.commits && 'sem mudanças',
    ]
      .filter(Boolean)
      .join(' e ');
  return (
    <div class="nota mudou-lugar">
      <Icone n={p.l.maquina ? 'nuvem' : 'versoes'} t={15} />
      <span>
        <Show when={!p.l.foi} fallback={onde() ? `Foi para ${onde()}` : `Foi para uma cópia, no ramo ${p.l.ramo}`}>
          <Show when={!p.l.largou} fallback="A cópia foi jogada fora">
            {onde() ? `Voltou de ${onde()}` : 'Voltou da cópia'}, {conta()}
            <Show when={p.l.ramo}>. Os commits estão no ramo {p.l.ramo}</Show>
          </Show>
        </Show>
      </span>
      <Show when={!p.l.foi && !p.l.largou && (p.l.arquivos || p.l.commits)}>
        <button type="button" class="elo" classList={{ quente: !!p.l.conflitos?.length }} onClick={() => abreFerramenta('versoes')}>
          {p.l.conflitos?.length ? `Resolver ${p.l.conflitos.length}` : 'Ver mudanças'}
        </button>
      </Show>
    </div>
  );
}

function Levar(p: { thread: string }) {
  let caixa!: HTMLDialogElement;
  const t = () => loja.estado.threads.find((x) => x.id === p.thread),
    agente = () => t()?.agente ?? 'claude';
  const conhecidas = useMaquinas();
  const [maquina, poeMaquina] = createSignal(gosto().maquinas?.[0] ?? ''),
    [texto, escreve] = createSignal(''),
    [vez, conta] = createSignal(0),
    [rodando, roda] = createSignal<{ nome: string; comando: string } | null>(null),
    [junto, poeJunto] = createSignal<string[]>([]),
    [modo, poeModo] = createSignal<Modo>(t()?.modo === 'planejar' ? 'planejar' : 'automatico'),
    [indo, vai] = createSignal(false);
  const [ver] = createResource(
    () => (maquina() ? ([maquina(), agente(), vez()] as const) : null),
    async ([m, a]): Promise<{ v?: VpsVer; erro?: ReturnType<typeof explica> }> =>
      nucleo.vpsVer(m, a).then(
        (v) => ({ v }),
        (e) => ({ erro: explica(String(e), nomeDaMaquina(m)) }),
      ),
  );
  const [daqui] = createResource(
    () => t()?.projeto,
    (pr) => nucleo.copiaVer(pr).catch((e) => ({ erro: acentua(String(e)) }) as never),
  );
  onMount(() => caixa.showModal());
  createEffect(on(maquina, () => roda(null), { defer: true }));
  const v = () => (ver.loading ? undefined : ver()?.v),
    pronta = () => !!v()?.git && !!v()?.agente && !!v()?.login && !(daqui() as { erro?: string })?.erro;
  const fecha = () => !indo() && poeLevando('');
  const usa = (m: string) => {
    if (!m.trim()) return;
    escreve('');
    poeMaquina(m.trim());
  };
  const leva = async () => {
    vai(true);
    try {
      await nucleo.copiaLevar(p.thread, maquina(), junto(), modo());
      void mudaGosto({ maquinas: [...new Set([maquina(), ...(gosto().maquinas ?? [])])].slice(0, 8) });
      await recarrega();
      vai(false);
      poeLevando('');
    } catch (e) {
      vai(false);
      falha(e);
      poeLevando('');
    }
  };
  const Item = (q: { ok: boolean | undefined; nome: string; faz?: string; comando?: string | null }) => (
    <li classList={{ ok: q.ok === true, falta: q.ok === false }}>
      <Icone n={q.ok === undefined ? 'relogio' : q.ok ? 'certo' : 'fecha'} t={16} />
      <span class="cheio">{q.nome}</span>
      <Show when={q.ok === false && q.comando}>
        <Botao compacto onClick={() => roda({ nome: q.nome, comando: q.comando! })}>
          {q.faz}
        </Botao>
      </Show>
    </li>
  );
  return (
    <dialog
      class="dialogo levar"
      ref={caixa}
      aria-label="Continuar na VPS"
      onCancel={(e) => (indo() ? e.preventDefault() : fecha())}
      onClose={fecha}
    >
      <header>
        <h2 class="cheio">Continuar na VPS</h2>
        <BotaoIcone n="fecha" nome="Fechar" disabled={indo()} onClick={fecha} />
      </header>
      <Show
        when={!indo()}
        fallback={
          <div class="vps-meio" role="status">
            <Gato gato={0} vida="trabalha" lado={72} />
            <span>{passoDe(p.thread) || 'Levando'}</span>
          </div>
        }
      >
        <Show
          when={maquina()}
          fallback={
            <div class="levar-maquinas">
              <form
                class="vps-campo"
                onSubmit={(e) => {
                  e.preventDefault();
                  usa(texto());
                }}
              >
                <Icone n="nuvem" t={18} />
                <input
                  value={texto()}
                  onInput={(e) => escreve(e.currentTarget.value)}
                  aria-label="Máquina"
                  placeholder="usuario@servidor"
                  spellcheck={false}
                  autocomplete="off"
                  autofocus
                />
                <button type="submit" class="vps-vai" aria-label="Usar esta" title="Usar esta" disabled={!texto().trim()}>
                  <Icone n="lado" t={18} />
                </button>
              </form>
              <For each={conhecidas()}>
                {(m) => (
                  <button type="button" class="vps-linha" onClick={() => usa(m)}>
                    <Icone n="nuvem" />
                    <span class="cheio">{m}</span>
                    <Icone n="lado" t={14} />
                  </button>
                )}
              </For>
            </div>
          }
        >
          <section class="levar-parte" aria-label="Máquina">
            <div class="levar-cab">
              <Icone n="nuvem" />
              <strong class="cheio">{maquina()}</strong>
              <button type="button" class="elo sub" onClick={() => poeMaquina('')}>
                Trocar
              </button>
            </div>
            <Show
              when={!ver()?.erro || ver.loading}
              fallback={
                <div class="levar-erro" role="alert">
                  <strong>{ver()!.erro!.titulo}</strong>
                  <span class="fraco">{ver()!.erro!.dica}</span>
                  <div class="acoes">
                    <Botao compacto onClick={() => conta((n) => n + 1)}>
                      Tentar de novo
                    </Botao>
                    <Show when={ver()!.erro!.terminal}>
                      <Botao compacto onClick={() => roda({ nome: 'Entrar', comando: 'echo; echo Conectado.; exit' })}>
                        Entrar pelo terminal
                      </Botao>
                    </Show>
                  </div>
                </div>
              }
            >
              <ul class="levar-lista">
                <Item ok={v() && true} nome="Conexão" />
                <Item ok={v()?.git} nome="Git" faz="Instalar" comando={v()?.instalaGit} />
                <Item ok={v()?.agente} nome={NOME_AGENTE[agente()]} faz="Instalar" comando={v()?.instalaAgente} />
                <Show when={!v() || v()!.agente}>
                  <Item ok={v()?.login} nome={`Conta do ${NOME_AGENTE[agente()]}`} faz="Entrar" comando={v()?.entra} />
                </Show>
              </ul>
            </Show>
            <Show when={rodando()} keyed>
              {(r) => (
                <TerminalAqui
                  nome={r.nome}
                  maquina={maquina()}
                  comando={r.comando}
                  fim={() => {
                    roda(null);
                    conta((n) => n + 1);
                  }}
                />
              )}
            </Show>
          </section>
          <Show when={(daqui() as { erro?: string })?.erro}>
            <p class="quente">{(daqui() as { erro?: string }).erro}</p>
          </Show>
          <Show when={pronta() && !rodando()}>
            <section class="levar-parte" aria-label="Sem você por perto">
              <h3>Sem você por perto, o agente</h3>
              <Escolha
                nome="Sem você por perto"
                valor={modo()}
                opcoes={(['automatico', 'edicoes', 'perguntar'] as const).map(
                  (m) => [m, { automatico: 'Decide sozinho', edicoes: 'Só edita arquivos', perguntar: 'Espera você' }[m]] as const,
                )}
                muda={(m) => poeModo(m as Modo)}
              />
            </section>
            <Show when={daqui()?.ignorados?.length}>
              <section class="levar-parte" aria-label="Levar também">
                <h3>Levar também</h3>
                <For each={daqui()!.ignorados}>
                  {(a) => (
                    <label class="levar-junto">
                      <input
                        type="checkbox"
                        checked={junto().includes(a)}
                        onChange={(e) => poeJunto((x) => (e.currentTarget.checked ? [...x, a] : x.filter((y) => y !== a)))}
                      />
                      <code class="cheio">{a}</code>
                    </label>
                  )}
                </For>
              </section>
            </Show>
          </Show>
          <footer class="acoes fim">
            <Botao onClick={fecha}>Cancelar</Botao>
            <Botao principal disabled={!pronta()} onClick={() => void leva()}>
              Levar e continuar lá
            </Botao>
          </footer>
        </Show>
      </Show>
    </dialog>
  );
}
