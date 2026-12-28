// Olha se saiu versao nova no GitHub. So mostra: quem baixa e instala e a pessoa.
import { muda } from './loja';
import { noTauri, pede } from './ponte';

const REPO = 'https://api.github.com/repos/IgorOlive11/concat/releases/latest';
export const maior = (a: string, b: string) => {
  const [x, y] = [a, b].map((v) => v.replace(/^v/, '').split('.').map(Number));
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};
export const procura = async () => {
  const r = await fetch(REPO, { headers: { accept: 'application/vnd.github+json' } });
  // 404 quer dizer que ainda nao publicaram nenhuma.
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(String(r.status));
  const { tag_name: v, html_url: url } = (await r.json()) as { tag_name: string; html_url: string };
  const nova =
    maior(v, await pede<string>('versao_do_app')) && url.startsWith('https://github.com/IgorOlive11/concat/')
      ? { versao: v.replace(/^v/, ''), url }
      : null;
  if (nova) muda('nova', nova);
  return nova;
};
/** Uma vez por abertura, calado se nao der. */
export const novidade = async () => {
  if (noTauri) await procura().catch(() => null);
};
