// O widget: uma janelinha sempre por cima com o que importa agora. Quem trabalha, o que a pessoa faz e o que vence.
import { createEffect, createMemo, createResource, createSignal, For, onMount, Show } from 'solid-js';
import { paleta } from '../../tema/nucleo.js';
import { liga, loja, muda, oficioDe, tema, tenta, vivo } from './loja';
import { BotaoIcone, estadoTexto, Gato, Icone } from './partes';
import { noTauri, pede, type Cartao, type Rapido } from './ponte';

const dias = (c: Cartao) => (c.prazo ? Math.round((+new Date(`${c.prazo}T00:00`) - new Date().setHours(0, 0, 0, 0)) / 864e5) : 99);
const hora = (c: Cartao) => c.hora?.slice(0, 5) ?? '';
const longe = (c: Cartao) =>
  new Date(`${c.prazo}T12:00`).toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' }).replaceAll('.', '');
const diz = (c: Cartao) => {
  if (!c.prazo) return hora(c);
  const n = dias(c);
  if (n < 0) return n === -1 ? 'ontem' : `há ${-n} dias`;
  return [n === 0 ? 'hoje' : n === 1 ? 'amanhã' : longe(c), hora(c)].filter(Boolean).join(' ');
};

export default function Widget() {
  const [pronto] = createResource(async () => {
    await liga();
    muda('pronta', true);
    return true;
  });
  const [texto, escreve] = createSignal(''),
    [viu, poeViu] = createSignal(''),
    [disse, poeDisse] = createSignal('');
  createEffect(() => {
    const p = paleta(tema()),
      r = document.documentElement.style;
    for (const [k, v] of Object.entries(p)) if (typeof v === 'string') r.setProperty(`--${k}`, v);
    r.colorScheme = p.cs!;
    r.setProperty('--letra', `'${tema().letra ?? 'Archivo'} Variable'`);
  });
  onMount(() => document.documentElement.classList.add('widget'));
  const abre = (thread: string | null, tela: string | null = null) => void tenta(pede('mostrar', { thread, tela }));
  const tipo = (c: Cartao) => loja.quadro.colunas.find((k) => k.id === c.coluna)?.tipo;
  const agentes = createMemo(() =>
    loja.estado.threads
      .filter((t) => vivo(t.id).vida || loja.novas.includes(t.id))
      .sort((a, b) => Number(vivo(b.id).vida === 'espera') - Number(vivo(a.id).vida === 'espera')),
  );
  const fazendo = createMemo(() => loja.quadro.cartoes.filter((c) => tipo(c) === 'fazendo'));
  const vence = createMemo(() =>
    loja.quadro.cartoes
      .filter((c) => tipo(c) !== 'feito' && tipo(c) !== 'fazendo' && dias(c) <= 1)
      .sort((a, b) => `${a.prazo}${a.hora ?? '~'}`.localeCompare(`${b.prazo}${b.hora ?? '~'}`)),
  );
  const move = (c: Cartao, para: 'fazendo' | 'feito') => {
    const k = loja.quadro.colunas.find((x) => x.tipo === para);
    if (k) void tenta(pede('quadro_mover', { cartao: c.id, coluna: k.id, antesDe: null }));
  };
  let relogio = 0;
  const entende = (t: string) => {
    escreve(t);
    poeDisse('');
    clearTimeout(relogio);
    relogio = window.setTimeout(async () => {
      const [r] = t.trim() ? await pede<Rapido[]>('quadro_entender', { texto: t }).catch(() => []) : [];
      if (texto() === t) poeViu(r?.prazo ? diz({ prazo: r.prazo, hora: r.hora } as Cartao) : '');
    }, 160);
  };
  const anota = async (e: Event) => {
    e.preventDefault();
    const t = texto().trim();
    if (!t) return;
    if (await tenta(pede('quadro_anotar', { texto: t, coluna: null, thread: null }).then(() => true))) {
      escreve('');
      poeViu('');
      poeDisse('Anotado');
      setTimeout(() => poeDisse(''), 1800);
    }
  };
  const fecha = async () => {
    if (noTauri) await pede('widget', { aberto: false });
  };
  const Linha = (p: { c: Cartao; vai: 'fazendo' | 'feito' }) => (
    <li>
      <button type="button" class="wd-abre" onClick={() => abre(p.c.thread, p.c.thread ? null : 'quadro')}>
        <span class="cheio">{p.c.titulo}</span>
        <Show when={diz(p.c)}>
          <span class="sub" classList={{ quente: dias(p.c) <= 0, fraco: dias(p.c) > 0 }}>
            {diz(p.c)}
          </span>
        </Show>
      </button>
      <BotaoIcone
        n={p.vai === 'feito' ? 'certo' : 'roda'}
        nome={p.vai === 'feito' ? `Terminei: ${p.c.titulo}` : `Começar: ${p.c.titulo}`}
        onClick={() => move(p.c, p.vai)}
      />
    </li>
  );
  return (
    <Show when={pronto()}>
      <section class="wd" aria-label="Agora">
        <header data-tauri-drag-region>
          <strong data-tauri-drag-region>Agora</strong>
          <span class="folga" data-tauri-drag-region />
          <BotaoIcone n="externo" nome="Abrir o Concat" onClick={() => abre(null)} />
          <BotaoIcone n="fecha" nome="Fechar o widget" onClick={() => void fecha()} />
        </header>
        <div class="wd-meio">
          <Show when={agentes().length}>
            <h2>Agentes</h2>
            <ul>
              <For each={agentes()}>
                {(t) => (
                  <li>
                    <button type="button" class="wd-abre" onClick={() => abre(t.id)}>
                      <Gato gato={oficioDe(t)?.gato ?? 0} vida={vivo(t.id).vida} lado={26} />
                      <span class="cheio">{t.nome}</span>
                      <span class="sub" classList={{ quente: vivo(t.id).vida === 'espera', fraco: vivo(t.id).vida !== 'espera' }}>
                        {estadoTexto(vivo(t.id).vida) || 'Respondeu'}
                      </span>
                    </button>
                  </li>
                )}
              </For>
            </ul>
          </Show>
          <Show when={fazendo().length}>
            <h2>Fazendo</h2>
            <ul>
              <For each={fazendo()}>{(c) => <Linha c={c} vai="feito" />}</For>
            </ul>
          </Show>
          <Show when={vence().length}>
            <h2>Vence logo</h2>
            <ul>
              <For each={vence().slice(0, 12)}>{(c) => <Linha c={c} vai="fazendo" />}</For>
            </ul>
          </Show>
          <Show when={!agentes().length && !fazendo().length && !vence().length}>
            <div class="wd-nada">
              <Gato gato={0} vida="dorme" lado={72} />
              <span class="fraco">Nada para agora</span>
            </div>
          </Show>
        </div>
        <form onSubmit={anota}>
          <Icone n="lapis" t={15} />
          <input value={texto()} onInput={(e) => entende(e.currentTarget.value)} aria-label="Anotar" placeholder="Anotar" />
          <span class="sub" role="status">
            {disse() || viu()}
          </span>
        </form>
      </section>
    </Show>
  );
}
