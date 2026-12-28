// Motor de telas: transforma o HTML do <template> em React.
// Entende {{ valor }}, <sc-if value>, <sc-for list as> e eventos onX="{{ funcao }}".
const EVENTOS = { onclick: 'onClick', onchange: 'onChange', onsubmit: 'onSubmit', onkeydown: 'onKeyDown', onmousemove: 'onMouseMove', ondragstart: 'onDragStart', ondragover: 'onDragOver', ondrop: 'onDrop' };
const NOMES = { class: 'className', for: 'htmlFor', tabindex: 'tabIndex', autocomplete: 'autoComplete', spellcheck: 'spellCheck', contenteditable: 'contentEditable', 'stroke-width': 'strokeWidth', 'stroke-linecap': 'strokeLinecap', 'stroke-linejoin': 'strokeLinejoin', ...EVENTOS };
const camel = (p) => p.startsWith('--') ? p : p.trim().replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const acha = (caminho, dados) => caminho.split('.').reduce((v, p) => v == null ? v : v[p], dados);
// "abc {{ x }}" vira funcao; se for so um buraco, devolve o valor cru
const valor = (texto) => {
  const so = texto.match(/^\s*\{\{\s*([\w.]+)\s*\}\}\s*$/); if (so) return (d) => acha(so[1], d);
  if (!texto.includes('{{')) return Object.assign(() => texto, { fixo: true });
  const partes = texto.split(/\{\{\s*([\w.]+)\s*\}\}/); return (d) => partes.map((p, i) => i % 2 ? acha(p, d) ?? '' : p).join('');
};
const compila = (no) => {
  if (no.nodeType === 3) { if (!no.data.trim() && no.data.includes('\n')) return null; const v = valor(no.data); return Object.assign((d) => { const x = v(d); return typeof x === 'boolean' ? null : x; }, { fixo: v.fixo }); }
  if (no.nodeType !== 1) return null;
  const tag = no.localName.replace(/^x-/, '');
  // Tela que ninguem abriu nao e preparada: o miolo do sc-if so compila na primeira vez que aparece.
  if (tag === 'sc-if') { const v = valor(no.getAttribute('value')); let miolo; return (d) => v(d) ? React.createElement(React.Fragment, null, ...(miolo ??= [...no.childNodes].map(compila).filter(Boolean)).map((f) => f(d))) : null; }
  const filhos = [...no.childNodes].map(compila).filter(Boolean), dentro = (d) => filhos.map((f) => f(d));
  if (tag === 'sc-for') { const v = valor(no.getAttribute('list')), nome = no.getAttribute('as'); return (d) => (v(d) || []).map((item, i) => { const e = Object.create(d); e[nome] = item; return React.createElement(React.Fragment, { key: i }, ...dentro(e)); }); }
  const props = {}; let estilo = null;
  for (const { name, value } of no.attributes) {
    if (name === 'style') estilo = value.split(';').filter((x) => x.includes(':')).map((x) => { const i = x.indexOf(':'); return [camel(x.slice(0, i)), valor(x.slice(i + 1).trim())]; });
    else props[NOMES[name] || name] = valor(value);
  }
  if (props.value && !props.onChange && /^(input|textarea|select)$/.test(tag)) { props.defaultValue = props.value; delete props.value; }
  const nomes = Object.keys(props), fixo = filhos.every((f) => f.fixo) && nomes.every((n) => props[n].fixo) && (estilo || []).every(([, v]) => v.fixo);
  const monta = (d) => {
    const p = {}; for (const n of nomes) p[n] = props[n](d);
    if (estilo) p.style = Object.fromEntries(estilo.map(([k, v]) => [k, v(d)]));
    if (p.contentEditable) p.suppressContentEditableWarning = true;
    return React.createElement(tag, p, ...dentro(d));
  };
  if (!fixo) return monta;
  const pronto = monta({}); return Object.assign(() => pronto, { fixo: true }); // parte sem dado: React pula na hora de redesenhar
};
class DCLogic extends React.Component { render() { return this.constructor.tela(this.renderVals()); } }
