// O caminho de uma especificacao: o que pedir ao agente em cada fase e como as tarefas andam em ondas.
import { createStore } from 'solid-js/store';
import { conversaCom, diz, esperaFim, falha, loja, novaConversa, orquestrador, recarrega, ultimaFala } from './loja';
import { nucleo, pj, type Spec, type TarefaSpec } from './ponte';
import { escolheGato } from './Conversa';

export const PASTA = '.concat/specs';
const FORMA = `Formato, sem mudar nada dele:
requisitos.md: titulo "# <nome>", uma frase de contexto, e grupos "## 1. <assunto>" com criterios numerados, um por linha, exatamente assim: "- 1.1 Quando <situacao>, o sistema deve <resultado>." Cubra tambem erro, vazio e limite. Nada de como fazer.
desenho.md: como fazer: partes que mudam, dados, erros, riscos e como testar. Leia o codigo antes. Curto.
tarefas.md: uma tarefa por bloco:
- [ ] 1 <o que fazer>
  - cobre: 1.1, 1.2
  - depende: <numeros, se houver>
  - arquivos: <todo arquivo que a tarefa cria ou muda>
  - agente: <Back-end, Front-end, Testes, Banco...>
Tarefa opcional leva * depois do numero. Todo criterio precisa de uma tarefa que o cubra. Tarefas que nao mexem nos mesmos arquivos andam ao mesmo tempo, entao declare todos os arquivos.`;
const pasta = (n: string) => `${PASTA}/${n}`;
export const PEDE = {
  requisitos: (n: string, p: string, conserto: boolean) =>
    `Vamos especificar antes de fazer. Escreva so ${pasta(n)}/requisitos.md e pare.\n\nPedido: ${p}\n\n${conserto ? 'E um conserto: ache a causa no codigo primeiro e diga no contexto o que acontece hoje, o que deveria acontecer e o que nao pode mudar. Inclua um criterio para cada coisa que nao pode mudar.\n\n' : ''}Se algo do pedido for ambiguo ou contraditorio, use perguntar antes de escrever.\n\n${FORMA}`,
  desenho: (n: string) =>
    `Requisitos aprovados. Leia ${pasta(n)}/requisitos.md de novo, porque a pessoa pode ter mudado, e escreva so ${pasta(n)}/desenho.md.\n\n${FORMA}`,
  tarefas: (n: string) =>
    `Desenho aprovado. Leia ${pasta(n)}/requisitos.md e desenho.md de novo e escreva so ${pasta(n)}/tarefas.md. Nao comece a fazer.\n\n${FORMA}`,
  direto: (n: string, p: string, conserto: boolean) =>
    `Vamos especificar antes de fazer. Primeiro leia o codigo e junte todas as duvidas que mudam o resultado; faca cada uma com perguntar, com a sua sugestao na primeira opcao. Depois escreva de uma vez ${pasta(n)}/requisitos.md, desenho.md e tarefas.md. Nao comece a fazer.\n\nPedido: ${p}\n\n${conserto ? 'E um conserto: ache a causa primeiro e inclua um criterio para cada coisa que nao pode mudar.\n\n' : ''}${FORMA}`,
  analisa: (n: string) =>
    `Analise ${pasta(n)}/requisitos.md como quem procura defeito: criterios que se contradizem, frases com dois sentidos, suposicoes que ninguem disse, e casos que faltam (vazio, erro, limite, dois ao mesmo tempo). Para cada problema de verdade, use perguntar com o conserto que voce sugere na primeira opcao e "Deixar como esta" na ultima. Aplique no arquivo o que a pessoa escolher. Sem problema, diga isso em uma linha.`,
  tarefa: (n: string, s: Spec, t: TarefaSpec) =>
    `Faca a tarefa ${t.id} da especificacao em ${pasta(n)}: ${t.texto}\n\nLeia requisitos.md e desenho.md antes.${
      t.cobre.length
        ? `\nCriterios que ela cobre:\n${s.criterios
            .filter((c) => t.cobre.includes(c.id))
            .map((c) => `- ${c.id} Quando ${c.quando}, o sistema deve ${c.deve}`)
            .join('\n')}\nEscreva um teste para cada criterio, com o numero dele no nome, e rode.`
        : ''
    }${t.arquivos.length ? `\nMexa so em: ${t.arquivos.join(', ')}. Outros agentes estao trabalhando agora nos outros arquivos.` : ''}\nNao mude tarefas.md. Termine a ultima mensagem com uma linha: FEITO, se tudo passou, ou TRAVOU: e o motivo.`,
};
export const guardaEstado = (p: string, s: Spec, e: Partial<Spec['estado']>) =>
  pj(p, 'gravar', { caminho: `${pasta(s.nome)}/estado.json`, texto: `${JSON.stringify({ ...s.estado, ...e }, null, 2)}\n`, antes: null });
export const slug = (t: string) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .split('-')
    .slice(0, 5)
    .join('-') || 'pedido';
export const comeca = async (pedido: string, modo: 'passo' | 'direto', conserto: boolean, usados: string[]) => {
  const p = loja.projeto,
    titulo = pedido.split('\n')[0].slice(0, 60);
  let nome = slug(titulo);
  for (let i = 2; usados.includes(nome); i++) nome = `${slug(titulo)}-${i}`;
  const t = await novaConversa(orquestrador()!.id);
  if (!t) return;
  await nucleo.mudarThread(t, { nome: `Especificação: ${titulo.slice(0, 40)}` });
  await pj(p, 'gravar', {
    caminho: `${pasta(nome)}/estado.json`,
    texto: `${JSON.stringify({ titulo, modo, thread: t, aceitos: [], conversas: {} }, null, 2)}\n`,
    antes: null,
  });
  await recarrega();
  await diz(t, modo === 'direto' ? PEDE.direto(nome, pedido, conserto) : PEDE.requisitos(nome, pedido, conserto));
  return nome;
};

type Obra = { tudo: boolean; rodando: Record<string, string>; travou: Record<string, string> };
/** O que esta sendo feito agora, por projeto e especificacao. Sair da tela nao para nada. */
export const [obras, mudaObra] = createStore<Record<string, Obra>>({});
export const chaveObra = (p: string, n: string) => `${p}:${n}`;
const faz = async (p: string, nome: string, id: string): Promise<void> => {
  const k = chaveObra(p, nome),
    s = await pj(p, 'especificacao', { nome }),
    t = s.tarefas.find((x) => x.id === id)!;
  mudaObra(k, 'travou', id, undefined!);
  try {
    const quem = t.agente || 'Código';
    const c = await conversaCom(
      quem,
      `Cuida de ${quem.toLowerCase()} neste projeto`,
      escolheGato(quem),
      `${t.id}. ${t.texto}`.slice(0, 60),
    );
    if (s.estado.modo === 'direto') await nucleo.mudarThread(c.id, { solto: true });
    mudaObra(k, 'rodando', id, c.id);
    const f = esperaFim(c.id);
    if (!(await diz(c.id, PEDE.tarefa(nome, s, t)))) throw new Error(loja.erro || 'O agente não abriu');
    await f;
    const fala = await ultimaFala(c.id),
      fim = fala.trim().split('\n').at(-1) ?? '';
    if (!/^\W*FEITO\b/.test(fim)) throw new Error(fim.match(/TRAVOU:?\s*(.*)/)?.[1] || 'Terminou sem confirmar. Veja a conversa.');
    // So o Concat marca a tarefa: dois agentes gravando o mesmo arquivo perderiam a marca um do outro.
    const a = await pj(p, 'ler', { caminho: `${pasta(nome)}/tarefas.md` });
    await pj(p, 'gravar', {
      caminho: `${pasta(nome)}/tarefas.md`,
      texto: a.texto!.replace(new RegExp(`^(\\s*- )\\[ \\]( ${id.replace('.', '\\.')}\\*? )`, 'm'), '$1[x]$2'),
      antes: null,
    });
  } catch (e) {
    mudaObra(k, 'travou', id, e instanceof Error ? e.message : String(e));
  }
  mudaObra(k, 'rodando', id, undefined!);
};
/** Uma onda por vez. Uma tarefa que trava nao para as outras da onda, mas segura as que dependem dela. */
export const roda = async (nome: string, tudo: boolean, so?: string) => {
  const p = loja.projeto,
    k = chaveObra(p, nome);
  if (!obras[k]) mudaObra(k, { tudo: false, rodando: {}, travou: {} });
  if (so) return faz(p, nome, so);
  mudaObra(k, 'tudo', true);
  try {
    do {
      const s = await pj(p, 'especificacao', { nome }),
        onda = (s.ondas[0] ?? []).filter((i) => !s.tarefas.find((t) => t.id === i)?.opcional || !tudo);
      const fila = onda.filter((i) => !obras[k].travou[i]);
      if (!fila.length) {
        const opc = s.ondas.flat().length;
        if (opc && !tudo) falha('Nada livre para rodar agora');
        break;
      }
      await Promise.all(fila.map((i) => faz(p, nome, i)));
    } while (tudo && obras[k].tudo);
  } catch (e) {
    falha(e);
  }
  mudaObra(k, 'tudo', false);
};
export const para = (nome: string) => {
  const k = chaveObra(loja.projeto, nome);
  mudaObra(k, 'tudo', false);
  for (const t of Object.values(obras[k]?.rodando ?? {})) if (t) void nucleo.parar(t);
};
