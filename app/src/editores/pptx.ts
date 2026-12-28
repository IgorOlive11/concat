// Apresentacao em PowerPoint, com texto, forma e imagem que continuam editaveis. Escrito aqui para nao trazer uma biblioteca inteira.
import { strToU8, zipSync } from 'fflate';
import { FOLHA } from '../../../tema/nucleo.js';
import { alturaLinha, nomeFonte, type Cena, type Item } from './cena';

const CAB = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const A =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PX = 9525;
const e = (n: number) => Math.round(n * PX);
const escapa = (t: string) =>
  t
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
/** Cor em #rgb, #rrggbb ou #rrggbbaa. */
const cor = (c: string, opaco = 100) => {
  let h = c.replace('#', '');
  if (h.length <= 4) h = [...h].map((x) => x + x).join('');
  const alfa = (h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1) * (opaco / 100);
  return `<a:solidFill><a:srgbClr val="${h.slice(0, 6).toUpperCase()}">${alfa < 1 ? `<a:alpha val="${Math.round(alfa * 100000)}"/>` : ''}</a:srgbClr></a:solidFill>`;
};
const lugar = (i: Item) =>
  `<a:xfrm${i.giro ? ` rot="${Math.round((((i.giro % 360) + 360) % 360) * 60000)}"` : ''}><a:off x="${e(i.x)}" y="${e(i.y)}"/><a:ext cx="${e(i.w)}" cy="${e(i.h)}"/></a:xfrm>`;
const SOMBRA =
  '<a:effectLst><a:outerShdw blurRad="247650" dist="95250" dir="5400000" algn="t" rotWithShape="0"><a:srgbClr val="000000"><a:alpha val="45000"/></a:srgbClr></a:outerShdw></a:effectLst>';
const cantos = (i: Item) =>
  i.forma === 'elipse' && i.tipo === 'forma'
    ? '<a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom>'
    : i.raio
      ? `<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${Math.min(50000, Math.round((i.raio / Math.min(i.w, i.h)) * 100000))}"/></a:avLst></a:prstGeom>`
      : '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>';

const texto = (i: Item, padrao: string) => {
  const f = escapa(nomeFonte(i.fonte));
  const r = `lang="pt-BR" sz="${Math.round((i.tamanho ?? 32) * 75)}"${(i.peso ?? 400) >= 600 ? ' b="1"' : ''}${i.italico ? ' i="1"' : ''} dirty="0"`;
  const dentro = `${cor(i.cor ?? padrao, i.opacidade)}<a:latin typeface="${f}"/><a:ea typeface="${f}"/><a:cs typeface="${f}"/>`;
  const pars = (i.texto ?? '').split('\n').map((l) => {
    const lista = l.match(/^\s*[-•]\s+/);
    const recuo = e((i.tamanho ?? 32) * 0.9);
    const pp = `<a:pPr algn="${{ left: 'l', center: 'ctr', right: 'r' }[i.alinha ?? 'left']}"${lista ? ` marL="${recuo}" indent="-${recuo}"` : ''}><a:lnSpc><a:spcPts val="${Math.round(alturaLinha(i) * 75)}"/></a:lnSpc>${lista ? '<a:buFont typeface="Arial"/><a:buChar char="•"/>' : '<a:buNone/>'}</a:pPr>`;
    const t = lista ? l.slice(lista[0].length) : l;
    return `<a:p>${pp}${t ? `<a:r><a:rPr ${r}>${dentro}</a:rPr><a:t>${escapa(t)}</a:t></a:r>` : ''}<a:endParaRPr ${r}/></a:p>`;
  });
  return `<p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="${{ topo: 't', meio: 'ctr', base: 'b' }[i.vertical ?? 'topo']}"><a:noAutofit/></a:bodyPr><a:lstStyle/>${pars.join('')}</p:txBody>`;
};

export type Figura = { dados: Uint8Array; tipo: 'png' | 'jpeg' };
export type Pagina = { cena: Cena; notas?: string; figuras: Map<string, Figura> };
/** Cada imagem chega ja recortada e com os filtros aplicados, por isso entra na moldura sem conta nenhuma. */
export const fazPptx = (paginas: Pagina[], titulo: string, texto0: string) => {
  const arq: Record<string, Uint8Array> = {};
  const poe = (c: string, t: string) => {
    arq[c] = strToU8(CAB + t);
  };
  const rels = (v: [string, string, string][]) =>
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${v.map(([i, t, a]) => `<Relationship Id="${i}" Type="${REL}/${t}" Target="${a}"/>`).join('')}</Relationships>`;
  const { w, h } = paginas[0].cena;
  const vazio =
    '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
  const comNotas = paginas.some((p) => p.notas?.trim());
  let figura = 0;
  paginas.forEach((p, n) => {
    const liga: [string, string, string][] = [['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml']];
    const formas = p.cena.itens
      .filter((i) => !i.oculto)
      .map((i, k) => {
        const nv = `id="${k + 2}" name="${escapa(i.nome ?? `${i.tipo} ${k + 1}`)}"`;
        if (i.tipo === 'imagem' || i.tipo === 'video') {
          const f = p.figuras.get(i.id);
          if (!f) return '';
          const c = `media/figura${++figura}.${f.tipo}`;
          arq[`ppt/${c}`] = f.dados;
          const id = `rId${liga.length + 1}`;
          liga.push([id, 'image', `../${c}`]);
          return `<p:pic><p:nvPicPr><p:cNvPr ${nv}/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${id}">${(i.opacidade ?? 100) < 100 ? `<a:alphaModFix amt="${Math.round(i.opacidade! * 1000)}"/>` : ''}</a:blip><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${lugar(i)}${cantos(i)}${i.sombra ? SOMBRA : ''}</p:spPr></p:pic>`;
        }
        if (i.forma === 'linha' && i.tipo === 'forma')
          return `<p:cxnSp><p:nvCxnSpPr><p:cNvPr ${nv}/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr>${lugar({ ...i, y: i.y + i.h / 2 - 0.05, h: 0.1 })}<a:prstGeom prst="line"><a:avLst/></a:prstGeom><a:ln w="${e(i.bordaL ?? 4)}" cap="rnd">${cor(i.borda ?? i.fundo ?? texto0, i.opacidade)}</a:ln></p:spPr></p:cxnSp>`;
        const borda =
          i.bordaL && i.tipo === 'forma'
            ? `<a:ln w="${e(i.bordaL)}">${cor(i.borda ?? texto0, i.opacidade)}</a:ln>`
            : '<a:ln><a:noFill/></a:ln>';
        return `<p:sp><p:nvSpPr><p:cNvPr ${nv}/><p:cNvSpPr${i.tipo === 'texto' ? ' txBox="1"' : ''}/><p:nvPr/></p:nvSpPr><p:spPr>${lugar(i)}${cantos(i)}${i.fundo ? cor(i.fundo, i.opacidade) : '<a:noFill/>'}${borda}${i.sombra ? SOMBRA : ''}</p:spPr>${i.tipo === 'texto' ? texto(i, texto0) : '<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="pt-BR"/></a:p></p:txBody>'}</p:sp>`;
      });
    if (p.notas?.trim()) {
      liga.push([`rId${liga.length + 1}`, 'notesSlide', `../notesSlides/notesSlide${n + 1}.xml`]);
      poe(
        `ppt/notesSlides/notesSlide${n + 1}.xml`,
        `<p:notes ${A}><p:cSld><p:spTree>${vazio}<p:sp><p:nvSpPr><p:cNvPr id="2" name="Notas"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${p.notas
          .split('\n')
          .map((l) => `<a:p>${l ? `<a:r><a:rPr lang="pt-BR"/><a:t>${escapa(l)}</a:t></a:r>` : ''}</a:p>`)
          .join('')}</p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`,
      );
      poe(
        `ppt/notesSlides/_rels/notesSlide${n + 1}.xml.rels`,
        rels([
          ['rId1', 'notesMaster', '../notesMasters/notesMaster1.xml'],
          ['rId2', 'slide', `../slides/slide${n + 1}.xml`],
        ]),
      );
    }
    poe(
      `ppt/slides/slide${n + 1}.xml`,
      `<p:sld ${A}><p:cSld><p:bg><p:bgPr>${cor(p.cena.fundo || FOLHA.papel)}<a:effectLst/></p:bgPr></p:bg><p:spTree>${vazio}${formas.join('')}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`,
    );
    poe(`ppt/slides/_rels/slide${n + 1}.xml.rels`, rels(liga));
  });
  const n = paginas.length;
  const mapa =
    '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>';
  poe(
    'ppt/presentation.xml',
    `<p:presentation ${A} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId${n + 1}"/></p:sldMasterIdLst>${comNotas ? `<p:notesMasterIdLst><p:notesMasterId r:id="rId${n + 3}"/></p:notesMasterIdLst>` : ''}<p:sldIdLst>${paginas.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${e(w)}" cy="${e(h)}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
  );
  poe(
    'ppt/_rels/presentation.xml.rels',
    rels([
      ...paginas.map((_, i): [string, string, string] => [`rId${i + 1}`, 'slide', `slides/slide${i + 1}.xml`]),
      [`rId${n + 1}`, 'slideMaster', 'slideMasters/slideMaster1.xml'],
      [`rId${n + 2}`, 'theme', 'theme/theme1.xml'],
      ...(comNotas ? [[`rId${n + 3}`, 'notesMaster', 'notesMasters/notesMaster1.xml'] as [string, string, string]] : []),
    ]),
  );
  poe(
    'ppt/slideMasters/slideMaster1.xml',
    `<p:sldMaster ${A}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${vazio}</p:spTree></p:cSld>${mapa}<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>`,
  );
  poe(
    'ppt/slideMasters/_rels/slideMaster1.xml.rels',
    rels([
      ['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'],
      ['rId2', 'theme', '../theme/theme1.xml'],
    ]),
  );
  poe(
    'ppt/slideLayouts/slideLayout1.xml',
    `<p:sldLayout ${A} type="blank" preserve="1"><p:cSld name="Em branco"><p:spTree>${vazio}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`,
  );
  poe('ppt/slideLayouts/_rels/slideLayout1.xml.rels', rels([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']]));
  const c = (k: string, v: string) => `<a:${k}><a:srgbClr val="${v}"/></a:${k}>`;
  const ln = '<a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>';
  const cheio = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  const tema = `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Concat"><a:themeElements><a:clrScheme name="Concat">${c('dk1', '000000')}${c('lt1', 'FFFFFF')}${c('dk2', '1F2937')}${c('lt2', 'F3F4F6')}${['5B5BE6', 'F0824F', '2AA198', 'D9A514', 'C2467D', '5C7080'].map((x, i) => c(`accent${i + 1}`, x)).join('')}${c('hlink', '5B5BE6')}${c('folHlink', '7A6AA8')}</a:clrScheme><a:fontScheme name="Concat"><a:majorFont><a:latin typeface="Archivo"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Archivo"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Concat"><a:fillStyleLst>${cheio.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${ln.repeat(3)}</a:lnStyleLst><a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${cheio.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
  poe('ppt/theme/theme1.xml', tema);
  if (comNotas) {
    poe('ppt/theme/theme2.xml', tema);
    poe(
      'ppt/notesMasters/notesMaster1.xml',
      `<p:notesMaster ${A}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${vazio}<p:sp><p:nvSpPr><p:cNvPr id="2" name="Notas"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="4400550"/><a:ext cx="5486400" cy="3600450"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="pt-BR"/></a:p></p:txBody></p:sp></p:spTree></p:cSld>${mapa}</p:notesMaster>`,
    );
    poe('ppt/notesMasters/_rels/notesMaster1.xml.rels', rels([['rId1', 'theme', '../theme/theme2.xml']]));
  }
  const P = 'application/vnd.openxmlformats-officedocument.presentationml';
  const T = (c: string, t: string) => `<Override PartName="/${c}" ContentType="${t}"/>`;
  poe(
    '[Content_Types].xml',
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>${T('ppt/presentation.xml', `${P}.presentation.main+xml`)}${T('ppt/slideMasters/slideMaster1.xml', `${P}.slideMaster+xml`)}${T('ppt/slideLayouts/slideLayout1.xml', `${P}.slideLayout+xml`)}${T('ppt/theme/theme1.xml', 'application/vnd.openxmlformats-officedocument.theme+xml')}${comNotas ? T('ppt/theme/theme2.xml', 'application/vnd.openxmlformats-officedocument.theme+xml') + T('ppt/notesMasters/notesMaster1.xml', `${P}.notesMaster+xml`) : ''}${paginas.map((p, i) => T(`ppt/slides/slide${i + 1}.xml`, `${P}.slide+xml`) + (p.notas?.trim() ? T(`ppt/notesSlides/notesSlide${i + 1}.xml`, `${P}.notesSlide+xml`) : '')).join('')}${T('docProps/core.xml', 'application/vnd.openxmlformats-package.core-properties+xml')}</Types>`,
  );
  poe(
    'docProps/core.xml',
    `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${escapa(titulo)}</dc:title></cp:coreProperties>`,
  );
  poe(
    '_rels/.rels',
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
  );
  return zipSync(arq, { level: 6 });
};
