import test from 'node:test'; import assert from 'node:assert/strict'; import { afrouxou, TITULO } from './pedido.mjs';
const T = { limites: { 'abrir (ms)': 250 }, telas: { ts: ['Aceitar'] }, temas: [1, 2], tamanhos: [1], telasDesempenho: ['ts'] }, A = { divida: { x: 3 }, telas: T, pacote: { scripts: { test: 'node --test' } } };
const com = (o) => afrouxou(A, { ...A, ...o }, []).join();
test('igual ou mais apertado passa', () => { assert.deepEqual(afrouxou(A, A, ['prototipo/app.js', 'ferramentas/telas.json']), []); assert.equal(com({ divida: { x: 1 } }), ''); assert.equal(com({ telas: { ...T, limites: { 'abrir (ms)': 200 }, telas: { ...T.telas, nova: ['a'] } } }), ''); });
test('afrouxar e barrado', () => {
  assert.match(com({ divida: { x: 4 } }), /divida sobe/); assert.match(com({ divida: { x: 3, y: 1 } }), /divida sobe/);
  assert.match(com({ telas: { ...T, limites: { 'abrir (ms)': 400 } } }), /limite .* sobe/); assert.match(com({ telas: { ...T, limites: {} } }), /sumiu/);
  assert.match(com({ telas: { ...T, telas: {} } }), /saiu da conferencia/); assert.match(com({ telas: { ...T, telas: { ts: [] } } }), /deixou de ser exigido/);
  assert.match(com({ telas: { ...T, temas: [1] } }), /menos temas/); assert.match(com({ telas: { ...T, excecoes: { a: 1 } } }), /excecoes/); assert.match(com({ pacote: { scripts: { test: 'true' } } }), /comando "test"/);
});
test('mexer na trava pede liberacao, menos a versao de action do Dependabot', () => { for (const f of ['.github/workflows/conferir.yml', 'ferramentas/codigo.mjs', 'AGENTS.md']) assert.equal(afrouxou(A, A, [f]).length, 1); assert.deepEqual(afrouxou(A, A, ['.github/workflows/conferir.yml'], 'dependabot[bot]'), []); assert.equal(afrouxou(A, A, ['ferramentas/codigo.mjs'], 'dependabot[bot]').length, 1); });
test('titulo', () => { for (const t of ['feat: gatos', 'fix(tela)!: corrige', 'chore: lançar 0.2.0']) assert.ok(TITULO.test(t)); for (const t of ['Gatos novos', 'feat gatos', 'wip: x']) assert.ok(!TITULO.test(t)); });
