// O arquivo aberto num motor de fora (slides, documento, imagem, PDF): estado, mudancas na ordem, desenho e disco.
// Cada editor poe a sua tela por cima e so fala com o motor por aqui.
import { batch, createEffect, createSignal, on, onCleanup } from 'solid-js';
import { abaAtual, abas, chaveSujo, fechaAba, marcaSujo, mudaAba } from '../abas';
import { comandos } from '../comandos';
import { aqui, falha, mexida } from '../loja';
import { pergunta as confirma } from '../partes';
import { escolheArquivos, ondeSalvar, ouve, pede } from '../ponte';
import { semFim } from './exporta';

export type Base = { versao: number; sujo: boolean; desfaz: boolean; refaz: boolean; arquivo: string; resposta?: unknown };
export type Passo = { comando: string; params?: Record<string, unknown> };
export type Gesto = { g: string; faz?: string; [k: string]: unknown };
export type Desenho = { w: number; h: number; px: Uint8ClampedArray<ArrayBuffer> };

export const poeNaTela = (tela: HTMLCanvasElement, d: Desenho) => {
  if (tela.width !== d.w) tela.width = d.w;
  if (tela.height !== d.h) tela.height = d.h;
  tela.getContext('2d')!.putImageData(new ImageData(d.px, d.w, d.h), 0, 0);
};

export function usaOficina<E extends Base>(inicio: string, o: { desfaz?: string; refaz?: string } = {}) {
  let caminho = inicio;
  const projeto = aqui(),
    chave = () => chaveSujo(caminho, projeto),
    fala = <T>(faz: string, args: Record<string, unknown> = {}) => pede<T>('oficina', { projeto, caminho, pedido: { faz, ...args } });
  const [e, poeEstado] = createSignal<E | null>(null),
    [falhou, poeFalhou] = createSignal(''),
    [ocupado, poeOcupado] = createSignal(false);
  let vivo = true,
    relogio = 0,
    meu = 0,
    presa = false;

  /** Mexer num formato que so se le grava outro arquivo ao lado: a aba passa a ser a dele, sem fechar nada. */
  const mudouDeArquivo = (novo: string) => {
    const a = abas().find((x) => x.tipo === 'arquivo' && x.caminho === caminho),
      outra = abas().find((x) => x.tipo === 'arquivo' && x.caminho === novo);
    marcaSujo(chave(), false);
    caminho = novo;
    if (outra) fechaAba(outra.id);
    if (a) mudaAba(a.id, { caminho: novo, nome: novo.split('/').at(-1)!, nasceu: a.nasceu ?? a.caminho });
  };
  const recebe = (n: E) => {
    batch(() => poeEstado(() => n));
    if (n.arquivo !== caminho) mudouDeArquivo(n.arquivo);
    marcaSujo(chave(), n.sujo);
    clearTimeout(relogio);
    relogio = n.sujo && !presa ? window.setTimeout(() => void salva(), 900) : 0;
  };
  let fila = Promise.resolve<unknown>(undefined);
  /** Uma mudanca de cada vez, na ordem em que a pessoa fez. */
  const enfileira = <T>(f: () => Promise<T>): Promise<T | null> => {
    const r = fila
      .then(() => {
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
  const passos = async <T = unknown>(v: Passo[]): Promise<T[] | null> => {
    if (!v.length) return [];
    const n = await enfileira(async () => {
      const x = await fala<E>('passos', { passos: v });
      if (vivo) recebe(x);
      return x;
    });
    return (n?.resposta as T[]) ?? null;
  };
  const manda = async <T = unknown>(comando: string, params: Record<string, unknown> = {}): Promise<T | null> =>
    (await passos<T>([{ comando, params }]))?.[0] ?? null;

  // ---- a mao e o teclado: o que chega enquanto o motor trabalha vai junto na proxima vez
  let espera: Gesto[] = [],
    indo = false;
  const gesto = (g: Gesto) => {
    const u = espera.at(-1);
    // So a ultima posicao do arrasto importa.
    if (u && u.g === g.g && (g.g === 'previa' || (g.g === 'ponteiro' && u.faz === g.faz && (g.faz === 'arrasta' || g.faz === 'passa'))))
      espera.pop();
    espera.push(g);
    if (g.g === 'ponteiro') presa = g.faz === 'desce' || g.faz === 'arrasta';
    if (g.g === 'previa') presa = true;
    if (g.g === 'firma' || g.g === 'larga') presa = false;
    if (indo) return;
    indo = true;
    void enfileira(async () => {
      while (espera.length) {
        const v = espera;
        espera = [];
        const x = await fala<E>('gestos', { gestos: v });
        if (vivo) recebe(x);
      }
    }).finally(() => {
      indo = false;
      if (espera.length) gesto(espera.pop()!);
    });
  };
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
        await passos(p);
      }
      correndo = false;
    })();
  };
  const pergunta = <T>(qual: string, params: Record<string, unknown> = {}) => fala<T>('pergunta', { qual, params });

  // ---- o disco
  const salva = () =>
    enfileira(async () => {
      clearTimeout(relogio);
      relogio = 0;
      if (!e()?.sujo) return;
      meu = Date.now();
      const n = await fala<E>('salvar');
      meu = Date.now();
      if (vivo) recebe(n);
    });
  const abre = async (deNovo = false) => {
    try {
      poeFalhou('');
      const n = await fala<E>('abrir', { deNovo });
      if (vivo) recebe(n);
    } catch (x) {
      if (!e()) poeFalhou(String(x));
      else falha(x);
    }
  };
  void abre();
  createEffect(
    on(
      mexida,
      async (m) => {
        if (m.projeto !== projeto || !m.caminhos.includes(caminho) || Date.now() - meu < 2500) return;
        const troca =
          !e()?.sujo ||
          (await confirma({
            titulo: 'O arquivo mudou no disco',
            texto: 'Outro programa gravou enquanto você editava.',
            sim: 'Ler o novo',
          })) !== null;
        if (troca) await abre(true);
      },
      { defer: true },
    ),
  );
  const solta = ouve<{ projeto: string; caminho: string }>('oficina', (x) => {
    if (x.projeto === projeto && x.caminho === caminho) {
      meu = Date.now();
      void abre();
    }
  });
  const salvar = () => void salva();
  comandos.salvar = salvar;

  const pinta = async (pedido: Record<string, unknown>): Promise<Desenho> => {
    const b = await pede<ArrayBuffer>('oficina_pinta', { projeto, caminho, pedido }),
      [w, h] = new Uint32Array(b, 0, 2);
    return { w, h, px: new Uint8ClampedArray(b, 8) };
  };
  /** Redesenha sempre com o pedido mais novo; o que ficou velho no caminho nao chega a tela. */
  const pintor = <P extends Record<string, unknown>>(poe: (d: Desenho, pedido: P) => void) => {
    let quer: P | null = null,
      corre = false;
    return async (pedido: P) => {
      quer = pedido;
      if (corre) return;
      corre = true;
      while (quer && vivo) {
        const p = quer;
        quer = null;
        try {
          const d = await pinta(p);
          if (vivo) poe(d, p);
        } catch (x) {
          if (vivo) falha(x);
        }
      }
      corre = false;
    };
  };

  /** Leva uma copia para onde a pessoa escolher. */
  const exporta = async (fim: string, params: Record<string, unknown> = {}) => {
    const destino = await ondeSalvar(`${semFim(caminho).split('/').at(-1)}.${fim}`);
    if (!destino) return false;
    return (await enfileira(async () => (await fala('exportar', { destino, params }), true))) === true;
  };
  const desfaz = () => void manda(o.desfaz ?? 'edit.undo'),
    refaz = () => void manda(o.refaz ?? 'edit.redo');
  onCleanup(() => {
    vivo = false;
    clearTimeout(relogio);
    if (comandos.salvar === salvar) delete comandos.salvar;
    void solta.then((f) => f());
    void fila.then(async () => {
      if (e()?.sujo) await fala('salvar').catch(falha);
      marcaSujo(chave(), false);
      await fala('fechar').catch(() => {});
    });
  });
  return {
    get caminho() {
      return caminho;
    },
    projeto,
    e,
    falhou,
    abre,
    ocupado,
    passos,
    manda,
    gesto,
    desliza,
    pergunta,
    pinta,
    pintor,
    salva,
    exporta,
    desfaz,
    refaz,
    vivo: () => vivo,
    escolheArquivos,
    aberta: () => abaAtual()?.caminho === caminho,
  };
}
export type Oficina<E extends Base> = ReturnType<typeof usaOficina<E>>;
