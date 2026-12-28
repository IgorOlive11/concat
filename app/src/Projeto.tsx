import { createMemo, createSignal, For, Show } from 'solid-js';
import { GATOS, pontos } from '../../tema/nucleo.js';
import { abreProjeto, abreThread, loja, projeto, recarrega, tenta, threads, vivo } from './loja';
import { nucleo, type Agente } from './ponte';
import { Botao, Escolha, estadoTexto, Gato } from './partes';

/** O gato que mais combina com a funcao. Empate fica com o que ainda nao esta em uso. */
const escolheGato = (funcao: string) => { const usados = new Set(threads().map((t) => t.gato)); let m = 0, nota = -1; GATOS.forEach((g, i) => { const n = pontos(g, funcao) * 2 + (usados.has(i) ? 0 : 1) - (i === 0 ? .5 : 0); if (n > nota) { m = i; nota = n; } }); return m; };

function Novo(p: { fecha?: () => void }) {
  const [nome, poeNome] = createSignal(''), [papel, poePapel] = createSignal(''), [agente, poeAgente] = createSignal<Agente>(loja.estado.tem.claude || !loja.estado.tem.codex ? 'claude' : 'codex'); const g = createMemo(() => escolheGato(`${nome()} ${papel()}`));
  const cria = async (e: Event) => { e.preventDefault(); const t = await tenta(nucleo.novaThread({ projeto: loja.projeto, agente: agente(), nome: nome(), papel: papel(), gato: g() })); if (t) { await recarrega(); await abreThread(t.id); } };
  return <form class="novo" onSubmit={cria}><Gato gato={g()} lado={92} /><div class="campos"><input value={nome()} onInput={(e) => poeNome(e.currentTarget.value)} aria-label="Nome do agente" placeholder="Nome, como Back-end" autofocus /><textarea rows="2" value={papel()} onInput={(e) => poePapel(e.currentTarget.value)} aria-label="O que ele faz" placeholder="O que ele faz" />
    <div class="acoes"><Escolha nome="Programa" opcoes={[['claude', 'Claude'], ['codex', 'Codex']] as const} valor={agente()} muda={poeAgente} /><span class="folga" /><Show when={p.fecha}><Botao onClick={p.fecha}>Cancelar</Botao></Show><button class="principal" disabled={!nome().trim()}>Criar agente</button></div><Show when={!loja.estado.tem[agente()]}><p class="quente">{agente() === 'claude' ? 'Instale o Claude Code nesta máquina para usar este agente.' : 'Instale o Codex nesta máquina para usar este agente.'}</p></Show></div></form>;
}

export default function Projeto() {
  const [novo, abreNovo] = createSignal(false); const escolhe = async () => { const p = await tenta(nucleo.escolherProjeto()); if (p) { await recarrega(); abreProjeto(p.id); } };
  return <section class="projeto"><Show when={projeto()} fallback={<div class="vazio"><h1>Abra uma pasta para começar</h1><Botao principal onClick={escolhe}>Escolher pasta</Botao></div>}>{(p) => <>
    <h1>{p().nome}</h1><div class="agentes"><For each={threads()}>{(t) => <button type="button" class="cartao" onClick={() => abreThread(t.id)}><Gato gato={t.gato} vida={vivo(t.id).vida} lado={64} /><strong>{t.nome}</strong><span class="fraco">{t.papel || (t.agente === 'claude' ? 'Claude' : 'Codex')}</span><span classList={{ quente: vivo(t.id).vida === 'espera', fraco: vivo(t.id).vida !== 'espera' }}>{estadoTexto(vivo(t.id).vida) || 'Parado'}</span></button>}</For></div>
    <Show when={novo() || !threads().length} fallback={<Botao principal onClick={() => abreNovo(true)}>Novo agente</Botao>}><Novo fecha={threads().length ? () => abreNovo(false) : undefined} /></Show></>}</Show></section>;
}
