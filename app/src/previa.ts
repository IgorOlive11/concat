// Um projeto de mentira, para ver e fotografar o app no navegador comum. O app de verdade nunca carrega este arquivo.
import {
  AGENTES,
  type Cartao,
  type Coluna,
  type Conta,
  type Estado,
  type Evento,
  type Linha,
  type Mudanca,
  type Oficio,
  type PedidoGh,
  type Spec,
  type Thread,
  type Versao,
} from './ponte';
import { PRONTOS } from '../../tema/nucleo.js';
import { trechos } from './codigo/diferenca';
import { tipoMime } from './abrir';
import { caminhosGravados, oficina, oficinaPinta } from './previa/oficina';

const agora = Math.floor(Date.now() / 1000),
  conta = (id: string, agente: Conta['agente'], email: string | null, usado: number | null, o: Partial<Conta> = {}): Conta => ({
    id,
    agente,
    nome: email ?? 'Padrão do sistema',
    email,
    organizacao: null,
    plano: email ? 'Pro' : null,
    padrao: id === agente,
    conectada: !!email,
    volta: null,
    usado,
    ...o,
  });
const of = (id: string, nome: string, papel: string, gato: number, agente: Oficio['agente'] = 'claude'): Oficio => ({
    id,
    projeto: 'p1',
    nome,
    papel,
    gato,
    agente,
    orquestra: id === 'orq',
  }),
  th = (
    id: string,
    oficio: string,
    nome: string,
    arquivo: string | null,
    agente: Thread['agente'] = 'claude',
    origem: string | null = 'torq',
  ): Thread => ({
    id,
    projeto: 'p1',
    oficio,
    nome,
    arquivo,
    agente,
    origem,
    modo: 'perguntar',
    mexida: agora - (id.charCodeAt(1) % 5) * 7000,
    conta: agente === 'claude' ? 'claude-2' : agente,
  });
const FRETE = `import type { Pedido, Regiao } from "./tipos";
import { tabela } from "./tabela";

// valores em centavos
const LIMITE_FRETE_GRATIS = 19900;
const RETIRADA = 0;

export async function calcularFrete(pedido: Pedido, regiao: Regiao) {
  if (pedido.retirada) return RETIRADA;
  if (pedido.status === "cancelado") return RETIRADA;

  const total = pedido.subtotal - pedido.desconto;

  // frete gratis para quem chega no limite
  if (pedido.subtotal > LIMITE_FRETE_GRATIS) {
    return 0;
  }

  const faixa = await tabela.buscar(regiao, pedido.peso);
  if (!faixa) {
    throw new Error("Sem faixa de frete para " + regiao.uf);
  }

  return faixa.valor;
}
`;
const arquivos: Record<string, string> = {
  'src/frete/frete.ts': FRETE,
  'src/frete/frete.test.ts': `import test from "node:test";\nimport assert from "node:assert/strict";\nimport { calcularFrete } from "./frete.ts";\n\nconst SP = { uf: "SP" };\n\ntest("libera no valor exato do limite", async () => {\n  const pedido = { subtotal: 19900, desconto: 0, peso: 1200 };\n  assert.equal(await calcularFrete(pedido, SP), 0);\n});\n`,
  'src/frete/cupom.ts': `export const aplicarCupom = (subtotal: number, cupom?: { valor: number }) =>\n  Math.max(0, subtotal - (cupom?.valor ?? 0));\n`,
  'src/frete/tabela.ts': `import type { Regiao } from "./tipos";\n\nexport const tabela = {\n  async buscar(regiao: Regiao, peso: number) {\n    return peso > 0 && regiao.uf ? { valor: 1900 } : null;\n  },\n};\n`,
  'src/frete/tipos.ts': `export type Regiao = { uf: string };\nexport type Pedido = {\n  subtotal: number;\n  desconto: number;\n  peso: number;\n  retirada?: boolean;\n  status?: "aberto" | "cancelado";\n};\n`,
  'src/index.ts': `export { calcularFrete } from "./frete/frete";\n`,
  'package.json': JSON.stringify(
    { name: 'entregas-api', scripts: { build: 'tsc', test: 'node --test', deploy: 'node deploy.js' } },
    null,
    2,
  ),
  'README.md': '# Entregas API\n\nCalcula o frete de cada pedido.\n',
  'docs/notas.md':
    '# Notas da versão 2.4.1\n\nFrete grátis agora vale para quem chega **exatamente** no limite.\n\n- Cupom entra antes da conta\n- Pedido cancelado não cobra\n\n| Região | Prazo |\n|---|---|\n| Sudeste | 2 dias |\n| Norte | 6 dias |\n',
  'dados/pedidos.csv':
    'mes,regiao,pedidos,frete\nago,Sudeste,812,15230.50\nago,Sul,340,7120.00\nset,Sudeste,901,16880.10\nset,Sul,372,7704.90\nout,Sudeste,1043,18950.00\nout,Sul,418,8610.30\nnov,Sudeste,1310,22400.75\nnov,Sul,520,10220.00\n',
  'dados/custos.csv':
    'item,quantidade,valor,total\nCaixa pequena,1200,1.35,=B2*C2\nCaixa grande,430,2.80,=B3*C3\nFita,90,6.10,=B4*C4\nTotal,=SOMA(B2:B4),,=SOMA(D2:D4)\n',
  'atendimento.csv':
    'id,nome,assunto,mensagem\n101,Marina,Cobraram frete com 199 reais,"Oi! Meu pedido deu R$ 199,00 e cobrou frete. Não era grátis a partir desse valor?"\n102,Rafael,Prazo para o Norte,Quantos dias demora para chegar em Belém?\n103,Lúcia,Trocar endereço,Mudei de casa e o pedido já saiu. Dá para trocar?\n',
  '.concat/painel.json': JSON.stringify({
    blocos: [
      { titulo: 'Pedidos desde agosto', tipo: 'numero', csv: 'dados/pedidos.csv', y: 'pedidos', conta: 'soma' },
      { titulo: 'Frete cobrado', tipo: 'numero', csv: 'dados/pedidos.csv', y: 'frete', conta: 'soma' },
      { titulo: 'Pedidos por mês', tipo: 'barras', csv: 'dados/pedidos.csv', x: 'mes', y: 'pedidos', conta: 'soma' },
      { titulo: 'Frete por mês', tipo: 'linha', csv: 'dados/pedidos.csv', x: 'mes', y: 'frete', conta: 'soma' },
    ],
  }),
};
for (const c of caminhosGravados) arquivos[c] = '';
arquivos['midia/novidade.video.json'] = '{}';
const base: Record<string, string> = { ...arquivos, 'src/frete/cupom.ts': arquivos['src/frete/cupom.ts'].replace('Math.max(0, ', '(') };
const estado: Estado = {
  projetos: [
    { id: 'geral', nome: 'Geral', pasta: 'geral', geral: true },
    { id: 'p1', nome: 'Entregas API', pasta: 'entregas-api' },
    { id: 'p2', nome: 'Central de ajuda', pasta: '/srv/ajuda', maquina: 'deploy@vps.exemplo.com' },
  ],
  oficios: [
    of('orq', 'Orquestrador', '', 0),
    of('back', 'Back-end', 'Cuida das regras e da API', 3),
    of('teste', 'Testes', 'Escreve testes e testa telas', 12, 'codex'),
    of('doc', 'Documentação', 'Escreve as notas da versão', 8, 'gemini'),
    { ...of('orqg', 'Agente geral', '', 8), projeto: 'geral', orquestra: true },
    { ...of('orq2', 'Orquestrador', '', 0), projeto: 'p2', orquestra: true },
  ],
  threads: [
    { ...th('tg', 'orqg', 'Semana de entregas', null, 'claude', null), projeto: 'geral' },
    th('torq', 'orq', 'Prepara a 2.4.1', null, 'claude', null),
    th('t1', 'back', 'Frete grátis não aplica', 'src/frete/frete.ts'),
    th('t2', 'teste', 'Testes do frete', 'src/frete/frete.test.ts', 'codex'),
    th('t3', 'doc', 'Notas da 2.4.1', 'docs/notas.md', 'gemini'),
  ],
  contas: [
    conta('claude', 'claude', 'pessoa@exemplo.com', 100, {
      organizacao: 'Equipe Principal',
      volta: agora + 780,
      janelas: [
        { nome: '5 horas', usado: 100, volta: agora + 780 },
        { nome: 'Semana', usado: 61, volta: agora + 200000 },
      ],
    }),
    conta('claude-2', 'claude', 'trabalho@exemplo.com', 34, {
      organizacao: 'Estúdio Exemplo',
      janelas: [
        { nome: '5 horas', usado: 17, volta: agora + 9000 },
        { nome: 'Semana', usado: 34, volta: agora + 300000 },
      ],
    }),
    conta('claude-3', 'claude', 'reserva@exemplo.com', null, { plano: null, sem_plano: true }),
    conta('codex', 'codex', 'pessoa@exemplo.com', 41),
    conta('antigravity', 'antigravity', 'pessoa@exemplo.com', 5),
    conta('gemini', 'gemini', 'pessoa@exemplo.com', 28),
    conta('opencode', 'opencode', null, null),
  ],
  ativas: { claude: 'claude-2', codex: 'codex', antigravity: 'antigravity', gemini: 'gemini', opencode: 'opencode' },
  tema: null,
  trocar: true,
  tem: { claude: true, codex: true, gemini: true, antigravity: true, opencode: false },
  gosto: {
    bancos: { p1: [{ id: 'b1', nome: 'Homologação', tipo: 'postgres', onde: 'leitura@banco.exemplo:5432/entregas', escreve: false }] },
    atalho: 'Ctrl+Alt+Space',
  },
};
const linhas: Record<string, Linha[]> = {
  tg: [
    { de: 'voce', texto: 'Organiza a minha semana.', quando: agora - 900 },
    { de: 'acao', nome: 'Read', texto: 'memoria.md' },
    {
      de: 'agente',
      quando: agora - 860,
      texto:
        'O que vence primeiro ficou em cima:\n\n1. **Cupom maior que o pedido**, hoje\n2. **Renovar o certificado**, amanhã\n\nPassei a tarefa do frete para *Fazendo*, porque o Back-end já está nela.',
    },
    {
      de: 'encaminha',
      id: 'e1',
      encaminha: {
        oficio: 'orq',
        conversa: null,
        titulo: 'Fechar a semana',
        pedido: 'Feche o relatório da semana e responda o fornecedor do frete.\n\nO modelo é o da semana passada.',
        tarefas: [
          { id: '3', titulo: 'Fechar o relatório da semana' },
          { id: '2', titulo: 'Responder o fornecedor do frete' },
        ],
      },
    },
  ],
  torq: [
    { de: 'voce', texto: 'Corrige o frete grátis e prepara a versão.' },
    { de: 'acao', nome: 'Write', texto: '.concat/specs/frete-gratis/tarefas.md' },
    { de: 'agente', texto: 'O Back-end achou a causa e espera o seu aceite. Depois dele os testes passam e a versão pode subir.' },
    {
      de: 'proposta',
      id: 'x1',
      proposta: { nome: 'Infra', papel: 'Cuida de publicar e dos servidores', titulo: 'Publicar a 2.4.1', pedido: 'Publique' },
    },
    {
      de: 'proposta',
      id: 'x2',
      proposta: { nome: 'Testes de tela', papel: 'Confere as telas', titulo: 'Conferir a compra', pedido: 'Confira a compra' },
    },
  ],
  t1: [
    { de: 'voce', texto: 'Pedido de R$ 199 está pagando frete.' },
    { de: 'acao', nome: 'Read', texto: 'src/frete/frete.ts' },
    { de: 'acao', nome: 'Read', texto: 'src/frete/cupom.ts' },
    { de: 'acao', nome: 'Grep', texto: 'LIMITE_FRETE_GRATIS' },
    { de: 'acao', nome: 'Bash', texto: 'npm test' },
    {
      de: 'agente',
      quando: agora - 300,
      texto:
        'A regra deixava de fora quem bate **exatamente** o limite e ignorava o cupom. A conta está em `src/frete/frete.ts:15`:\n\n```ts\nif (total >= LIMITE_FRETE_GRATIS) {\n```\n\n| Pedido | Antes | Depois |\n|---|---:|---:|\n| R$ 199 | R$ 19 | grátis |\n| R$ 198 | R$ 19 | R$ 19 |',
    },
  ],
  t2: [
    { de: 'voce', texto: 'Cobre o limite, o cupom e o cancelado.' },
    { de: 'acao', nome: 'Write', texto: 'src/frete/frete.test.ts' },
    { de: 'agente', texto: 'Seis testes escritos. Dois falham até a correção entrar.' },
  ],
  t3: [],
};
const pedidoMudar: Evento = {
  tipo: 'permissao',
  id: 'perm1',
  nome: 'Edit',
  alvo: 'src/frete/frete.ts',
  motivo: '',
  mudancas: [
    {
      arquivo: 'src/frete/frete.ts',
      inteiro: null,
      remendo: null,
      trocas: [['  if (pedido.subtotal > LIMITE_FRETE_GRATIS) {', '  if (total >= LIMITE_FRETE_GRATIS) {']],
    },
  ],
};
let versoes: Versao[] = [
  ['c5', ['c4', 'b2'], 'Junta a correção do cupom', 'HEAD -> corrige-frete'],
  ['b2', ['b1'], 'Cupom entra antes do frete', 'cupom'],
  ['c4', ['c3'], 'Tabela de frete por peso', ''],
  ['b1', ['c3'], 'Testa cupom maior que o pedido', ''],
  ['c3', ['c2'], 'Publica a 2.4.0', 'tag: 2.4.0, main, origin/main'],
  ['c2', ['c1'], 'Retirada na loja não cobra', ''],
  ['c1', [], 'Primeira versão', ''],
].map(([id, pais, titulo, m], i) => ({
  id: `${id}${'0'.repeat(38)}` as string,
  pais: (pais as string[]).map((p) => p + '0'.repeat(38)),
  autor: ['Marina', 'Rafael'][i % 2],
  quando: agora - 3600 * (i * 9 + 1),
  titulo: titulo as string,
  corpo: '',
  marcas: m ? (m as string).split(', ') : [],
}));
let escolhidos = new Set<string>();
const mudancas = (): Mudanca[] => {
  const r: Mudanca[] = [];
  for (const c of new Set([...Object.keys(arquivos), ...Object.keys(base)])) {
    if (arquivos[c] === base[c]) continue;
    r.push({
      caminho: c,
      de: null,
      tipo: base[c] === undefined ? (escolhidos.has(c) ? 'A' : '?') : arquivos[c] === undefined ? 'D' : 'M',
      escolhido: escolhidos.has(c),
    });
  }
  return r;
};
let quadro: { colunas: Coluna[]; cartoes: Cartao[] };
{
  const c = (id: string, titulo: string, coluna: string, o: Partial<Cartao> = {}): Cartao => ({
      id,
      titulo,
      coluna,
      ordem: id,
      prazo: null,
      hora: null,
      estimativa: null,
      etiquetas: [],
      nota: '',
      thread: null,
      avisar: null,
      ...o,
    }),
    d = (n: number) => new Date(Date.now() + n * 864e5 - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  quadro = {
    colunas: [
      { id: 'a', nome: 'A fazer', tipo: 'a_fazer' },
      { id: 'f', nome: 'Fazendo', tipo: 'fazendo' },
      { id: 'e', nome: 'Esperando', tipo: 'outra' },
      { id: 'p', nome: 'Feito', tipo: 'feito' },
    ],
    cartoes: [
      c('1', 'Ir no dentista', 'a'),
      c('2', 'Responder o fornecedor do frete', 'a', { prazo: d(0), hora: '18:00:00' }),
      c('3', 'Fechar o relatório da semana', 'a', {
        prazo: d(1),
        hora: '09:00:00',
        estimativa: 60,
        projeto: 'p1',
        nota: 'O modelo é o da semana passada.',
        itens: [
          { texto: 'Juntar os pedidos', feito: true },
          { texto: 'Conferir os cancelados', feito: true },
          { texto: 'Escrever o resumo', feito: false },
        ],
      }),
      c('7', 'Renovar o domínio', 'a', { prazo: d(-2), etiquetas: ['casa'] }),
      c('4', 'Revisar a correção do frete', 'f', { prazo: d(0), thread: 't1' }),
      c('5', 'Publicar a 2.4.1', 'e', { prazo: d(0), etiquetas: ['versão'] }),
      c('6', 'Contar pedidos cobrados a mais', 'p', { thread: 't2' }),
    ],
  };
}
const spec = (): Spec => ({
  nome: 'frete-gratis',
  requisitos:
    '# Frete grátis no limite\n\nHoje quem compra exatamente o valor do limite paga frete.\n\n## 1. Cálculo\n- 1.1 Quando o total com desconto chega a R$ 199, o sistema deve cobrar frete zero.\n- 1.2 Quando o total fica abaixo de R$ 199, o sistema deve cobrar a tabela da região.\n\n## 2. Exceções\n- 2.1 Quando o pedido é cancelado, o sistema deve cobrar frete zero.\n- 2.2 Quando não há faixa para a região, o sistema deve avisar e não fechar o pedido.\n',
  desenho:
    '## O que muda\n\nA conta usa o total com desconto, não o subtotal.\n\n- `frete.ts`: compara o total com o limite\n- `cupom.ts`: desconto nunca passa do subtotal\n\n## Como testar\n\nUm teste por critério, com o número dele no nome.\n',
  tarefasMd:
    '# Tarefas\n\n- [x] Usar o total com desconto na conta\n- [ ] Limitar o cupom ao valor do pedido\n- [ ] Testar os quatro critérios\n',
  criterios: [
    { id: '1.1', quando: 'o total com desconto chega a R$ 199', deve: 'cobrar frete zero' },
    { id: '1.2', quando: 'o total fica abaixo de R$ 199', deve: 'cobrar a tabela da região' },
    { id: '2.1', quando: 'o pedido é cancelado', deve: 'cobrar frete zero' },
    { id: '2.2', quando: 'não há faixa para a região', deve: 'avisar e não fechar o pedido' },
  ],
  tarefas: [
    {
      id: '1',
      texto: 'Usar o total com desconto na conta',
      feita: true,
      opcional: false,
      cobre: ['1.1', '1.2'],
      depende: [],
      arquivos: ['src/frete/frete.ts'],
      agente: 'Back-end',
    },
    {
      id: '2',
      texto: 'Limitar o cupom ao valor do pedido',
      feita: false,
      opcional: false,
      cobre: ['1.1'],
      depende: ['1'],
      arquivos: ['src/frete/cupom.ts'],
      agente: 'Back-end',
    },
    {
      id: '3',
      texto: 'Testar os quatro critérios',
      feita: false,
      opcional: false,
      cobre: ['1.1', '1.2', '2.1', '2.2'],
      depende: ['1'],
      arquivos: ['src/frete/frete.test.ts'],
      agente: 'Testes',
    },
    {
      id: '4',
      texto: 'Escrever as notas da versão',
      feita: false,
      opcional: true,
      cobre: [],
      depende: ['2', '3'],
      arquivos: ['docs/notas.md'],
      agente: 'Documentação',
    },
  ],
  ondas: [['2', '3'], ['4']],
  problemas: [],
  estado: { titulo: 'Frete grátis no limite', modo: 'direto', thread: 'torq' },
});
for (const [n, x] of [
  ['requisitos', spec().requisitos],
  ['desenho', spec().desenho],
  ['tarefas', spec().tarefasMd],
])
  arquivos[`.concat/specs/frete-gratis/${n}.md`] = x ?? '';
const passou = (n: string) => ({ name: n, status: 'COMPLETED', conclusion: 'SUCCESS' }),
  pr = (number: number, title: string, headRefName: string, o: Partial<PedidoGh> = {}): PedidoGh => ({
    number,
    title,
    headRefName,
    baseRefName: 'main',
    author: { login: 'marina' },
    updatedAt: new Date(Date.now() - 36e5).toISOString(),
    isDraft: false,
    reviewDecision: '',
    mergeable: 'MERGEABLE',
    statusCheckRollup: [passou('testes'), passou('tipos'), passou('build')],
    labels: [],
    state: 'OPEN',
    url: 'https://github.com/exemplo/entregas-api/pull/' + number,
    mergeStateStatus: 'CLEAN',
    body: 'Quem chega exatamente no limite não paga mais frete.\n\n- Compara o total com desconto\n- Cupom não passa do subtotal',
    additions: 14,
    deletions: 3,
    files: [{ path: 'src/frete/frete.ts', additions: 1, deletions: 1 }],
    comments: [{ author: { login: 'rafael' }, body: 'Testei com cupom e passou.', createdAt: new Date(Date.now() - 18e5).toISOString() }],
    reviews: [],
    ...o,
  });
const DIF = `diff --git a/src/frete/frete.ts b/src/frete/frete.ts\n--- a/src/frete/frete.ts\n+++ b/src/frete/frete.ts\n@@ -12,7 +12,7 @@ export async function calcularFrete\n   const total = pedido.subtotal - pedido.desconto;\n \n   // frete gratis para quem chega no limite\n-  if (pedido.subtotal > LIMITE_FRETE_GRATIS) {\n+  if (total >= LIMITE_FRETE_GRATIS) {\n     return 0;\n   }\n`;

const ouvintes: Record<string, ((x: unknown) => void)[]> = {};
export const ouve = (n: string, f: (x: unknown) => void) => {
  (ouvintes[n] ??= []).push(f);
  return () => {
    ouvintes[n] = ouvintes[n].filter((x) => x !== f);
  };
};
const emite = (n: string, x: unknown = null) => queueMicrotask(() => ouvintes[n]?.forEach((f) => f(x)));
const copia = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const ev = (thread: string, evento: Evento) => emite('evento', { thread, evento }),
  linha = (thread: string, l: Linha) => {
    (linhas[thread] ??= []).push(l);
    emite('linha', { thread, linha: l });
  },
  nova = (o: Oficio, nome: string): Thread => {
    const t = th(`t${Date.now()}`, o.id, nome, null, o.agente, null);
    t.projeto = o.projeto;
    estado.threads.push(t);
    linhas[t.id] = [];
    emite('estado');
    return t;
  };
setTimeout(() => ev('t1', pedidoMudar), 30);
const binarios: Record<string, string> = {};
export const urlDe = (c: string) => {
  const t = tipoMime(c),
    b = binarios[c] ? Uint8Array.from(atob(binarios[c]), (x) => x.charCodeAt(0)) : new TextEncoder().encode(arquivos[c] ?? '');
  return URL.createObjectURL(new Blob([b], { type: t }));
};
const mexeu = (c: string, git = false) => emite('arquivos', { projeto: 'p1', caminhos: [c], git });
let telaFalsa = [1280, 800];
const TELA_FALSA = async () => {
  const c = new OffscreenCanvas(telaFalsa[0], telaFalsa[1]),
    g = c.getContext('2d')!;
  g.fillStyle = 'white';
  g.fillRect(0, 0, telaFalsa[0], telaFalsa[1]);
  g.fillStyle = 'black';
  g.font = '600 44px sans-serif';
  g.fillText('Finalizar compra', 90, 130);
  g.font = '24px sans-serif';
  g.fillText('Total: R$ 199,00', 90, 210);
  g.fillText('Frete: grátis', 90, 256);
  g.strokeRect(90, 310, 460, 58);
  g.fillText('PRIMEIRA', 110, 347);
  g.fillRect(90, 410, 220, 60);
  g.fillStyle = 'white';
  g.fillText('Pagar', 165, 448);
  return (await c.convertToBlob({ type: 'image/jpeg' })).arrayBuffer();
};

// Um filme de mentira para a previa, no formato que o motor (nucleo/filme) devolve: quatro cenas, um titulo, legendas e musica.
type Peca = import('./editores/video/filme').Clipe;
const CENAS = ['Vitrine', 'Carrinho', 'Entrega', 'Assinatura'];
const peca = (id: number, tipo: Peca['tipo'], nome: string, midia: number, de: number, dura: number): Peca => ({
  id,
  midia,
  nome,
  tipo,
  de,
  dura,
  ini: 0,
  vel: 1,
  volta: false,
  liga: null,
  grupo: null,
  some: false,
  ganho: 0,
  volume: tipo === 'som' ? 0 : null,
  fx: [],
  chaves: [],
});
const trilhaDe = (id: number, clipes: Peca[]) => ({
  id,
  nome: '',
  trava: false,
  some: false,
  mudo: false,
  solo: false,
  volume: 0,
  clipes,
  trocas: [] as object[],
});
const filme = {
  w: 1080,
  h: 1920,
  fps: 30,
  dura: 360,
  sujo: false,
  desfaz: false,
  refaz: false,
  versao: 1,
  video: [
    trilhaDe(
      1,
      CENAS.map((n, i) => peca(10 + i, i === 3 ? 'foto' : 'video', n, 100 + i, i * 90, 90)),
    ),
    trilhaDe(2, [peca(20, 'texto', 'Frete grátis agora', 0, 12, 110), peca(21, 'texto', 'Chega amanhã', 0, 190, 90)]),
  ],
  audio: [trilhaDe(3, [peca(30, 'som', 'trilha.mp3', 104, 0, 360)])],
  legendas: [
    {
      id: 5,
      nome: 'Legendas',
      some: false,
      estilo: { size: 54, color: [255, 255, 255], background: true, ['outline']: 0, anchor: 'bottom', margin: 0.08 },
      falas: ['O frete ficou grátis', 'para compras a partir de R$ 199', 'e o pedido chega amanhã'].map((texto, i) => ({
        id: 50 + i,
        de: 20 + i * 100,
        dura: 80,
        texto,
      })),
    },
  ],
  marcas: [{ id: 60, de: 180, nome: '' }],
  midia: [...CENAS, 'trilha.mp3'].map((nome, i) => ({
    id: 100 + i,
    nome,
    tipo: i === 4 ? 'som' : i === 3 ? 'foto' : 'video',
    segundos: i === 4 ? 48 : 8,
    falta: false,
    w: 1080,
    h: 1920,
    som: false,
    caminho: `midia/${nome}`,
  })),
  trabalhos: [],
};
filme.video[0].trocas.push({ id: 40, efeito: 'cross_dissolve', de: 81, dura: 18, a: 10, b: 11 });
const cena = (g: OffscreenCanvasRenderingContext2D, i: number, w: number, h: number) => {
  const c = g.createLinearGradient(0, 0, w, h);
  c.addColorStop(0, ['steelblue', 'darkslateblue', 'sienna', 'darkolivegreen'][i % 4]);
  c.addColorStop(1, ['midnightblue', 'indigo', 'maroon', 'darkgreen'][i % 4]);
  g.fillStyle = c;
  g.fillRect(0, 0, w, h);
  g.fillStyle = ['gold', 'salmon', 'wheat', 'khaki'][i % 4];
  g.beginPath();
  g.arc(w * (0.3 + 0.13 * i), h * 0.42, w * 0.24, 0, 7);
  g.fill();
};
const quadroFalso = (q: number, escala: number) => {
  const w = Math.round(filme.w * escala),
    h = Math.round(filme.h * escala),
    g = new OffscreenCanvas(w, h).getContext('2d')!;
  cena(g, Math.min(3, Math.floor(q / 90)), w, h);
  const t = filme.video[1].clipes.find((c) => q >= c.de && q < c.de + c.dura);
  if (t) {
    g.fillStyle = 'white';
    g.textAlign = 'center';
    g.font = `800 ${Math.round(w * 0.095)}px sans-serif`;
    g.fillText(t.nome, w / 2, h * 0.27);
  }
  const r = new Uint8Array(16 + w * h * 4);
  new Uint32Array(r.buffer, 0, 4).set([1, q, w, h]);
  r.set(g.getImageData(0, 0, w, h).data, 16);
  return r.buffer;
};
const ajusteFalso = (id: string, nome: string, valor: unknown, de = 0, ate = 100, un = '%') => ({
  id,
  nome,
  grupo: null,
  tipo:
    typeof valor === 'boolean'
      ? { t: 'liga' }
      : Array.isArray(valor)
        ? { t: 'ponto' }
        : typeof valor === 'string'
          ? { t: valor[0] === '#' ? 'cor' : 'texto' }
          : { t: 'numero', de, ate, un, casas: 1 },
  valor,
  padrao: valor,
  anima: typeof valor === 'number' || Array.isArray(valor),
  chaves: [],
});
const naMesa = (p: Record<string, unknown>): unknown => {
  const todos = [...filme.video, ...filme.audio].flatMap((t) => t.clipes);
  const c = todos.find((x) => x.id === p.id);
  const meio = [540, 960];
  const fx = (n: number, id: string, params: object[]) => ({ n, id, nome: id, liga: true, fixo: true, mascaras: 0, params });
  switch (p.faz) {
    case 'clipe':
      return {
        ...c,
        tom: true,
        w: 1080,
        h: 1920,
        efeitos: [
          ...(c?.tipo === 'som' ? [fx(0, 'volume', [ajusteFalso('level', 'Level', 0, -60, 15, 'dB')])] : []),
          fx(1, 'motion', [
            ajusteFalso('position', 'Position', meio),
            ajusteFalso('scale', 'Scale', 100, 0, 1000),
            ajusteFalso('rotation', 'Rotation', 0, -360, 360, '°'),
            ajusteFalso('anchor', 'Anchor', meio),
          ]),
          fx(2, 'opacity', [
            ajusteFalso('opacity', 'Opacity', 100),
            { ...ajusteFalso('blend', 'Blend', 0), tipo: { t: 'escolha', opcoes: ['Normal'] } },
          ]),
          ...(c?.tipo === 'texto'
            ? [
                fx(3, 'graphic_text', [
                  ajusteFalso('text', 'Text', c.nome),
                  ajusteFalso('font', 'Font', 'Inter'),
                  ajusteFalso('font_style', 'Style', 'Bold'),
                  ajusteFalso('size', 'Size', 104, 1, 500, 'px'),
                  { ...ajusteFalso('align', 'Align', 1), anima: false },
                  ajusteFalso('fill_color', 'Fill', 'white'),
                  ajusteFalso('tracking', 'Tracking', 0, -100, 1000, ''),
                  ajusteFalso('leading', 'Leading', 0, -100, 500, ''),
                  ajusteFalso('stroke', 'Stroke', false),
                  ajusteFalso('background', 'Background', false),
                  ajusteFalso('shadow', 'Shadow', false),
                  ajusteFalso('position', 'Position', [540, 520]),
                  ajusteFalso('scale', 'Scale', 100, 0, 1000),
                  ajusteFalso('rotation', 'Rotation', 0, -360, 360, '°'),
                ]),
              ]
            : []),
        ],
        ...(c?.tipo === 'texto'
          ? {
              camadas: [
                {
                  n: 0,
                  fx: 3,
                  nome: 'Texto',
                  quad: [
                    [90, 430],
                    [990, 430],
                    [990, 550],
                    [90, 550],
                  ],
                },
              ],
            }
          : {}),
      };
    case 'tira':
      return Promise.all(
        (p.segundos as number[]).map(async () => {
          const g = new OffscreenCanvas(36, 64).getContext('2d')!;
          cena(g, (p.midia as number) - 100, 36, 64);
          const b = new Uint8Array(await (await g.canvas.convertToBlob({ type: 'image/jpeg' })).arrayBuffer());
          return btoa(String.fromCharCode(...b));
        }),
      );
    case 'onda':
      return btoa(
        String.fromCharCode(
          ...Array.from({ length: 2400 }, (_, i) => Math.round(120 + 90 * Math.sin(i / 9) * Math.sin(i / 31) * Math.cos(i / 3))),
        ),
      );
    case 'comando':
      if (p.comando === 'fonts.list') return { ...filme, resposta: [{ family: 'Inter', styles: ['Regular', 'Bold'] }] };
      return { ...filme, resposta: {} };
    default:
      return filme;
  }
};

// Uma planilha de mentira para a previa: so o bastante para desenhar a tela. A de verdade e o motor em nucleo/planilha.
const folhaAberta: Record<
  string,
  {
    q: string[][];
    larguras: Record<number, number>;
    sujo: boolean;
    versao: number;
    preso: [number, number];
    graficos: { id: number; lugar: number[] }[];
    formatos: Record<string, string>;
  }
> = {};
const naPlanilha = (caminho: string, p: Record<string, unknown>): unknown => {
  const f = (folhaAberta[caminho] ??= {
    q: (arquivos[caminho] ?? '')
      .trimEnd()
      .split('\n')
      .map((l) => [...l.matchAll(/(?:^|,)(?:"([^"]*)"|([^,]*))/g)].map((m) => m[1] ?? m[2])),
    larguras: {},
    sujo: false,
    versao: 1,
    preso: [0, 0],
    graficos: [],
    formatos: {},
  });
  const larga = (c: number) => (f.larguras[c] ??= Math.min(320, Math.max(72, ...f.q.map((l) => (l[c]?.length ?? 0) * 7 + 16)))),
    esquerda = (c: number) => Array.from({ length: c }, (_, i) => larga(i)).reduce((a, b) => a + b, 0);
  const cel = (x: string) => valor(+x.slice(1) - 1, x.charCodeAt(0) - 65);
  const valor = (l: number, c: number): number => {
    const t = f.q[l]?.[c] ?? '';
    const soma = t.match(/^=SOMA\(([A-Z])(\d+):[A-Z](\d+)\)$/),
      vezes = t.match(/^=([A-Z]\d+)\*([A-Z]\d+)$/);
    if (soma) return f.q.slice(+soma[2] - 1, +soma[3]).reduce((n, _, i) => n + cel(`${soma[1]}${+soma[2] + i}`), 0);
    return vezes ? cel(vezes[1]) * cel(vezes[2]) : +t || 0;
  };
  const estado = () => ({
    folhas: [
      {
        nome: caminho
          .split('/')
          .at(-1)!
          .replace(/\.\w+$/, ''),
        cor: null,
        oculta: false,
      },
    ],
    atual: 0,
    sujo: f.sujo,
    desfaz: f.sujo,
    refaz: false,
    versao: f.versao,
    soLe: false,
    paleta: [...new Set(PRONTOS.map((x) => x.cor))],
  });
  switch (p.faz) {
    case 'ver': {
      const t = f.q.map((l, i) =>
        l.map((x, c) => (x[0] === '=' ? valor(i, c).toLocaleString('pt-BR') : x.replace(/^(\d+)\.(\d+)$/, '$1,$2'))),
      );
      return {
        versao: f.versao,
        linhas: Array.from({ length: 80 }, (_, i) => [i, i * 21, 21]),
        colunas: Array.from({ length: 26 }, (_, i) => [i, esquerda(i), larga(i)]),
        alto: 80 * 21,
        largo: esquerda(26),
        nL: 80,
        nC: 26,
        usada: [f.q.length, f.q[0].length],
        preso: { l: f.preso[0], c: f.preso[1], alto: f.preso[0] * 21, largo: esquerda(f.preso[1]) },
        grade: true,
        estilos: [null, { n: true }],
        celulas: t.flatMap((l, i) => l.map((x, c) => [i, c, x, i ? 0 : 1, /^[\d.,]+$/.test(x) ? 1 : 0])),
        juntas: [],
        objetos: f.graficos.map((g) => ({
          que: 'chart',
          id: g.id,
          lugar: g.lugar,
          svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 60"><path d="M15 50V30h12v20zM39 50V12h12v38zM63 50V22h12v28z"/></svg>',
        })),
      };
    }
    case 'comando': {
      const x = p.params as Record<string, never>;
      if (p.comando === 'home.columnWidth') f.larguras[(x.cols as string).charCodeAt(0) - 65] = x.width;
      if (p.comando === 'home.numberFormat')
        f.formatos[`${(p.em as { l0: number }).l0}:${(p.em as { c0: number }).c0}`] = x.code ?? x.format;
      if (p.comando === 'view.freezePanes') f.preso = [+(x.cell as string).slice(1) - 1, (x.cell as string).charCodeAt(0) - 65];
      if (p.comando === 'view.unfreezePanes') f.preso = [0, 0];
      if (p.comando === 'insert.chart') f.graficos.push({ id: f.graficos.length + 1, lugar: [420, 126, 270, 180] });
      if (p.comando === 'object.move') {
        const g = f.graficos.find((q) => q.id === x.id)!;
        g.lugar = [g.lugar[0] + x.dx, g.lugar[1] + x.dy, x.width, x.height];
      }
      f.versao++;
      return estado();
    }
    case 'celula':
      return {
        texto: f.q[p.l as number]?.[p.c as number] ?? '',
        nota: null,
        elo: null,
        opcoes: null,
        formato:
          f.formatos[`${p.l}:${p.c}`] ?? (/^\d\d\/\d\d\/\d{4}$/.test(f.q[p.l as number]?.[p.c as number] ?? '') ? 'dd/mm/yyyy' : 'General'),
        junta: null,
        estilo: { n: p.l === 0, i: false, s: false, t: false, z: 11, h: null, w: false, c: null, f: null },
      };
    case 'escreve':
      while (f.q.length <= (p.l as number)) f.q.push([]);
      f.q[p.l as number][p.c as number] = p.texto as string;
      f.sujo = true;
      f.versao++;
      return estado();
    case 'resumo':
      return { cheias: 0, numeros: 0, soma: 0, media: null, min: 0, max: 0 };
    case 'funcoes':
      return ['SOMA', 'SOMASE', 'SOMASES', 'MÉDIA', 'SE', 'PROCV', 'CONT.SE', 'HOJE'];
    case 'salvar':
      f.sujo = false;
      return estado();
    case 'pula':
      return [p.l, p.c];
    default:
      return p.faz === 'fechar' ? null : estado();
  }
};
const noProjeto = (p: Record<string, unknown>): unknown => {
  const c = p.caminho as string;
  switch (p.faz) {
    case 'listar': {
      const d = (p.dir as string) ? `${p.dir}/` : '',
        m = new Map<string, boolean>();
      for (const f of [...Object.keys(arquivos), ...Object.keys(binarios)])
        if (f.startsWith(d)) {
          const r = f.slice(d.length).split('/');
          m.set(r[0], r.length > 1);
        }
      if (d === '.concat/specs/') m.set('frete-gratis', true);
      return [...m]
        .map(([nome, pasta]) => ({ nome, caminho: d + nome, pasta }))
        .sort((a, b) => Number(b.pasta) - Number(a.pasta) || a.nome.localeCompare(b.nome));
    }
    case 'todos':
      return Object.keys(arquivos)
        .filter((x) => !x.startsWith('.concat'))
        .sort();
    case 'ler':
      if (arquivos[c] === undefined) {
        if (binarios[c]) return { texto: null, versao: '1', tamanho: 9 };
        throw `Nao achei ${c}`;
      }
      return { texto: arquivos[c], versao: String(arquivos[c].length), tamanho: arquivos[c].length };
    case 'bytes':
      if (binarios[c]) return binarios[c];
      if (arquivos[c] === undefined) throw `Nao achei ${c}`;
      return btoa(unescape(encodeURIComponent(arquivos[c])));
    case 'gravar':
      arquivos[c] = p.texto as string;
      mexeu(c);
      return String((p.texto as string).length);
    case 'gravarBytes':
      binarios[c] = p.dados as string;
      mexeu(c);
      return '1';
    case 'criar':
      if (!p.pasta) arquivos[c] = '';
      mexeu(c);
      return null;
    case 'renomear':
      arquivos[p.para as string] = arquivos[p.de as string];
      delete arquivos[p.de as string];
      mexeu(p.para as string);
      return null;
    case 'apagar':
      delete arquivos[c];
      mexeu(c);
      return null;
    case 'buscar': {
      const q = (p.texto as string).toLowerCase();
      return Object.entries(arquivos).flatMap(([f, t]) =>
        t.split('\n').flatMap((l, i) => {
          const k = l.toLowerCase().indexOf(q);
          return k < 0 || !f.includes(p.so as string) ? [] : [{ caminho: f, linha: i + 1, coluna: k + 1, texto: l }];
        }),
      );
    }
    case 'situacao':
      return {
        tem: true,
        branch: 'corrige-frete',
        solta: false,
        remota: 'origin/corrige-frete',
        naFrente: 2,
        atras: 0,
        mudancas: mudancas(),
        noMeio: null,
        remoto: 'origin',
        origem: 'https://github.com/exemplo/entregas-api.git',
        remotos: [{ nome: 'origin', url: 'https://github.com/exemplo/entregas-api.git' }],
      };
    case 'escolher':
      for (const x of p.caminhos as string[]) escolhidos.add(x);
      mexeu('', true);
      return null;
    case 'soltar':
      for (const x of p.caminhos as string[]) escolhidos.delete(x);
      mexeu('', true);
      return null;
    case 'descartar':
      for (const x of p.caminhos as string[]) {
        if (base[x] === undefined) delete arquivos[x];
        else arquivos[x] = base[x];
        mexeu(x, true);
      }
      return null;
    case 'salvar':
      for (const x of escolhidos) {
        if (arquivos[x] === undefined) delete base[x];
        else base[x] = arquivos[x];
      }
      escolhidos = new Set();
      versoes = [
        { ...versoes[0], id: `d${Date.now()}`, pais: [versoes[0].id], titulo: p.mensagem as string, quando: agora },
        ...versoes.map((v) => ({ ...v, marcas: v.marcas.filter((m) => !m.startsWith('HEAD')) })),
      ];
      mexeu('', true);
      return null;
    case 'quem':
      return { nome: 'Marina', email: 'marina@exemplo.com' };
    case 'lados':
      return { antes: base[c] ?? null, depois: arquivos[c] ?? null };
    case 'conflito':
      return [null, null, null];
    case 'historico':
      return versoes;
    case 'arquivosDa':
      return [{ caminho: 'src/frete/cupom.ts', de: null, tipo: 'M', escolhido: true }];
    case 'ramos':
      return ['corrige-frete', 'main', 'cupom', 'origin/tabela-nova'].map((nome, i) => ({
        nome,
        atual: !i,
        remoto: nome.startsWith('origin/'),
        quando: agora,
        titulo: '',
      }));
    case 'guardados':
      return [];
    case 'autoria':
      return (arquivos[c] ?? '')
        .split('\n')
        .map((_, i) => ({ linha: i + 1, id: 'c2', autor: 'Rafael', quando: agora - 9e5, titulo: 'Tabela de frete por peso' }));
    case 'ghConta':
      return 'marina';
    case 'ghQuestoes':
      return [
        [
          41,
          'Cobraram frete com 199 reais',
          'lucia',
          'Fiz um pedido de R$ 199 e o frete veio cobrado. O site diz que é grátis a partir desse valor.',
        ],
        [40, 'Prazo para Manaus', 'caio', 'Quantos dias leva para chegar em Manaus?'],
        [38, 'Cupom não entra no pedido', 'bia', 'O cupom PRIMEIRA diz que é inválido.'],
      ].map(([number, title, login, body]) => ({
        number,
        title,
        body,
        author: { login },
        updatedAt: new Date(Date.now() - 5e6).toISOString(),
        labels: [],
        comments: [],
        url: '',
      }));
    case 'ghPedidos':
      return p.estado === 'open'
        ? [
            pr(318, 'Frete grátis no limite', 'corrige-frete'),
            pr(317, 'Tabela nova do Norte', 'tabela-nova', {
              author: { login: 'rafael' },
              statusCheckRollup: [passou('tipos'), { name: 'testes', status: 'COMPLETED', conclusion: 'FAILURE' }],
            }),
          ]
        : [];
    case 'ghPedido':
      return p.numero === 318
        ? pr(318, 'Frete grátis no limite', 'corrige-frete')
        : pr(317, 'Tabela nova do Norte', 'tabela-nova', {
            statusCheckRollup: [passou('tipos'), { name: 'testes', status: 'COMPLETED', conclusion: 'FAILURE' }],
          });
    case 'ghDaBranch':
      return pr(318, 'Frete grátis no limite', 'corrige-frete');
    case 'ghDiferenca':
      return DIF;
    case 'ghLinhas':
      return [
        {
          id: 1,
          path: 'src/frete/frete.ts',
          line: 15,
          original_line: 15,
          body: 'Boa, agora o cupom conta.',
          user: { login: 'rafael' },
          created_at: new Date().toISOString(),
        },
      ];
    case 'ghExecucoes':
      return [
        {
          databaseId: 1,
          name: 'testes',
          displayTitle: 'Frete grátis no limite',
          status: 'completed',
          conclusion: 'success',
          headBranch: 'corrige-frete',
          createdAt: new Date(Date.now() - 36e5).toISOString(),
          url: 'https://github.com',
        },
      ];
    case 'ghQuestoes':
      return [];
    case 'ghRegistro':
      return 'AssertionError: esperado 0, recebido 1900';
    case 'provas':
      return [{ id: 'node', nome: 'Node', comando: 'node --test' }];
    case 'rodarProvas':
      return {
        codigo: 1,
        ms: 840,
        saida: '',
        provas: [
          ['cobra frete abaixo do limite', 1],
          ['libera no valor exato do limite', 0],
          ['cupom entra antes da conta', 0],
          ['retirada não cobra', 1],
          ['cancelado não cobra', 1],
          ['avisa região sem faixa', 1],
        ].map(([nome, ok], i) => ({
          nome,
          passou: !!ok,
          pulou: false,
          ms: 3 + i,
          erro: ok ? '' : 'Esperado 0, recebido 1900\n    at src/frete/frete.test.ts:9:10',
          arquivo: 'src/frete/frete.test.ts:9',
        })),
      };
    case 'rodar':
      return { codigo: 0, saida: 'Pronto.\n', ms: 2100 };
    case 'especificacoes':
      return [spec()];
    case 'especificacao':
      return spec();
    default:
      return null;
  }
};
export const atende = async (comando: string, a: Record<string, unknown>): Promise<unknown> => {
  const t = a.thread as string;
  switch (comando) {
    case 'filme':
      return copia(await naMesa(a.pedido as Record<string, unknown>));
    case 'filme_quadro':
      return quadroFalso(a.quadro as number, a.escala as number);
    case 'oficina':
      return copia(oficina(a.caminho as string, a.pedido as { faz: string }));
    case 'oficina_pinta':
      return oficinaPinta(a.caminho as string, a.pedido as Record<string, number>);
    case 'filme_efeitos':
      return [];
    case 'filme_toca':
    case 'filme_para':
      return null;
    case 'planilha':
      return copia(naPlanilha(a.caminho as string, a.pedido as Record<string, unknown>));
    case 'projeto':
      return copia(noProjeto(a.pedido as Record<string, unknown>));
    case 'estado':
      return copia(estado);
    case 'historico':
      return copia(linhas[t] ?? []);
    case 'quadro':
      return copia(quadro);
    case 'rotinas':
      return [
        {
          id: 'r1',
          nome: 'Resumo da manhã',
          projeto: 'geral',
          pedido: 'Olhe o quadro e os projetos e diga o que vem primeiro hoje.',
          hora: '08:20',
          dias: [1, 2, 3, 4, 5],
          parada: false,
        },
      ];
    case 'conectores':
      return [
        { nome: 'github', onde: 'https://api.githubcopilot.com/mcp/', estado: 'pronto', motivo: '', da_conta: false },
        { nome: 'claude.ai Gmail', onde: 'https://gmailmcp.googleapis.com/mcp/v1', estado: 'pronto', motivo: '', da_conta: true },
        { nome: 'Notion', onde: 'https://mcp.notion.com/mcp', estado: 'entrar', motivo: '', da_conta: false },
        { nome: 'estoque', onde: 'npx -y servidor-estoque', estado: 'falhou', motivo: 'O programa fechou sozinho', da_conta: false },
      ];
    case 'conector_por':
    case 'conector_tirar':
    case 'conector_entrar':
      return null;
    case 'buscar_conversas': {
      const q = String(a.texto).toLowerCase();
      return Object.entries(linhas).flatMap(([id, l]) => {
        const f = l.find((x) => 'texto' in x && String(x.texto).toLowerCase().includes(q));
        return f && 'texto' in f ? [{ thread: id, trecho: String(f.texto).slice(0, 140), quando: agora }] : [];
      });
    }
    case 'orca_ver':
      return [
        { nome: 'loja', pasta: '/projetos/loja', conversas: 12, tem: false },
        { nome: 'loja', pasta: '/orca/workspaces/loja', conversas: 0, tem: false },
        { nome: 'entregas-api', pasta: '/projetos/entregas-api', conversas: 31, tem: true },
      ];
    case 'trazer':
      return 12;
    case 'juntar':
      return `/anexos/${a.nome as string}`;
    case 'interpretadores':
      return [
        ['PowerShell', 'pwsh'],
        ['Git Bash', 'bash'],
      ];
    case 'onde_nasce':
      return '/casa/Projetos';
    case 'maquinas':
      return ['deploy@entregas.exemplo', 'homologacao', 'casa'];
    case 'pastas_da_maquina':
      return { aqui: (a.dir as string) || '/home', pastas: ['apps', 'site', 'dados'] };
    case 'vps_ver':
      return {
        git: true,
        agente: true,
        login: a.maquina !== 'homologacao',
        livre: 18432,
        instalaGit: 'apt-get install -y git',
        instalaAgente: 'curl -fsSL https://claude.ai/install.sh | bash',
        entra: 'claude auth login',
      };
    case 'copia_ver':
      return { ignorados: ['.env', '.env.local'], ramo: 'corrige-frete', comGit: true, salvou: true };
    case 'copia_levar': {
      const alvo = estado.threads.find((x) => x.id === a.thread)!;
      alvo.copia = {
        maquina: a.maquina as string | null,
        pasta: '/home/runner/.concat/copias/t1',
        ramo: a.maquina ? 'corrige-frete' : 'frete-gratis-nao-aplica',
        doRamo: 'corrige-frete',
      };
      linha(alvo.id, { de: 'lugar', maquina: a.maquina as string | null, ramo: alvo.copia.ramo, foi: true });
      emite('estado');
      return null;
    }
    case 'copia_trazer': {
      const alvo = estado.threads.find((x) => x.id === a.thread)!;
      linha(alvo.id, { de: 'lugar', maquina: alvo.copia!.maquina, foi: false, arquivos: 3, commits: 1, conflitos: [] });
      alvo.copia = null;
      emite('estado');
      return { arquivos: ['src/frete/frete.ts'], conflitos: [], commits: 1, ramo: null };
    }
    case 'rotina_ja':
    case 'rotinas_buscar':
      return null;
    case 'trabalhando':
      return [];
    case 'mostrar':
      emite('ir', a);
      return null;
    case 'widget':
      return null;
    case 'versao_do_app':
      return '0.1.0';
    case 'versao_nova': {
      for (let p = 0; a.baixar && p <= 100; p += 20) {
        emite('baixando-versao', p);
        await new Promise((ok) => setTimeout(ok, 120));
      }
      return { versao: '0.2.0', pronta: !!a.baixar };
    }
    case 'mudar_tema':
      estado.tema = a.tema as Estado['tema'];
      return null;
    case 'mudar_gosto':
      estado.gosto = a.gosto as Estado['gosto'];
      return null;
    case 'mudar_troca':
      estado.trocar = a.trocar as boolean;
      emite('estado');
      return null;
    case 'nova_thread':
      return copia(
        nova(
          estado.oficios.find((o) => o.id === a.oficio)!,
          'Nova conversa',
        ),
      );
    case 'novo_oficio': {
      const o: Oficio = {
        id: `o${Date.now()}`,
        projeto: a.projeto as string,
        nome: a.nome as string,
        papel: a.papel as string,
        gato: a.gato as number,
        agente: a.agente as Oficio['agente'],
        orquestra: false,
      };
      estado.oficios.push(o);
      return copia(nova(o, 'Nova conversa'));
    }
    case 'mudar_oficio':
      estado.oficios = estado.oficios.map((o) => (o.id === (a.oficio as Oficio).id ? (a.oficio as Oficio) : o));
      emite('estado');
      return null;
    case 'mudar_thread': {
      const x = estado.threads.find((y) => y.id === t);
      if (x) {
        Object.assign(x, a.muda);
      }
      emite('estado');
      return null;
    }
    case 'tirar_thread':
      estado.threads = estado.threads.filter((x) => x.id !== t);
      return null;
    case 'dizer':
      linha(t, { de: 'voce', texto: a.texto as string, anexos: a.anexos as Linha['anexos'], quando: Date.now() / 1000 });
      ev(t, { tipo: 'comecou' });
      setTimeout(() => {
        linha(t, { de: 'agente', texto: 'Este é o projeto de exemplo. No app de verdade, o agente responde aqui.' });
        ev(t, { tipo: 'fim', erro: null });
      }, 700);
      return null;
    case 'responder':
      linha(t, { de: 'resposta', sim: a.sim as boolean, texto: a.texto as string });
      if (a.sim && a.id === 'perm1') {
        arquivos['src/frete/frete.ts'] = FRETE.replace(pedidoMudar.mudancas![0].trocas[0][0], pedidoMudar.mudancas![0].trocas[0][1]);
        mexeu('src/frete/frete.ts', true);
      }
      ev(t, { tipo: 'fim', erro: null });
      return null;
    case 'decidir_proposta': {
      linha(t, { de: 'propostaFim', id: a.id as string, sim: a.sim as boolean, conversa: null });
      return null;
    }
    case 'decidir_encaminhamento': {
      const o = estado.oficios.find((x) => x.id === a.oficio),
        e = linhas[t].find((l) => l.de === 'encaminha' && l.id === a.id)!.encaminha!;
      if (!a.sim) return void linha(t, { de: 'encaminhaFim', id: a.id as string, sim: false });
      if (!o) throw 'Esse agente nao existe mais. Escolha outro';
      let para = a.conversa as string | null;
      if (!para) {
        para = `n${Date.now()}`;
        estado.threads.push({ ...th(para, o.id, e.titulo, null, o.agente), projeto: o.projeto });
      }
      for (const c of quadro.cartoes.filter((c) => e.tarefas.some((x) => x.id === c.id))) {
        c.thread = para;
        c.projeto ??= o.projeto;
      }
      linha(t, { de: 'encaminhaFim', id: a.id as string, sim: true, conversa: para, nome: o.nome });
      emite('quadro');
      emite('estado');
      return para;
    }
    case 'usar_conta': {
      const c = estado.contas.find((x) => x.id === a.contaId),
        x = estado.threads.find((y) => y.id === t);
      if (c && x) {
        x.agente = c.agente;
        x.conta = c.id;
      }
      emite('estado');
      return null;
    }
    case 'selecionar_conta_ativa': {
      const c = estado.contas.find((x) => x.id === a.contaId);
      if (c) estado.ativas[c.agente] = c.id;
      emite('estado');
      return null;
    }
    case 'nova_conta': {
      const n = conta(`c${Date.now()}`, a.agente as Conta['agente'], `conta${estado.contas.length}@exemplo.com`, 0);
      estado.contas.push(n);
      emite('estado');
      return copia(n);
    }
    case 'conectar_conta': {
      const c = estado.contas.find((x) => x.id === a.contaId);
      if (c) c.conectada = true;
      emite('estado');
      return null;
    }
    case 'renomear_conta': {
      const c = estado.contas.find((x) => x.id === a.contaId);
      if (c) c.nome = a.nome as string;
      emite('estado');
      return null;
    }
    case 'remover_conta':
      estado.contas = estado.contas.filter((x) => x.id !== a.contaId);
      emite('estado');
      return null;
    case 'quadro_entender': {
      const x = a.texto as string,
        h = x.match(/às (\d+)h/),
        e = x.match(/~(\d+)(h|min)/);
      return [
        {
          titulo: x.replace(/ (hoje|amanhã|sexta|segunda|às \d+h|~\d+\w+)/g, ''),
          etiquetas: [],
          prazo: /hoje|amanhã|sexta|segunda/.test(x) ? quadro.cartoes[2].prazo : null,
          hora: h ? `${h[1].padStart(2, '0')}:00:00` : null,
          estimativa: e ? +e[1] * (e[2] === 'h' ? 60 : 1) : null,
          coluna: null,
        },
      ];
    }
    case 'quadro_anotar':
      quadro.cartoes.push({ ...quadro.cartoes[0], id: String(Date.now()), titulo: a.texto as string, coluna: (a.coluna as string) ?? 'a' });
      emite('quadro');
      return [];
    case 'quadro_mover': {
      const c = quadro.cartoes.find((x) => x.id === a.cartao);
      if (c) c.coluna = a.coluna as string;
      emite('quadro');
      return null;
    }
    case 'quadro_mudar':
      quadro.cartoes = quadro.cartoes.map((c) => (c.id === (a.cartao as Cartao).id ? (a.cartao as Cartao) : c));
      emite('quadro');
      return null;
    case 'quadro_repor':
      quadro.cartoes.push(a.cartao as Cartao);
      emite('quadro');
      return null;
    case 'quadro_tirar':
      quadro.cartoes = quadro.cartoes.filter((c) => c.id !== a.cartao);
      emite('quadro');
      return null;
    case 'quadro_colunas':
      quadro.colunas = a.colunas as Coluna[];
      emite('quadro');
      return null;
    case 'banco_tabelas':
      return {
        colunas: [],
        linhas: [
          ['pedidos', 'id', 'integer'],
          ['pedidos', 'numero', 'integer'],
          ['pedidos', 'total', 'numeric'],
          ['pedidos', 'frete', 'numeric'],
          ['clientes', 'id', 'integer'],
          ['clientes', 'nome', 'text'],
        ],
        ms: 3,
      };
    case 'banco_consultar':
      return {
        colunas: ['numero', 'cliente', 'total', 'frete'],
        linhas: Array.from({ length: 38 }, (_, i) => [84213 - i * 7, ['Marina A.', 'Rafael C.', 'Lúcia P.'][i % 3], 199, 19]),
        ms: 42,
        mudou: 38,
      };
    case 'terminal_abrir': {
      const f = a.saida as (b: ArrayBuffer) => void;
      setTimeout(
        () =>
          f(
            new TextEncoder().encode(
              '\x1b[1mPS entregas-api>\x1b[0m npm test\r\n\r\n\x1b[32m✔\x1b[0m cobra frete abaixo do limite\r\n\x1b[31m✖\x1b[0m libera no valor exato do limite\r\n  esperado \x1b[32m0\x1b[0m, recebido \x1b[31m1900\x1b[0m\r\n\r\n4 passaram, 2 falharam\r\n\x1b[1mPS entregas-api>\x1b[0m ',
            ).buffer as ArrayBuffer,
          ),
        60,
      );
      return null;
    }
    case 'navegador_ver': {
      const f = a.tela as (b: ArrayBuffer) => void;
      setTimeout(async () => {
        f(await TELA_FALSA());
        emite('navegador', { projeto: 'p1', tipo: 'foi', url: 'http://localhost:3000/compra' });
        emite('navegador', { projeto: 'p1', tipo: 'ponteiro', quem: 'teste', x: 320, y: 340, diz: 'Pondo o cupom PRIMEIRA', clica: true });
      }, 80);
      return true;
    }
    case 'navegador_tamanho':
      telaFalsa = [a.largura as number, a.altura as number];
      return null;
    case 'navegador_passos':
      return [
        { faz: 'abrir', papel: '', nome: '', valor: 'http://localhost:3000/compra', diz: 'Abrindo a compra' },
        { faz: 'escrever', papel: 'textbox', nome: 'Cupom', valor: 'PRIMEIRA', diz: 'Pondo o cupom PRIMEIRA' },
      ];
    case 'navegador_teste':
      return '// teste\n';
    default:
      return null;
  }
};
void AGENTES;
void trechos;
