// Abrir um projeto que mora numa VPS: primeiro a maquina, depois a pasta. Usa as chaves que o SSH da pessoa ja tem.
import { createMemo, createSignal, For, onMount, Show } from 'solid-js';
import { abreProjeto, acentua, loja, recarrega } from './loja';
import { nucleo } from './ponte';
import { Botao, BotaoIcone, Gato, Icone } from './partes';
import { comandos } from './comandos';

const [aberta, mostra] = createSignal(false);
export const abreVps = () => mostra(true);
export const VpsSeAberta = () => (
  <Show when={aberta()}>
    <Vps />
  </Show>
);

type Erro = { titulo: string; dica: string; terminal?: boolean };
/** O erro do SSH dito para gente, com o proximo passo. */
export const explica = (e: string, maquina: string): Erro => {
  if (/abrir o ssh|OpenSSH/i.test(e))
    return { titulo: 'Este computador não tem SSH', dica: 'No Windows, ligue o Cliente OpenSSH em Recursos opcionais.' };
  if (/host key|verification/i.test(e))
    return { titulo: 'Primeira vez nesta máquina', dica: 'Entre uma vez pelo terminal para confirmar que é ela.', terminal: true };
  if (/denied|publickey|password/i.test(e))
    return { titulo: 'A máquina não aceitou a sua chave', dica: 'O Concat entra com chave SSH, sem senha.', terminal: true };
  if (/resolve|not known|nome de maquina/i.test(e)) return { titulo: `Não achei ${maquina}`, dica: 'Confira o endereço.' };
  if (/timed out|refused|unreachable|No route/i.test(e))
    return { titulo: `${maquina} não respondeu`, dica: 'Confira se ela está ligada e se a porta do SSH está aberta.' };
  return { titulo: `Não consegui entrar em ${maquina}`, dica: acentua(e) };
};

function Vps() {
  let caixa!: HTMLDialogElement;
  const [texto, escreve] = createSignal('');
  const [maquina, poeMaquina] = createSignal('');
  const [doSsh, poeDoSsh] = createSignal<string[]>([]);
  const [onde, poeOnde] = createSignal<{ aqui: string; pastas: string[] } | null>(null);
  const [indo, vai] = createSignal(false);
  const [erro, poeErro] = createSignal<Erro | null>(null);
  const conhecidas = createMemo(() => [...new Set([...loja.estado.projetos.flatMap((p) => p.maquina ?? []), ...doSsh()])]);
  const pedacos = createMemo(() => {
    const v = (onde()?.aqui ?? '').split('/').filter(Boolean);
    return [{ nome: '/', caminho: '/' }, ...v.map((nome, i) => ({ nome, caminho: `/${v.slice(0, i + 1).join('/')}` }))];
  });
  const visiveis = createMemo(() => onde()?.pastas.filter((p) => !p.startsWith('.')) ?? []);
  let vez = 0;
  onMount(() => {
    caixa.showModal();
    void nucleo.maquinas().then(poeDoSsh, () => {});
  });

  const vaiPara = async (dir: string, m = maquina()) => {
    const minha = ++vez;
    vai(true);
    poeErro(null);
    try {
      const r = await nucleo.pastasDaMaquina(m, dir);
      if (minha === vez) poeOnde(r);
    } catch (e) {
      if (minha === vez) poeErro(explica(String(e), m));
    }
    if (minha === vez) vai(false);
  };
  const conecta = (m: string) => {
    if (!m.trim()) return;
    escreve(m.trim());
    poeMaquina(m.trim());
    poeOnde(null);
    void vaiPara('', m.trim());
  };
  const volta = () => {
    vez++;
    vai(false);
    poeOnde(null);
    poeErro(null);
  };
  const usa = async () => {
    vai(true);
    try {
      const p = await nucleo.abrirProjeto(onde()!.aqui, maquina());
      await recarrega();
      abreProjeto(p.id);
      mostra(false);
    } catch (e) {
      poeErro(explica(String(e), maquina()));
      vai(false);
    }
  };
  const peloTerminal = async () => {
    mostra(false);
    comandos.mostrarTerminal?.();
    await (await import('./Terminal')).abreTerminal({ nome: maquina(), maquina: maquina() });
  };

  return (
    <dialog
      class="dialogo vps"
      classList={{ curta: !onde() && !indo() && !erro() && !conhecidas().length }}
      ref={caixa}
      aria-label="Abrir na VPS"
      onCancel={() => mostra(false)}
      onClose={() => mostra(false)}
    >
      <header>
        <Show when={onde()} fallback={<h2>Abrir na VPS</h2>}>
          <BotaoIcone n="volta" nome="Outra máquina" onClick={volta} />
          <h2 class="cheio">{maquina()}</h2>
        </Show>
        <span class="folga" />
        <BotaoIcone n="fecha" nome="Fechar" onClick={() => mostra(false)} />
      </header>

      <Show
        when={onde()}
        fallback={
          <>
            <form
              class="vps-campo"
              onSubmit={(e) => {
                e.preventDefault();
                conecta(texto());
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
              <button type="submit" class="vps-vai" aria-label="Conectar" title="Conectar" disabled={indo() || !texto().trim()}>
                <Icone n="lado" t={18} />
              </button>
            </form>
            <Show when={indo() || erro() || conhecidas().length}>
              <div class="vps-corpo">
                <Show when={indo()}>
                  <div class="vps-meio" role="status">
                    <Gato gato={0} vida="trabalha" lado={72} />
                    <span>Entrando em {maquina()}</span>
                  </div>
                </Show>
                <Show when={!indo() && erro()}>
                  {(e) => (
                    <div class="vps-meio" role="alert">
                      <Gato gato={0} vida="dorme" lado={72} />
                      <strong>{e().titulo}</strong>
                      <span class="fraco">{e().dica}</span>
                      <Show when={e().terminal}>
                        <Botao compacto onClick={() => void peloTerminal()}>
                          Entrar pelo terminal
                        </Botao>
                      </Show>
                    </div>
                  )}
                </Show>
                <Show when={!indo() && !erro()}>
                  <For each={conhecidas()}>
                    {(m) => (
                      <button type="button" class="vps-linha" onClick={() => conecta(m)}>
                        <Icone n="nuvem" />
                        <span class="cheio">{m}</span>
                        <Icone n="lado" t={14} />
                      </button>
                    )}
                  </For>
                </Show>
              </div>
            </Show>
          </>
        }
      >
        {(o) => (
          <>
            <nav class="vps-migalha" aria-label="Caminho">
              <For each={pedacos()}>
                {(p, i) => (
                  <>
                    <Show when={i() > 1}>
                      <span aria-hidden="true">/</span>
                    </Show>
                    <button
                      type="button"
                      aria-current={i() === pedacos().length - 1 ? 'true' : undefined}
                      onClick={() => void vaiPara(p.caminho)}
                    >
                      {p.nome}
                    </button>
                  </>
                )}
              </For>
            </nav>
            <div class="vps-corpo" classList={{ apagado: indo() }}>
              <Show when={erro()}>{(e) => <p class="quente vps-aviso">{e().dica}</p>}</Show>
              <For each={visiveis()} fallback={<p class="fraco vps-aviso">Nenhuma pasta aqui dentro.</p>}>
                {(p) => (
                  <button type="button" class="vps-linha" onClick={() => void vaiPara(`${o().aqui.replace(/\/$/, '')}/${p}`)}>
                    <Icone n="pasta" />
                    <span class="cheio">{p}</span>
                    <Icone n="lado" t={14} />
                  </button>
                )}
              </For>
            </div>
            <footer>
              <Botao principal disabled={indo()} onClick={() => void usa()}>
                Abrir {pedacos().at(-1)!.nome}
              </Botao>
            </footer>
          </>
        )}
      </Show>
    </dialog>
  );
}
