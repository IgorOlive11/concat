import { createEffect, createMemo, createSignal, For, Match, on, Show, Switch } from 'solid-js';
import { atual, diz, loja, recarrega, responde, tenta, vivo } from './loja';
import { nucleo, type Conta, type Linha } from './ponte';
import { Botao, estadoTexto, Gato, Texto } from './partes';

const hora = (s?: number | null) => s ? new Date(s * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
const VERBO: Record<string, string> = { Bash: 'Rodou', Read: 'Leu', Edit: 'Mudou', Write: 'Escreveu', MultiEdit: 'Mudou', Grep: 'Procurou', Glob: 'Procurou', WebFetch: 'Abriu', WebSearch: 'Pesquisou' };
const QUER: Record<string, string> = { Bash: 'Quer rodar', Edit: 'Quer mudar', Write: 'Quer escrever', MultiEdit: 'Quer mudar', WebFetch: 'Quer abrir', WebSearch: 'Quer pesquisar' };

function Fala(p: { l: Linha; nome: string }) {
  return <Switch fallback={<div class="nota aviso">{p.l.texto}</div>}>
    <Match when={p.l.de === 'voce'}><div class="fala minha"><b>Você</b><p>{p.l.texto}</p></div></Match>
    <Match when={p.l.de === 'agente'}><div class="fala"><b>{p.nome}</b><Texto t={p.l.texto ?? ''} /></div></Match>
    <Match when={p.l.de === 'acao'}><div class="nota">{VERBO[p.l.nome!] ?? p.l.nome} <code>{p.l.texto}</code></div></Match>
    <Match when={p.l.de === 'resposta'}><div class="nota">{p.l.sim ? 'Você deixou' : 'Você recusou'} <code>{p.l.texto}</code></div></Match>
    <Match when={p.l.de === 'troca'}><div class="nota aviso">A conta acabou. Continuando em {p.l.texto}.</div></Match>
    <Match when={p.l.de === 'limite'}><div class="nota aviso">Todas as contas estão no limite{hora(p.l.volta) && `. A primeira volta às ${hora(p.l.volta)}`}.</div></Match>
  </Switch>;
}

function Contas(p: { fecha: () => void }) {
  const t = () => atual()!; const [nome, escreve] = createSignal(''), [indo, vai] = createSignal(false); const minhas = createMemo(() => loja.estado.contas.filter((c) => c.agente === t().agente));
  const usa = async (c: Conta) => { await tenta(nucleo.usarConta(t().id, c.id)); await recarrega(); p.fecha(); };
  return <div class="contas" role="group" aria-label="Contas"><For each={minhas()}>{(c) => <button type="button" aria-pressed={t().conta === c.id} onClick={() => usa(c)}><span>{c.nome}</span><Show when={c.usado !== null}><span class="uso"><span style={{ width: `${c.usado}%` }} /></span></Show><span class="fraco">{c.volta && c.volta * 1000 > Date.now() ? `Volta ${hora(c.volta)}` : c.usado !== null ? `${c.usado} %` : ''}</span></button>}</For>
    <label class="linha"><span>Trocar de conta no limite</span><input type="checkbox" role="switch" checked={loja.estado.trocar} onChange={async (e) => { await tenta(nucleo.mudarTroca(e.currentTarget.checked)); await recarrega(); }} /></label>
    <form class="linha" onSubmit={async (e) => { e.preventDefault(); if (!nome().trim() || indo()) return; vai(true); await tenta(nucleo.novaConta(t().agente, nome())); vai(false); escreve(''); await recarrega(); }}><input value={nome()} onInput={(e) => escreve(e.currentTarget.value)} aria-label="Nome da conta" placeholder="Nova conta" disabled={indo()} /><button class="comum" disabled={indo()}>{indo() ? 'Entre no navegador' : 'Entrar'}</button></form></div>;
}

export default function Conversa() {
  const t = () => atual()!; const [texto, escreve] = createSignal(''), [contas, abreContas] = createSignal(false); let rolo!: HTMLDivElement, campo!: HTMLTextAreaElement, colado = true;
  const v = () => vivo(t().id);
  // A acao so conta como feita se ninguem esta esperando por ela nem foi recusada.
  const linhas = createMemo(() => { const l = loja.linhas[t().id] ?? [], espera = new Set(v().permissoes.map((p) => p.alvo)); return l.filter((x, i) => !(x.de === 'acao' && (espera.has(x.texto) && i > l.length - 4 || l[i + 1]?.de === 'resposta' && !l[i + 1]!.sim))); });
 const ocupado = () => ['trabalha', 'fala', 'espera'].includes(v().vida), conta = () => loja.estado.contas.find((c) => c.id === t().conta);
  createEffect(on([() => linhas().length, () => v().pedaco, () => v().permissoes.length], () => { if (colado) rolo.scrollTop = rolo.scrollHeight; }));
  createEffect(on(() => t().id, () => { colado = true; campo.focus(); }));
  const manda = async () => { const x = texto().trim(); if (!x) return; escreve(''); colado = true; if (!await diz(t().id, x)) escreve(x); };
  return <section class="conversa" aria-label={t().nome}>
    <header><Gato gato={t().gato} vida={v().vida} lado={40} /><h1>{t().nome}</h1><span class="fraco" classList={{ quente: v().vida === 'espera' }} role="status">{estadoTexto(v().vida)}</span></header>
    <div class="rolo" ref={rolo} role="log" tabindex="0" aria-label="Mensagens" onScroll={() => { colado = rolo.scrollHeight - rolo.scrollTop - rolo.clientHeight < 60; }}><div class="coluna">
      <For each={linhas()}>{(l) => <Fala l={l} nome={t().nome} />}</For><Show when={v().pedaco}><div class="fala"><b>{t().nome}</b><Texto t={v().pedaco} /></div></Show>
      <For each={v().permissoes}>{(p) => <div class="permissao" role="alertdialog" aria-label="Permissão"><div>{QUER[p.nome!] ?? `Quer usar ${p.nome}`}</div><Show when={p.alvo}><pre>{p.alvo}</pre></Show><Show when={p.motivo}><p class="fraco">{p.motivo}</p></Show><div class="acoes"><Botao principal onClick={() => responde(t().id, p, true)}>Deixar</Botao><Botao onClick={() => responde(t().id, p, false)}>Recusar</Botao></div></div>}</For>
    </div></div>
    <div class="coluna pe"><Show when={contas()}><Contas fecha={() => abreContas(false)} /></Show>
      <form class="caixa" onSubmit={(e) => { e.preventDefault(); void manda(); }}><textarea ref={campo} rows="2" value={texto()} onInput={(e) => escreve(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); void manda(); } }} aria-label={`Mensagem para ${t().nome}`} placeholder="Mensagem" />
        <div class="barra"><button type="button" class="leve" aria-expanded={contas()} onClick={() => abreContas(!contas())}>{t().agente === 'claude' ? 'Claude' : 'Codex'} <span class="fraco">{conta()?.nome ?? ''}</span></button><Show when={ocupado()} fallback={<Botao principal onClick={() => void manda()}>Enviar</Botao>}><Botao onClick={() => void tenta(nucleo.parar(t().id))}>Parar</Botao></Show></div></form></div>
  </section>;
}
