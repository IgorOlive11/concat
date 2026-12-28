#!/usr/bin/env node
// Confere o pull request em si: titulo que vira versao, e trava que ninguem afrouxa sem a pessoa liberar.
// Quem libera poe a etiqueta "libera-trava" no pull request. Este arquivo roda na versao do main, nao na do pull request.
import { execFileSync } from 'node:child_process'; import { pathToFileURL } from 'node:url';
export const ETIQUETA = 'libera-trava', TITULO = /^(feat|fix|perf|docs|test|refactor|style|build|ci|chore|revert)(\([a-z0-9-]+\))?!?: \S.+/;
const TRAVA = /^(\.github\/|ferramentas\/(?!divida\.json$|telas\.json$|imagens\.mjs$|serve\.mjs$)|AGENTS\.md$|CLAUDE\.md$|regras\/)/;
const conta = (x) => (typeof x === 'string' ? JSON.parse(x) : x) ?? {};
/** Lista o que ficou mais frouxo entre os dois lados. */
export function afrouxou(antes, depois, arquivos, autor = '') {
  const s = [], robo = autor === 'dependabot[bot]';
  for (const f of arquivos) if (TRAVA.test(f) && !(robo && f.startsWith('.github/workflows/'))) s.push(`mexe na trava ${f}`);
  const da = conta(antes.divida), dd = conta(depois.divida); for (const [k, n] of Object.entries(dd)) if (n > (da[k] || 0)) s.push(`divida sobe em ${k}: ${da[k] || 0} para ${n}`);
  const ta = conta(antes.telas), td = conta(depois.telas); for (const [k, n] of Object.entries(ta.limites ?? {})) { const m = td.limites?.[k]; if (m === undefined) s.push(`limite "${k}" sumiu`); else if (m > n) s.push(`limite "${k}" sobe: ${n} para ${m}`); }
  for (const [k, v] of Object.entries(ta.telas ?? {})) { if (!td.telas?.[k]) s.push(`tela "${k}" saiu da conferencia`); else for (const t of v) if (!td.telas[k].includes(t)) s.push(`"${t}" deixou de ser exigido em ${k}`); }
  for (const k of ['temas', 'tamanhos', 'telasDesempenho']) if ((td[k]?.length ?? 0) < (ta[k]?.length ?? 0)) s.push(`menos ${k} na conferencia`);
  if (JSON.stringify(td.excecoes ?? null) !== JSON.stringify(ta.excecoes ?? null)) s.push('excecoes de desempenho mudaram');
  const pa = conta(antes.pacote).scripts ?? {}, pd = conta(depois.pacote).scripts ?? {}; for (const k of ['codigo', 'specs', 'test', 'telas', 'desempenho', 'conferir']) if (pa[k] !== pd[k]) s.push(`comando "${k}" mudou`);
  return s;
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { BASE, CABECA, TITULO_PR = '', AUTOR = '', ETIQUETAS = '[]' } = process.env, git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (!BASE || !CABECA) throw new Error('Faltam BASE e CABECA');
  const le = (r) => Object.fromEntries([['divida', 'ferramentas/divida.json'], ['telas', 'ferramentas/telas.json'], ['pacote', 'package.json']].map(([k, f]) => { try { return [k, git('show', `${r}:${f}`)]; } catch { return [k, '{}']; } }));
  const raiz = git('merge-base', BASE, CABECA).trim(), frouxo = afrouxou(le(raiz), le(CABECA), git('diff', '--name-only', '--no-renames', raiz, CABECA).split('\n').filter(Boolean), AUTOR), livre = JSON.parse(ETIQUETAS).includes(ETIQUETA); let mal = 0;
  if (!TITULO.test(TITULO_PR)) { mal++; console.log('::error::Titulo fora do formato "tipo(escopo): descricao". Ele vira o commit e decide a versao.'); }
  for (const f of frouxo) console.log(`::${livre ? 'notice' : 'error'}::${f.replace(/[\r\n%]/g, ' ')}`);
  if (frouxo.length && !livre) { mal++; console.log(`Se for de proposito, ponha a etiqueta "${ETIQUETA}" no pull request.`); }
  console.log(mal ? 'Reprovado.' : 'Pedido conferido.'); process.exit(mal ? 1 : 0);
}
