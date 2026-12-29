// O acervo: tudo o que da para por no filme. Clicar poe; arrastar escolhe o lugar.
import { createEffect, createMemo, createResource, createSignal, For, on, onMount, Show } from 'solid-js';
import { escolheArquivos, pj } from '../../ponte';
import { falha } from '../../loja';
import { Botao, BotaoIcone, Icone, pergunta, type NomeIcone } from '../../partes';
import { tipoMime } from '../../abrir';
import { guardaMidia, tinta } from '../midia';
import type { Midia } from './filme';
import { ICONE, poeVoando, trazDoProjeto } from './Linha';
import type { Mesa } from './mesa';
import { EFEITOS, EFEITOS_SOM, TROCAS } from './nomes';

export type Aba = 'midia' | 'texto' | 'legenda' | 'som' | 'efeitos' | 'trocas';
export const ABAS: [Aba, string, NomeIcone][] = [
  ['midia', 'Mídia', 'imagem'],
  ['texto', 'Texto', 'texto'],
  ['legenda', 'Legendas', 'legenda'],
  ['som', 'Som', 'som'],
  ['efeitos', 'Efeitos', 'brilho'],
  ['trocas', 'Trocas', 'troca'],
];
const TIPOS = ['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi', 'jpg', 'jpeg', 'png', 'webp', 'gif', 'mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac'];
const SONS = ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac'];

/** Textos prontos: o nome, o desenho da amostra e o que muda no motor. */
const TEXTOS: { nome: string; texto: string; css: string; props: Record<string, unknown>; y?: number }[] = [
  { nome: 'Simples', texto: 'Seu texto', css: '', props: { fill_color: tinta('white') } },
  { nome: 'Forte', texto: 'SEU TÍTULO', css: 'font-weight:900', props: { fill_color: tinta('white'), faux_bold: true, size: 150 } },
  {
    nome: 'Contorno',
    texto: 'Seu texto',
    css: 'font-weight:800;-webkit-text-stroke:3px black;paint-order:stroke fill',
    props: { fill_color: tinta('white'), faux_bold: true, stroke: true, stroke_color: tinta('black'), stroke_width: 12 },
  },
  {
    nome: 'Amarelo',
    texto: 'Seu texto',
    css: 'font-weight:800;color:gold;-webkit-text-stroke:3px black;paint-order:stroke fill',
    props: { fill_color: tinta('gold'), faux_bold: true, stroke: true, stroke_color: tinta('black'), stroke_width: 12 },
  },
  {
    nome: 'Tarja escura',
    texto: 'Seu texto',
    css: 'background:black;padding:4px 10px;border-radius:5px',
    props: {
      fill_color: tinta('white'),
      background: true,
      background_color: tinta('black'),
      background_opacity: 85,
      background_size: 24,
      background_radius: 14,
    },
  },
  {
    nome: 'Tarja clara',
    texto: 'Seu texto',
    css: 'background:white;color:black;padding:4px 10px;border-radius:5px',
    props: {
      fill_color: tinta('black'),
      background: true,
      background_color: tinta('white'),
      background_opacity: 100,
      background_size: 24,
      background_radius: 14,
    },
  },
  {
    nome: 'Sombra',
    texto: 'Seu texto',
    css: 'font-weight:700;text-shadow:3px 3px 5px black',
    props: { fill_color: tinta('white'), faux_bold: true, shadow: true, shadow_distance: 10, shadow_blur: 24, shadow_opacity: 90 },
  },
  {
    nome: 'Rodapé',
    texto: 'Nome\nO que a pessoa faz',
    css: 'font-size:13px;background:black;padding:4px 10px;text-align:center',
    props: {
      fill_color: tinta('white'),
      size: 60,
      background: true,
      background_color: tinta('black'),
      background_opacity: 80,
      background_size: 20,
    },
    y: 0.8,
  },
];

function Cartao(p: { m: Mesa; x: Midia; poe: () => void }) {
  const [foto, poeFoto] = createSignal('');
  onMount(() => {
    if (p.x.tipo === 'som' || p.x.falta) return;
    void p.m
      .fala<string[]>('tira', { midia: p.x.id, segundos: [p.x.tipo === 'video' ? Math.min(1, p.x.segundos / 3) : 0], alto: 96 })
      .then((v) => v[0] && poeFoto(`data:image/jpeg;base64,${v[0]}`))
      .catch(() => {});
  });
  const usada = () => p.m.trilhas().some((t) => t.clipes.some((c) => c.midia === p.x.id));
  const tempo = () => `${Math.floor(p.x.segundos / 60)}:${String(Math.floor(p.x.segundos % 60)).padStart(2, '0')}`;
  const acha = async () => {
    const v = await escolheArquivos([{ nome: p.x.nome, fins: TIPOS }], false);
    if (v[0]) await p.m.pedeMudanca('religa', { midia: p.x.id, arquivo: v[0] });
  };
  return (
    <div
      class="vd-cartao"
      classList={{ falta: p.x.falta }}
      draggable={!p.x.falta}
      onDragStart={(e) => {
        poeVoando({ midia: p.x });
        e.dataTransfer!.effectAllowed = 'copy';
        e.dataTransfer!.setData('application/x-concat-midia', String(p.x.id));
      }}
      onDragEnd={() => poeVoando(null)}
    >
      <button
        type="button"
        class="vd-cartao-foto"
        aria-label={p.x.falta ? `Achar ${p.x.nome}` : `Pôr ${p.x.nome} no vídeo`}
        onClick={() => (p.x.falta ? void acha() : p.poe())}
      >
        <Show when={foto()} fallback={<Icone n={p.x.falta ? 'busca' : ICONE[p.x.tipo]} t={22} />}>
          <img src={foto()} alt="" draggable={false} />
        </Show>
        <Show when={p.x.tipo === 'video' || p.x.tipo === 'som'}>
          <span class="vd-dura num">{tempo()}</span>
        </Show>
        <Show when={usada()}>
          <span class="vd-usada" title="Já está no vídeo">
            <Icone n="certo" t={12} />
          </span>
        </Show>
        <Show when={!p.x.falta}>
          <span class="vd-poe" aria-hidden="true">
            <Icone n="mais" t={16} />
          </span>
        </Show>
      </button>
      <span class="vd-cartao-nome" title={p.x.caminho}>
        {p.x.falta ? 'Achar o arquivo' : p.x.nome}
      </span>
      <Show when={!usada()}>
        <BotaoIcone n="fecha" nome={`Tirar ${p.x.nome} do acervo`} onClick={() => void p.m.manda('project.delete', { items: [p.x.id] })} />
      </Show>
    </div>
  );
}

export function Acervo(p: { m: Mesa; aba: Aba; poeAba: (a: Aba) => void }) {
  const m = p.m;
  const [busca, poeBusca] = createSignal(''),
    [solta, poeSolta] = createSignal(false);
  createEffect(
    on(
      () => p.aba,
      () => poeBusca(''),
      { defer: true },
    ),
  );
  const bate = (n: string) => n.toLowerCase().includes(busca().toLowerCase());
  const [doProjeto] = createResource(async () => {
    const v = await pj(m.projeto, 'todos', {}).catch(() => [] as string[]);
    return v.filter((c) => /^(video|image|audio)\//.test(tipoMime(c)) && !/\.svg$/i.test(c));
  });
  const minhas = createMemo(() => m.e()!.midia.filter((x) => x.tipo !== 'cor' && (p.aba === 'som') === (x.tipo === 'som') && bate(x.nome)));
  const outras = createMemo(() =>
    (doProjeto() ?? []).filter(
      (c) => (p.aba === 'som') === tipoMime(c).startsWith('audio/') && !m.e()!.midia.some((x) => x.caminho === c) && bate(c),
    ),
  );
  const traz = async (v: string[]) => {
    const antes = new Set(m.e()!.midia.map((x) => x.id));
    await m.pedeMudanca('traz', { arquivos: v });
    const novas = m.e()!.midia.filter((x) => !antes.has(x.id));
    // O primeiro arquivo de um filme vazio ja entra na linha do tempo: e o que a pessoa veio fazer.
    if (!m.e()!.dura) for (const x of novas) await m.poe(x);
  };
  const escolhe = async () => {
    try {
      const v = await escolheArquivos(
        [p.aba === 'som' ? { nome: 'Sons', fins: SONS } : { nome: 'Vídeos, fotos e sons', fins: TIPOS }],
        true,
      );
      if (v.length) await traz(v);
    } catch (x) {
      falha(x);
    }
  };
  /** Arquivo solto do computador chega sem endereco: ele vira copia na pasta midia do projeto. */
  const largou = async (ev: DragEvent) => {
    ev.preventDefault();
    poeSolta(false);
    try {
      const c = ev.dataTransfer?.getData('text/plain');
      const f = [...(ev.dataTransfer?.files ?? [])];
      const v: string[] = [];
      for (const x of f) v.push(await guardaMidia(m.projeto, x.name, new Uint8Array(await x.arrayBuffer())));
      if (!f.length && c) v.push(c);
      const novas = v.length ? await trazDoProjeto(m, v) : [];
      if (!m.e()!.dura) for (const x of novas) await m.poe(x);
    } catch (x) {
      falha(x);
    }
  };
  const [gravando, poeGravando] = createSignal<{ para: () => void; de: number } | null>(null);
  /** Grava a voz pelo microfone e poe na agulha. */
  const narra = async () => {
    if (gravando()) return gravando()!.para();
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true } });
      const mesa = new AudioContext({ sampleRate: 48000 }),
        fonte = mesa.createMediaStreamSource(s),
        // O gravador do navegador so faz WebM; o motor le WAV em qualquer sistema.
        no = mesa.createScriptProcessor(4096, 1, 1),
        blocos: Float32Array[] = [];
      no.onaudioprocess = (x) => blocos.push(new Float32Array(x.inputBuffer.getChannelData(0)));
      fonte.connect(no).connect(mesa.destination);
      const q = Math.round(m.agora());
      m.toca();
      poeGravando({
        de: Date.now(),
        para: () => {
          m.para();
          for (const t of s.getTracks()) t.stop();
          no.disconnect();
          void mesa.close();
          poeGravando(null);
          void (async () => {
            const [x] = await trazDoProjeto(m, [await guardaMidia(m.projeto, 'narracao.wav', wav(blocos, 48000))]);
            if (x) await m.poe(x, { trilha: 'A', q });
          })().catch(falha);
        },
      });
    } catch (x) {
      falha(
        /denied|NotAllowed/i.test(String(x))
          ? 'O microfone não foi liberado para o Concat'
          : /NotFound/i.test(String(x))
            ? 'Não achei um microfone'
            : x,
      );
    }
  };
  const Grade = (q: { v: readonly (readonly [string, (readonly [string, string])[]])[]; usa: (id: string) => void; troca?: boolean }) => (
    <For each={q.v}>
      {([g, v]) => (
        <Show when={v.some((x) => bate(x[1]))}>
          <h3>{g}</h3>
          <div class="vd-lista">
            <For each={v.filter((x) => bate(x[1]))}>
              {([id, n]) => (
                <button
                  type="button"
                  draggable={q.troca}
                  onDragStart={(e) => {
                    poeVoando({ troca: id });
                    e.dataTransfer!.setData('application/x-concat-troca', id);
                  }}
                  onDragEnd={() => poeVoando(null)}
                  onClick={() => q.usa(id)}
                >
                  {n}
                </button>
              )}
            </For>
          </div>
        </Show>
      )}
    </For>
  );
  const Busca = (q: { nome: string }) => (
    <label class="busca-c">
      <Icone n="busca" t={15} />
      <input value={busca()} onInput={(e) => poeBusca(e.currentTarget.value)} aria-label={q.nome} placeholder={q.nome} />
    </label>
  );
  return (
    <aside class="vd-acervo" aria-label="Acervo">
      <nav class="vd-abas" role="tablist" aria-label="O que pôr no vídeo">
        <For each={ABAS}>
          {([id, n, i]) => (
            <button type="button" role="tab" aria-selected={p.aba === id} onClick={() => p.poeAba(id)}>
              <Icone n={i} t={18} />
              <span>{n}</span>
            </button>
          )}
        </For>
      </nav>
      <div
        class="vd-corpo"
        role="tabpanel"
        classList={{ solta: solta() }}
        onDragOver={(e) => {
          if (e.dataTransfer?.types.some((t) => t === 'Files' || t === 'text/plain')) {
            e.preventDefault();
            poeSolta(true);
          }
        }}
        onDragLeave={() => poeSolta(false)}
        onDrop={(e) => void largou(e)}
      >
        <Show when={p.aba === 'midia' || p.aba === 'som'}>
          <div class="vd-topo">
            <Botao compacto principal={!m.e()!.midia.length} onClick={() => void escolhe()}>
              <Icone n="mais" t={16} />
              {p.aba === 'som' ? 'Música ou som' : 'Vídeo, foto ou som'}
            </Botao>
            <Show when={p.aba === 'som'}>
              <Botao compacto aria-pressed={!!gravando()} class={gravando() ? 'vd-gravando' : ''} onClick={() => void narra()}>
                <Icone n={gravando() ? 'para' : 'microfone'} t={16} />
                {gravando() ? 'Parar' : 'Gravar voz'}
              </Botao>
            </Show>
          </div>
          <Show when={m.e()!.midia.length + (doProjeto()?.length ?? 0) > 8}>
            <Busca nome="Buscar" />
          </Show>
          <Show when={minhas().length}>
            <div class="vd-cartoes">
              <For each={minhas()}>{(x) => <Cartao m={m} x={x} poe={() => void m.poe(x)} />}</For>
            </div>
          </Show>
          <Show when={outras().length}>
            <h3>Na pasta do projeto</h3>
            <div class="vd-pasta">
              <For each={outras().slice(0, 200)}>
                {(c) => (
                  <button
                    type="button"
                    draggable
                    title={c}
                    onDragStart={(e) => e.dataTransfer!.setData('text/plain', c)}
                    onClick={async () => {
                      const [x] = await trazDoProjeto(m, [c]);
                      if (x) await m.poe(x);
                    }}
                  >
                    <Icone n={tipoMime(c).startsWith('audio/') ? 'som' : tipoMime(c).startsWith('video/') ? 'video' : 'imagem'} t={15} />
                    <span class="cheio">{c.split('/').at(-1)}</span>
                  </button>
                )}
              </For>
            </div>
          </Show>
          <Show when={!minhas().length && !outras().length && busca()}>
            <p class="fraco">Nada com “{busca()}”.</p>
          </Show>
        </Show>
        <Show when={p.aba === 'texto'}>
          <div class="vd-textos">
            <For each={TEXTOS}>
              {(t) => (
                <button type="button" aria-label={`Texto ${t.nome}`} onClick={() => void m.poeTexto(t.texto, t.props, t.y)}>
                  <span class="vd-amostra">
                    <span style={t.css}>{t.texto.split('\n')[0]}</span>
                  </span>
                  <small>{t.nome}</small>
                </button>
              )}
            </For>
          </div>
          <h3>Formas</h3>
          <div class="vd-lista">
            <For
              each={
                [
                  ['rectangle', 'Retângulo'],
                  ['ellipse', 'Círculo'],
                  ['polygon', 'Polígono'],
                ] as const
              }
            >
              {([id, n]) => (
                <button type="button" onClick={() => void m.poeForma(id)}>
                  {n}
                </button>
              )}
            </For>
            <button
              type="button"
              onClick={async () => {
                const r = await m.manda<{ item: number }>('file.newColorMatte', { color: tinta('black'), seconds: 5 });
                const x = r && m.midia(r.item);
                if (x) await m.poe(x);
              }}
            >
              Fundo de cor
            </button>
          </div>
        </Show>
        <Show when={p.aba === 'legenda'}>
          <Legendas m={m} />
        </Show>
        <Show when={p.aba === 'efeitos'}>
          <Busca nome="Buscar efeito" />
          <Show when={!m.escolhidos().length}>
            <p class="vd-dica">Escolha um clipe na linha do tempo.</p>
          </Show>
          <Grade v={m.primeiro()?.tipo === 'som' ? EFEITOS_SOM : EFEITOS} usa={(id) => void m.poeEfeito(id)} />
        </Show>
        <Show when={p.aba === 'trocas'}>
          <Busca nome="Buscar troca" />
          <Grade v={TROCAS} usa={(id) => void m.poeTroca(id)} troca />
        </Show>
      </div>
    </aside>
  );
}

function Legendas(p: { m: Mesa }) {
  const m = p.m;
  const l = () => m.e()!.legendas[0];
  const fps = m.fps;
  const importa = async () => {
    const v = await escolheArquivos([{ nome: 'Legendas', fins: ['srt', 'vtt', 'ass', 'ttml'] }], false);
    if (v[0]) await m.pedeMudanca('legenda', { arquivo: v[0] });
  };
  const cola = async () => {
    const t = await pergunta({
      titulo: 'Colar o que é falado',
      texto: 'Cada linha vira uma legenda, uma depois da outra, a partir da agulha.',
      campo: 'Uma frase por linha',
      longo: true,
      sim: 'Criar legendas',
    });
    const v = (t ?? '')
      .split('\n')
      .map((x) => x.trim())
      .filter(Boolean);
    if (!v.length) return;
    if (!l()) await m.manda('captions.newTrack', { format: 'Subtitle', name: 'Legendas' });
    let q = Math.round(m.agora());
    // Perto de 15 letras por segundo, que e o ritmo de leitura comum de legenda.
    await m.passos(
      v.map((texto) => {
        const s = Math.max(1, Math.min(6, texto.length / 15)),
          de = q;
        q += Math.round(s * fps());
        return { comando: 'captions.add', params: { track: l().id, text: texto, time: { q: de }, durationSeconds: s } };
      }),
    );
  };
  return (
    <>
      <div class="vd-topo">
        <Botao compacto onClick={() => void m.poeFala()}>
          <Icone n="mais" t={16} />
          Legenda na agulha
        </Botao>
        <Botao compacto onClick={() => void cola()}>
          Colar o texto
        </Botao>
        <Botao compacto onClick={() => void importa()}>
          Abrir SRT
        </Botao>
      </div>
      <Show when={l()?.falas.length} fallback={<p class="fraco">Ainda sem legendas.</p>}>
        <ol class="vd-falas">
          <For each={l()!.falas}>
            {(f) => (
              <li
                aria-current={m.agora() >= f.de && m.agora() < f.de + f.dura ? 'true' : undefined}
                classList={{ ligada: m.sel().fala === f.id }}
              >
                <button
                  type="button"
                  class="num"
                  aria-label="Ir para esta legenda"
                  onClick={() => (m.vai(f.de), m.poeSel({ clipes: [], troca: null, fala: f.id }))}
                >
                  {`${Math.floor(f.de / fps() / 60)}:${String(Math.floor((f.de / fps()) % 60)).padStart(2, '0')}`}
                </button>
                <textarea
                  rows={Math.max(1, Math.ceil(f.texto.length / 26))}
                  aria-label="Texto da legenda"
                  value={f.texto}
                  onFocus={() => m.poeSel({ clipes: [], troca: null, fala: f.id })}
                  onChange={(e) => void m.manda('captions.setText', { caption: f.id, text: e.currentTarget.value })}
                />
                <BotaoIcone n="fecha" nome="Apagar legenda" onClick={() => void m.manda('captions.delete', { captions: [f.id] })} />
              </li>
            )}
          </For>
        </ol>
      </Show>
    </>
  );
}
/** Som cru em WAV de 16 bits, um canal. */
const wav = (blocos: Float32Array[], taxa: number) => {
  const n = blocos.reduce((a, b) => a + b.length, 0),
    b = new DataView(new ArrayBuffer(44 + n * 2));
  const txt = (o: number, s: string) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  txt(0, 'RIFF');
  b.setUint32(4, 36 + n * 2, true);
  txt(8, 'WAVEfmt ');
  b.setUint32(16, 16, true);
  b.setUint16(20, 1, true);
  b.setUint16(22, 1, true);
  b.setUint32(24, taxa, true);
  b.setUint32(28, taxa * 2, true);
  b.setUint16(32, 2, true);
  b.setUint16(34, 16, true);
  txt(36, 'data');
  b.setUint32(40, n * 2, true);
  let o = 44;
  for (const x of blocos) for (const s of x) b.setInt16((o += 2) - 2, Math.max(-1, Math.min(1, s)) * 32767, true);
  return new Uint8Array(b.buffer);
};
