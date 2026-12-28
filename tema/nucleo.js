// Gatos, temas e cores. Fonte unica: o app importa daqui e o prototipo recebe uma copia por tema/monta.sh
const G_ORELHA = {
  Retas: ['M11 32 9.5 7.5Q9.5 4 12.6 5.6L32 20Z', 'M15.2 20.5 14.4 12.2 23 18.6Z'], Largas: ['M11 34 2.5 14.5Q1.6 11 5.4 11.2L32 20Z', 'M12 23.5 8 16 18.5 18.6Z'],
  Altas: ['M10.4 32 9.6 2.4Q10.2 -1.4 13 .8L32 20Z', 'M15 19.4 14.6 8.4 23.4 18Z'], Dobradas: ['M11 32 11 12.5Q11.4 9.6 14.4 10.4L27 13.4 32 20Z', 'M13.4 11.6 26 13.6 19 22.5Z'],
  Baixas: ['M14 24 -1 21Q-4 23.4 -1.4 25.8L12 38Z', 'M3 24.6 12 26.4 11.4 31.6Z'], Rasgada: ['M11 32 9.5 7.5Q9.5 4 12.6 5.6L17.6 9.4 15.6 14.6 22.6 13 32 20Z', 'M15 22 14.8 17.6 19 18.6Z']
};
const G_OLHOS = {
  Atentos: (k, b) => [22, 42].map((x) => `<ellipse cx="${x}" cy="35.5" rx="4.3" ry="5.2" fill="${k}"/><circle cx="${x + 1.5}" cy="33.4" r="1.5" fill="${b}"/>`).join(''),
  Tranquilos: (k) => [22, 42].map((x) => `<path d="M${x - 5} 35.2A5 5.4 0 0 0 ${x + 5} 35.2Z" fill="${k}"/><path d="M${x - 6.2} 34.8H${x + 6.2}" class="t"/>`).join(''),
  Felizes: () => '<path d="M16.5 38Q22 30.6 27.5 38M36.5 38Q42 30.6 47.5 38" class="t"/>', Dormindo: () => '<path d="M16.5 34.5Q22 40.6 27.5 34.5M36.5 34.5Q42 40.6 47.5 34.5" class="t"/>',
  Focados: (k) => `<path d="M16 31 28 36Q26.6 41.4 21.8 41 16.4 40 16 31ZM48 31 36 36Q37.4 41.4 42.2 41 47.6 40 48 31Z" fill="${k}"/>`, Cansados: (k) => `<path d="M28 31 16 36Q17.4 41.4 22.2 41 27.6 40 28 31ZM36 31 48 36Q46.6 41.4 41.8 41 36.4 40 36 31Z" fill="${k}"/>`,
  Terminal: () => '<path d="M17 30.6 25.4 35.6 17 40.6M36.5 40.6H47.5" class="t"/>', Piscada: (k, b) => G_OLHOS.Atentos(k, b).split('<ellipse cx="42"')[0] + '<path d="M36.5 37.6Q42 31.6 47.5 37.6" class="t"/>',
  Desconfiado: (k, b) => `<path d="M17 35.6A5 5 0 0 0 27 35.6Z" fill="${k}"/><path d="M15.8 35.2H28.2M36.6 27.4 47 25.4" class="t"/><ellipse cx="42" cy="35.8" rx="4.3" ry="5" fill="${k}"/><circle cx="43.4" cy="33.8" r="1.4" fill="${b}"/>`,
  Fendas: (k, b, a) => [22, 42].map((x) => `<ellipse cx="${x}" cy="35.6" rx="6" ry="5.4" fill="${a}" stroke="${k}" stroke-width="2.2"/><ellipse cx="${x}" cy="35.6" rx="1.5" ry="4.4" fill="${k}"/>`).join('')
};
const G_BOCA = { Gatinho: '<path d="M26 47.4Q27.4 51.6 32 47.6 36.6 51.6 38 47.4" class="b"/>', Reta: '<path d="M27.5 49.4H36.5" class="b"/>', Sorriso: '<path d="M24.6 46.8Q32 54.4 39.4 46.8" class="b"/>', Torta: '<path d="M27 50.4Q34 51 38.6 46.8" class="b"/>', Séria: '<path d="M26.8 51.2Q32 46.6 37.2 51.2" class="b"/>', Presa: '<path d="M26 48H38" class="b"/><path d="M33.4 48.4 35.2 52.6 37 48.4Z" fill="#fff" class="f"/>', Língua: '<path d="M29 48.6H35V51.4A3 3 0 0 1 29 51.4Z" fill="#ff7c92" class="f"/><path d="M26 47.4Q27.4 51 32 47.6 36.6 51 38 47.4" class="b"/>', Surpresa: '<ellipse cx="32" cy="50" rx="2.5" ry="3" class="c"/>' };
const G_PELO = {
  Liso: () => '', Listras: () => '<path d="M32 20.5V28M25.4 21.6 26.8 27.4M38.6 21.6 37.2 27.4M9 38.4H14.6M10.4 43.6H15.4M55 38.4H49.4M53.6 43.6H48.6" class="b"/>', Mancha: (g) => `<path d="M33.6 33Q34 24 43 21L56 20V40Q48 46 40 42 33.6 39 33.6 33Z" fill="${g}"/>`,
  Bicolor: (g) => `<path d="M32 -8H70V70H32Z" fill="${g}"/>`, Máscara: (g) => `<path d="M-8 -8H72V44Q50 44 45 47 38 40 34.6 28L32 16 29.4 28Q26 40 19 47 14 44 -8 44Z" fill="${g}"/>`, Pontas: (g) => `<path d="M-8 -8H72V17L48 22 40 12H24L16 22 -8 17Z" fill="${g}"/>`,
  Losango: (g, a) => `<path d="M32 19.6 36 25.4 32 31.2 28 25.4Z" fill="${a}"/>`, Cicatriz: () => '<path d="M25.6 25.6 18.4 45.4M20.4 28.4 25.6 30.4M17.6 41 22.6 43" class="b"/>'
};
const G_ACES = {
  Nenhum: () => '', Óculos: (k, a) => `<path d="M30 35.4H34M13 33 8.6 31.6M51 33 55.4 31.6" class="t"/><circle cx="22" cy="35.6" r="8.4" class="t" fill="none"/><circle cx="42" cy="35.6" r="8.4" class="t" fill="none"/>`,
  Escuros: (k, a) => `<path d="M9 30H55V33L51.6 33.6 50.4 39.4Q49.4 43.4 45 43.4H39.4Q35.8 43.4 35 40L34 35.4H30L29 40Q28.2 43.4 24.6 43.4H19Q14.6 43.4 13.6 39.4L12.4 33.6 9 33Z" fill="#0e0e18" stroke="#fff" stroke-width="1.4"/><path d="M17 38.6 21.4 33.6M39 38.6 43.4 33.6" stroke="${a}" stroke-width="2.6" stroke-linecap="round"/>`,
  'Óculos 3D': () => '<path d="M8.6 28.4H55.4V34L52.6 34.6V42.6H35.4L33.4 37.4H30.6L28.6 42.6H11.4V34.6L8.6 34Z" fill="#fff" class="f"/><path d="M14.6 31.8H28V39.2H14.6Z" fill="#f0424f"/><path d="M36 31.8H49.4V39.2H36Z" fill="#25b5e8"/>',
  Monóculo: (k, a) => `<circle cx="42" cy="35.6" r="8.6" fill="none" stroke="${a}" stroke-width="3.4"/><path d="M50 39.6Q55 48 50.4 58" fill="none" stroke="${a}" stroke-width="2"/>`,
  'Tapa-olho': () => '<path d="M8.6 25.4 55.6 39.4" class="t"/><path d="M34 29.4 50.6 34.2Q50.4 44 42 43.6 33.8 42.6 34 29.4Z" class="c"/>',
  Boina: (k, a) => `<path d="M12.6 22Q4 17.6 8.4 9.6 14.6 .6 32 1.2 51.6 2 56.4 11.4 58 18.6 49 19.6 30 15.4 12.6 22Z" fill="${a}" class="f"/><path d="M31 1.4 32.6 -4" class="t"/>`,
  Boné: (k, a) => `<path d="M13.4 21.6Q13 2 32 2T50.6 21.6Z" fill="${a}" class="f"/><path d="M12 18.4H54Q63.4 19.6 64 25 56 26.6 49 24.4H12Z" fill="${a}" class="f"/><circle cx="32" cy="2" r="2" class="c"/>`,
  Quepe: (k, a) => `<path d="M8 8.4Q32 -7.6 56 8.4L49.6 17H14.4Z" fill="${a}" class="f"/><path d="M14.4 15.6H49.6L51 23.6Q32 29.4 13 23.6Z" class="c"/><path d="M32 3.4 34 7.4 38.2 8 35 10.8 36 15 32 12.8 28 15 29 10.8 25.8 8 30 7.4Z" fill="#fff"/>`,
  Capacete: (k, a) => `<path d="M12 21Q11.6 .4 32 .4T52 21Z" fill="${a}" class="f"/><path d="M27.4 -1.6H36.6V20H27.4Z" fill="${a}" class="f"/><path d="M6.6 19.4H57.4V25H6.6Z" fill="${a}" class="f"/>`,
  Gorro: (k, a) => `<path d="M12.6 20Q12.4 1.4 32 1.4T51.4 20Z" fill="${a}" class="f"/><circle cx="32" cy="-1.4" r="4.4" fill="#fff" class="f"/><path d="M9.6 16.6H54.4V25.4H9.6Z" fill="#fff" class="f"/><path d="M19 17V25M28 17V25M37 17V25M46 17V25" class="b"/>`,
  Cartola: (k, a) => `<path d="M19.4 -6.6H44.6L43 17H21Z" class="c" stroke="#fff" stroke-width="1.4"/><path d="M20.4 9.4H43.6L43.2 14.6H20.8Z" fill="${a}"/><path d="M11 15.4H53V20.6H11Z" class="c" stroke="#fff" stroke-width="1.4"/>`,
  Coroa: (k, a) => `<path d="M17.4 20.4 14.6 3 24.4 10.4 32 -1.4 39.6 10.4 49.4 3 46.6 20.4Z" fill="${a}" class="f"/>`,
  Fones: (k, a) => `<path d="M6 34Q3.4 1.4 32 1.4T58 34" fill="none" stroke="${k}" stroke-width="7.6"/><path d="M6 34Q3.4 1.4 32 1.4T58 34" fill="none" stroke="${a}" stroke-width="4"/><rect x="-.6" y="28" width="12.4" height="19" rx="5" fill="${a}" class="f"/><rect x="52.2" y="28" width="12.4" height="19" rx="5" fill="${a}" class="f"/>`,
  Headset: (k, a) => `<path d="M58 34Q60.6 1.4 32 1.4T6 34" fill="none" stroke="${k}" stroke-width="5.6"/><path d="M58 34Q60.6 1.4 32 1.4T6 34" fill="none" stroke="${a}" stroke-width="2.6"/><path d="M6 44Q7 57 23 55.4" fill="none" stroke="${k}" stroke-width="5.6"/><path d="M6 44Q7 57 23 55.4" fill="none" stroke="${a}" stroke-width="2.6"/><rect x="-.4" y="28.6" width="11.6" height="17" rx="5" fill="${a}" class="f"/><circle cx="24" cy="55" r="3.4" fill="${a}" class="f"/>`,
  Lápis: (k, a) => `<g transform="rotate(-24 53 20)"><path d="M49.4 0H56.6V29L53 36.4 49.4 29Z" fill="${a}" class="f"/><path d="M49.4 0H56.6V5H49.4Z" fill="#fff" class="f"/><path d="M51.6 33.4H54.4L53 36.4Z" class="c"/></g>`,
  Antena: (k, a) => `<path d="M32 20V4" class="t"/><circle cx="32" cy="1" r="5" fill="${a}" class="f"/>`,
  Gravata: (k, a) => `<path d="M32 57.6 17.4 51V66.4ZM32 57.6 46.6 51V66.4Z" fill="${a}" class="f"/><circle cx="32" cy="58.4" r="4" fill="${a}" class="f"/>`
};
const CINZA = { Escuro: { b: { Branco: '#e2e3e8', Preto: '#85868f', Cinza: '#b4b5bd', Laranja: '#cbccd3' }, g: '#8f9099', a: '#9fa0a9', k: '#0e0e14' }, Claro: { b: { Branco: '#3d3e46', Preto: '#17181d', Cinza: '#60616b', Laranja: '#4d4e57' }, g: '#83848e', a: '#7b7c86', k: '#ffffff' } };
const ROSTO = ['Óculos', 'Escuros', 'Óculos 3D', 'Monóculo', 'Tapa-olho'];
const VIDA = {
  parado: (d) => `.ol{animation:p 5.6s ${d}s infinite}.oe{animation:o 9s ${d}s infinite}`,
  trabalha: (d) => `.ol{animation:l 2.6s ${d}s infinite steps(1)}.cb{animation:n 1.3s ${d}s infinite ease-in-out}`,
  espera: (d) => `.ol{animation:p 3.4s ${d}s infinite}.cb{animation:i 3.4s ${d}s infinite cubic-bezier(.3,.7,.2,1)}.oe,.od{animation:o 3.4s ${d}s infinite}`,
  dorme: (d) => `.cb{animation:r 3.8s ${d}s infinite ease-in-out}.z{animation:z 3.8s ${d}s infinite}`,
  fala: () => '.bo{animation:f .22s 9 alternate ease-in-out}.cb{animation:n .66s 3 ease-in-out}.ol{animation:p 3s infinite}'
};
const PASSOS = '.cb{transform-origin:32px 58px}.ol{transform-origin:32px 35.6px}.bo{transform-origin:32px 47px}.oe,.od{transform-origin:16px 27px}.z{opacity:0}@keyframes p{0%,94%,100%{transform:none}97%{transform:scaleY(.06)}}@keyframes o{0%,88%,100%{transform:none}91%{transform:rotate(-9deg)}94%{transform:rotate(3deg)}97%{transform:rotate(-6deg)}}@keyframes l{0%{transform:translateX(-2px)}25%{transform:translateX(-.6px)}50%{transform:translateX(.9px)}75%{transform:translateX(2.2px)}}@keyframes n{50%{transform:translateY(1.6px)}}@keyframes i{0%,55%,100%{transform:none}65%,90%{transform:rotate(-6deg)}}@keyframes r{50%{transform:translateY(1.4px) scale(1.02,.975)}}@keyframes f{to{transform:scaleY(1.7)}}@keyframes z{0%{opacity:0;transform:translate(0,6px)}30%,60%{opacity:1}100%{opacity:0;transform:translate(3px,-5px)}}@media(prefers-reduced-motion:reduce){*{animation:none!important}}';
const GUARDADOS = new Map(); // o mesmo gato nunca e desenhado duas vezes
const gato = (...a) => { const k = JSON.stringify(a); let v = GUARDADOS.get(k); if (!v) { v = desenhaGato(...a); if (GUARDADOS.size > 400) GUARDADOS.clear(); GUARDADOS.set(k, v); } return v; };
const desenhaGato = (c, cinza, vida, olha, chave) => {
  const dorme = vida === 'dorme'; if (dorme) c = { ...c, olhos: 'Dormindo' }; const [ox, oy] = olha || [0, 0], dl = -((c.nome || c.cor || '').length * 1.37 % 5).toFixed(1), rosto = ROSTO.includes(c.acess);
  const z = cinza && CINZA[cinza], pr = !z && c.pelagem === 'Preto', b = z ? z.b[c.pelagem] || z.b.Branco : { Branco: '#ffffff', Preto: '#1b1b28', Cinza: '#c3c7d6', Laranja: '#f3a55b' }[c.pelagem] || '#ffffff', k = z ? z.k : pr ? '#ffffff' : '#0e0e18', g = z ? z.g : { Preto: '#4a4b62', Cinza: '#8f95ab', Laranja: '#fff2e2' }[c.pelagem] || '#b7bbcc', a = z ? z.a : c.cor || '#8c8cff';
  const o = G_ORELHA[c.orelha] || G_ORELHA.Retas, d = c.orelha === 'Rasgada' ? G_ORELHA.Retas : o, H = 'M9 35Q8.6 27 14 22.4 22 18 32 18T50 22.4Q55.4 27 55 35 58.4 39.4 54.4 43.6 49 56.4 32 56.4T9.6 43.6Q5.6 39.4 9 35Z', M = 'transform="matrix(-1 0 0 1 64 0)"';
  const cab = `<path class="oe" d="${o[0]}"/><g ${M}><path class="od" d="${d[0]}"/></g><path d="${H}"/>`, recorte = `<path d="${o[0]}"/><path d="${d[0]}" ${M}/><path d="${H}"/>`, oculto = c.acess === 'Escuros' || c.acess === 'Óculos 3D';
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -9 76 78"><${'style'}>.t{fill:none;stroke:${k};stroke-width:3.4;stroke-linecap:round;stroke-linejoin:round}.b{fill:none;stroke:${k};stroke-width:2.7;stroke-linecap:round;stroke-linejoin:round}.c{fill:${pr ? '#0e0e18' : k}}.f{stroke:${pr ? '#0e0e18' : k};stroke-width:2.2;stroke-linejoin:round}${vida ? PASSOS + VIDA[vida](dl) : ''}</${'style'}><defs><clipPath id="c">${recorte}</clipPath></defs><g class="cb"><g fill="${k}" stroke="${k}" stroke-width="${pr ? 4 : 5}" stroke-linejoin="round">${cab}</g><g fill="${b}">${cab}</g><g clip-path="url(#c)">${(G_PELO[c.pelo] || G_PELO.Liso)(g, a)}</g><path class="oe" d="${o[1]}" fill="${k}"/><g ${M}><path class="od" d="${d[1]}" fill="${k}"/></g><g class="ro" transform="translate(${ox * 2.3} ${oy * 1.9})">${oculto ? '' : `<g class="ol">${(G_OLHOS[c.olhos] || G_OLHOS.Atentos)(k, b, a)}</g>`}<path d="M29 42.8H35L32 46.2Z" fill="${k}"/><g class="bo">${G_BOCA[c.boca] || G_BOCA.Gatinho}</g>${rosto ? G_ACES[c.acess](k, a) : ''}</g>${rosto ? '' : `<g class="ch" transform="translate(${ox * .7} ${oy * .5})">${(G_ACES[c.acess] || G_ACES.Nenhum)(k, a)}</g>`}</g>${dorme ? `<path class="z" d="M55 -3H63L55 7H63" fill="none" stroke="${z ? z.a : '#8c8cff'}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>` : ''}${chave ? `<desc>${chave}</desc>` : ''}</svg>`;
  if (z) svg = svg.replace(/class="c" stroke="#fff"/g, 'fill="' + z.g + '" stroke="' + z.k + '"').replace(/#fff\b|#ffffff|#0e0e18|#f0424f|#25b5e8|#ff7c92/g, (m) => m === z.k ? m : m === '#0e0e18' ? z.k : m === '#f0424f' || m === '#ff7c92' ? z.a : m === '#25b5e8' ? z.g : b);
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
};
const gt = (nome, orelha, pelagem, pelo, olhos, boca, acess, cor, chaves) => ({ nome, orelha, pelagem, pelo, olhos, boca, acess, cor, chaves });
const GATOS = [
  gt('Maestro', 'Altas', 'Branco', 'Losango', 'Tranquilos', 'Reta', 'Gravata', '#8c8cff', 'orquestra coordena organiza gerencia projeto planeja'), gt('Curioso', 'Largas', 'Cinza', 'Listras', 'Atentos', 'Surpresa', 'Óculos', '#5bb8ff', 'pesquisa busca estuda investiga lê fonte'), gt('Ateliê', 'Retas', 'Branco', 'Mancha', 'Piscada', 'Gatinho', 'Boina', '#f0424f', 'design imagem arte ilustra desenha visual marca'),
  gt('Hacker', 'Rasgada', 'Preto', 'Liso', 'Terminal', 'Reta', 'Nenhum', '#3ddc97', 'código programa desenvolve app site script'), gt('Cineasta', 'Retas', 'Laranja', 'Listras', 'Atentos', 'Sorriso', 'Óculos 3D', '#f0424f', 'vídeo filme reel edita corte anima'), gt('Carteiro', 'Dobradas', 'Branco', 'Bicolor', 'Felizes', 'Sorriso', 'Quepe', '#3f7df6', 'publica posta agenda envia calendário rede'),
  gt('DJ', 'Baixas', 'Preto', 'Máscara', 'Dormindo', 'Gatinho', 'Fones', '#ff7a3d', 'áudio som música voz mixa podcast'), gt('Contador', 'Largas', 'Cinza', 'Máscara', 'Desconfiado', 'Séria', 'Monóculo', '#d9a514', 'finança custo orçamento planilha conta preço'), gt('Escritor', 'Dobradas', 'Laranja', 'Pontas', 'Tranquilos', 'Torta', 'Lápis', '#ffd23d', 'texto escreve redige roteiro copy documento'),
  gt('Vigia', 'Rasgada', 'Branco', 'Cicatriz', 'Focados', 'Séria', 'Tapa-olho', '#e5484d', 'segurança protege senha risco acesso'), gt('Mestre de obras', 'Baixas', 'Laranja', 'Bicolor', 'Focados', 'Torta', 'Capacete', '#ffc21f', 'infra servidor deploy vps banco docker'), gt('Atendente', 'Dobradas', 'Branco', 'Listras', 'Felizes', 'Gatinho', 'Headset', '#12a594', 'suporte atende cliente chamado ticket ajuda'),
  gt('Fiscal', 'Altas', 'Preto', 'Losango', 'Desconfiado', 'Reta', 'Nenhum', '#ffb224', 'teste revisa qualidade verifica erro bug'), gt('Robô', 'Retas', 'Cinza', 'Bicolor', 'Fendas', 'Reta', 'Antena', '#3ddc97', 'automação repete rotina integra mcp'), gt('Influencer', 'Largas', 'Laranja', 'Mancha', 'Atentos', 'Língua', 'Escuros', '#ff6fae', 'social marketing instagram tiktok divulga'),
  gt('Diplomata', 'Retas', 'Preto', 'Pontas', 'Fendas', 'Séria', 'Cartola', '#8c8cff', 'negocia contrato venda cliente proposta jurídico'), gt('Skatista', 'Rasgada', 'Laranja', 'Liso', 'Piscada', 'Presa', 'Boné', '#3f7df6', 'protótipo experimento rápido teste ideia'), gt('Plantão', 'Baixas', 'Cinza', 'Listras', 'Cansados', 'Reta', 'Gorro', '#5c5ce6', 'monitora noite alerta vigia plantão log')
];

// <gato-vivo src="...">: o gato entra na pagina uma vez e so o rosto anda atras do mouse.
// Um laco unico cuida de todos e para quando o olhar chega.
const OLHAR = window.OLHAR_GATOS || (window.OLHAR_GATOS = { todos: new Set(), x: 0, y: 0, laco: 0, anda() {
  const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches; let falta = false; const v = [...this.todos].filter((g) => g.solto && g.ro);
  const alvo = v.map((g) => { const r = g.getBoundingClientRect(), dx = this.x - r.left - r.width / 2, dy = this.y - r.top - r.height / 2, d = Math.hypot(dx, dy) + 170; return calmo || !r.width || r.bottom < 0 || r.top > innerHeight ? null : [dx / d, dy / d]; });
  v.forEach((g, i) => { if (!alvo[i]) return; g.ox += (alvo[i][0] - g.ox) * .34; g.oy += (alvo[i][1] - g.oy) * .34; if (Math.abs(alvo[i][0] - g.ox) + Math.abs(alvo[i][1] - g.oy) > .004) falta = true; g.ro.style.transform = `translate(${(g.ox * 3).toFixed(2)}px,${(g.oy * 2.4).toFixed(2)}px)`; if (g.ch) g.ch.style.transform = `translate(${(g.ox * .9).toFixed(2)}px,${(g.oy * .7).toFixed(2)}px)`; });
  this.laco = falta ? requestAnimationFrame(() => this.anda()) : 0;
}, liga() { addEventListener('pointermove', (e) => { this.x = e.clientX; this.y = e.clientY; if (!this.laco && this.todos.size) this.laco = requestAnimationFrame(() => this.anda()); }, { passive: true }); return this; } }.liga());
if (!customElements.get('gato-vivo')) customElements.define('gato-vivo', class extends HTMLElement {
  static get observedAttributes() { return ['src', 'parado']; }
  constructor() { super(); this.ox = this.oy = 0; this.attachShadow({ mode: 'open' }); }
  connectedCallback() { OLHAR.todos.add(this); this.pinta(); } disconnectedCallback() { OLHAR.todos.delete(this); }
  attributeChangedCallback(n, a, b) { if (a !== b && this.isConnected) this.pinta(); }
  pinta() {
    const s = this.getAttribute('src') || ''; this.solto = this.getAttribute('parado') !== 'sim'; if (s === this.feito) return; this.feito = s;
    this.shadowRoot.innerHTML = '<style>:host{display:block}svg{display:block;width:100%;height:auto;overflow:visible}</style>' + decodeURIComponent(s.slice(s.indexOf(',') + 1)); this.ro = this.shadowRoot.querySelector('.ro'); this.ch = this.shadowRoot.querySelector('.ch');
    if (this.ro && (this.ox || this.oy)) this.ro.style.transform = `translate(${this.ox * 3}px,${this.oy * 2.4}px)`;
  }
});

const PRONTOS = [
  { name: 'Índigo', modo: 'Escuro', cor: '#5c5ce6', c2: '#ff7a3d' }, { name: 'Grafite', modo: 'Escuro', cor: '#8fa3bf', c2: '#dfe7f2' }, { name: 'Petróleo', modo: 'Escuro', cor: '#12a594', c2: '#f2b84b' },
  { name: 'Brasa', modo: 'Escuro', cor: '#e5484d', c2: '#ffb224' }, { name: 'Papel', modo: 'Claro', cor: '#4b4be0', c2: '#e8662a' }, { name: 'Névoa', modo: 'Claro', cor: '#0b7f73', c2: '#3b6fe0' }
].map((t) => ({ fundo: 'Pixel', transp: 50, letra: 'Archivo', gatos: t.name === 'Grafite' ? 'Cinza' : 'Cor', ...t }));
const DONO = { orq: 0, pesquisa: 1, design: 2, codigo: 3, video: 4, pub: 5, audio: 6, back: 3, teste: 12, dados: 13, infra: 10, notas: 8, triagem: 11, analise: 1, artigos: 8, rel: 7, satis: 14 };
const PECAS = { Prontos: null, Orelhas: ['orelha', Object.keys(G_ORELHA)], Pelo: ['pelagem', ['Branco', 'Preto', 'Cinza', 'Laranja']], Marcas: ['pelo', Object.keys(G_PELO)], Olhos: ['olhos', Object.keys(G_OLHOS)], Boca: ['boca', Object.keys(G_BOCA)], Acessórios: ['acess', Object.keys(G_ACES)], Cor: ['cor', null] };
const limpo = (x) => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const pontos = (g, f) => { const c = limpo(g.chaves + ' ' + g.nome).split(' '); return limpo(f).split(/[^a-z0-9]+/).filter((w) => w.length > 2).reduce((n, w) => n + (c.some((k) => k.slice(0, 5) === w.slice(0, 5) || k.startsWith(w)) ? 1 : 0), 0); };
const CORES = [['Índigo', '#5c5ce6'], ['Azul', '#2f7df6'], ['Petróleo', '#12a594'], ['Verde', '#3f9d4f'], ['Âmbar', '#d9930d'], ['Vermelho', '#e5484d'], ['Aço', '#8fa3bf']];
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const lum = (h) => { const [r, g, b] = rgb(h).map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
const razao = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
const ate = (c, fundo, alvo, min) => { let t = 0, r = c; while (razao(r, fundo) < min && t < 1) { t += .06; r = mix(c, alvo, Math.min(1, t)); } return r; };
const paleta = (t) => {
  const e = t.modo === 'Escuro', bg = e ? mix('#050507', t.cor, .035) : mix('#f4f5f8', t.cor, .045), tom = mix(e ? '#8a8a94' : '#5a5b66', t.cor, e ? .42 : .28), alvo = e ? '#ffffff' : '#0c0d14';
  const cd = e ? mix(bg, tom, .07) : '#ffffff', tx = e ? '#ffffff' : '#14151d', a = (k, op) => 'rgba(' + rgb(k).join(',') + ',' + op.toFixed(2) + ')', q = t.transp / 100, fundos = [cd, bg, mix(cd, t.cor, e ? .28 : .18), mix(bg, t.cor, e ? .28 : .18)], em = (c, min) => fundos.reduce((v, f) => ate(v, f, alvo, min), c);
  return { bg, cd, tx, t2: mix(tx, tom, .26), mu: em(mix(tx, tom, .62), 4.6), l1: mix(bg, tom, e ? .30 : .24), l2: mix(bg, tom, e ? .55 : .42), l3: mix(bg, tom, e ? .86 : .82), ac: t.cor, a2: ate(t.cor, cd, alvo, 3.2), lk: em(mix(t.cor, alvo, e ? .5 : .1), 4.6), wa: em(e ? '#ff9a6b' : '#b4440f', 4.6), nu: ate(e ? '#f2c38b' : '#7a5200', cd, alvo, 4.6), ao: ['#ffffff', '#0b0b1e', '#000000'].find((k) => razao(t.cor, k) >= 4.5), ar: rgb(t.cor).join(','), as: e ? '.26' : '.15', pn: a(bg, 1 - .24 * q), nv: a(bg, 1 - .40 * q), ed: a(bg, 1 - .36 * q), so: a(cd, 1 - .06 * q), cs: e ? 'dark' : 'light', f: "'" + t.letra + "'", e };
};
// Cores do fundo animado, sempre tiradas do tema. `forca` baixa a cor quando ha texto direto em cima.
const coresFundo = (t, forca = 1) => { const bg = paleta(t).bg, c = (k) => mix(bg, k, forca); return { fundo: bg, cor: c(t.cor), cor2: c(t.c2), meio: mix(bg, t.cor, .4 * forca), claro: c(mix(t.cor, t.modo === 'Escuro' ? '#ffffff' : '#000000', .4)) }; };

/** Cores que valem dentro de um arquivo exportado, em qualquer tema: papel branco e sombra. */
const FOLHA = { papel: '#ffffff', sombra: 'rgb(0 0 0 / 45%)', chapada: '#000000' };
export { FOLHA, GATOS, PRONTOS, CORES, PECAS, gato, pontos, paleta, mix, razao, coresFundo };
