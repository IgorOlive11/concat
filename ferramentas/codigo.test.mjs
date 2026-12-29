import test from 'node:test'; import assert from 'node:assert/strict'; import { olha } from './codigo.mjs';
const regras = (f, t) => olha(f, t).map((x) => x.regra);
const CASOS = [
  ['cor-solta', 'app/x.css', '.a{color:#fff}', '.a{color:var(--tx)}'],
  ['transicao-geral', 'app/x.css', '.a{transition:all 1s}', '.a{transition:opacity 1s}'],
  ['camada-solta', 'app/x.css', '.a{z-index:99}', '.a{z-index:var(--camada-aviso)}'],
  ['foco-apagado', 'app/x.css', ':focus{outline:none}', ':focus-visible{outline:2px solid var(--tx)}'],
  ['desfoque-de-fundo', 'app/x.css', '.a{backdrop-filter:blur(8px)}', '.a{background:var(--pn)}'],
  ['contorno-fino', 'app/src/x.css', '.a{border: 1px solid var(--l2)}', '.a{background: var(--s2)}'],
  ['redesenho-no-mouse', 'app/x.js', "addEventListener('pointermove', (e) => { this.setState({ x: e.clientX }); })", "addEventListener('pointermove', (e) => { alvo.x = e.clientX; }, { passive: true })"],
  ['laco-em-tabela', 'app/x.html', '<table><sc-for list="{{ l }}">', '<x-table><sc-for list="{{ l }}">'],
  ['svg-sem-cor', 'marca/letreiro.svg', '<svg stroke="currentColor">', '<svg stroke="#ffffff">'],
  ['segredo', 'a.md', 'ghp_' + 'a1'.repeat(12), 'ghp_exemplo'],
  ['caminho-pessoal', 'a.md', 'C:\\Users\\' + 'Fulano\\x', '~/projetos/x']
];
for (const [regra, arquivo, ruim, bom] of CASOS) test(`${regra}: pega o erro e deixa passar o certo`, () => { assert.ok(regras(arquivo, ruim).includes(regra)); assert.ok(!regras(arquivo, bom).includes(regra)); });
