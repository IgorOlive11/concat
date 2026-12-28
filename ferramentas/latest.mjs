#!/usr/bin/env node
// Escreve o latest.json que o Concat le para saber se saiu versao nova. A assinatura vem do arquivo .sig ao lado do instalador.
// Uso: NOTAS="..." node ferramentas/latest.mjs <instalador> <versao> <endereco do instalador> <saida>
import { readFileSync, writeFileSync } from 'node:fs';
const [instalador, versao, url, saida] = process.argv.slice(2);
if (!/^\d+\.\d+\.\d+$/.test(versao)) throw new Error(`versao fora do formato: ${versao}`);
const windows = { url, signature: readFileSync(`${instalador}.sig`, 'utf8').trim() };
writeFileSync(
  saida,
  JSON.stringify({
    version: versao,
    notes: process.env.NOTAS ?? '',
    pub_date: new Date().toISOString(),
    platforms: { 'windows-x86_64': windows },
  }),
);
