// Editor de video: palco em cima, linha do tempo embaixo. O arquivo original nunca muda.
import { createEffect, createMemo, createResource, createSignal, For, Index, onCleanup, onMount, Show } from 'solid-js';
import { abreArquivo } from '../abas';
import { falha, loja, muda as mudaLoja } from '../loja';
import { Botao, BotaoIcone, Divisa, Icone } from '../partes';
import { pj } from '../ponte';
import { Barra } from './Barra';
import { arrumaItem, enderecoMidia, novoId, telaDe, comoBytes, type Cena, type Item } from './cena';
import { teclaDesfaz, usaDocumento } from './documento';
import { exporta, semFim } from './exporta';
import { abreFilme, duracao, gravaFilme, noAr, pintaFilme, type Clipe, type Efeito, type Filme } from './filme';
import { escreveJson, Escolhe, itemDeImagem, pequena } from './Imagem';
import { Cor, Deslize, Grupo, Lateral, novoItem, Numero } from './Lateral';
import { Palco } from './Palco';

const SOM = /\.(mp3|wav|m4a|ogg|flac)$/i;
const VIDEO = /\.(mp4|webm|mov)$/i;
const relogio = (s: number) =>
  `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}.${Math.floor((s % 1) * 10)}`;
const TAMANHOS: [string, number, number][] = [
  ['Deitado', 1920, 1080],
  ['Em pé', 1080, 1920],
  ['Quadrado', 1080, 1080],
];
/** Le tamanho e duracao sem baixar o arquivo inteiro. */
const metadados = async (projeto: string, src: string, som: boolean) => {
  const e = document.createElement(som ? 'audio' : 'video');
  e.preload = 'metadata';
  e.src = await enderecoMidia(projeto, src);
  await new Promise<void>((ok, ruim) => {
    e.onloadedmetadata = () => ok();
    e.onerror = () => ruim(new Error(`Não consigo ler ${src}`));
  });
  // WebM gravado ao vivo nao diz quanto dura ate alguem ir ao fim.
  if (!Number.isFinite(e.duration)) {
    e.currentTime = 1e7;
    await new Promise((ok) => {
      e.ondurationchange = ok;
      setTimeout(ok, 3000);
    });
  }
  const r = {
    dura: Number.isFinite(e.duration) ? e.duration : 5,
    w: (e as HTMLVideoElement).videoWidth || 0,
    h: (e as HTMLVideoElement).videoHeight || 0,
  };
  e.removeAttribute('src');
  e.load();
  return r;
};

function Ver(p: { caminho: string }) {
  const projeto = loja.projeto;
  const [src] = createResource(() => enderecoMidia(projeto, p.caminho).catch(() => ''));
  const edita = async () => {
    try {
      const c = p.caminho.replace(/\.\w+$/, '.video.json');
      if (!(await pj(projeto, 'ler', { caminho: c }).catch(() => null))) {
        const m = await metadados(projeto, p.caminho, false);
        const f: Filme = {
          ...abreFilme(''),
          w: m.w || 1920,
          h: m.h || 1080,
          trilhas: [
            {
              id: novoId(),
              clipes: [
                {
                  id: novoId(),
                  de: 0,
                  dura: m.dura,
                  item: arrumaItem({ tipo: 'video', src: p.caminho, nome: pequena(p.caminho), w: m.w || 1920, h: m.h || 1080 }),
                },
              ],
            },
          ],
        };
        await pj(projeto, 'gravar', { caminho: c, texto: escreveJson(f), antes: null });
      }
      abreArquivo(c);
    } catch (e) {
      falha(e);
    }
  };
  return (
    <section class="editor-v">
      <div class="barra-ed">
        <span class="mono cheio">{p.caminho}</span>
        <span class="folga" />
        <Botao compacto principal onClick={() => void edita()}>
          Editar
        </Botao>
      </div>
      <div class="ver-foto">
        <Show when={src()}>{(u) => <video src={u()} controls />}</Show>
      </div>
    </section>
  );
}

function Montagem(p: { caminho: string }) {
  const d = usaDocumento<Filme>(p.caminho, abreFilme, escreveJson);
  const [agora, poeAgora] = createSignal(0);
  const [toca, poeToca] = createSignal(false);
  const [sel, escolhe] = createSignal<string[]>([]);
  const [porSegundo, amplia] = createSignal(60);
  const [parte, poeParte] = createSignal(-1);
  const fim = createMemo(() => (d.doc() ? duracao(d.doc()!) : 0));
  const clipes = createMemo(() => d.doc()?.trilhas.flatMap((t) => t.clipes) ?? []);
  const clipe = createMemo(() => clipes().find((c) => c.id === sel()[0]));
  const medias = new Map<string, HTMLVideoElement | HTMLAudioElement>();
  const [quadro, pede] = createSignal(0, { equals: false });

  // Um elemento de video ou som por clipe, criado so quando ele chega perto da agulha.
  const media = (c: Clipe) => {
    const src = c.som ?? (c.item?.tipo === 'video' ? c.item.src : undefined);
    if (!src) return;
    let e = medias.get(c.id);
    if (!e || e.dataset.src !== src) {
      e?.pause();
      e = document.createElement(c.som ? 'audio' : 'video');
      e.preload = 'auto';
      e.crossOrigin = 'anonymous';
      e.dataset.src = src;
      const x = e;
      x.onseeked = x.onloadeddata = () => pede(0);
      void enderecoMidia(d.projeto, src).then((u) => {
        x.src = u;
      }, falha);
      medias.set(c.id, e);
    }
    return e;
  };
  const acerta = (t: number, andando: boolean) => {
    for (const c of clipes()) {
      if (!noAr(c, t)) {
        const e = medias.get(c.id);
        if (e && !e.paused) e.pause();
        if (andando && c.de > t && c.de - t < 2) media(c);
        continue;
      }
      const e = media(c);
      if (!e) continue;
      const la = (c.corta ?? 0) + t - c.de;
      e.volume = Math.min(1, (c.volume ?? 100) / 100);
      if (Math.abs(e.currentTime - la) > (andando ? 0.25 : 0.02)) e.currentTime = la;
      if (andando && e.paused) void e.play().catch(() => {});
      else if (!andando && !e.paused) e.pause();
    }
  };
  const vai = (t: number) => {
    poeAgora(Math.max(0, Math.min(t, fim())));
    if (!toca()) acerta(agora(), false);
    pede(0);
  };
  let vez = 0;
  createEffect(() => {
    if (!toca()) {
      acerta(agora(), false);
      return;
    }
    let antes = performance.now();
    if (agora() >= fim() - 0.05) poeAgora(0);
    const roda = (x: number) => {
      const t = agora() + (x - antes) / 1000;
      antes = x;
      if (t >= fim()) {
        poeAgora(fim());
        poeToca(false);
        return;
      }
      poeAgora(t);
      acerta(t, true);
      pede(0);
      vez = requestAnimationFrame(roda);
    };
    vez = requestAnimationFrame(roda);
    onCleanup(() => cancelAnimationFrame(vez));
  });
  createEffect(() => {
    const vivos = new Set(clipes().map((c) => c.id));
    for (const [k, e] of medias)
      if (!vivos.has(k)) {
        e.pause();
        e.removeAttribute('src');
        medias.delete(k);
      }
    if (!toca()) acerta(agora(), false);
  });
  onCleanup(() => {
    cancelAnimationFrame(vez);
    for (const e of medias.values()) {
      e.pause();
      e.removeAttribute('src');
      e.load();
    }
  });

  // O palco mexe em itens; aqui eles voltam para dentro dos clipes que estao no ar.
  const noPalco = createMemo<Cena>(() => {
    const f = d.doc() ?? abreFilme('');
    return {
      w: f.w,
      h: f.h,
      fundo: f.fundo,
      itens: [...f.trilhas].reverse().flatMap((t) => t.clipes.filter((c) => c.item && noAr(c, agora())).map((c) => c.item!)),
    };
  });
  const selItens = createMemo(() =>
    clipes()
      .filter((c) => sel().includes(c.id) && c.item && noAr(c, agora()))
      .map((c) => c.item!.id),
  );
  const escolheItens = (ids: string[]) =>
    escolhe(
      clipes()
        .filter((c) => c.item && ids.includes(c.item.id))
        .map((c) => c.id),
    );
  const mudaClipes = (f: (c: Clipe) => Clipe | null, junta?: string) =>
    d.muda(
      (x) => ({
        ...x,
        trilhas: x.trilhas.map((t) => ({ ...t, clipes: t.clipes.flatMap((c) => f(c) ?? []) })).filter((t) => t.clipes.length),
      }),
      junta,
    );
  const mudaItens = (f: (v: Item[]) => Item[], junta?: string) => {
    const antes = noPalco().itens;
    const depois = f(antes);
    if (depois === antes) return;
    const m = new Map(depois.map((i) => [i.id, i]));
    const eram = new Set(antes.map((i) => i.id));
    mudaClipes(
      (c) =>
        !c.item || !eram.has(c.item.id)
          ? c
          : m.has(c.item.id)
            ? m.get(c.item.id) === c.item
              ? c
              : { ...c, item: m.get(c.item.id) }
            : null,
      junta,
    );
    for (const i of depois) if (!eram.has(i.id)) poe({ item: i, dura: 4 });
  };
  /** Entra na primeira trilha com lugar livre naquele instante; som vai para baixo de tudo. */
  const poe = (c: Partial<Clipe>, de = agora()) => {
    const n: Clipe = { id: novoId(), de: Math.round(de * 20) / 20, dura: 4, ...c };
    const visual = !!n.item;
    d.muda((x) => {
      const livre = x.trilhas.findIndex((t) =>
        t.clipes.every((y) => !!y.item === visual && (y.de >= n.de + n.dura || y.de + y.dura <= n.de)),
      );
      if (livre >= 0 && (n.item?.tipo === 'video' || !visual))
        return { ...x, trilhas: x.trilhas.map((t, i) => (i === livre ? { ...t, clipes: [...t.clipes, n] } : t)) };
      const nova = { id: novoId(), clipes: [n] };
      // Video e o fundo: entra atras de texto e imagem, mas antes dos sons.
      const fundo = x.trilhas.findLastIndex((t) => t.clipes[0]?.item) + 1;
      if (n.item?.tipo === 'video') return { ...x, trilhas: [...x.trilhas.slice(0, fundo), nova, ...x.trilhas.slice(fundo)] };
      return { ...x, trilhas: visual ? [nova, ...x.trilhas] : [...x.trilhas, nova] };
    });
    escolhe([n.id]);
  };
  const entra = async (v: string[], x?: number, y?: number) => {
    for (const c of v) {
      try {
        if (SOM.test(c)) {
          const m = await metadados(d.projeto, c, true);
          poe({ som: c, dura: m.dura }, 0);
        } else if (VIDEO.test(c)) {
          const m = await metadados(d.projeto, c, false);
          const f = d.doc()!;
          poe(
            { dura: m.dura, item: arrumaItem({ tipo: 'video', src: c, nome: pequena(c), x: 0, y: 0, w: f.w, h: f.h, encaixe: 'cabe' }) },
            Math.max(
              0,
              ...f.trilhas.filter((t) => t.clipes.some((k) => k.item?.tipo === 'video')).flatMap((t) => t.clipes.map((k) => k.de + k.dura)),
            ),
          );
        } else poe({ item: await itemDeImagem(d.projeto, c, noPalco(), x, y) });
      } catch (e) {
        falha(e);
      }
    }
  };
  const divide = () => {
    const t = agora();
    const alvos = (sel().length ? clipes().filter((c) => sel().includes(c.id)) : clipes())
      .filter((c) => t > c.de + 0.05 && t < c.de + c.dura - 0.05)
      .map((c) => c.id);
    if (alvos.length)
      d.muda((x) => ({
        ...x,
        trilhas: x.trilhas.map((r) => ({
          ...r,
          clipes: r.clipes.flatMap((c) =>
            alvos.includes(c.id)
              ? [
                  { ...c, dura: t - c.de, sai: undefined },
                  {
                    ...c,
                    id: novoId(),
                    de: t,
                    dura: c.de + c.dura - t,
                    corta: (c.corta ?? 0) + t - c.de,
                    entra: undefined,
                    item: c.item && { ...c.item, id: novoId() },
                  },
                ]
              : [c],
          ),
        })),
      }));
  };
  const apaga = () => {
    const s = sel();
    if (s.length) {
      mudaClipes((c) => (s.includes(c.id) ? null : c));
      escolhe([]);
    }
  };

  const tecla = (e: KeyboardEvent) => {
    if (teclaDesfaz(e, d) || (e.target as HTMLElement).matches('input, textarea, select, [contenteditable=true]')) return;
    if ((e.target as HTMLElement).closest('.conversa, .lado, dialog, .terminais')) return;
    if (e.key === ' ') poeToca(!toca());
    else if (e.key.toLowerCase() === 's' && !e.ctrlKey && !e.metaKey) divide();
    else if (e.key === 'Home') vai(0);
    else if (e.key === 'End') vai(fim());
    else if ((e.key === ',' || e.key === '.') && d.doc()) vai(agora() + (e.key === '.' ? 1 : -1) / d.doc()!.fps);
    else return;
    e.preventDefault();
  };
  onMount(() => {
    addEventListener('keydown', tecla);
    onCleanup(() => removeEventListener('keydown', tecla));
  });
  const nome = semFim(p.caminho);
  let para = false;
  const grava = () => {
    para = false;
    poeToca(false);
    poeParte(0);
    void exporta(`${nome}.mp4`, () =>
      gravaFilme(d.doc()!, d.projeto, poeParte, () => para).catch((e) => {
        if (String(e).includes('parou')) mudaLoja('aviso', '');
        throw e;
      }),
    ).then(() => {
      poeParte(-1);
      if (para) mudaLoja('erro', '');
    });
  };
  /** Enquanto o video procura o quadro, a tela fica com o anterior em vez de piscar vazia. */
  const buscando = () =>
    !toca() &&
    clipes().some((c) => {
      const e = medias.get(c.id);
      return noAr(c, agora()) && c.item?.tipo === 'video' && !!e?.seeking && (e as HTMLVideoElement).videoWidth > 0;
    });
  const pinta = createMemo(() => {
    quadro();
    return (c: CanvasRenderingContext2D, k: number, fora?: string) =>
      !buscando() &&
      pintaFilme(
        c,
        d.doc()!,
        agora() >= fim() ? Math.max(0, fim() - 0.001) : agora(),
        d.projeto,
        k,
        (x) => {
          const e = medias.get(x.id) as HTMLVideoElement | undefined;
          return e?.videoWidth && e.readyState >= 2 ? { fonte: e, w: e.videoWidth, h: e.videoHeight } : null;
        },
        fora,
      );
  });

  // ---- linha do tempo
  let faixa!: HTMLDivElement;
  const arrasta = (e: PointerEvent, c: Clipe, que: 'move' | 'de' | 'ate') => {
    if (e.button) return;
    e.stopPropagation();
    escolhe(e.shiftKey ? [...new Set([...sel(), c.id])] : sel().includes(c.id) ? sel() : [c.id]);
    const b = e.currentTarget as HTMLElement;
    b.setPointerCapture(e.pointerId);
    const x0 = e.clientX;
    const y0 = e.clientY;
    const pontos = [
      0,
      agora(),
      ...clipes()
        .filter((x) => !sel().includes(x.id))
        .flatMap((x) => [x.de, x.de + x.dura]),
    ];
    const gruda = (t: number) => pontos.find((q) => Math.abs(q - t) * porSegundo() < 7) ?? t;
    const vao = new Map(
      clipes()
        .filter((x) => sel().includes(x.id))
        .map((x) => [x.id, x]),
    );
    const chave = `arrasta:${e.timeStamp}`;
    const anda = (m: PointerEvent) => {
      const dt = (m.clientX - x0) / porSegundo();
      if (que === 'move') {
        const inicio = gruda(c.de + dt);
        const fimDele = gruda(c.de + dt + c.dura);
        const dd = inicio !== c.de + dt ? inicio - c.de : fimDele - c.dura - c.de;
        const menor = Math.min(...[...vao.values()].map((x) => x.de));
        mudaClipes((x) => {
          const v = vao.get(x.id);
          return v ? { ...x, de: v.de + Math.max(-menor, dd) } : x;
        }, chave);
      } else if (que === 'ate') {
        const novo = Math.max(0.1, gruda(c.de + c.dura + dt) - c.de);
        mudaClipes((x) => (x.id === c.id ? { ...x, dura: novo } : x), chave);
      } else {
        const de = Math.min(
          c.de + c.dura - 0.1,
          Math.max(0, gruda(c.de + dt), c.de - (c.som || c.item?.tipo === 'video' ? (c.corta ?? 0) : 1e9)),
        );
        mudaClipes(
          (x) =>
            x.id === c.id
              ? {
                  ...x,
                  de,
                  dura: c.de + c.dura - de,
                  corta: c.som || c.item?.tipo === 'video' ? Math.max(0, (c.corta ?? 0) + de - c.de) : c.corta,
                }
              : x,
          chave,
        );
      }
    };
    const solta = (m: PointerEvent) => {
      b.removeEventListener('pointermove', anda);
      const linhas = Math.round((m.clientY - y0) / 44);
      if (que === 'move' && linhas && vao.size === 1) mudaTrilha(c.id, linhas, chave);
    };
    b.addEventListener('pointermove', anda);
    b.addEventListener('pointerup', solta, { once: true });
  };
  const mudaTrilha = (id: string, linhas: number, chave: string) =>
    d.muda((x) => {
      const de = x.trilhas.findIndex((t) => t.clipes.some((c) => c.id === id));
      const c = x.trilhas[de].clipes.find((y) => y.id === id)!;
      const para2 = de + linhas;
      const r = x.trilhas.map((t) => ({ ...t, clipes: t.clipes.filter((y) => y.id !== id) }));
      const alvo = r[para2];
      if (alvo && alvo.clipes.every((y) => !!y.item === !!c.item && (y.de >= c.de + c.dura || y.de + y.dura <= c.de))) alvo.clipes.push(c);
      else r.splice(Math.max(0, Math.min(r.length, linhas < 0 ? para2 : para2 + 1)), 0, { id: novoId(), clipes: [c] });
      return { ...x, trilhas: r.filter((t) => t.clipes.length) };
    }, chave);
  const agulha = (e: PointerEvent) => {
    const r = faixa.getBoundingClientRect();
    const la = (m: PointerEvent) => vai((m.clientX - r.left + faixa.scrollLeft - 12) / porSegundo());
    poeToca(false);
    la(e);
    const b = e.currentTarget as HTMLElement;
    b.setPointerCapture(e.pointerId);
    b.addEventListener('pointermove', la);
    b.addEventListener('pointerup', () => b.removeEventListener('pointermove', la), { once: true });
  };
  const passo = createMemo(() => [0.5, 1, 2, 5, 10, 30, 60, 300].find((s) => s * porSegundo() >= 64) ?? 600);
  const marcas = createMemo(() => Array.from({ length: Math.ceil((fim() + 20) / passo()) }, (_, i) => i * passo()));
  const nomeClipe = (c: Clipe) =>
    c.som ? pequena(c.som) : c.item!.tipo === 'texto' ? c.item!.texto!.split('\n')[0] : (c.item!.nome ?? 'Forma');
  const poeClipe = (m: Partial<Clipe>, junta?: string) => {
    const s = sel();
    mudaClipes((c) => (s.includes(c.id) ? { ...c, ...m } : c), junta);
  };
  const EF: [Efeito | '', string][] = [
    ['', 'Corte'],
    ['aparece', 'Aparece'],
    ['sobe', 'Sobe'],
    ['desliza', 'Desliza'],
    ['cresce', 'Cresce'],
  ];
  const Ajustes = () => (
    <Show when={clipe()}>
      {(c) => (
        <Grupo nome="Tempo">
          <div class="par">
            <Numero nome="Início" valor={c().de} min={0} passo={0.1} muda={(de) => poeClipe({ de })} />
            <Numero nome="Duração" valor={c().dura} min={0.1} passo={0.1} muda={(dura) => poeClipe({ dura })} />
          </div>
          <Show when={c().som || c().item?.tipo === 'video'}>
            <Deslize nome="Volume" valor={c().volume ?? 100} min={0} max={100} muda={(volume) => poeClipe({ volume }, 'volume')} />
          </Show>
          <Show when={c().item}>
            <div class="par">
              <label class="campo-n">
                <span>Entrada</span>
                <select
                  value={c().entra ?? ''}
                  onChange={(e) => poeClipe({ entra: (e.currentTarget.value || undefined) as Efeito | undefined })}
                >
                  <For each={EF}>{([k, n]) => <option value={k}>{n}</option>}</For>
                </select>
              </label>
              <label class="campo-n">
                <span>Saída</span>
                <select
                  value={c().sai ?? ''}
                  onChange={(e) => poeClipe({ sai: (e.currentTarget.value || undefined) as Efeito | undefined })}
                >
                  <For each={EF}>{([k, n]) => <option value={k}>{n}</option>}</For>
                </select>
              </label>
            </div>
            <Show when={c().item!.tipo === 'imagem' || c().item!.tipo === 'video'}>
              <label class="campo-n">
                <span>Movimento</span>
                <select
                  value={c().movimento ?? ''}
                  onChange={(e) => poeClipe({ movimento: (e.currentTarget.value || undefined) as Clipe['movimento'] })}
                >
                  <option value="">Parado</option>
                  <option value="aproxima">Aproxima</option>
                  <option value="afasta">Afasta</option>
                </select>
              </label>
            </Show>
          </Show>
        </Grupo>
      )}
    </Show>
  );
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
              { nome: 'MP4', desligado: !fim() || parte() >= 0, faz: grava },
              {
                nome: 'Este quadro em PNG',
                faz: () =>
                  void exporta(`${nome}.png`, async () => {
                    const t = await telaDe({ ...noPalco(), itens: [] }, d.projeto);
                    pinta()(t.getContext('2d')!, 1);
                    return comoBytes(t, 'image/png');
                  }),
              },
            ]}
          >
            <Escolhe n="video" nome="Vídeo ou imagem" aceita="video/*,image/*" projeto={d.projeto} escolheu={(v) => void entra(v)} />
            <Escolhe n="som" nome="Som" aceita="audio/*" projeto={d.projeto} escolheu={(v) => void entra(v)} />
            <BotaoIcone
              n="texto"
              nome="Texto"
              onClick={() => poe({ item: arrumaItem(novoItem('titulo', noPalco())), entra: 'sobe', sai: 'aparece' })}
            />
            <BotaoIcone n="forma" nome="Forma" onClick={() => poe({ item: arrumaItem(novoItem('retangulo', noPalco())) })} />
            <BotaoIcone n="corta" nome="Dividir na agulha (S)" onClick={divide} />
            <BotaoIcone n="lixo" nome="Apagar" disabled={!sel().length} onClick={apaga} />
          </Barra>
          <Show when={parte() >= 0}>
            <div class="gravando">
              <div class="progresso">
                <span style={{ width: `${Math.round(parte() * 100)}%` }} />
              </div>
              <span class="num">{Math.round(parte() * 100)}%</span>
              <Botao
                compacto
                onClick={() => {
                  para = true;
                }}
              >
                Parar
              </Botao>
            </div>
          </Show>
          <div class="editor-meio">
            <Palco
              nome="Vídeo"
              cena={noPalco()}
              sel={selItens()}
              escolhe={escolheItens}
              muda={mudaItens}
              pinta={pinta()}
              solta={(v, a, b) =>
                void entra(
                  v.map((i) => i.caminho),
                  a,
                  b,
                )
              }
            />
            <div class="lado-ed">
              <Lateral
                cena={noPalco()}
                sel={selItens()}
                muda={mudaItens}
                escolhe={escolheItens}
                extra={<Ajustes />}
                vazio={
                  <Show
                    when={clipe()}
                    fallback={
                      <Grupo nome="Vídeo">
                        <select
                          aria-label="Tamanho"
                          value={TAMANHOS.find((t) => t[1] === x().w && t[2] === x().h)?.[0] ?? ''}
                          onChange={(e) => {
                            const t = TAMANHOS.find((y) => y[0] === e.currentTarget.value);
                            if (t) d.muda((y) => ({ ...y, w: t[1], h: t[2] }));
                          }}
                        >
                          <option value="" disabled>
                            {x().w} × {x().h}
                          </option>
                          <For each={TAMANHOS}>
                            {([n, w, h]) => (
                              <option value={n}>
                                {n}, {w} × {h}
                              </option>
                            )}
                          </For>
                        </select>
                        <Cor nome="Fundo" valor={x().fundo} muda={(c) => d.muda((y) => ({ ...y, fundo: c ?? '' }), 'fundo')} />
                      </Grupo>
                    }
                  >
                    <Ajustes />
                  </Show>
                }
              />
            </div>
          </div>
          <div class="tempo">
            <Divisa nome="Altura da linha do tempo" guarda="l-tempo" padrao={210} min={120} max={520} deitada inverte />
            <div class="tempo-cab">
              <BotaoIcone
                n={toca() ? 'para' : 'roda'}
                nome={toca() ? 'Parar' : 'Tocar'}
                disabled={!fim()}
                onClick={() => poeToca(!toca())}
              />
              <span class="num">
                {relogio(agora())} / {relogio(fim())}
              </span>
              <span class="folga" />
              <input
                type="range"
                aria-label="Zoom da linha do tempo"
                min={8}
                max={240}
                value={porSegundo()}
                onInput={(e) => amplia(+e.currentTarget.value)}
              />
            </div>
            <div
              class="tempo-faixa"
              ref={faixa}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const c = e.dataTransfer?.getData('text/plain');
                if (c && (SOM.test(c) || VIDEO.test(c) || /\.(png|jpe?g|webp|gif)$/i.test(c))) void entra([c]);
              }}
            >
              <div class="tempo-dentro" style={{ width: `${(fim() + 20) * porSegundo()}px` }}>
                <div class="regua" onPointerDown={agulha}>
                  <For each={marcas()}>
                    {(m) => (
                      <span class="num" style={{ left: `${m * porSegundo()}px` }}>
                        {m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}` : `${m}s`}
                      </span>
                    )}
                  </For>
                </div>
                <Index each={x().trilhas}>
                  {(t) => (
                    <div
                      class="trilha"
                      onPointerDown={(e) => {
                        if (e.target === e.currentTarget) escolhe([]);
                      }}
                    >
                      <Index each={t().clipes}>
                        {(c) => (
                          <button
                            type="button"
                            class="clipe"
                            data-tipo={c().som ? 'som' : c().item!.tipo}
                            aria-pressed={sel().includes(c().id)}
                            aria-label={`${nomeClipe(c())}, ${relogio(c().de)}, ${relogio(c().dura)}`}
                            style={{ left: `${c().de * porSegundo()}px`, width: `${Math.max(6, c().dura * porSegundo())}px` }}
                            onPointerDown={(e) => arrasta(e, c(), 'move')}
                            onKeyDown={(e) => {
                              if (e.key === 'Delete' || e.key === 'Backspace') {
                                e.preventDefault();
                                escolhe([c().id]);
                                apaga();
                              }
                            }}
                          >
                            <span class="borda-c" onPointerDown={(e) => arrasta(e, c(), 'de')} />
                            <Icone
                              n={
                                c().som
                                  ? 'som'
                                  : c().item!.tipo === 'texto'
                                    ? 'texto'
                                    : c().item!.tipo === 'video'
                                      ? 'video'
                                      : c().item!.tipo === 'imagem'
                                        ? 'imagem'
                                        : 'forma'
                              }
                              t={14}
                            />
                            <span class="cheio">{nomeClipe(c())}</span>
                            <span class="borda-c fim-c" onPointerDown={(e) => arrasta(e, c(), 'ate')} />
                          </button>
                        )}
                      </Index>
                    </div>
                  )}
                </Index>
                <span class="agulha" style={{ transform: `translateX(${agora() * porSegundo()}px)` }} />
              </div>
            </div>
          </div>
        </section>
      )}
    </Show>
  );
}
export default function Video(p: { caminho: string }) {
  return (
    <Show when={/\.json$/i.test(p.caminho)} fallback={<Ver caminho={p.caminho} />}>
      <Montagem caminho={p.caminho} />
    </Show>
  );
}
