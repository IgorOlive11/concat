// Apresentacao: miniaturas de um lado, a pagina no meio. Sai em PowerPoint editavel, PDF ou imagens.
import { zipSync } from 'fflate';
import { createEffect, createMemo, createSignal, Index, onCleanup, onMount, Show } from 'solid-js';
import { Portal } from 'solid-js/web';
import { falha } from '../loja';
import { Botao, BotaoIcone, Icone, Menu } from '../partes';
import { Barra } from './Barra';
import { arrumaItem, carregaTudo, cores, novoId, pintaCena, type Cena, type Item } from './cena';
import { teclaDesfaz, usaDocumento } from './arquivo';
import { exporta, figurasDe, fotoDe, pdfDeCenas, semFim } from './exporta';
import { escreveJson, Escolhe, itemDeImagem } from './Imagem';
import { Cor, Grupo, Lateral, novoItem } from './Lateral';
import { Palco } from './Palco';
import { fazPptx } from './pptx';

type Slide = { id: string; fundo?: string; itens: Item[]; notas?: string };
type Deck = { tipo: 'concat/slides'; w: number; h: number; fundo: string; slides: Slide[] };
type Jeito = 'capa' | 'texto' | 'duas' | 'numero' | 'imagem' | 'vazio';
const JEITOS: [Jeito, string][] = [
  ['capa', 'Capa'],
  ['texto', 'Título e texto'],
  ['duas', 'Duas colunas'],
  ['numero', 'Número grande'],
  ['imagem', 'Texto e imagem'],
  ['vazio', 'Vazio'],
];

const novoSlide = (j: Jeito): Slide => {
  const k = cores();
  const t = (texto: string, x: number, y: number, w: number, h: number, tamanho: number, o: Partial<Item> = {}) =>
    arrumaItem({ tipo: 'texto', texto, x, y, w, h, tamanho, cor: k.texto, ...o });
  const titulo = (texto = 'Título') => t(texto, 80, 72, 1120, 64, 52, { peso: 700, entrelinha: 1.1 });
  const itens: Record<Jeito, () => Item[]> = {
    capa: () => [
      arrumaItem({ tipo: 'forma', forma: 'retangulo', x: 80, y: 232, w: 96, h: 12, fundo: k.realce }),
      t('Título', 80, 272, 1040, 104, 96, { peso: 700, entrelinha: 1.05 }),
      t('Subtítulo', 80, 400, 900, 42, 32, { cor: k.fraco }),
    ],
    texto: () => [titulo(), t('- Primeiro ponto\n- Segundo ponto\n- Terceiro ponto', 80, 190, 1120, 400, 34, { entrelinha: 1.5 })],
    duas: () => [
      titulo(),
      t('Um lado', 80, 200, 530, 380, 30, { entrelinha: 1.4 }),
      t('Outro lado', 670, 200, 530, 380, 30, { entrelinha: 1.4 }),
    ],
    numero: () => [
      t('87%', 80, 180, 1120, 270, 240, { peso: 700, cor: k.realce, entrelinha: 1.05 }),
      t('O que este número quer dizer', 80, 480, 1000, 48, 38),
    ],
    imagem: () => [
      t('Título', 80, 200, 520, 64, 52, { peso: 700, entrelinha: 1.1 }),
      t('Texto', 80, 290, 520, 300, 30, { entrelinha: 1.4 }),
      arrumaItem({ tipo: 'imagem', x: 680, y: 0, w: 600, h: 720 }),
    ],
    vazio: () => [],
  };
  return { id: novoId(), itens: itens[j]() };
};
const abre = (t: string): Deck => {
  const x = t.trim() ? (JSON.parse(t) as Partial<Deck>) : {};
  const s = (x.slides ?? []).map((y) => ({ ...y, id: y.id ?? novoId(), itens: (y.itens ?? []).map(arrumaItem) }));
  return {
    tipo: 'concat/slides',
    w: x.w ?? 1280,
    h: x.h ?? 720,
    fundo: x.fundo ?? cores().fundo,
    slides: s.length ? s : [novoSlide('capa')],
  };
};
const cenaDe = (d: Deck, s: Slide): Cena => ({ w: d.w, h: d.h, fundo: s.fundo ?? d.fundo, itens: s.itens });

export function Mini(p: { cena: Cena; projeto: string; largura: number }) {
  let tela!: HTMLCanvasElement;
  const pinta = () => pintaCena(tela.getContext('2d')!, p.cena, p.projeto, tela.width / p.cena.w);
  createEffect(() => {
    const c = p.cena;
    const q = requestAnimationFrame(pinta);
    void carregaTudo(p.projeto, c.itens).then(pinta);
    onCleanup(() => cancelAnimationFrame(q));
  });
  return <canvas ref={tela} width={p.largura * 2} height={Math.round((p.largura * 2 * p.cena.h) / p.cena.w)} aria-hidden="true" />;
}
/** Tela cheia, com setas, espaco e clique para andar. */
function Apresenta(p: { deck: Deck; de: number; projeto: string; fecha: () => void }) {
  const [n, vai] = createSignal(p.de);
  let caixa!: HTMLDivElement;
  let tela!: HTMLCanvasElement;
  const anda = (d: number) => {
    const x = n() + d;
    if (x >= p.deck.slides.length) p.fecha();
    else vai(Math.max(0, x));
  };
  const pinta = () => {
    const k = Math.min(innerWidth / p.deck.w, innerHeight / p.deck.h) * devicePixelRatio;
    tela.width = p.deck.w * k;
    tela.height = p.deck.h * k;
    pintaCena(tela.getContext('2d')!, cenaDe(p.deck, p.deck.slides[n()]), p.projeto, k);
  };
  createEffect(() => {
    const s = p.deck.slides[n()];
    pinta();
    void carregaTudo(p.projeto, s.itens).then(pinta);
  });
  const tecla = (e: KeyboardEvent) => {
    if (['ArrowRight', 'ArrowDown', ' ', 'PageDown', 'Enter'].includes(e.key)) anda(1);
    else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) anda(-1);
    else if (e.key === 'Escape') p.fecha();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const mudou = () => {
    if (!document.fullscreenElement) p.fecha();
    else pinta();
  };
  onMount(() => {
    addEventListener('keydown', tecla, true);
    addEventListener('resize', pinta);
    void caixa
      .requestFullscreen()
      .then(() => document.addEventListener('fullscreenchange', mudou))
      .catch(() => {});
  });
  onCleanup(() => {
    removeEventListener('keydown', tecla, true);
    removeEventListener('resize', pinta);
    document.removeEventListener('fullscreenchange', mudou);
    if (document.fullscreenElement) void document.exitFullscreen();
  });
  return (
    <Portal>
      <div class="apresenta" ref={caixa} role="dialog" aria-label={`Slide ${n() + 1} de ${p.deck.slides.length}`} onClick={() => anda(1)}>
        <canvas ref={tela} />
      </div>
    </Portal>
  );
}

export default function Slides(p: { caminho: string }) {
  const d = usaDocumento<Deck>(p.caminho, abre, escreveJson);
  const [qual, vai] = createSignal('');
  const [sel, escolhe] = createSignal<string[]>([]);
  const [mostra, apresenta] = createSignal(false);
  const n = createMemo(() => Math.max(0, d.doc()?.slides.findIndex((s) => s.id === qual()) ?? 0));
  const slide = createMemo(() => d.doc()?.slides[n()]);
  const cena = createMemo(() => (d.doc() && slide() ? cenaDe(d.doc()!, slide()!) : null));
  const naPagina = (f: (s: Slide) => Slide, junta?: string) => {
    const id = slide()!.id;
    d.muda(
      (x) => {
        const slides = x.slides.map((s) => (s.id === id ? f(s) : s));
        return slides.every((s, i) => s === x.slides[i]) ? x : { ...x, slides };
      },
      junta && `${id}:${junta}`,
    );
  };
  const muda = (f: (v: Item[]) => Item[], junta?: string) =>
    naPagina((s) => {
      const itens = f(s.itens);
      return itens === s.itens ? s : { ...s, itens };
    }, junta);
  const poe = (i: Partial<Item>) => {
    const x = arrumaItem(i);
    muda((v) => [...v, x]);
    escolhe([x.id]);
  };
  const vaiPara = (id: string) => {
    vai(id);
    escolhe([]);
  };
  const novo = (s: Slide) => {
    d.muda((x) => ({ ...x, slides: [...x.slides.slice(0, n() + 1), s, ...x.slides.slice(n() + 1)] }));
    vaiPara(s.id);
  };
  const tira = (id: string) => {
    const v = d.doc()!.slides;
    const i = v.findIndex((s) => s.id === id);
    if (v.length < 2) return;
    const perto = (v[i + 1] ?? v[i - 1]).id;
    d.muda((x) => ({ ...x, slides: x.slides.filter((s) => s.id !== id) }));
    vaiPara(perto);
  };
  let arrasta = '';
  const move = (id: string, para: number) =>
    d.muda((x) => {
      const s = x.slides.find((y) => y.id === id);
      if (!s || para < 0 || para >= x.slides.length) return x;
      const r = x.slides.filter((y) => y !== s);
      r.splice(para, 0, s);
      return { ...x, slides: r };
    });
  /** Imagem solta em cima de uma moldura vazia entra nela. */
  const imagens = async (v: string[], x?: number, y?: number) => {
    for (const c of v) {
      if (/\.(mp4|webm|mov|mp3|wav|m4a|ogg)$/i.test(c)) continue;
      try {
        const vazia = slide()!.itens.find((i) => i.tipo === 'imagem' && !i.src);
        if (vazia) {
          muda((w) => w.map((i) => (i.id === vazia.id ? { ...i, src: c } : i)));
          escolhe([vazia.id]);
        } else poe(await itemDeImagem(d.projeto, c, cena()!, x, y));
      } catch (e) {
        falha(e);
      }
    }
  };
  const tecla = (e: KeyboardEvent) => teclaDesfaz(e, d);
  onMount(() => {
    addEventListener('keydown', tecla);
    onCleanup(() => removeEventListener('keydown', tecla));
  });
  const nome = semFim(p.caminho);
  const cenas = () => d.doc()!.slides.map((s) => cenaDe(d.doc()!, s));
  const pptx = async () =>
    fazPptx(
      await Promise.all(
        d.doc()!.slides.map(async (s) => {
          const c = cenaDe(d.doc()!, s);
          return { cena: c, notas: s.notas, figuras: await figurasDe(c, d.projeto) };
        }),
      ),
      nome,
      cores().texto,
    );
  const fotos = async () =>
    zipSync(
      Object.fromEntries(
        await Promise.all(
          cenas().map(async (c, i) => [`${nome}-${String(i + 1).padStart(2, '0')}.png`, await fotoDe(c, d.projeto, 'png', 1.5)] as const),
        ),
      ),
      { level: 0 },
    );
  const teclaLista = (e: KeyboardEvent, id: string) => {
    const v = d.doc()!.slides;
    const i = v.findIndex((s) => s.id === id);
    if (e.key === 'Delete' || e.key === 'Backspace') tira(id);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const k = i + (e.key === 'ArrowDown' ? 1 : -1);
      if (e.altKey) move(id, k);
      else if (v[k]) {
        vaiPara(v[k].id);
        ((e.currentTarget as HTMLElement).parentElement!.children[k] as HTMLElement)?.focus();
      }
    } else return;
    e.preventDefault();
  };
  return (
    <Show
      when={cena()}
      fallback={
        <div class="espera" role="status">
          {d.espera()}
        </div>
      }
    >
      {(c) => (
        <section class="editor-v">
          <Barra
            d={d}
            exporta={[
              { nome: 'PowerPoint', faz: () => void exporta(`${nome}.pptx`, pptx, p.caminho) },
              { nome: 'PDF', faz: () => void exporta(`${nome}.pdf`, () => pdfDeCenas(cenas(), d.projeto), p.caminho) },
              {
                nome: 'Este slide em PNG',
                faz: () => void exporta(`${nome}-${n() + 1}.png`, () => fotoDe(c(), d.projeto, 'png', 1.5), p.caminho),
              },
              { nome: 'Todos em PNG', faz: () => void exporta(`${nome}.zip`, fotos, p.caminho) },
            ]}
          >
            <BotaoIcone n="texto" nome="Texto" onClick={() => poe(novoItem('texto', c()))} />
            <Escolhe n="imagem" nome="Imagem" aceita="image/*" projeto={d.projeto} escolheu={(v) => void imagens(v)} />
            <BotaoIcone n="forma" nome="Retângulo" onClick={() => poe(novoItem('retangulo', c()))} />
            <BotaoIcone n="circulo" nome="Círculo" onClick={() => poe(novoItem('elipse', c()))} />
            <BotaoIcone n="linha" nome="Linha" onClick={() => poe(novoItem('linha', c()))} />
            <Botao compacto onClick={() => apresenta(true)}>
              <Icone n="roda" t={14} />
              Apresentar
            </Botao>
          </Barra>
          <div class="editor-meio">
            <div class="fita-slides">
              <div class="fita-lista" role="listbox" aria-label="Slides">
                <Index each={d.doc()!.slides}>
                  {(s, i) => (
                    <div
                      class="fita-slide"
                      role="option"
                      tabindex={i === n() ? 0 : -1}
                      aria-selected={i === n()}
                      aria-label={`Slide ${i + 1}`}
                      draggable="true"
                      onClick={() => vaiPara(s().id)}
                      onKeyDown={(e) => teclaLista(e, s().id)}
                      onDragStart={() => {
                        arrasta = s().id;
                      }}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => move(arrasta, i)}
                    >
                      <span class="num">{i + 1}</span>
                      <Mini cena={cenaDe(d.doc()!, s())} projeto={d.projeto} largura={132} />
                    </div>
                  )}
                </Index>
              </div>
              <Menu
                nome="Novo slide"
                classe="leve"
                itens={[
                  ...JEITOS.map(([j, t]) => ({ nome: t, faz: () => novo(novoSlide(j)) })),
                  {
                    nome: 'Copiar este',
                    faz: () => novo({ ...slide()!, id: novoId(), itens: slide()!.itens.map((i) => ({ ...i, id: novoId() })) }),
                  },
                ]}
              >
                <Icone n="mais" />
                Slide
              </Menu>
            </div>
            <div class="slide-meio">
              <Palco
                nome={`Slide ${n() + 1}`}
                cena={c()}
                sel={sel()}
                escolhe={escolhe}
                muda={muda}
                solta={(v, x, y) =>
                  void imagens(
                    v.map((i) => i.caminho),
                    x,
                    y,
                  )
                }
              />
              <textarea
                class="notas-ed"
                rows="2"
                aria-label="Notas"
                placeholder="Notas"
                value={slide()!.notas ?? ''}
                onInput={(e) => {
                  const notas = e.currentTarget.value;
                  naPagina((s) => ({ ...s, notas }), 'notas');
                }}
              />
            </div>
            <div class="lado-ed">
              <Lateral
                cena={c()}
                sel={sel()}
                muda={muda}
                escolhe={escolhe}
                vazio={
                  <Grupo nome="Slide">
                    <Cor nome="Fundo" valor={c().fundo} muda={(fundo) => naPagina((s) => ({ ...s, fundo }), 'fundo')} />
                    <Botao
                      compacto
                      onClick={() => d.muda((x) => ({ ...x, fundo: c().fundo, slides: x.slides.map(({ fundo: _, ...s }) => s) }))}
                    >
                      Usar em todos
                    </Botao>
                    <Botao compacto disabled={d.doc()!.slides.length < 2} onClick={() => tira(slide()!.id)}>
                      Apagar slide
                    </Botao>
                  </Grupo>
                }
              />
            </div>
          </div>
          <Show when={mostra()}>
            <Apresenta deck={d.doc()!} de={n()} projeto={d.projeto} fecha={() => apresenta(false)} />
          </Show>
        </section>
      )}
    </Show>
  );
}
