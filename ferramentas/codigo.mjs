#!/usr/bin/env node
// Le o codigo e barra os erros que ja aconteceram. Cada regra cita o arquivo em regras/ e o bug em bugs/.
// O que ja existia no prototipo fica em divida.json: o numero so pode cair, nunca subir.
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const COR = /#[0-9a-f]{3,8}\b|\brgba?\(\s*\d/gi, TEMA = /(^|\/)(tema\/|marca\/|nucleo\.js|tokens\.)/, CODIGO = /\.(m?[jt]sx?|css|html|rs)$/, TELA = /\.(m?[jt]sx?|css|html)$/;
const todos = (r) => (t) => [...t.matchAll(r)].map((m) => m.index);
// bloco de um ouvinte de ponteiro ou rolagem: do nome do evento ate 400 caracteres depois
const noMouse = (t) => [...t.matchAll(/(addEventListener\(\s*['"](?:pointermove|mousemove|scroll|wheel)['"]|onpointermove\s*=|onmousemove\s*=\s*\()/g)].filter((m) => /setState\(|innerHTML\s*=|\.render\(|getBoundingClientRect\(/.test(t.slice(m.index, m.index + 400).split('\n').slice(0, 6).join('\n'))).map((m) => m.index);
export const REGRAS = [
  { id: 'cor-solta', em: (f) => TELA.test(f) && !TEMA.test(f), acha: todos(COR), diz: 'Cor fora do tema. Use uma variavel de tema (regras/tema.md, bug 001).' },
  { id: 'transicao-geral', em: (f) => TELA.test(f), acha: todos(/transition(?:-property)?\s*:\s*all\b/gi), diz: 'Diga quais propriedades mudam (regras/movimento.md).' },
  { id: 'camada-solta', em: (f) => TELA.test(f) && !TEMA.test(f), acha: todos(/z-index\s*:\s*-?\d+/gi), diz: 'Camada tem nome, nao numero (regras/layout.md).' },
  { id: 'foco-apagado', em: (f) => TELA.test(f), acha: todos(/outline\s*:\s*(?:none|0)\b/gi), diz: 'O foco do teclado precisa aparecer (regras/acessibilidade.md).' },
  { id: 'desfoque-de-fundo', em: (f) => TELA.test(f), acha: todos(/backdrop-filter\s*:/gi), diz: 'Desfoque sobre fundo animado repinta a tela inteira (regras/desempenho.md).' },
  { id: 'contorno-fino', em: (f) => /^app\/src\/.*\.(css|tsx)$/.test(f), acha: todos(/\bborder\s*:\s*1(?:\.5)?px (?:solid|dashed) var\(--l\d\)/g), diz: 'Contorno fino em volta de tudo. Separe por tom e espaco: --s1, --s2, --fl (regras/componentes.md).' },
  { id: 'redesenho-no-mouse', em: (f) => TELA.test(f), acha: noMouse, diz: 'Ouvinte de mouse nao redesenha nem mede a tela (regras/movimento.md, bug 002).' },
  { id: 'laco-em-tabela', em: (f) => /\.html$/.test(f), acha: todos(/<(?:table|tbody|tr|select)\b[^>]*>\s*<sc-for/gi), diz: 'O navegador joga o laco para fora da tabela. Use x-table (regras/componentes.md, bug 003).' },
  { id: 'svg-sem-cor', em: (f) => /^prototipo\/.*\.svg$|^marca\/letreiro(-claro)?\.svg$/.test(f), acha: todos(/currentColor/g), diz: 'currentColor vira preto dentro de <img> (regras/tema.md, bug 004).' },
  { id: 'segredo', em: () => true, acha: todos(/(?:sk-ant-|ghp_|gho_|github_pat_|xox[bp]-|AKIA)[A-Za-z0-9_-]{12,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/g), diz: 'Parece segredo. Tire do arquivo e troque a chave (SECURITY.md).' },
  { id: 'caminho-pessoal', em: () => true, acha: todos(/[A-Z]:\\+Users\\+\w+|\/(?:home|Users)\/(?!runner\b)[a-z][\w.-]+\//g), diz: 'Caminho do computador de alguem (regras/repositorio-aberto.md).' }
];
export const olha = (arquivo, texto) => REGRAS.filter((r) => r.em(arquivo)).flatMap((r) => r.acha(texto).map((i) => ({ regra: r.id, diz: r.diz, arquivo, linha: texto.slice(0, i).split('\n').length })));

const FORA = new Set(['node_modules', 'gen', '.git', 'vendor', 'relatorios', 'target', 'dist']), LIMITE_KB = 700;
async function* anda(d) { for (const e of await readdir(d, { withFileTypes: true })) { if (FORA.has(e.name)) continue; const p = join(d, e.name); if (e.isDirectory()) yield* anda(p); else yield p; } }
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const achados = [], pesados = []; 
  for await (const p of anda('.')) {
    const f = relative('.', p).split(sep).join('/'); if ((await stat(p)).size > LIMITE_KB * 1024) pesados.push(f);
    if (/ferramentas\/codigo(\.test)?\.mjs$|package-lock\.json$/.test(f) || !(CODIGO.test(f) || /\.(svg|md|json|ya?ml|toml|py|sh)$/.test(f))) continue; achados.push(...olha(f, await readFile(p, 'utf8')));
  }
  const conta = {}; for (const a of achados) { const k = `${a.regra} ${a.arquivo}`; conta[k] = (conta[k] || 0) + 1; }
  if (process.argv.includes('--grava-divida')) { await writeFile('ferramentas/divida.json', JSON.stringify(conta, null, 1) + '\n'); console.log('Divida gravada.'); process.exit(0); }
  const divida = JSON.parse(await readFile('ferramentas/divida.json', 'utf8').catch(() => '{}')); let mal = pesados.length;
  for (const f of pesados) console.log(`${f}: passa de ${LIMITE_KB} KB (regras/desempenho.md)`);
  for (const [k, n] of Object.entries(conta)) if (n > (divida[k] || 0)) { mal++; const [regra, arquivo] = k.split(' '), l = achados.filter((a) => a.regra === regra && a.arquivo === arquivo); console.log(`${arquivo}: ${n} de ${regra}, aceito ${divida[k] || 0}. ${l[0].diz} Linhas ${l.slice(0, 6).map((a) => a.linha).join(', ')}`); }
  const caiu = Object.entries(divida).filter(([k, n]) => (conta[k] || 0) < n); if (caiu.length) { mal++; console.log('A divida caiu. Trave o numero novo com: npm run codigo -- --grava-divida\n  ' + caiu.map(([k, n]) => `${k}: ${n} para ${conta[k] || 0}`).join('\n  ')); }
  console.log(mal ? `${mal} para resolver.` : `Codigo conferido. Divida aceita: ${Object.values(divida).reduce((a, b) => a + b, 0)}.`); process.exit(mal ? 1 : 0);
}
