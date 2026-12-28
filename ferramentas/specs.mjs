#!/usr/bin/env node
// Confere as especificacoes: formato dos criterios, ordem das fases, tarefa para todo criterio e teste para toda tarefa feita.
import { readdir, readFile } from 'node:fs/promises'; import { join } from 'node:path'; import { pathToFileURL } from 'node:url';
const ESTADOS = ['rascunho', 'aprovado', 'feito'], estado = (t) => t?.match(/^Estado:\s*(\S+)/m)?.[1];
/** @param {{requisitos:string, desenho?:string, tarefas?:string}} d @param {string} testes texto de todos os testes @param {string} n numero da especificacao */
export function confere(d, testes, n) {
  const e = [], er = estado(d.requisitos), ed = estado(d.desenho), et = estado(d.tarefas), crit = [...d.requisitos.matchAll(/^- (\d+\.\d+) (.+)$/gm)].map((m) => [m[1], m[2]]);
  for (const [nome, v, existe] of [['requisitos', er, 1], ['desenho', ed, d.desenho], ['tarefas', et, d.tarefas]]) if (existe && !ESTADOS.includes(v)) e.push(`${nome}.md: Estado precisa ser ${ESTADOS.join(', ')}`);
  if (!crit.length) e.push('requisitos.md: nenhum criterio "- 1.1 QUANDO ..., O SISTEMA DEVE ..."');
  for (const [id, t] of crit) if (!/^(QUANDO|ENQUANTO|SE|ONDE) .+, (ENTAO )?O SISTEMA DEVE .+/.test(t)) e.push(`${id}: escreva "QUANDO <algo acontece>, O SISTEMA DEVE <resultado>"`);
  if (new Set(crit.map((c) => c[0])).size !== crit.length) e.push('requisitos.md: criterio com numero repetido');
  if (ed && ed !== 'rascunho' && er === 'rascunho') e.push('desenho aprovado antes dos requisitos');
  if (et && et !== 'rascunho' && (!ed || ed === 'rascunho')) e.push('tarefas aprovadas antes do desenho');
  if (d.tarefas) {
    const tar = [...d.tarefas.matchAll(/^- \[( |x)\] (T\d+) .*\(([\d., ]+)\)\s*$/gm)].map((m) => ({ ok: m[1] === 'x', id: m[2], c: m[3].split(/[ ,]+/).filter(Boolean) })), tem = new Set(tar.flatMap((t) => t.c)), ids = new Set(crit.map((c) => c[0]));
    for (const [id] of crit) if (!tem.has(id)) e.push(`${id}: nenhuma tarefa cobre`);
    for (const t of tar) { for (const c of t.c) if (!ids.has(c)) e.push(`${t.id}: criterio ${c} nao existe`); if (t.ok && (!ed || ed === 'rascunho')) e.push(`${t.id}: feita antes do desenho aprovado`); if (t.ok) for (const c of t.c) if (!testes.includes(`${n}/${c} `)) e.push(`${t.id}: feita, mas nenhum teste se chama "${n}/${c} ..."`); }
    if (et === 'feito' && tar.some((t) => !t.ok)) e.push('tarefas.md: esta como feito, mas ha tarefa aberta');
  }
  return e;
}
async function* testes(d) { for (const x of await readdir(d, { withFileTypes: true })) { if (['node_modules', '.git', 'target', 'dist', 'vendor'].includes(x.name)) continue; const p = join(d, x.name); if (x.isDirectory()) yield* testes(p); else if (/\.test\.\w+$|(^|_)test(s|e|es)?\.rs$/.test(x.name) && !/specs\.test/.test(x.name)) yield readFile(p, 'utf8'); } }
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  let texto = '', mal = 0; for await (const t of testes('.')) texto += t; const le = (p) => readFile(p, 'utf8').catch(() => undefined);
  for (const p of (await readdir('specs')).filter((x) => /^\d{4}-/.test(x)).sort()) { const f = join('specs', p), r = await le(join(f, 'requisitos.md')); const e = r ? confere({ requisitos: r, desenho: await le(join(f, 'desenho.md')), tarefas: await le(join(f, 'tarefas.md')) }, texto, p.slice(0, 4)) : ['falta requisitos.md']; mal += e.length; console.log(`${p}: ${e.length ? '\n  ' + e.join('\n  ') : 'certa, ' + estado(r)}`); }
  process.exit(mal ? 1 : 0);
}
