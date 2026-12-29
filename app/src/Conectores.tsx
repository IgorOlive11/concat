// Os servicos que cada agente alcanca: Gmail, Notion, o banco da empresa. A lista e a senha ficam com o programa do agente.
import { createMemo, createResource, createSignal, For, Show } from 'solid-js';
import { loja, rotuloCurtoConta, tenta } from './loja';
import { Botao, BotaoIcone, Escolha, Icone, IconeAgente, Menu, pergunta } from './partes';
import { NOME_AGENTE, nucleo, type Conector } from './ponte';

/** Os enderecos oficiais de quem publica um. */
const CONHECIDOS: [string, string][] = [
  ['Notion', 'https://mcp.notion.com/mcp'],
  ['Linear', 'https://mcp.linear.app/mcp'],
  ['Sentry', 'https://mcp.sentry.dev/mcp'],
  ['Atlassian', 'https://mcp.atlassian.com/v1/mcp'],
  ['Figma', 'https://mcp.figma.com/mcp'],
  ['Vercel', 'https://mcp.vercel.com'],
  ['Supabase', 'https://mcp.supabase.com/mcp'],
];
const DIZ: Record<Conector['estado'], string> = { pronto: 'Pronto', entrar: 'Falta entrar', falhou: 'Não respondeu', parado: 'Parado' };

export default function Conectores() {
  const contas = createMemo(() => loja.estado.contas.filter((c) => ['claude', 'codex'].includes(c.agente) && c.conectada));
  const [escolhida, escolhe] = createSignal(''),
    conta = () => contas().find((c) => c.id === escolhida()) ?? contas()[0];
  const [lista, { refetch }] = createResource(
    () => conta()?.id,
    (id) => nucleo.conectores(id),
  );
  const [nome, poeNome] = createSignal(''),
    [onde, poeOnde] = createSignal(''),
    [indo, vai] = createSignal('');
  const faz = async (qual: string, f: () => Promise<unknown>) => {
    vai(qual);
    const r = await tenta(f().then(() => true));
    vai('');
    if (r) await refetch();
    return !!r;
  };
  const poe = async (n: string, o: string) => {
    const id = conta()!.id;
    if (!(await faz(n, () => nucleo.conectorPor(id, n, o)))) return;
    poeNome('');
    poeOnde('');
    // Servico da web quase sempre pede para entrar logo em seguida.
    if (lista.latest?.find((c) => c.nome === n)?.estado === 'entrar') await faz(n, () => nucleo.conectorEntrar(id, n));
  };
  const [outro, poeOutro] = createSignal(false);
  const falta = () => CONHECIDOS.filter(([, o]) => !(lista.latest ?? []).some((c) => c.onde.replace(/\/$/, '') === o));
  return (
    <section class="contas-pagina">
      <div class="contas-tela">
        <div class="cabecalho-tela">
          <h1>Conectores</h1>
          <Show when={conta()}>
            <BotaoIcone
              n="recarrega"
              nome={lista.loading ? 'Conferindo' : 'Conferir'}
              disabled={lista.loading}
              onClick={() => void refetch()}
            />
          </Show>
        </div>
        <Show when={conta()} fallback={<p class="fraco">Entre numa conta do Claude ou do Codex para usar conectores.</p>}>
          <Show when={contas().length > 1}>
            <Escolha
              nome="Conta"
              lista={contas().length > 2}
              valor={conta()!.id}
              opcoes={contas().map((c) => [c.id, `${NOME_AGENTE[c.agente]}, ${rotuloCurtoConta(c)}`] as const)}
              muda={escolhe}
            />
          </Show>
          <Show when={!lista.error} fallback={<p class="quente">{String(lista.error)}</p>}>
            <For
              each={lista.latest}
              fallback={
                <p class="fraco" role="status">
                  {lista.loading ? 'Conferindo os conectores' : 'Nenhum conector'}
                </p>
              }
            >
              {(c) => (
                <div class="conector">
                  <Show when={c.da_conta} fallback={<Icone n="elo" />}>
                    <IconeAgente agente={conta()!.agente} />
                  </Show>
                  <span class="cheio">
                    <strong>{c.nome.replace(/^claude\.ai /, '')}</strong>
                    <span class="fraco sub cheio" title={c.motivo || c.onde}>
                      {c.motivo || c.onde}
                    </span>
                  </span>
                  <span class="sub" classList={{ quente: c.estado === 'falhou' || c.estado === 'entrar', fraco: c.estado === 'parado' }}>
                    {indo() === c.nome ? 'Esperando' : DIZ[c.estado]}
                  </span>
                  <Show when={c.estado === 'entrar'}>
                    <Botao compacto disabled={!!indo()} onClick={() => void faz(c.nome, () => nucleo.conectorEntrar(conta()!.id, c.nome))}>
                      Entrar
                    </Botao>
                  </Show>
                  <Show when={!c.da_conta}>
                    <Menu
                      nome={`Ações de ${c.nome}`}
                      itens={[
                        {
                          nome: 'Entrar de novo',
                          icone: 'chave',
                          faz: () => void faz(c.nome, () => nucleo.conectorEntrar(conta()!.id, c.nome)),
                        },
                        {
                          nome: 'Tirar',
                          icone: 'lixo',
                          quente: true,
                          faz: async () => {
                            if (
                              (await pergunta({
                                titulo: `Tirar ${c.nome}?`,
                                texto: 'Os agentes desta conta deixam de alcançar este serviço.',
                                sim: 'Tirar',
                              })) !== null
                            )
                              void faz(c.nome, () => nucleo.conectorTirar(conta()!.id, c.nome));
                          },
                        },
                      ]}
                    />
                  </Show>
                </div>
              )}
            </For>
          </Show>
          <h2 class="conector-mais">Conectar</h2>
          <For each={falta()}>
            {([n, o]) => (
              <button type="button" class="conector" disabled={!!indo() || lista.loading} onClick={() => void poe(n, o)}>
                <Icone n="elo" />
                <span class="cheio">
                  <strong>{n}</strong>
                  <span class="fraco sub cheio">{o.replace(/^https:\/\//, '')}</span>
                </span>
                <Icone n="mais" t={16} />
              </button>
            )}
          </For>
          <Show
            when={outro()}
            fallback={
              <button type="button" class="conector" onClick={() => poeOutro(true)}>
                <Icone n="codigo" />
                <span class="cheio">
                  <strong>Outro</strong>
                  <span class="fraco sub cheio">Endereço ou comando</span>
                </span>
                <Icone n="mais" t={16} />
              </button>
            }
          >
            <form
              class="conector-novo"
              onSubmit={(e) => {
                e.preventDefault();
                if (nome().trim() && onde().trim()) void poe(nome().trim(), onde().trim());
              }}
            >
              <input
                value={nome()}
                onInput={(e) => poeNome(e.currentTarget.value)}
                aria-label="Nome"
                placeholder="Nome"
                spellcheck={false}
              />
              <input
                class="cheio"
                value={onde()}
                onInput={(e) => poeOnde(e.currentTarget.value)}
                aria-label="Endereço ou comando"
                placeholder="https://… ou npx …"
                spellcheck={false}
              />
              <Botao type="submit" principal disabled={!nome().trim() || !onde().trim() || !!indo()}>
                Conectar
              </Botao>
            </form>
          </Show>
        </Show>
      </div>
    </section>
  );
}
