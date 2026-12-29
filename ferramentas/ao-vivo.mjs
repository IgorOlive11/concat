// Concat ao vivo: abre uma copia separada do app instalado e troca a tela sozinha a cada envio na branch.
// Uso: node ferramentas/ao-vivo.mjs [branch]. Precisa de Git, Node e gh com a conta aberta; Rust nao.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..'),
  app = join(raiz, 'app'),
  casa = join(raiz, 'relatorios', 'ao-vivo'),
  dados = join(casa, 'dados'),
  win = process.platform === 'win32',
  A_CADA = 20_000;
const roda = (prog, args, opcoes = {}) => {
  const r = spawnSync(prog, args, { cwd: raiz, encoding: 'utf8', windowsHide: true, ...opcoes });
  return { certo: r.status === 0, sai: (r.stdout ?? '').trim(), erro: (r.stderr || r.error?.message || '').trim() };
};
const diz = (t) => console.log(`${new Date().toLocaleTimeString('pt-BR')}  ${t}`);
const para = (t) => {
  console.error(t);
  process.exit(1);
};

const branch = process.argv[2] ?? roda('git', ['branch', '--show-current']).sai;
if (!/^[\w][\w./-]*$/.test(branch)) para('Diga a branch: node ferramentas/ao-vivo.mjs feat/editores');
if (roda('git', ['status', '--porcelain', '--untracked-files=no']).sai) para('Esta pasta tem mudanças. Use um clone só para o ao vivo.');
if (roda('git', ['branch', '--show-current']).sai !== branch) {
  const r = roda('git', ['switch', branch]);
  if (!r.certo) para(r.erro);
}
mkdirSync(casa, { recursive: true });

/** As dependencias so se instalam de novo quando a lista muda. A raiz tem os desenhos do fundo; `app`, o resto. */
const instala = () => {
  let mudou = false;
  for (const [nome, pasta, extra] of [
    ['raiz', raiz, ' --ignore-scripts'],
    ['app', app, ''],
  ]) {
    const agora = createHash('sha256')
        .update(readFileSync(join(pasta, 'package-lock.json')))
        .digest('hex'),
      marca = join(casa, `dependencias-${nome}`);
    if (existsSync(join(pasta, 'node_modules')) && existsSync(marca) && readFileSync(marca, 'utf8') === agora) continue;
    diz('Instalando as dependências');
    // No Windows o npm e um .cmd, que so abre pelo shell. Nada de fora entra nesta linha.
    if (spawnSync(`npm ci --no-audit --no-fund${extra}`, { cwd: pasta, shell: true, stdio: 'inherit' }).status !== 0) para('O npm falhou');
    writeFileSync(marca, agora);
    mudou = true;
  }
  return mudou;
};
let tela;
const abreTela = () => {
  tela?.kill();
  tela = spawn(process.execPath, [join(app, 'node_modules', 'vite', 'bin', 'vite.js')], {
    cwd: app,
    stdio: ['ignore', 'ignore', 'inherit'],
  });
};

/** O programa mais novo desta branch, feito pelo GitHub em ao-vivo.yml. */
const programa = () => {
  if (process.env.CONCAT_AO_VIVO) return process.env.CONCAT_AO_VIVO;
  const r = roda('gh', [
    'api',
    `repos/{owner}/{repo}/actions/workflows/ao-vivo.yml/runs?branch=${encodeURIComponent(branch)}&event=pull_request&status=success&per_page=10`,
    '--jq',
    '[.workflow_runs[] | select(.head_repository.full_name == .repository.full_name)][0].id // empty',
  ]);
  if (!r.certo) {
    diz(`Não consegui ver o programa novo: ${r.erro.split('\n')[0]}`);
    return null;
  }
  if (!r.sai) return null;
  const pasta = join(casa, r.sai),
    exe = join(pasta, win ? 'concat.exe' : 'concat');
  if (existsSync(exe)) return exe;
  diz('Baixando o programa novo');
  const b = roda('gh', ['run', 'download', r.sai, '-n', 'concat-ao-vivo', '-D', pasta]);
  if (b.certo && existsSync(exe)) return exe;
  diz(`Não consegui baixar: ${b.erro.split('\n')[0]}`);
  return null;
};

/** Comeca com uma copia dos projetos e conversas do Concat instalado. O instalado nunca e tocado, e os agendados nao vem. */
const semeia = () => {
  if (existsSync(dados)) return;
  const instalado = win
    ? join(process.env.APPDATA ?? '', 'br.app.concat')
    : join(process.env.XDG_DATA_HOME ?? join(homedir(), '.local', 'share'), 'br.app.concat');
  mkdirSync(dados, { recursive: true });
  if (existsSync(instalado))
    cpSync(instalado, dados, { recursive: true, filter: (c) => !/^(rotinas|navegador|sombras|ferramentas|EBWebView)/.test(basename(c)) });
};

let aberto, atual;
const abreApp = (exe) => {
  atual = exe;
  aberto = spawn(exe, [], { stdio: 'ignore', env: { ...process.env, CONCAT_DADOS: dados } });
  aberto.on('error', (e) => para(e.message));
  aberto.on('exit', () => {
    const novo = programa();
    // Fechou com programa novo esperando: volta nele. Sem novidade, a pessoa quis sair.
    if (novo && novo !== atual) return abreApp(novo);
    tela.kill();
    process.exit(0);
  });
};
const fim = () => {
  aberto?.removeAllListeners('exit');
  aberto?.kill();
  tela?.kill();
  process.exit(0);
};
process.on('SIGINT', fim);
process.on('SIGTERM', fim);

const puxa = () => {
  const antes = roda('git', ['rev-parse', 'HEAD']).sai,
    r = roda('git', ['pull', '--ff-only', '--quiet', 'origin', branch]);
  if (!r.certo) return diz(`Não consegui puxar: ${r.erro.split('\n')[0]}`);
  if (roda('git', ['rev-parse', 'HEAD']).sai === antes) return;
  diz(`Chegou: ${roda('git', ['log', '-1', '--format=%s']).sai}`);
  if (instala()) abreTela();
};
puxa();
instala();
semeia();
abreTela();
let exe = programa();
if (!exe) {
  diz('O programa desta branch ainda está sendo feito no GitHub. Ele abre sozinho quando ficar pronto.');
  diz('Enquanto isso, as telas estão em http://localhost:1420');
}
while (!exe) {
  await new Promise((ok) => setTimeout(ok, 30_000));
  puxa();
  exe = programa();
}
await new Promise((ok) => setTimeout(ok, 2500));
abreApp(exe);
diz('Aberto. A tela muda sozinha. Ctrl+C fecha.');
let avisado = exe;
setInterval(() => {
  puxa();
  const novo = programa();
  if (novo && novo !== avisado) {
    avisado = novo;
    diz('Tem programa novo: feche o Concat ao vivo e ele volta atualizado.');
  }
}, A_CADA);
