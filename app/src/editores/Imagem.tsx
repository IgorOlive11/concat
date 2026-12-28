// Editor de imagem por camadas. A foto original nunca muda: editar cria um .imagem.json ao lado dela.
import { createResource, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { abreArquivo } from '../abas';
import { falha, loja, projeto as proj } from '../loja';
import { Botao, BotaoIcone, Icone } from '../partes';
import { mostraNaPasta, pj } from '../ponte';
import { Barra } from './Barra';
import { arrumaItem, carrega, cores, endereco, novoId, type Cena, type Item } from './cena';
import { teclaDesfaz, usaDocumento } from './documento';
import { exporta, fotoDe, pdfDeCenas, semFim } from './exporta';
import { Cor, Grupo, Lateral, novoItem, Numero } from './Lateral';
import { Palco } from './Palco';

type Arte = Cena & { tipo: 'concat/imagem' };
const abre = (t: string): Arte => {
  const x = t.trim() ? (JSON.parse(t) as Partial<Arte>) : {};
  return { tipo: 'concat/imagem', w: x.w ?? 1080, h: x.h ?? 1080, fundo: x.fundo ?? cores().fundo, itens: (x.itens ?? []).map(arrumaItem) };
};
export const escreveJson = (d: unknown) => `${JSON.stringify(d, null, 1)}\n`;
const TAMANHOS: [string, number, number][] = [
  ['Post', 1080, 1080],
  ['Retrato', 1080, 1350],
  ['Story', 1080, 1920],
  ['Capa', 1920, 1080],
  ['Miniatura', 1280, 720],
  ['A4', 1240, 1754],
];
export const pequena = (c: string) => c.split('/').at(-1)!;

/** Poe uma imagem do projeto na cena, no tamanho que cabe. */
export const itemDeImagem = async (projeto: string, caminho: string, c: Cena, x = c.w / 2, y = c.h / 2): Promise<Item> => {
  const i = await carrega(projeto, caminho);
  const k = Math.min(1, (c.w * 0.8) / i.naturalWidth, (c.h * 0.8) / i.naturalHeight);
  const [w, h] = [Math.round(i.naturalWidth * k), Math.round(i.naturalHeight * k)];
  return { id: novoId(), tipo: 'imagem', nome: pequena(caminho), src: caminho, x: Math.round(x - w / 2), y: Math.round(y - h / 2), w, h };
};
/** Escolhe um arquivo do computador e guarda no projeto. */
export function Escolhe(p: {
  aceita: string;
  nome: string;
  n: 'imagem' | 'video' | 'som';
  escolheu: (caminhos: string[]) => void;
  projeto: string;
}) {
  let campo!: HTMLInputElement;
  const veio = async () => {
    try {
      const { guardaMidia } = await import('./cena');
      const v: string[] = [];
      for (const f of campo.files ?? []) v.push(await guardaMidia(p.projeto, f.name, new Uint8Array(await f.arrayBuffer())));
      campo.value = '';
      if (v.length) p.escolheu(v);
    } catch (e) {
      falha(e);
    }
  };
  return (
    <>
      <BotaoIcone n={p.n} nome={p.nome} onClick={() => campo.click()} />
      <input type="file" hidden multiple accept={p.aceita} ref={campo} onChange={() => void veio()} />
    </>
  );
}

function Foto(p: { caminho: string }) {
  const projeto = loja.projeto;
  const [src] = createResource(() => endereco(projeto, p.caminho));
  const [tam, mede] = createSignal('');
  const edita = async () => {
    try {
      const i = await carrega(projeto, p.caminho);
      const c = p.caminho.replace(/\.\w+$/, '.imagem.json');
      const ja = await pj(projeto, 'ler', { caminho: c }).catch(() => null);
      if (!ja)
        await pj(projeto, 'gravar', {
          caminho: c,
          antes: null,
          texto: escreveJson({
            tipo: 'concat/imagem',
            w: i.naturalWidth,
            h: i.naturalHeight,
            fundo: '',
            itens: [
              { id: novoId(), tipo: 'imagem', nome: pequena(p.caminho), src: p.caminho, x: 0, y: 0, w: i.naturalWidth, h: i.naturalHeight },
            ],
          } satisfies Arte),
        });
      abreArquivo(c);
    } catch (e) {
      falha(e);
    }
  };
  return (
    <section class="editor-v">
      <div class="barra-ed">
        <span class="mono cheio">{p.caminho}</span>
        <span class="fraco num">{tam()}</span>
        <span class="folga" />
        <Show when={!proj()?.maquina}>
          <Botao compacto onClick={() => void mostraNaPasta(`${proj()!.pasta}/${p.caminho}`)}>
            Mostrar na pasta
          </Botao>
        </Show>
        <Botao compacto principal onClick={() => void edita()}>
          Editar
        </Botao>
      </div>
      <div class="ver-foto">
        <Show when={src()}>
          {(u) => (
            <img
              src={u()}
              alt={pequena(p.caminho)}
              onLoad={(e) => mede(`${e.currentTarget.naturalWidth} × ${e.currentTarget.naturalHeight}`)}
            />
          )}
        </Show>
      </div>
    </section>
  );
}
function Arte(p: { caminho: string }) {
  const d = usaDocumento<Arte>(p.caminho, abre, escreveJson);
  const [sel, escolhe] = createSignal<string[]>([]);
  const muda = (f: (v: Item[]) => Item[], junta?: string) =>
    d.muda((x) => {
      const itens = f(x.itens);
      return itens === x.itens ? x : { ...x, itens };
    }, junta);
  const poe = (i: Partial<Item>) => {
    const n = arrumaItem(i);
    muda((v) => [...v, n]);
    escolhe([n.id]);
  };
  const imagens = async (v: string[], x?: number, y?: number) => {
    for (const c of v)
      if (!/\.(mp4|webm|mov|mp3|wav|m4a|ogg)$/i.test(c))
        try {
          poe(await itemDeImagem(d.projeto, c, d.doc()!, x, y));
        } catch (e) {
          falha(e);
        }
  };
  const nome = semFim(p.caminho);
  const tecla = (e: KeyboardEvent) => teclaDesfaz(e, d);
  onMount(() => {
    addEventListener('keydown', tecla);
    onCleanup(() => removeEventListener('keydown', tecla));
  });
  let arrasta = '';
  const camada = (alvo: string) =>
    muda((v) => {
      const i = v.find((x) => x.id === arrasta);
      if (!i || alvo === arrasta) return v;
      const r = v.filter((x) => x !== i);
      const para = v.findIndex((x) => x.id === alvo);
      r.splice(para, 0, i);
      return r;
    });
  return (
    <Show
      when={d.doc()}
      fallback={
        <div class="espera" role="status">
          Abrindo
        </div>
      }
    >
      {(x) => (
        <section class="editor-v">
          <Barra
            d={d}
            exporta={[
              { nome: 'PNG', faz: () => void exporta(`${nome}.png`, () => fotoDe(x(), d.projeto, 'png')) },
              { nome: 'PNG em dobro', faz: () => void exporta(`${nome}@2x.png`, () => fotoDe(x(), d.projeto, 'png', 2)) },
              { nome: 'JPG', faz: () => void exporta(`${nome}.jpg`, () => fotoDe(x(), d.projeto, 'jpeg')) },
              { nome: 'WebP', faz: () => void exporta(`${nome}.webp`, () => fotoDe(x(), d.projeto, 'webp')) },
              { nome: 'PDF', faz: () => void exporta(`${nome}.pdf`, () => pdfDeCenas([x()], d.projeto)) },
            ]}
          >
            <BotaoIcone n="texto" nome="Título" onClick={() => poe(novoItem('titulo', x()))} />
            <Escolhe n="imagem" nome="Imagem" aceita="image/*" projeto={d.projeto} escolheu={(v) => void imagens(v)} />
            <BotaoIcone n="forma" nome="Retângulo" onClick={() => poe(novoItem('retangulo', x()))} />
            <BotaoIcone n="circulo" nome="Círculo" onClick={() => poe(novoItem('elipse', x()))} />
            <BotaoIcone n="linha" nome="Linha" onClick={() => poe(novoItem('linha', x()))} />
          </Barra>
          <div class="editor-meio">
            <Palco
              nome="Imagem"
              cena={x()}
              sel={sel()}
              escolhe={escolhe}
              muda={muda}
              solta={(v, a, b) =>
                void imagens(
                  v.map((i) => i.caminho),
                  a,
                  b,
                )
              }
            />
            <div class="lado-ed">
              <Lateral
                cena={x()}
                sel={sel()}
                muda={muda}
                escolhe={escolhe}
                vazio={
                  <Grupo nome="Página">
                    <select
                      aria-label="Tamanho pronto"
                      value=""
                      onChange={(e) => {
                        const t = TAMANHOS.find((y) => y[0] === e.currentTarget.value);
                        if (t) d.muda((y) => ({ ...y, w: t[1], h: t[2] }));
                        e.currentTarget.value = '';
                      }}
                    >
                      <option value="">Tamanho pronto</option>
                      <For each={TAMANHOS}>
                        {([n, w, h]) => (
                          <option value={n}>
                            {n}, {w} × {h}
                          </option>
                        )}
                      </For>
                    </select>
                    <div class="par">
                      <Numero nome="Largura" valor={x().w} min={16} max={8000} muda={(w) => d.muda((y) => ({ ...y, w }))} />
                      <Numero nome="Altura" valor={x().h} min={16} max={8000} muda={(h) => d.muda((y) => ({ ...y, h }))} />
                    </div>
                    <Cor
                      nome="Fundo"
                      valor={x().fundo || undefined}
                      vazia
                      muda={(c) => d.muda((y) => ({ ...y, fundo: c ?? '' }), 'fundo')}
                    />
                  </Grupo>
                }
              />
              <section class="camadas-ed">
                <h2>Camadas</h2>
                <For each={[...x().itens].reverse()} fallback={<p class="fraco sub">Nada na página.</p>}>
                  {(i) => (
                    <div
                      class="camada"
                      classList={{ ligada: sel().includes(i.id) }}
                      draggable="true"
                      onDragStart={() => {
                        arrasta = i.id;
                      }}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => camada(i.id)}
                    >
                      <button
                        type="button"
                        class="camada-nome"
                        aria-pressed={sel().includes(i.id)}
                        onClick={(e) => escolhe(e.shiftKey ? [...sel(), i.id] : [i.id])}
                      >
                        <Icone n={i.tipo === 'texto' ? 'texto' : i.tipo === 'forma' ? 'forma' : 'imagem'} t={15} />
                        <span class="cheio">
                          {i.tipo === 'texto'
                            ? i.texto?.split('\n')[0]
                            : (i.nome ??
                              ({ retangulo: 'Retângulo', elipse: 'Círculo', linha: 'Linha' } as Record<string, string>)[
                                i.forma ?? 'retangulo'
                              ])}
                        </span>
                      </button>
                      <BotaoIcone
                        n="olho"
                        nome={i.oculto ? 'Mostrar' : 'Esconder'}
                        class={i.oculto ? 'apagado' : ''}
                        onClick={() => muda((v) => v.map((y) => (y.id === i.id ? { ...y, oculto: !y.oculto } : y)))}
                      />
                    </div>
                  )}
                </For>
              </section>
            </div>
          </div>
        </section>
      )}
    </Show>
  );
}
export default function Imagem(p: { caminho: string }) {
  return (
    <Show when={/\.json$/i.test(p.caminho)} fallback={<Foto caminho={p.caminho} />}>
      <Arte caminho={p.caminho} />
    </Show>
  );
}
