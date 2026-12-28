/** Le CSV com aspas, quebra dentro da celula e virgula, ponto e virgula ou tabulacao. */
export const separador = (t: string) => {
  const l = t.split('\n', 1)[0].replace(/"[^"]*"/g, '');
  return (
    [
      [',', 0],
      [';', 0],
      ['\t', 0],
    ] as [string, number][]
  )
    .map(([s]) => [s, l.split(s).length] as const)
    .sort((a, b) => b[1] - a[1])[0][0];
};
export const leCsv = (t: string, s = separador(t)): string[][] => {
  const r: string[][] = [[]];
  let c = '',
    q = false;
  t = t.replace(/^\ufeff/, '');
  for (let i = 0; i < t.length; i++) {
    const x = t[i];
    if (q) {
      if (x === '"') {
        if (t[i + 1] === '"') {
          c += '"';
          i++;
        } else q = false;
      } else c += x;
    } else if (x === '"' && !c) q = true;
    else if (x === s) {
      r.at(-1)!.push(c);
      c = '';
    } else if (x === '\n') {
      r.at(-1)!.push(c.replace(/\r$/, ''));
      c = '';
      r.push([]);
    } else c += x;
  }
  if (c || r.at(-1)!.length) r.at(-1)!.push(c.replace(/\r$/, ''));
  else r.pop();
  return r.length ? r : [[]];
};
export const fazCsv = (v: string[][], s = ',') =>
  v.map((r) => r.map((x) => (/["\n\r]/.test(x) || x.includes(s) ? `"${x.replaceAll('"', '""')}"` : x)).join(s)).join('\r\n') + '\r\n';
