#!/usr/bin/env node
// O instalador do Windows so le BMP, que e pesado demais para o repositorio. Antes do build, os PNG de arte/ viram
// BMP em target/instalador. Os PNG sao os do navegador: 8 bits, RGB ou RGBA, sem entrelacar.
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';

export function lePng(b) {
  let largo = 0,
    alto = 0,
    canais = 0;
  const partes = [];
  for (let i = 8; i < b.length;) {
    const n = b.readUInt32BE(i),
      tipo = b.toString('latin1', i + 4, i + 8),
      d = b.subarray(i + 8, i + 8 + n);
    if (tipo === 'IHDR') {
      largo = d.readUInt32BE(0);
      alto = d.readUInt32BE(4);
      canais = { 2: 3, 6: 4 }[d[9]];
      if (d[8] !== 8 || !canais || d[12]) throw new Error('PNG fora do formato esperado');
    } else if (tipo === 'IDAT') partes.push(d);
    i += n + 12;
  }
  const cru = inflateSync(Buffer.concat(partes)),
    linha = largo * canais,
    px = Buffer.alloc(linha * alto);
  for (let y = 0; y < alto; y++) {
    const filtro = cru[y * (linha + 1)];
    for (let x = 0; x < linha; x++) {
      const v = cru[y * (linha + 1) + 1 + x],
        a = x < canais ? 0 : px[y * linha + x - canais],
        c = y ? px[(y - 1) * linha + x] : 0,
        d = y && x >= canais ? px[(y - 1) * linha + x - canais] : 0;
      const p = a + c - d,
        [pa, pc, pd] = [Math.abs(p - a), Math.abs(p - c), Math.abs(p - d)];
      px[y * linha + x] = v + [0, a, c, (a + c) >> 1, pa <= pc && pa <= pd ? a : pc <= pd ? c : d][filtro];
    }
  }
  return { largo, alto, canais, px };
}

export function fazBmp({ largo, alto, canais, px }) {
  const passo = (largo * 3 + 3) & ~3,
    b = Buffer.alloc(54 + passo * alto);
  b.write('BM');
  b.writeUInt32LE(b.length, 2);
  b.writeUInt32LE(54, 10);
  b.writeUInt32LE(40, 14);
  b.writeInt32LE(largo, 18);
  b.writeInt32LE(alto, 22);
  b.writeUInt16LE(1, 26);
  b.writeUInt16LE(24, 28);
  b.writeUInt32LE(passo * alto, 34);
  for (let y = 0; y < alto; y++)
    for (let x = 0; x < largo; x++) {
      const de = (y * largo + x) * canais,
        para = 54 + (alto - 1 - y) * passo + x * 3;
      b[para] = px[de + 2];
      b[para + 1] = px[de + 1];
      b[para + 2] = px[de];
    }
  return b;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const aqui = dirname(fileURLToPath(import.meta.url)),
    saida = join(aqui, '../target/instalador');
  rmSync(saida, { recursive: true, force: true });
  for (const escala of readdirSync(join(aqui, 'arte'))) {
    mkdirSync(join(saida, escala), { recursive: true });
    for (const f of readdirSync(join(aqui, 'arte', escala)))
      if (f.endsWith('.png') && !f.startsWith('esperado'))
        writeFileSync(join(saida, escala, f.replace('.png', '.bmp')), fazBmp(lePng(readFileSync(join(aqui, 'arte', escala, f)))));
  }
}
