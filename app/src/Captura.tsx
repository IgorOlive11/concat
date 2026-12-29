// Anotar sem parar o que se faz: escreve como fala, e o gato so pergunta o que faltou.
import { createResource, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { paleta } from '../../tema/nucleo.js';
import { liga, muda, recarrega, tema } from './loja';
import { noTauri, ouve, pede, type Rapido } from './ponte';
import { Gato } from './partes';

type Fase = 'livre' | 'dia' | 'hora' | 'tempo';
const PERGUNTA: Record<Fase, string> = {
  livre: 'O que você precisa fazer?',
  dia: 'Que dia?',
  hora: 'Que horas?',
  tempo: 'Quanto tempo você quer para isso?',
};
const OPCOES: Record<Fase, [string, string][]> = {
  livre: [],
  dia: [
    ['Hoje', 'hoje'],
    ['Amanhã', 'amanhã'],
    ['Sexta', 'sexta'],
    ['Segunda', 'segunda'],
    ['Sem prazo', ''],
  ],
  hora: [
    ['9:00', 'às 9h'],
    ['14:00', 'às 14h'],
    ['18:00', 'às 18h'],
    ['Sem hora', ''],
  ],
  tempo: [
    ['15 min', '~15min'],
    ['30 min', '~30min'],
    ['1 h', '~1h'],
    ['2 h', '~2h'],
    ['Não sei', ''],
  ],
};
export function Caixinha(p: { fecha: () => void; coluna?: string; caixa?: (e: HTMLFormElement) => void }) {
  const [frase, junta] = createSignal(''),
    [fase, vai] = createSignal<Fase>('livre'),
    [texto, escreve] = createSignal(''),
    [erro, poeErro] = createSignal(''),
    [r, poeR] = createSignal<Rapido | null>(null);
  let campo!: HTMLInputElement;
  const puladas = new Set<Fase>();
  onMount(() => campo.focus());
  const zera = () => {
    junta('');
    vai('livre');
    escreve('');
    poeErro('');
    poeR(null);
    puladas.clear();
    poeViu('');
  };
  const fim = () => {
    zera();
    p.fecha();
  };
  const entende = async (t: string) => await pede<Rapido[]>('quadro_entender', { texto: t });
  const grava = async (t: string) => {
    try {
      await pede('quadro_anotar', { texto: t, coluna: p.coluna ?? null, thread: null });
      fim();
    } catch (e) {
      poeErro(String(e));
    }
  };
  const segue = async (x: string, pulou = false) => {
    const f = fase(),
      novo = f === 'livre' ? x : [frase(), x].filter(Boolean).join(' ');
    if (!novo.trim()) return;
    const v = await entende(novo);
    const a = v[0];
    if (!a) return;
    if (!pulou && f === 'dia' && !a.prazo) return poeErro('Não entendi o dia. Pode ser sexta ou 12/01.');
    if (!pulou && f === 'hora' && !a.hora) {
      const h = await entende(`${frase()} às ${x}`);
      if (h[0]?.hora) return segue(`às ${x}`);
      return poeErro('Não entendi a hora. Pode ser 14h ou 9:30.');
    }
    if (!pulou && f === 'tempo' && !a.estimativa) {
      const h = await entende(`${frase()} ~${x.replace(/\s/g, '')}`);
      if (h[0]?.estimativa) return segue(`~${x.replace(/\s/g, '')}`);
      return poeErro('Não entendi o tempo. Pode ser 30min ou 1h30.');
    }
    if (pulou) puladas.add(f);
    poeErro('');
    junta(novo);
    poeR(a);
    escreve('');
    if (v.length > 1) return grava(novo);
    const prox: Fase | null =
      !a.prazo && !puladas.has('dia')
        ? 'dia'
        : a.prazo && !a.hora && !puladas.has('hora')
          ? 'hora'
          : !a.estimativa && !puladas.has('tempo')
            ? 'tempo'
            : null;
    if (prox) {
      vai(prox);
      campo.focus();
    } else await grava(novo);
  };
  const resumo = (x?: Rapido | null) =>
    x
      ? [
          x.prazo &&
            new Date(`${x.prazo}T12:00`)
              .toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' })
              .replaceAll('.', '')
              .replaceAll(' de ', ' '),
          x.hora?.slice(0, 5),
          x.estimativa && `${x.estimativa} min`,
        ]
          .filter(Boolean)
          .join(', ')
      : '';
  /** O que ja deu para entender, enquanto a pessoa ainda escreve. */
  const [viu, poeViu] = createSignal('');
  let relogio = 0;
  const espia = (x: string) => {
    clearTimeout(relogio);
    if (fase() !== 'livre') return;
    relogio = window.setTimeout(async () => {
      const [v] = x.trim() ? await entende(x).catch(() => []) : [];
      if (texto() === x) poeViu(resumo(v));
    }, 160);
  };
  onCleanup(() => clearTimeout(relogio));
  return (
    <form
      class="caixinha"
      ref={p.caixa}
      onSubmit={(e) => {
        e.preventDefault();
        void segue(texto().trim(), !texto().trim() && fase() !== 'livre');
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          fim();
        }
        if (e.key === 'Enter' && e.ctrlKey) {
          e.preventDefault();
          void grava([frase(), fase() === 'livre' ? texto() : ''].filter(Boolean).join(' '));
        }
      }}
    >
      <div class="caixinha-linha">
        <Gato gato={0} vida="fala" lado={36} />
        <input
          class="campo-barra"
          ref={campo}
          value={texto()}
          onInput={(e) => {
            escreve(e.currentTarget.value);
            poeErro('');
            espia(e.currentTarget.value);
          }}
          aria-label={PERGUNTA[fase()]}
          placeholder={PERGUNTA[fase()]}
          autocomplete="off"
          spellcheck={false}
        />
        <Show when={fase() === 'livre' && viu()}>
          <span class="caixinha-viu">{viu()}</span>
        </Show>
      </div>
      <Show when={fase() !== 'livre' || erro()}>
        <div class="caixinha-pe">
          <Show when={erro()} fallback={<span class="fraco cheio">{[r()?.titulo, resumo(r())].filter(Boolean).join(', ')}</span>}>
            <span class="quente cheio" role="alert">
              {erro()}
            </span>
          </Show>
          <For each={OPCOES[fase()]}>
            {([n, v]) => (
              <button type="button" class="leve" onClick={() => void segue(v, !v)}>
                {n}
              </button>
            )}
          </For>
        </div>
      </Show>
    </form>
  );
}
export default function Captura() {
  const [ok] = createResource(async () => {
    await recarrega();
    const p = paleta(tema()),
      r = document.documentElement.style;
    for (const [k, v] of Object.entries(p)) if (typeof v === 'string') r.setProperty(`--${k}`, v);
    r.colorScheme = p.cs;
    muda('pronta', true);
    return true;
  });
  const [vez, conta] = createSignal(1);
  const some = async () => {
    conta((n) => n + 1);
    if (noTauri) await (await import('@tauri-apps/api/window')).getCurrentWindow().hide();
  };
  void ouve('captura', () => {
    conta((n) => n + 1);
    void recarrega();
  }).then((f) => onCleanup(f));
  void liga;
  // A janela tem o tamanho do que mostra: uma barra, que so cresce quando o gato pergunta.
  const olho = new ResizeObserver(([e]) => {
    const alto = Math.ceil(e.borderBoxSize[0].blockSize);
    if (noTauri && alto) void pede('captura_altura', { alto });
  });
  const mede = (e: HTMLFormElement) => {
    olho.disconnect();
    olho.observe(e);
  };
  onCleanup(() => olho.disconnect());
  return (
    <Show when={ok()}>
      <Show when={vez()} keyed>
        {(_) => <Caixinha fecha={() => void some()} caixa={mede} />}
      </Show>
    </Show>
  );
}
