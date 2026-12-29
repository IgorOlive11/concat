// Editor de video. O acervo a esquerda, o visor no meio, os ajustes de quem esta escolhido a direita e o tempo embaixo.
import { createEffect, createSignal, on, onCleanup, onMount, Show } from 'solid-js';
import { Portal } from 'solid-js/web';
import { vaga } from '../abrir';
import { falha, muda } from '../loja';
import { Botao, BotaoIcone, Escolha, Icone } from '../partes';
import { mostraNaPasta, ondeSalvar } from '../ponte';
import { Abrindo } from './Abrindo';
import { deBase64 } from './midia';
import { exporta, semFim } from './exporta';
import { Acervo, type Aba } from './video/Acervo';
import { Ajuste } from './video/Ajuste';
import { relogio } from './video/filme';
import { Linha } from './video/Linha';
import { usaMesa, type Mesa } from './video/mesa';
import { Visor } from './video/Visor';
import './video/video.css';

type Trabalho = { id: number; progress: number; finished: boolean; etaSeconds: number | null; result: { error?: string } | null };
/** Gravar o video pronto: tamanho, qualidade e o andamento ate o fim. */
function Exportar(p: { m: Mesa; fecha: () => void }) {
  const m = p.m,
    e = () => m.e()!;
  let caixa!: HTMLDialogElement;
  const lado = () => Math.min(e().w, e().h);
  const [tam, poeTam] = createSignal(String(lado())),
    [fps, poeFps] = createSignal('0'),
    [q, poeQ] = createSignal('boa'),
    [anda, poeAnda] = createSignal<Trabalho | null>(null),
    [foi, poeFoi] = createSignal('');
  let vivo = true;
  onMount(() => {
    caixa.showModal();
    caixa.querySelector<HTMLElement>('.principal')?.focus();
  });
  onCleanup(() => (vivo = false));
  const medida = () => {
    const k = +tam() / lado();
    return [e().w, e().h].map((x) => Math.round((x * k) / 2) * 2);
  };
  // Mil bits por segundo a 1080p e 30 quadros, por qualidade.
  const taxa = () => {
    const [w, h] = medida();
    const base = { leve: 5000, boa: 12000, maxima: 28000 }[q()] ?? 12000;
    return Math.round(base * ((w * h) / (1920 * 1080)) ** 0.85 * ((+fps() || e().fps) > 40 ? 1.5 : 1));
  };
  const peso = () => ((taxa() + 192) * (e().dura / e().fps)) / 8 / 1000;
  const grava = async () => {
    try {
      const onde = await ondeSalvar(`${semFim(m.caminho)}.mp4`);
      if (!onde) return;
      m.para();
      const [width, height] = medida();
      const id = await m.fala<number>('gravar', {
        destino: onde,
        ajustes: { format: 'h264', width, height, bitrateKbps: taxa(), ...(+fps() ? { fps: +fps() } : {}) },
      });
      poeAnda({ id, progress: 0, finished: false, etaSeconds: null, result: null });
      while (vivo) {
        const t = await m.fala<Trabalho | null>('anda', { trabalho: id });
        if (!t) return poeAnda(null);
        poeAnda(t);
        if (t.finished) {
          poeAnda(null);
          if (t.result?.error) {
            if (!/cancel/i.test(t.result.error)) falha(`Não consegui gravar o vídeo: ${t.result.error}`);
          } else poeFoi(onde);
          return;
        }
        await new Promise((r) => setTimeout(r, 300));
      }
    } catch (x) {
      poeAnda(null);
      falha(x);
    }
  };
  const falta = (s: number | null) => (s === null ? '' : s < 60 ? `Faltam ${Math.ceil(s)} s` : `Faltam ${Math.ceil(s / 60)} min`);
  return (
    <dialog
      class="dialogo vd-exportar"
      ref={caixa}
      aria-label="Exportar vídeo"
      onCancel={(x) => (anda() ? x.preventDefault() : p.fecha())}
      onClose={p.fecha}
    >
      <header>
        <h2>{foi() ? 'Vídeo pronto' : anda() ? 'Gravando o vídeo' : 'Exportar vídeo'}</h2>
        <Show when={!anda()}>
          <BotaoIcone n="fecha" nome="Fechar" onClick={p.fecha} />
        </Show>
      </header>
      <Show
        when={!foi()}
        fallback={
          <>
            <p class="vd-caminho">{foi()}</p>
            <div class="acoes fim">
              <Botao onClick={async () => void mostraNaPasta(foi()).catch(falha)}>Mostrar na pasta</Botao>
              <Botao principal onClick={p.fecha}>
                Fechar
              </Botao>
            </div>
          </>
        }
      >
        <Show
          when={anda()}
          fallback={
            <>
              <div class="vd-opcao">
                <span>Tamanho</span>
                <Escolha
                  nome="Tamanho"
                  valor={tam()}
                  opcoes={[...new Set([lado(), 720, 1080, ...(lado() > 1080 ? [1440, 2160] : [])])]
                    .sort((a, b) => a - b)
                    .map((x) => [String(x), x === 2160 ? '4K' : `${x}p${x === lado() ? ', como está' : ''}`] as const)}
                  muda={poeTam}
                />
              </div>
              <div class="vd-opcao">
                <span>Quadros por segundo</span>
                <Escolha
                  nome="Quadros por segundo"
                  valor={fps()}
                  opcoes={[
                    ['0', `Como está, ${+e().fps.toFixed(2)}`],
                    ...(['24', '30', '60'] as const).filter((x) => +x !== e().fps).map((x) => [x, x] as const),
                  ]}
                  muda={poeFps}
                />
              </div>
              <div class="vd-opcao">
                <span>Qualidade</span>
                <Escolha
                  nome="Qualidade"
                  valor={q()}
                  opcoes={[
                    ['leve', 'Leve'],
                    ['boa', 'Boa'],
                    ['maxima', 'Máxima'],
                  ]}
                  muda={poeQ}
                />
              </div>
              <p class="fraco num">
                MP4, {medida().join(' × ')}, {relogio(e().dura, e().fps, false)}, perto de{' '}
                {peso() < 10 ? peso().toFixed(1).replace('.', ',') : Math.round(peso())} MB
              </p>
              <div class="acoes fim">
                <Botao
                  onClick={() =>
                    void exporta(
                      `${semFim(m.caminho)}.jpg`,
                      async () => deBase64(await m.fala<string>('foto', { quadro: Math.round(m.agora()) })),
                      m.corte,
                    )
                  }
                >
                  Só este quadro
                </Botao>
                <Botao principal onClick={() => void grava()}>
                  Gravar MP4
                </Botao>
              </div>
            </>
          }
        >
          {(t) => (
            <>
              <div class="progresso" role="progressbar" aria-valuenow={Math.round(t().progress * 100)}>
                <span style={{ width: `${Math.round(t().progress * 100)}%` }} />
              </div>
              <p class="num">
                {Math.round(t().progress * 100)}% <span class="fraco">{falta(t().etaSeconds)}</span>
              </p>
              <div class="acoes fim">
                <Botao onClick={() => void m.fala('para', { trabalho: t().id })}>Cancelar</Botao>
              </div>
            </>
          )}
        </Show>
      </Show>
    </dialog>
  );
}

export default function Video(p: { caminho: string }) {
  const m = usaMesa(p.caminho);
  const [aba, poeAba] = createSignal<Aba>('midia'),
    [exportando, poeExportando] = createSignal(false),
    [foco, poeFoco] = createSignal(0),
    [estreito, poeEstreito] = createSignal(false);
  let caixa: HTMLElement | undefined;
  createEffect(() => {
    if (!m.e() || !caixa) return;
    const o = new ResizeObserver(([r]) => poeEstreito(r.contentRect.width < 860));
    o.observe(caixa);
    onCleanup(() => o.disconnect());
  });
  createEffect(on(aba, () => estreito() && m.poeSel({ clipes: [], troca: null, fala: null }), { defer: true }));
  const algo = () => m.escolhidos().length > 0 || !!m.troca() || !!m.falaSel();
  onCleanup(() => muda('aviso', ''));
  return (
    <Show when={m.e()} fallback={<Abrindo caminho={p.caminho} erro={m.falhou()} deNovo={() => void m.abre()} />}>
      <section class="editor-v vd" classList={{ estreito: estreito() }} ref={(x) => (caixa = x)}>
        <Show when={vaga()}>
          {(onde) => (
            <Portal mount={onde()}>
              <span class="abre-vaga">
                <span class="fraco num" role="status">
                  {m.ocupado() ? 'Trabalhando' : m.e()!.sujo ? 'Salvando' : m.podeDesfazer() ? 'Salvo' : ''}
                </span>
                <BotaoIcone n="desfaz" nome="Desfazer (Ctrl+Z)" disabled={!m.podeDesfazer()} onClick={m.desfaz} />
                <BotaoIcone n="refaz" nome="Refazer (Ctrl+Y)" disabled={!m.podeRefazer()} onClick={m.refaz} />
                <Botao principal compacto disabled={!m.e()!.dura} onClick={() => poeExportando(true)}>
                  <Icone n="baixa" t={16} />
                  Exportar
                </Botao>
              </span>
            </Portal>
          )}
        </Show>
        <div class="vd-area">
          {/* Estreito, os dois paineis dividem o mesmo lugar: aparece o que a pessoa esta usando. */}
          <Show when={!estreito() || !algo()}>
            <Acervo m={m} aba={aba()} poeAba={poeAba} />
          </Show>
          <Show when={estreito() && algo()}>
            <Ajuste m={m} foco={foco} />
          </Show>
          <Visor m={m} edita={() => poeFoco((n) => n + 1)} />
          <Show when={!estreito() && algo()}>
            <Ajuste m={m} foco={foco} />
          </Show>
        </div>
        <Linha m={m} />
        <Show when={exportando()}>
          <Exportar m={m} fecha={() => poeExportando(false)} />
        </Show>
      </section>
    </Show>
  );
}
