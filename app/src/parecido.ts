/** Quem ja existe com um nome proximo do proposto: sem acento, maiuscula, plural ou palavra de ligacao. */
const LIGA = new Set(['de', 'do', 'da', 'dos', 'das', 'e', 'para', 'agente']);
const palavras = (n: string) =>
  n
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/-/g, '')
    .split(/[^a-z0-9]+/)
    .filter((p) => p && !LIGA.has(p))
    .map((p) => (p.length > 3 ? p.replace(/s$/, '') : p));
export const parecido = <T extends { nome: string }>(nome: string, gente: T[]): T | undefined => {
  const a = palavras(nome);
  if (!a.length) return;
  return gente.find((x) => {
    const b = palavras(x.nome);
    return !!b.length && (a.every((p) => b.includes(p)) || b.every((p) => a.includes(p)));
  });
};
/** O nucleo reaproveita o agente quando o nome e o mesmo, sem ligar para maiuscula. So letra sem acento conta, como la. */
export const mesmoNome = (a: string, b: string) => {
  const m = (n: string) => n.trim().replace(/[A-Z]/g, (c) => c.toLowerCase());
  return m(a) === m(b);
};
