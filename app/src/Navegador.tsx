// O navegador do agente, ao vivo: a pagina, o ponteiro com o gato, o balao do que ele faz e os passos virando teste.
import { createEffect, createResource, createSignal, For, on, onCleanup, onMount, Show } from 'solid-js';
import { abreArquivo } from './abas';
import { abreThread, falha, juntaNaMensagem, loja, tenta, threads, vivo } from './loja';
import { cano, ouve, pede, pj, type Passo } from './ponte';
import { Botao, BotaoIcone, Gato, Icone, pergunta } from './partes';

type Aviso = {
  projeto: string;
  tipo: 'abriu' | 'fechou' | 'foi' | 'ponteiro' | 'passos';
  url?: string;
  quem?: string;
  x?: number | null;
  y?: number | null;
  diz?: string;
  clica?: boolean;
};
const L = 1280,
  A = 800;
const FAZ: Record<string, string> = {
  abrir: 'Abrir',
  clicar: 'Clicar em',
  escrever: 'Escrever em',
  escolher: 'Escolher em',
  tecla: 'Apertar',
  conferir: 'Conferir',
};
export default function Navegador() {
  let tela!: HTMLCanvasElement, caixa!: HTMLDivElement, campo!: HTMLInputElement;
  const [aberto, poeAberto] = createSignal(false),
    [url, poeUrl] = createSignal(''),
    [abrindo, poeAbrindo] = createSignal(false),
    [mao, assume] = createSignal(false),
    [apontando, poeApontando] = createSignal(false),
    [pont, poePont] = createSignal<{ x: number; y: number; quem: string; diz: string; clica: number } | null>(null),
    [vez, conta] = createSignal(0),
    [passos] = createResource(
      () => [loja.projeto, vez()] as const,
      ([p]) => pede<Passo[]>('navegador_passos', { projeto: p, limpa: false }).catch(() => [] as Passo[]),
    );
  const pinta = async (b: ArrayBuffer) => {
    try {
      const i = await createImageBitmap(new Blob([b]));
      tela.getContext('2d')?.drawImage(i, 0, 0, L, A);
      i.close();
      poeAberto(true);
    } catch {
      /* quadro pela metade */
    }
  };
  let largar = 0;
  createEffect(
    on(
      () => loja.projeto,
      (p) => {
        poeAberto(false);
        poePont(null);
        poeUrl('');
        void pede<boolean>('navegador_ver', { projeto: p, tela: cano((b) => void pinta(b)) })
          .then(poeAberto)
          .catch(falha);
        onCleanup(() => void pede('navegador_largar', { projeto: p }).catch(() => {}));
      },
    ),
  );
  onMount(() => {
    const f = ouve<Aviso>('navegador', (a) => {
      if (a.projeto !== loja.projeto) return;
      if (a.tipo === 'foi') {
        poeUrl(a.url === 'about:blank' ? '' : a.url!);
        if (document.activeElement !== campo) campo.value = url();
      } else if (a.tipo === 'abriu') poeAberto(true);
      else if (a.tipo === 'fechou') {
        poeAberto(false);
        poePont(null);
      } else if (a.tipo === 'passos') conta((n) => n + 1);
      else {
        clearTimeout(largar);
        poePont((v) => ({
          x: a.x ?? v?.x ?? L / 2,
          y: a.y ?? v?.y ?? A / 2,
          quem: a.quem ?? '',
          diz: a.diz ?? '',
          clica: (v?.clica ?? 0) + (a.clica ? 1 : 0),
        }));
        largar = window.setTimeout(() => poePont((v) => (v ? { ...v, diz: '' } : v)), 6000);
      }
    });
    onCleanup(() => {
      clearTimeout(largar);
      void f.then((x) => x());
    });
  });
  const ir = async (u: string) => {
    if (!u.trim()) return;
    poeAbrindo(true);
    await tenta(pede('navegador_ir', { projeto: loja.projeto, url: u.trim() }));
    poeAbrindo(false);
    poeAberto(true);
  };
  const manda = (evento: object) => void pede('navegador_mao', { projeto: loja.projeto, evento }).catch(falha);
  const onde = (e: MouseEvent) => {
    const r = tela.getBoundingClientRect();
    return { x: Math.round(((e.clientX - r.left) / r.width) * L), y: Math.round(((e.clientY - r.top) / r.height) * A) };
  };
  /** Um clique vira anexo da mensagem: o que e, onde fica e o pedaco da pagina. */
  const aponta = async (e: MouseEvent) => {
    poeApontando(false);
    const r = await tenta(pede<{ nome: string; texto: string } | null>('navegador_apontar', { projeto: loja.projeto, ...onde(e) }));
    if (r) juntaNaMensagem(r);
  };
  const mouse = (type: string, e: MouseEvent) => {
    if (!mao()) return;
    manda({ type, ...onde(e), button: 'left', clickCount: type === 'mousePressed' ? e.detail || 1 : 1 });
  };
  let ultimo = 0;
  const move = (e: MouseEvent) => {
    if (mao() && e.timeStamp - ultimo > 60) {
      ultimo = e.timeStamp;
      mouse('mouseMoved', e);
    }
  };
  const tecla = (e: KeyboardEvent) => {
    if (!mao() || e.ctrlKey || e.metaKey) return;
    if (e.key.length === 1 && e.key !== ' ') manda({ type: 'texto', text: e.key });
    else if (
      [
        'Enter',
        'Tab',
        'Escape',
        'Backspace',
        'Delete',
        'ArrowDown',
        'ArrowUp',
        'ArrowLeft',
        'ArrowRight',
        'Home',
        'End',
        'PageDown',
        'PageUp',
        ' ',
      ].includes(e.key)
    )
      manda({ type: 'tecla', key: e.key });
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const salva = async () => {
    const n = await pergunta({ titulo: 'Nome do teste', campo: 'Nome', sim: 'Salvar' });
    if (!n) return;
    try {
      const t = await pede<string>('navegador_teste', { nome: n, passos: passos.latest ?? [] }),
        c = `testes-de-tela/${n
          .toLowerCase()
          .normalize('NFD')
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')}.spec.ts`;
      await pj(loja.projeto, 'gravar', { caminho: c, texto: t, antes: null });
      abreArquivo(c);
    } catch (e) {
      falha(e);
    }
  };
  const dono = () => loja.estado.oficios.find((o) => o.id === pont()?.quem),
    dele = () =>
      threads()
        .filter((t) => t.oficio === dono()?.id)
        .find((t) => vivo(t.id).vida) ?? threads().find((t) => t.oficio === dono()?.id);
  return (
    <section class="naveg">
      <form
        class="barra-ed"
        onSubmit={(e) => {
          e.preventDefault();
          void ir(campo.value);
          campo.blur();
        }}
      >
        <BotaoIcone n="volta" nome="Voltar" disabled={!aberto()} onClick={() => void ir('voltar')} />
        <BotaoIcone n="lado" nome="Avançar" disabled={!aberto()} onClick={() => void ir('avancar')} />
        <BotaoIcone n="recarrega" nome="Recarregar" disabled={!aberto()} onClick={() => void ir('recarregar')} />
        <input ref={campo} class="endereco" aria-label="Endereço" placeholder="localhost:3000" spellcheck={false} />
        <Botao compacto disabled={!aberto() || mao()} aria-pressed={apontando()} onClick={() => poeApontando(!apontando())}>
          Apontar
        </Botao>
        <Botao
          compacto
          disabled={!aberto()}
          aria-pressed={mao()}
          onClick={() => {
            assume(!mao());
            if (mao()) tela.focus();
          }}
        >
          {mao() ? 'Devolver ao agente' : 'Assumir'}
        </Botao>
        <Show when={aberto()}>
          <BotaoIcone n="fecha" nome="Fechar navegador" onClick={() => void pede('navegador_fechar', { projeto: loja.projeto })} />
        </Show>
      </form>
      <div class="naveg-meio">
        <div class="naveg-palco">
          <div class="naveg-tela" ref={caixa} classList={{ minha: mao(), aponta: apontando(), fechado: !aberto() }}>
            <canvas
              ref={tela}
              width={L}
              height={A}
              tabindex={mao() ? 0 : -1}
              aria-label="Página aberta"
              onMouseDown={(e) => {
                if (apontando()) return void aponta(e);
                tela.focus();
                mouse('mousePressed', e);
              }}
              onMouseUp={(e) => mouse('mouseReleased', e)}
              onMouseMove={move}
              onWheel={(e) => {
                if (mao()) manda({ type: 'mouseWheel', ...onde(e), deltaX: e.deltaX, deltaY: e.deltaY });
              }}
              onKeyDown={tecla}
            />
            <Show when={!aberto()}>
              <div class="espera">{abrindo() ? 'Abrindo' : 'Escreva um endereço ou peça um teste ao agente.'}</div>
            </Show>
            <Show when={aberto() && !mao() && pont()}>
              {(p) => (
                <div
                  class="ponteiro"
                  classList={{ esquerda: p().x > L * 0.68, cima: p().y > A * 0.8 }}
                  style={{ left: `${(p().x / L) * 100}%`, top: `${(p().y / A) * 100}%` }}
                >
                  <Show when={p().clica} keyed>
                    {(_) => <span class="clique" />}
                  </Show>
                  <svg width="22" height="26" viewBox="0 0 22 26" aria-hidden="true">
                    <path d="M2 2l17 12-7.500 1.300 4 7.700-3.600 1.800-4-7.800L2 22z" />
                  </svg>
                  <Show when={p().diz}>
                    <div class="balao" role="status">
                      <Gato gato={dono()?.gato ?? 12} vida="fala" lado={26} />
                      <span>{p().diz}</span>
                    </div>
                  </Show>
                </div>
              )}
            </Show>
          </div>
        </div>
        <aside class="passos" aria-label="Passos">
          <h2>Passos</h2>
          <ol>
            <For each={passos.latest} fallback={<p class="fraco sub">Cada passo aparece aqui.</p>}>
              {(x) => (
                <li>
                  <span>{x.diz || `${FAZ[x.faz] ?? x.faz} ${x.nome || x.valor}`}</span>
                  <Show when={x.diz || (x.faz === 'escrever' && x.valor)}>
                    <span class="fraco sub cheio">
                      {x.faz === 'escrever' ? `“${x.valor}” em ${x.nome}` : `${FAZ[x.faz] ?? x.faz} ${x.nome || x.valor}`}
                    </span>
                  </Show>
                </li>
              )}
            </For>
          </ol>
          <Show when={passos.latest?.length}>
            <div class="acoes">
              <Botao compacto onClick={() => void salva()}>
                Salvar como teste
              </Botao>
              <button
                type="button"
                class="leve"
                onClick={() => void pede('navegador_passos', { projeto: loja.projeto, limpa: true }).then(() => conta((n) => n + 1))}
              >
                Limpar
              </button>
            </div>
          </Show>
          <Show when={dele()}>
            {(t) => (
              <button type="button" class="elo" onClick={() => void abreThread(t().id)}>
                <Icone n="conversa" t={14} />
                {dono()!.nome}
              </button>
            )}
          </Show>
        </aside>
      </div>
    </section>
  );
}
