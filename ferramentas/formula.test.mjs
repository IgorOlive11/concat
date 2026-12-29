import assert from 'node:assert/strict';
import test from 'node:test';
import { anda, calcula, contaExcel, empurra, letra, coluna, numeroDe } from '../app/src/editores/formula.ts';

const T = [
  ['item', 'qtd', 'valor'],
  ['a', 10, 1.5],
  ['b', 4, 2],
  ['c', null, 3],
];
const c = (t) => calcula(t, (l, k) => T[l]?.[k] ?? null);
test('faz as contas comuns, em portugues e em ingles', () => {
  for (const [t, v] of [
    ['SOMA(B2:B4)', 14],
    ['SUM(B2:B4)*2', 28],
    ['MÉDIA(B2:B3)', 7],
    ['B2*C2+B3*C3', 23],
    ['-2^2', 4],
    ['(1+2)*3', 9],
    ['10%*50', 5],
    ['MÁXIMO(C2:C4)-MÍNIMO(C2:C4)', 1.5],
    ['CONT.NÚM(B2:B4)', 2],
    ['CONT.SE(B2:B4;">5")', 1],
    ['SOMASE(A2:A4;"b";C2:C4)', 2],
    ['SE(B2>5;"muito";"pouco")', 'muito'],
    ['SE(B3>5,"muito","pouco")', 'pouco'],
    ['A2&"-"&B2', 'a-10'],
    ['ARRED(2,345;2)', 2.35],
    ['1,5*2', 3],
    ['PROCV("b";A2:C4;3;FALSO)', 2],
    ['0.1+0.2', 0.3],
    ['MED(B2:C4)', 3],
    ['ARRED(-2.5;0)', -3],
    ['SOMA(1,5;2)', 3.5],
    ['RESTO(-1;3)', 2],
  ])
    assert.equal(c(t), v, t);
});
test('conta por criterio, procura, datas e texto', () => {
  for (const [t, v] of [
    ['CONT.SES(B2:B4;">3";C2:C4;"<2")', 1],
    ['COUNTIFS(A2:A4,"b")', 1],
    ['SOMASES(C2:C4;A2:A4;"<>a")', 5],
    ['MÉDIASES(C2:C4;B2:B4;">1")', 1.75],
    ['LIN()', 5],
    ['COL()', 2],
    ['LIN(B3)', 3],
    ['MOD(ROW();2)', 1],
    ['ÍNDICE(A2:C4;2;3)', 2],
    ['CORRESP("b";A1:A4;0)', 3],
    ['PROCX("b";A2:A4;C2:C4)', 2],
    ['PROCX("z";A2:A4;C2:C4;"nada")', 'nada'],
    ['DATA(2026;12;28)', 46384],
    ['DIA("28/12/2026")', 28],
    ['MÊS(FIMMÊS(DATA(2024;1;31);1))', 2],
    ['DIA(DATAM(DATA(2024;1;31);1))', 29],
    ['DATADIF("01/01/2026";"28/12/2026";"M")', 11],
    ['DIATRABALHOTOTAL("21/12/2026";"28/12/2026")', 6],
    ['TEXTO(1234,5;"#.##0,00")', '1.234,50'],
    ['TEXTO(DATA(2026;12;28);"dd/mm/aaaa")', '28/12/2026'],
    ['UNIRTEXTO(", ";VERDADEIRO;A2:A4)', 'a, b, c'],
    ['SUBSTITUIR("a-b-c";"-";"+")', 'a+b+c'],
    ['SOMARPRODUTO(B2:B3;C2:C3)', 23],
    ['MAIOR(B2:B4;1)', 10],
    ['ORDEM(4;B2:B4)', 2],
    ['TETO(7;5)', 10],
    ['SES(B2>99;"x";B2>1;"y")', 'y'],
    ['ÉERROS(1/0)', true],
    ['ÉERROS(1)', false],
  ])
    assert.equal(
      calcula(t, (l, k) => T[l]?.[k] ?? null, [4, 1]),
      v,
      t,
    );
  assert.equal(c('HOJE()'), Math.floor((Date.now() - new Date().getTimezoneOffset() * 6e4 - Date.UTC(1899, 11, 30)) / 864e5));
});
test('erro tem nome', () => {
  for (const [t, e] of [
    ['1/0', '#DIV/0!'],
    ['XPTO(1)', '#NOME'],
    ['A2*2', '#VALOR'],
    ['(1+2', '#ESCRITA'],
    ['1+', '#ESCRITA'],
    ['', '#ESCRITA'],
  ])
    assert.throws(() => c(t), { message: e }, t);
});
test('SE e SEERRO so calculam o lado que vale', () => {
  assert.equal(c('SE(B2=0;1/0;7)'), 7);
  assert.equal(c('SEERRO(1/0;"sem")'), 'sem');
  assert.equal(c('SEERRO(B2/2;0)'), 5);
});
test('le numero do jeito que a pessoa escreve', () => {
  for (const [t, v] of [
    ['1.234,50', 1234.5],
    ['R$ 10', 10],
    ['12%', 0.12],
    ['3.5', 3.5],
    ['3,5', 3.5],
    ['1.234', 1.234],
    ['1.234.567', 1234567],
    ['-2', -2],
    ['abc', null],
    ['0.125', 0.125],
    ['1.234,5', 1234.5],
    ['', null],
    ['12/10', null],
    ['1e3', 1000],
  ])
    assert.equal(numeroDe(t), v, t);
});
test('copiar anda a conta e respeita o cifrao', () => {
  assert.equal(anda('A1+$B2*C$3+SOMA(A1:B2)&"A1"', 1, 1), 'B2+$B3*D$3+SOMA(B2:C3)&"A1"');
  assert.equal(anda('A1', -1, 0), '#REF');
});
test('linha nova empurra as contas', () => {
  assert.equal(empurra('A1+A5', 'l', 2, 1), 'A1+A6');
  assert.equal(empurra('A1+A5', 'l', 2, -1), 'A1+A4');
  assert.equal(empurra('B1', 'c', 1, -1), '#REF');
  assert.equal(empurra('B1+D1', 'c', 1, 1), 'C1+E1');
});
test('fala a lingua do Excel', () => {
  assert.equal(contaExcel('SOMA(B2:B4;1,5)'), 'SUM(B2:B4,1.5)');
  assert.equal(contaExcel('SE(A1>=2;VERDADEIRO;"a;b")'), 'IF(A1>=2,TRUE,"a;b")');
});
test('letras de coluna vao e voltam', () => {
  for (const n of [0, 25, 26, 51, 52, 701, 702]) assert.equal(coluna(letra(n)), n);
  assert.equal(letra(702), 'AAA');
});
