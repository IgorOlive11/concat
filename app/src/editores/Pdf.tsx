// PDF com o PDF.js. So as paginas que estao na tela sao desenhadas; o texto continua selecionavel.
import { createResource, createSignal, For, onCleanup, Show } from 'solid-js';
import { getDocument, GlobalWorkerOptions, TextLayer, type PDFDocumentProxy } from 'pdfjs-dist';
import operario from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { BotaoIcone } from '../partes';

GlobalWorkerOptions.workerSrc = operario;
function Pagina(p: { d: PDFDocumentProxy; n: number; escala: number; vista: (n: number) => void }) {
  let caixa!: HTMLDivElement, tela!: HTMLCanvasElement, texto!: HTMLDivElement;
  const [medida] = createResource(
    () => p.n,
    async (n) => {
      const v = (await p.d.getPage(n)).getViewport({ scale: 1 });
      return { w: v.width, h: v.height };
    },
  );
  let feita = 0;
  const pinta = async () => {
    if (feita === p.escala) return;
    feita = p.escala;
    const pg = await p.d.getPage(p.n),
      k = Math.min(2, devicePixelRatio || 1),
      v = pg.getViewport({ scale: p.escala });
    tela.width = Math.round(v.width * k);
    tela.height = Math.round(v.height * k);
    await pg.render({ canvas: tela, viewport: v, transform: [k, 0, 0, k, 0, 0] }).promise;
    texto.replaceChildren();
    texto.style.setProperty('--total-scale-factor', String(p.escala));
    await new TextLayer({ textContentSource: pg.streamTextContent(), container: texto, viewport: v }).render();
  };
  const olha = new IntersectionObserver(
    ([e]) => {
      if (!e.isIntersecting) return;
      p.vista(p.n);
      void pinta().catch(() => {});
    },
    { rootMargin: '400px 0px' },
  );
  onCleanup(() => olha.disconnect());
  return (
    <div
      class="pdf-pagina"
      data-documento
      ref={(e) => {
        caixa = e;
        queueMicrotask(() => olha.observe(caixa));
      }}
      style={{ width: `${(medida()?.w ?? 595) * p.escala}px`, height: `${(medida()?.h ?? 842) * p.escala}px` }}
    >
      <canvas ref={tela} />
      <div class="textLayer" ref={texto} />
    </div>
  );
}
export default function Pdf(p: { url: string; nome: string }) {
  const [escala, poe] = createSignal(0),
    [atual, vista] = createSignal(1);
  const [d] = createResource(
    () => p.url,
    async (u) => {
      const x = await getDocument({ data: new Uint8Array(await (await fetch(u)).arrayBuffer()) }).promise;
      // Comeca com a pagina inteira na largura que ha.
      if (!escala())
        poe(+Math.min(1.3, Math.max(0.4, (folhas.clientWidth - 56) / (await x.getPage(1)).getViewport({ scale: 1 }).width)).toFixed(2));
      return x;
    },
  );
  let folhas!: HTMLDivElement;
  onCleanup(() => void d.latest?.loadingTask.destroy());
  return (
    <Show when={!d.error} fallback={<div class="espera">Não consegui abrir este PDF</div>}>
      <div class="barra-ed">
        <span class="num fraco">
          {atual()} de {d()?.numPages ?? ''}
        </span>
        <span class="folga" />
        <BotaoIcone n="linha" nome="Menor" onClick={() => poe((e) => Math.max(0.5, +(e - 0.15).toFixed(2)))} />
        <span class="num">{escala() ? `${Math.round(escala() * 100)}%` : ''}</span>
        <BotaoIcone n="mais" nome="Maior" onClick={() => poe((e) => Math.min(4, +(e + 0.15).toFixed(2)))} />
      </div>
      <div class="pdf" ref={folhas} tabindex="0" aria-label={p.nome}>
        <Show when={d()} fallback={<div class="espera">Abrindo</div>}>
          {(x) => (
            <Show when={escala()} keyed>
              {(e) => (
                <For each={Array.from({ length: x().numPages }, (_, i) => i + 1)}>
                  {(n) => <Pagina d={x()} n={n} escala={e} vista={vista} />}
                </For>
              )}
            </Show>
          )}
        </Show>
      </div>
    </Show>
  );
}
