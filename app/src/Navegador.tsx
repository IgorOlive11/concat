// O navegador do agente, ao vivo: a pagina, o ponteiro com o gato, o balao do que ele faz e os passos virando teste.
import { createEffect, createResource, createSignal, For, on, onCleanup, onMount, Show } from 'solid-js';
import { abreArquivo } from './abas';
import { aqui, abreThread, falha, juntaNaMensagem, loja, tenta, threads, vivo } from './loja';
import { cano, ouve, pede, pj, type Passo } from './ponte';
import { BotaoIcone, Gato, Icone, Menu, pergunta } from './partes';
import { Gaveta } from './editores/Gaveta';
import { Seta } from './editores/Pilula';
import { testaNaTela } from './Provas';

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
    // O tamanho da pagina, em pontos dela: vem do quadro que chegou.
    [tam, poeTam] = createSignal<readonly [number, number]>([1280, 800]),
    [passos] = createResource(
      () => [aqui(), vez()] as const,
      ([p]) => pede<Passo[]>('navegador_passos', { projeto: p, limpa: false }).catch(() => [] as Passo[]),
    );
  const pinta = async (b: ArrayBuffer) => {
    try {
      const i = await createImageBitmap(new Blob([b]));
      if (i.width !== tam()[0] || i.height !== tam()[1]) poeTam([i.width, i.height]);
      tela.getContext('2d')?.drawImage(i, 0, 0);
      i.close();
      poeAberto(true);
    } catch {
      /* quadro pela metade */
    }
  };
  // A pagina ocupa o painel inteiro. Estreito, ela continua larga como num computador, so que menor.
  let medir = 0;
  const cabe = () => {
    const { width: l, height: a } = caixa.getBoundingClientRect();
    if (!l || !a) return;
    const w = Math.round(Math.max(l, 1100));
    void pede('navegador_tamanho', { projeto: aqui(), largura: w, altura: Math.round((w * a) / l) }).catch(() => {});
  };
  onMount(() => {
    const o = new ResizeObserver(() => {
      clearTimeout(medir);
      medir = window.setTimeout(cabe, 200);
    });
    o.observe(caixa);
    onCleanup(() => (o.disconnect(), clearTimeout(medir)));
  });
  createEffect(on(aberto, (a) => a && cabe(), { defer: true }));
  let largar = 0;
  createEffect(
    on(
      () => aqui(),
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
      if (a.projeto !== aqui()) return;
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
          x: a.x ?? v?.x ?? tam()[0] / 2,
          y: a.y ?? v?.y ?? tam()[1] / 2,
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
    await tenta(pede('navegador_ir', { projeto: aqui(), url: u.trim() }));
    poeAbrindo(false);
    poeAberto(true);
  };
  const manda = (evento: object) => void pede('navegador_mao', { projeto: aqui(), evento }).catch(falha);
  const onde = (e: MouseEvent) => {
    const r = tela.getBoundingClientRect();
    return { x: Math.round(((e.clientX - r.left) / r.width) * tam()[0]), y: Math.round(((e.clientY - r.top) / r.height) * tam()[1]) };
  };
  /** Um clique vira anexo da mensagem: o que e, onde fica e o pedaco da pagina. */
  const aponta = async (e: MouseEvent) => {
    poeApontando(false);
    const r = await tenta(pede<{ nome: string; texto: string } | null>('navegador_apontar', { projeto: aqui(), ...onde(e) }));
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
      await pj(aqui(), 'gravar', { caminho: c, texto: t, antes: null });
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
  const passoDito = (x: Passo) =>
    x.diz || (x.faz === 'escrever' ? `Escrever “${x.valor}” em ${x.nome}` : `${FAZ[x.faz] ?? x.faz} ${x.nome || x.valor}`);
  return (
    <section class="naveg">
      <form
        class="naveg-cab"
        onSubmit={(e) => {
          e.preventDefault();
          void ir(campo.value);
          campo.blur();
        }}
      >
        <BotaoIcone n="volta" nome="Voltar" disabled={!aberto()} onClick={() => void ir('voltar')} />
        <BotaoIcone n="lado" nome="Avançar" disabled={!aberto()} onClick={() => void ir('avancar')} />
        <BotaoIcone n="recarrega" nome="Recarregar" disabled={!aberto()} onClick={() => void ir('recarregar')} />
        <input ref={campo} aria-label="Endereço" placeholder="Endereço" spellcheck={false} onFocus={(e) => e.currentTarget.select()} />
        <Menu
          nome="Mais"
          itens={[
            {
              nome: 'Salvar os passos como teste',
              icone: 'provas',
              desligado: !passos.latest?.length,
              faz: () => void salva(),
            },
            {
              nome: 'Esquecer os passos',
              icone: 'lixo',
              desligado: !passos.latest?.length,
              faz: () => void pede('navegador_passos', { projeto: aqui(), limpa: true }).then(() => conta((n) => n + 1)),
            },
            {
              nome: 'Fechar o navegador',
              icone: 'fecha',
              desligado: !aberto(),
              faz: () => void pede('navegador_fechar', { projeto: aqui() }),
            },
          ]}
        />
      </form>
      <div class="naveg-tela" ref={caixa} classList={{ minha: mao(), aponta: apontando(), fechado: !aberto() }}>
        <canvas
          ref={tela}
          width={tam()[0]}
          height={tam()[1]}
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
          <div class="espera">
            <Gato gato={12} vida={abrindo() ? 'trabalha' : 'dorme'} lado={72} />
          </div>
        </Show>
        <Show when={aberto() && !mao() && pont()}>
          {(p) => (
            <div
              class="ponteiro"
              classList={{ esquerda: p().x > tam()[0] * 0.68, cima: p().y > tam()[1] * 0.8 }}
              style={{ left: `${(p().x / tam()[0]) * 100}%`, top: `${(p().y / tam()[1]) * 100}%` }}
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
        <div class="pilula" role="toolbar" aria-label="Navegador do agente">
          <Show when={passos.latest?.length}>
            <Gaveta
              nome="Passos"
              classe="pil"
              icone={
                <>
                  <span class="num">
                    {passos.latest!.length} {passos.latest!.length === 1 ? 'passo' : 'passos'}
                  </span>
                  <Seta />
                </>
              }
            >
              {() => (
                <ol class="passos">
                  <For each={passos.latest}>{(x) => <li>{passoDito(x)}</li>}</For>
                </ol>
              )}
            </Gaveta>
          </Show>
          <Show when={aberto()}>
            <button
              type="button"
              class="pil"
              aria-label="Apontar um pedaço da página"
              title="Apontar um pedaço da página"
              aria-pressed={apontando()}
              disabled={mao()}
              onClick={() => poeApontando(!apontando())}
            >
              <Icone n="mira" t={17} />
            </button>
            <button
              type="button"
              class="pil"
              aria-label={mao() ? 'Devolver ao agente' : 'Usar com o meu mouse'}
              title={mao() ? 'Devolver ao agente' : 'Usar com o meu mouse'}
              aria-pressed={mao()}
              onClick={() => {
                assume(!mao());
                if (mao()) tela.focus();
              }}
            >
              <Icone n="mao" t={17} />
            </button>
          </Show>
          <Show
            when={dele()}
            fallback={
              <button
                type="button"
                class="pilula-agente"
                onClick={async () => {
                  const q = await pergunta({ titulo: 'Testar no navegador', campo: 'O que testar', longo: true, sim: 'Testar' });
                  if (q) void testaNaTela(q);
                }}
              >
                <Icone n="gato" t={17} />
                Pedir um teste
              </button>
            }
          >
            {(t) => (
              <button type="button" class="pilula-agente" onClick={() => void abreThread(t().id)}>
                <Gato gato={dono()!.gato} lado={20} />
                {dono()!.nome}
              </button>
            )}
          </Show>
        </div>
      </div>
    </section>
  );
}
