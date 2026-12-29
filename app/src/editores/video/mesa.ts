// O filme aberto, o que esta escolhido e onde esta a agulha. As partes do editor so falam com o motor por aqui.
import { batch, createEffect, createMemo, createSignal, on, onCleanup } from 'solid-js';
import { chaveSujo, marcaSujo } from '../../abas';
import { comandos } from '../../comandos';
import { aqui, falha, mexida } from '../../loja';
import { pergunta } from '../../partes';
import { ouve } from '../../ponte';
import {
  falaCom,
  param,
  pedeQuadro,
  Toca,
  type Clipe,
  type Estado,
  type Fala,
  type Inteiro,
  type Midia,
  type Passo,
  type Quadro,
  type Trilha,
  type Valor,
} from './filme';
import { nomeEfeito } from './nomes';

export type Escolhido = { clipes: number[]; troca: number | null; fala: number | null };
const NADA: Escolhido = { clipes: [], troca: null, fala: null };
export type Mesa = ReturnType<typeof usaMesa>;

export function usaMesa(caminho: string) {
  const projeto = aqui(),
    chave = chaveSujo(caminho, projeto),
    fala = falaCom(projeto, caminho);
  const [e, poeEstado] = createSignal<Estado | null>(null),
    [falhou, poeFalhou] = createSignal(''),
    [sel, poeSel] = createSignal<Escolhido>(NADA),
    [agora, poeAgora] = createSignal(0),
    [tocando, poeTocando] = createSignal(false),
    [inteiro, poeInteiro] = createSignal<Inteiro | null>(null),
    [volume, poeVolume] = createSignal(1),
    [magnetico, poeMagnetico] = createSignal(true),
    [mostra, poeMostra] = createSignal<{ pinta: (q: Quadro) => void; escala: () => number } | null>(null);
  let vivo = true,
    relogio = 0,
    meu = 0;

  // ---- o que existe
  const trilhas = createMemo<Trilha[]>(() => [...(e()?.video ?? []), ...(e()?.audio ?? [])]);
  const clipes = createMemo(() => new Map(trilhas().flatMap((t) => t.clipes.map((c) => [c.id, { c, t }] as const))));
  const escolhidos = createMemo(() => sel().clipes.flatMap((i) => clipes().get(i)?.c ?? []));
  const primeiro = createMemo<Clipe | undefined>(() => escolhidos().find((c) => c.tipo !== 'som') ?? escolhidos()[0]);
  const troca = createMemo(() =>
    trilhas()
      .flatMap((t) => t.trocas)
      .find((t) => t.id === sel().troca),
  );
  const falaSel = createMemo<Fala | undefined>(() =>
    e()
      ?.legendas.flatMap((l) => l.falas)
      .find((f) => f.id === sel().fala),
  );
  const midia = (id: number): Midia | undefined => e()?.midia.find((m) => m.id === id);
  const fps = () => e()?.fps ?? 30;

  // ---- mudar
  const recebe = (n: Estado) => {
    batch(() => {
      poeEstado(n);
      const v = new Set([...n.video, ...n.audio].flatMap((t) => t.clipes.map((c) => c.id)));
      const s = sel();
      if (s.clipes.some((i) => !v.has(i))) poeSel({ ...s, clipes: s.clipes.filter((i) => v.has(i)) });
      if (agora() > n.dura) poeAgora(n.dura);
    });
    marcaSujo(chave, n.sujo);
    clearTimeout(relogio);
    relogio = n.sujo ? window.setTimeout(() => void salva(), 900) : 0;
  };
  let fila = Promise.resolve<unknown>(undefined);
  /** Uma mudanca de cada vez, na ordem em que a pessoa fez. */
  const [ocupado, poeOcupado] = createSignal(false);
  const enfileira = <T>(f: () => Promise<T>): Promise<T | null> => {
    const r = fila
      .then(() => {
        // So o que demora de verdade avisa: rastrear, estabilizar, achar cenas.
        const t = setTimeout(() => poeOcupado(true), 500);
        return f().finally(() => {
          clearTimeout(t);
          poeOcupado(false);
        });
      })
      .catch((x) => {
        falha(x);
        return null;
      });
    fila = r;
    return r;
  };
  const pedeMudanca = (faz: string, args: Record<string, unknown>) =>
    enfileira(async () => {
      const n = await fala<Estado>(faz, args);
      if (vivo) recebe(n);
      return n;
    });
  const manda = async <T = unknown>(comando: string, params: Record<string, unknown> = {}): Promise<T | null> =>
    ((await pedeMudanca('comando', { comando, params }))?.resposta as T) ?? null;
  const passos = async <T = unknown>(v: Passo[]): Promise<T[] | null> =>
    v.length ? (((await pedeMudanca('passos', { passos: v }))?.resposta as T[]) ?? null) : [];

  /** Arrastar um controle manda muitos valores: so o ultimo de cada controle espera a vez. */
  const esperando = new Map<string, Passo[]>();
  let correndo = false;
  const desliza = (k: string, v: Passo[]) => {
    esperando.set(k, v);
    if (correndo) return;
    correndo = true;
    void (async () => {
      while (esperando.size) {
        const [c, p] = esperando.entries().next().value!;
        esperando.delete(c);
        for (const x of p) await manda(x.comando, { ...x.params, merge: c });
      }
      correndo = false;
    })();
  };
  /** Muda um ajuste em todos os clipes escolhidos do mesmo tipo. `k` junta o arrasto num desfazer so. */
  const ajusta = (efeito: string | number, id: string, valor: Valor, k?: string) => {
    const alvos = escolhidos().filter((c) => c.tipo === primeiro()?.tipo);
    const v = (typeof efeito === 'number' ? [primeiro()!] : alvos).map((c) => ({
      comando: 'effects.setParam',
      params: { clip: c.id, effect: efeito, param: id, value: valor, time: { q: Math.round(agora()) } },
    }));
    if (k) desliza(`${k}:${efeito}:${id}`, v);
    else void passos(v);
  };
  const salva = () =>
    enfileira(async () => {
      clearTimeout(relogio);
      relogio = 0;
      if (!e()?.sujo) return;
      meu = Date.now();
      recebe(await fala<Estado>('salvar'));
      meu = Date.now();
    });

  // ---- abrir e acompanhar
  const abre = async (deNovo = false) => {
    try {
      poeFalhou('');
      const n = await fala<Estado>('abrir', { deNovo });
      if (vivo) recebe(n);
    } catch (x) {
      if (!e()) poeFalhou(String(x));
      else falha(x);
    }
  };
  void abre();
  const corte = /\.json$/i.test(caminho) ? caminho : caminho.replace(/\.\w+$/, '.video.json');
  createEffect(
    on(
      mexida,
      async (m) => {
        if (m.projeto !== projeto || !m.caminhos.includes(corte) || Date.now() - meu < 2500) return;
        if (
          !e()?.sujo ||
          (await pergunta({
            titulo: 'O corte mudou no disco',
            texto: 'Alguém gravou este vídeo enquanto você editava.',
            sim: 'Ler o novo',
          })) !== null
        )
          await abre(true);
      },
      { defer: true },
    ),
  );
  const solta = ouve<{ projeto: string; caminho: string }>('filme', (x) => {
    if (x.projeto === projeto && (x.caminho === caminho || x.caminho === corte)) {
      meu = Date.now();
      void abre();
    }
  });
  const salvar = () => void salva();
  comandos.salvar = salvar;

  // ---- o clipe escolhido por inteiro
  let vezI = 0;
  const olha = async () => {
    const n = ++vezI,
      id = primeiro()?.id;
    if (id === undefined) return poeInteiro(null);
    try {
      const x = await fala<Inteiro>('clipe', { id, quadro: Math.round(agora()) });
      if (vivo && n === vezI) poeInteiro(x);
    } catch {
      if (n === vezI) poeInteiro(null);
    }
  };
  createEffect(on([() => primeiro()?.id, () => e()?.versao, agora], () => !tocando() && void olha()));

  // ---- a imagem
  let pedindo = false,
    falta = false;
  const redesenha = async () => {
    if (tocando() || !mostra() || !e()) return;
    if (pedindo) {
      falta = true;
      return;
    }
    pedindo = true;
    do {
      falta = false;
      try {
        const q = await pedeQuadro(projeto, caminho, Math.min(Math.round(agora()), Math.max(0, (e()?.dura ?? 1) - 1)), mostra()!.escala());
        if (vivo && !tocando()) mostra()?.pinta(q);
      } catch (x) {
        falha(x);
      }
    } while (falta && vivo);
    pedindo = false;
  };
  createEffect(on([agora, () => e()?.versao, mostra, tocando, () => `${e()?.w}x${e()?.h}`], () => void redesenha()));

  // ---- tocar
  const som = new Toca(
    projeto,
    caminho,
    (q) => mostra()?.pinta(q),
    (q) => poeAgora(q),
    () => poeTocando(false),
  );
  const para = () => {
    if (!tocando()) return;
    som.para();
    poeAgora((q) => Math.round(q));
    poeTocando(false);
  };
  const toca = () => {
    if (tocando()) return para();
    if (!e()?.dura) return;
    if (agora() >= e()!.dura - 1) poeAgora(0);
    poeTocando(true);
    som.toca(agora(), fps(), mostra()?.escala() ?? 0.5, volume()).catch((x) => {
      falha(x);
      para();
    });
  };
  const vai = (q: number) => {
    para();
    poeAgora(Math.max(0, Math.min(Math.round(q), e()?.dura ?? 0)));
  };

  // ---- o que a pessoa faz na linha do tempo
  const escolhe = (ids: number[], junta = false) => {
    const v = new Set(junta ? sel().clipes : []);
    for (const i of ids) {
      if (junta && v.has(i)) v.delete(i);
      else v.add(i);
    }
    poeSel({ clipes: [...v], troca: null, fala: null });
  };
  /** O clipe e o par dele: som e imagem do mesmo arquivo. */
  const comPar = (ids: number[]) => {
    const l = new Set(ids.flatMap((i) => clipes().get(i)?.c.liga ?? []));
    return [...clipes().values()].filter(({ c }) => ids.includes(c.id) || (c.liga !== null && l.has(c.liga))).map(({ c }) => c.id);
  };
  const divide = () => {
    const q = Math.round(agora()),
      dentro = (c: Clipe) => q > c.de && q < c.de + c.dura;
    const alvos = (sel().clipes.length ? comPar(sel().clipes).map((i) => clipes().get(i)!) : [...clipes().values()]).filter(
      ({ c, t }) => dentro(c) && !t.trava,
    );
    return passos(alvos.map(({ c }) => ({ comando: 'timeline.razor', params: { time: { q }, clip: c.id } })));
  };
  const principal = () => e()?.video[0];
  const naFila = (id: number) => magnetico() && clipes().get(id)?.t.id === principal()?.id;
  /** Fecha os vaos da principal, se algum destes clipes mora nela. */
  const encosta = (ids: number[], ordem: (number | string)[] = []): Passo[] =>
    magnetico() && (ordem.length || ids.some(naFila)) ? [{ comando: 'fila.encosta', params: { ordem } }] : [];
  /** A ordem da principal com `ids` entrando perto do quadro `q`, e onde fica essa emenda. */
  const emenda = (ids: (number | string)[], q: number) => {
    const resto = (principal()?.clipes ?? []).filter((c) => !ids.includes(c.id)),
      k = resto.filter((c) => c.de + c.dura / 2 < q).length;
    return {
      ordem: [...resto.slice(0, k).map((c) => c.id), ...ids, ...resto.slice(k).map((c) => c.id)],
      em: k < resto.length ? resto[k].de : resto.length ? resto.at(-1)!.de + resto.at(-1)!.dura : 0,
    };
  };
  const copia = () => sel().clipes.length && manda('fila.guarda', { clips: comPar(sel().clipes) });
  const recorta = async () => {
    await copia();
    await apaga();
  };
  const cola = async (em = Math.round(agora()), fila = false) => {
    const r = await manda<{ clips: number[] }>('fila.cola', { em, fila });
    if (r) escolhe(r.clips);
  };
  const duplica = async () => {
    const v = escolhidos();
    if (!v.length) return;
    await copia();
    await cola(
      Math.max(...v.map((c) => c.de + c.dura)),
      v.some((c) => naFila(c.id)),
    );
  };
  const apaga = async () => {
    const s = sel();
    if (s.troca !== null) await manda('sequence.removeTransition', { transitions: [s.troca] });
    else if (s.fala !== null) await manda('captions.delete', { captions: [s.fala] });
    else if (s.clipes.length) {
      const ids = comPar(s.clipes);
      // Na trilha principal o que vem depois encosta; nas outras fica o vao, porque ali cada clipe tem hora marcada.
      await passos([{ comando: 'timeline.delete', params: { clips: ids, ripple: false } }, ...encosta(ids)]);
    }
    poeSel(NADA);
  };
  /** Poe uma midia no filme. Sem lugar marcado, video e foto vao para o fim da trilha principal e som para a agulha. */
  const poe = async (m: Midia, onde?: { trilha: string | number; q: number; insere?: boolean }) => {
    const x = e()!,
      vazio = x.dura === 0,
      so = m.tipo === 'som';
    const fimDaPrincipal = Math.max(0, ...(x.video[0]?.clipes.map((c) => c.de + c.dura) ?? []));
    const lugar = onde ?? { trilha: so ? 'A' : 'V1', q: so ? Math.round(agora()) : fimDaPrincipal };
    // Na principal o clipe novo entra no fim e a fila o leva para a emenda: nada e partido nem coberto.
    const fila = !so && magnetico() && (lugar.trilha === 'V1' || lugar.trilha === principal()?.id),
      quando = fila ? fimDaPrincipal : lugar.q;
    const dura = Math.max(1, Math.round((m.tipo === 'foto' || m.tipo === 'cor' ? 4 : m.segundos) * x.fps));
    let trilha: string | number = lugar.trilha;
    if (so && (trilha === 'A' || typeof trilha === 'string')) {
      const livre = x.audio.findIndex((t) => !t.trava && t.clipes.every((c) => c.de >= lugar.q + dura || c.de + c.dura <= lugar.q));
      trilha = livre >= 0 ? `A${livre + 1}` : 'new';
    }
    const r = await passos<{ clips: number[] }>([
      {
        comando: 'timeline.place',
        params: {
          item: m.id,
          ...(so ? { track: trilha } : { track: trilha, audioTrack: vagaDeSom(quando, dura) }),
          time: { q: quando },
          ...(m.tipo === 'foto' || m.tipo === 'cor' ? { duration: { seconds: 4 } } : {}),
          insert: !!lugar.insere && !fila,
          matchSequence: vazio && m.tipo === 'video',
        },
      },
      ...(so || (vazio && m.tipo === 'video') ? [] : [{ comando: 'clip.fitToFrame', params: { clips: ['$0.clips.0'] } }]),
      ...(fila && lugar.q < fimDaPrincipal ? encosta([], emenda(['$0.clips.0'], lugar.q).ordem) : []),
    ]);
    if (!r?.[0]) return;
    escolhe([r[0].clips[0]]);
    const novo = clipes().get(r[0].clips[0]);
    if (novo) vai(novo.c.de);
  };
  const vagaDeSom = (q: number, dura: number) => {
    const i = e()!.audio.findIndex((t) => !t.trava && t.clipes.every((c) => c.de >= q + dura || c.de + c.dura <= q));
    return i >= 0 ? `A${i + 1}` : 'new';
  };
  /** A primeira trilha acima da principal que esta livre nesse pedaco. */
  const vagaDeCima = (q: number, dura: number) => {
    const i = e()!.video.findIndex((t, k) => k > 0 && !t.trava && t.clipes.every((c) => c.de >= q + dura || c.de + c.dura <= q));
    return i < 0 ? null : i;
  };
  const poeTexto = async (texto: string, props: Record<string, unknown>, y = 0.5) => {
    const x = e()!,
      q = Math.round(agora()),
      dura = Math.round(3 * x.fps),
      vaga = vagaDeCima(q, dura);
    const tam = Math.round((x.w < x.h ? x.w : x.h) * 0.11);
    const r = await passos<{ clip: number }>([
      ...(vaga === null ? [{ comando: 'sequence.addTracks', params: { video: 1, audio: 0 } }] : []),
      {
        comando: 'graphics.newText',
        params: {
          text: texto,
          size: tam,
          position: [x.w / 2, Math.round(x.h * y)],
          seconds: 3,
          time: { q },
          newClip: true,
          track: vaga ?? x.video.length,
          ...(props.font ? { font: props.font, fontStyle: props.font_style } : {}),
        },
      },
      {
        comando: 'graphics.set',
        params: {
          clip: `$${vaga === null ? 1 : 0}.clip`,
          props: { align: 'center', ...Object.fromEntries(Object.entries(props).filter(([k]) => !/^font/.test(k))) },
        },
      },
    ]);
    const c = r?.at(-2)?.clip;
    if (c !== undefined) escolhe([c]);
  };
  const poeForma = async (forma: string) => {
    const x = e()!,
      q = Math.round(agora()),
      dura = Math.round(3 * x.fps),
      vaga = vagaDeCima(q, dura),
      l = Math.round(Math.min(x.w, x.h) * 0.4);
    const r = await passos<{ clip: number }>([
      ...(vaga === null ? [{ comando: 'sequence.addTracks', params: { video: 1, audio: 0 } }] : []),
      {
        comando: 'graphics.newShape',
        params: {
          shape: forma,
          position: [x.w / 2, x.h / 2],
          size: [l, forma === 'rectangle' ? Math.round(l * 0.6) : l],
          seconds: 3,
          time: { q },
          track: vaga ?? x.video.length,
        },
      },
    ]);
    const c = r?.at(-1)?.clip;
    if (c !== undefined) escolhe([c]);
  };
  const poeEfeito = async (id: string) => {
    const s = primeiro();
    if (!s) return falha(`Escolha um clipe para usar ${nomeEfeito(id)}`);
    await manda('effects.apply', {
      clips: sel().clipes.filter((i) => (clipes().get(i)?.c.tipo === 'som') === (s.tipo === 'som')),
      effect: id,
    });
  };
  /** Poe a troca no corte mais perto da agulha, dentro do clipe escolhido ou da trilha principal. */
  const poeTroca = async (id: string, em?: { clipe: number; ponta: 'in' | 'out' }) => {
    let alvo = em;
    if (!alvo) {
      const s = primeiro();
      const t = s ? clipes().get(s.id)!.t : e()!.video[0];
      const v = (s ? [s] : (t?.clipes ?? [])).flatMap((c) => [
        { clipe: c.id, ponta: 'in' as const, q: c.de, meio: t.clipes.some((x) => x.de + x.dura === c.de) },
        { clipe: c.id, ponta: 'out' as const, q: c.de + c.dura, meio: t.clipes.some((x) => x.de === c.de + c.dura) },
      ]);
      // Entre dois clipes ganha de comeco e fim soltos.
      v.sort((a, b) => +b.meio - +a.meio || Math.abs(a.q - agora()) - Math.abs(b.q - agora()));
      alvo = v[0];
    }
    if (!alvo) return falha('Ponha dois clipes na trilha para trocar de um para o outro');
    const velha = clipes()
      .get(alvo.clipe)
      ?.t.trocas.find((t) => (alvo.ponta === 'in' ? t.b === alvo.clipe : t.a === alvo.clipe));
    if (velha) {
      await manda('sequence.setTransition', { transition: velha.id, effect: id });
      return poeSel({ ...NADA, troca: velha.id });
    }
    const antes = new Set(trilhas().flatMap((t) => t.trocas.map((x) => x.id)));
    await manda('sequence.applyVideoTransition', { clip: alvo.clipe, effect: id, edge: alvo.ponta, frames: Math.round(fps() * 0.6) });
    const nova = trilhas()
      .flatMap((t) => t.trocas)
      .find((t) => !antes.has(t.id));
    if (nova) poeSel({ ...NADA, troca: nova.id });
  };
  const poeFala = async (texto = 'Escreva aqui') => {
    const l = e()!.legendas[0];
    if (!l) await manda('captions.newTrack', { format: 'Subtitle', name: 'Legendas' });
    const t = e()!.legendas[0];
    const antes = new Set(t.falas.map((f) => f.id));
    await manda('captions.add', { track: t.id, text: texto, time: { q: Math.round(agora()) }, durationSeconds: 2 });
    const nova = e()!.legendas[0]?.falas.find((f) => !antes.has(f.id));
    if (nova) poeSel({ ...NADA, fala: nova.id });
  };

  onCleanup(() => {
    vivo = false;
    som.para();
    void solta.then((f) => f());
    if (comandos.salvar === salvar) delete comandos.salvar;
    const s = e()?.sujo;
    void fila.then(() => (s ? fala('salvar').catch(falha) : undefined)).then(() => fala('fechar').catch(() => {}));
    marcaSujo(chave, false);
  });

  return {
    projeto,
    caminho,
    corte,
    fala,
    e,
    abre,
    falhou,
    fps,
    trilhas,
    clipes,
    sel,
    poeSel,
    escolhe,
    escolhidos,
    primeiro,
    comPar,
    troca,
    falaSel,
    midia,
    inteiro,
    agora,
    vai,
    toca,
    para,
    tocando,
    ocupado,
    volume,
    poeVolume: (v: number) => {
      poeVolume(v);
      som.volume(v);
    },
    magnetico,
    poeMagnetico,
    poeMostra,
    manda,
    passos,
    ajusta,
    desliza,
    salva,
    pedeMudanca,
    principal,
    naFila,
    encosta,
    emenda,
    copia,
    recorta,
    cola,
    duplica,
    divide,
    apaga,
    poe,
    poeTexto,
    poeForma,
    poeEfeito,
    poeTroca,
    poeFala,
    vagaDeCima,
    valor: (efeito: string, id: string) => param(inteiro(), efeito, id)?.valor,
    desfaz: () => void manda('edit.undo'),
    refaz: () => void manda('edit.redo'),
    podeDesfazer: () => !!e()?.desfaz,
    podeRefazer: () => !!e()?.refaz,
  };
}
