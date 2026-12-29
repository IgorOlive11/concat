// Word a partir de uma nota: leva titulo, lista, tabela e imagem do Markdown.
import { strToU8, zipSync } from 'fflate';

export type No = {
  type: string;
  attrs?: Record<string, unknown>;
  content?: No[];
  text?: string;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
};
export type Foto = { dados: Uint8Array; tipo: 'png'; w: number; h: number };

const CAB = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACOTE = 'http://schemas.openxmlformats.org/package/2006';
const WORD = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const DESENHO = 'http://schemas.openxmlformats.org/drawingml/2006';
const LARGURA = 620;
const PX = 9525;
const escapa = (t: string) =>
  t
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

export const fazDocx = (doc: No, fotos: Map<string, Foto>, titulo: string) => {
  const arq: Record<string, Uint8Array> = {};
  const liga: [string, string, string, boolean?][] = [
    ['rId1', 'styles', 'styles.xml'],
    ['rId2', 'numbering', 'numbering.xml'],
  ];
  const novaLiga = (tipo: string, alvo: string, fora = false) => {
    const ja = liga.find((l) => l[1] === tipo && l[2] === alvo);
    if (ja) return ja[0];
    const id = `rId${liga.length + 1}`;
    liga.push([id, tipo, alvo, fora]);
    return id;
  };
  let figura = 0;
  // Cada lista numerada tem o seu numero, para a contagem recomecar. O 1 e o das listas com ponto.
  let listas = 1;

  const imagem = (src: string) => {
    const f = fotos.get(src);
    if (!f) return '';
    const nome = `media/figura${++figura}.${f.tipo}`;
    arq[`word/${nome}`] = f.dados;
    const id = novaLiga('image', nome);
    const k = Math.min(1, LARGURA / f.w);
    const [cx, cy] = [Math.round(f.w * k * PX), Math.round(f.h * k * PX)];
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${figura}" name="Figura ${figura}"/><a:graphic><a:graphicData uri="${DESENHO}/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${figura}" name="Figura ${figura}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  };
  const pedaco = (n: No): string => {
    if (n.type === 'hardBreak') return '<w:r><w:br/></w:r>';
    if (n.type === 'image') return imagem(String(n.attrs?.src));
    if (n.type !== 'text') return (n.content ?? []).map(pedaco).join('');
    const m = new Set(n.marks?.map((x) => x.type));
    const link = String(n.marks?.find((x) => x.type === 'link')?.attrs?.href ?? '');
    const vaiFora = /^(https?|mailto):/.test(link);
    const jeito = `${vaiFora ? '<w:rStyle w:val="Hyperlink"/>' : m.has('code') ? '<w:rStyle w:val="Codigo"/>' : ''}${m.has('bold') ? '<w:b/>' : ''}${m.has('italic') ? '<w:i/>' : ''}${m.has('strike') ? '<w:strike/>' : ''}`;
    const r = `<w:r>${jeito ? `<w:rPr>${jeito}</w:rPr>` : ''}<w:t xml:space="preserve">${escapa(n.text ?? '')}</w:t></w:r>`;
    return vaiFora ? `<w:hyperlink r:id="${novaLiga('hyperlink', link, true)}">${r}</w:hyperlink>` : r;
  };
  const par = (n: No | null, jeito = '', antes = '') =>
    `<w:p>${jeito ? `<w:pPr>${jeito}</w:pPr>` : ''}${antes}${n ? (n.content ?? []).map(pedaco).join('') : ''}</w:p>`;
  const lista = (n: No, nivel: number): string => {
    const num = n.type === 'orderedList' ? ++listas : 1;
    return (n.content ?? [])
      .map((item) =>
        (item.content ?? [])
          .map((x, i) => {
            if (/List$/.test(x.type)) return lista(x, nivel + 1);
            if (x.type !== 'paragraph') return bloco(x);
            const recuo = 720 * (nivel + 1);
            if (item.type === 'taskItem')
              return par(
                x,
                `<w:pStyle w:val="Lista"/><w:ind w:left="${recuo}" w:hanging="${i ? 0 : 360}"/>`,
                i
                  ? ''
                  : `<w:r><w:rPr><w:rFonts w:ascii="Segoe UI Symbol" w:hAnsi="Segoe UI Symbol" w:cs="Segoe UI Symbol"/></w:rPr><w:t xml:space="preserve">${item.attrs?.checked ? '☒' : '☐'} </w:t></w:r>`,
              );
            return par(
              x,
              `<w:pStyle w:val="Lista"/>${i ? `<w:ind w:left="${recuo}"/>` : `<w:numPr><w:ilvl w:val="${Math.min(nivel, 8)}"/><w:numId w:val="${num}"/></w:numPr>`}`,
            );
          })
          .join(''),
      )
      .join('');
  };
  const tabela = (n: No) => {
    const linhas = n.content ?? [];
    const colunas = Math.max(1, ...linhas.map((r) => (r.content ?? []).reduce((s, c) => s + Number(c.attrs?.colspan ?? 1), 0)));
    const larg = Math.floor(9360 / colunas);
    // Celula que desce varias linhas precisa de uma vazia, marcada, em cada linha de baixo.
    const presas = new Map<string, number>();
    const corpo = linhas.map((r, l) => {
      let c = 0;
      const cels: string[] = [];
      const continua = () => {
        for (let v = presas.get(`${l}:${c}`); v; v = presas.get(`${l}:${c}`)) {
          cels.push(
            `<w:tc><w:tcPr><w:tcW w:w="${larg * v}" w:type="dxa"/>${v > 1 ? `<w:gridSpan w:val="${v}"/>` : ''}<w:vMerge/></w:tcPr><w:p/></w:tc>`,
          );
          c += v;
        }
      };
      for (const x of r.content ?? []) {
        continua();
        const [lado, desce] = [Number(x.attrs?.colspan ?? 1), Number(x.attrs?.rowspan ?? 1)];
        for (let d = 1; d < desce; d++) presas.set(`${l + d}:${c}`, lado);
        const titulo = x.type === 'tableHeader';
        const dentro = (x.content ?? [])
          .map((y) => (y.type === 'paragraph' ? par(y, `<w:pStyle w:val="${titulo ? 'Cabecalho' : 'Celula'}"/>`) : bloco(y)))
          .join('');
        cels.push(
          `<w:tc><w:tcPr><w:tcW w:w="${larg * lado}" w:type="dxa"/>${lado > 1 ? `<w:gridSpan w:val="${lado}"/>` : ''}${desce > 1 ? '<w:vMerge w:val="restart"/>' : ''}${titulo ? '<w:shd w:val="clear" w:color="auto" w:fill="EEEEF2"/>' : ''}</w:tcPr>${dentro.endsWith('</w:p>') ? dentro : `${dentro}<w:p/>`}</w:tc>`,
        );
        c += lado;
      }
      continua();
      return `<w:tr>${l ? '' : '<w:trPr><w:tblHeader/></w:trPr>'}${cels.join('')}</w:tr>`;
    });
    return `<w:tbl><w:tblPr><w:tblStyle w:val="Grade"/><w:tblW w:w="5000" w:type="pct"/></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${larg}"/>`.repeat(colunas)}</w:tblGrid>${corpo.join('')}</w:tbl><w:p/>`;
  };
  const bloco = (n: No): string => {
    switch (n.type) {
      case 'heading':
        return par(n, `<w:pStyle w:val="Heading${Number(n.attrs?.level ?? 1)}"/>`);
      case 'paragraph':
        return par(n);
      case 'image':
        return `<w:p>${pedaco(n)}</w:p>`;
      case 'bulletList':
      case 'orderedList':
      case 'taskList':
        return lista(n, 0);
      case 'blockquote':
        return (n.content ?? []).map((x) => (x.type === 'paragraph' ? par(x, '<w:pStyle w:val="Quote"/>') : bloco(x))).join('');
      case 'codeBlock':
        return (n.content?.[0]?.text ?? '')
          .split('\n')
          .map((l) => `<w:p><w:pPr><w:pStyle w:val="BlocoDeCodigo"/></w:pPr><w:r><w:t xml:space="preserve">${escapa(l)}</w:t></w:r></w:p>`)
          .join('');
      case 'horizontalRule':
        return '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="B8B8C4"/></w:pBdr></w:pPr></w:p>';
      case 'table':
        return tabela(n);
      default:
        return (n.content ?? []).map(bloco).join('');
    }
  };
  const corpo = (doc.content ?? []).map(bloco).join('') || '<w:p/>';

  const poe = (c: string, t: string) => {
    arq[c] = strToU8(CAB + t);
  };
  const estilo = (id: string, nome: string, tipo: 'paragraph' | 'character', dentro: string, base = 'Normal') =>
    `<w:style w:type="${tipo}" w:styleId="${id}"><w:name w:val="${nome}"/>${tipo === 'paragraph' && id !== base ? `<w:basedOn w:val="${base}"/>` : ''}<w:qFormat/>${dentro}</w:style>`;
  const tit = (n: number, tam: number) =>
    estilo(
      `Heading${n}`,
      `heading ${n}`,
      'paragraph',
      `<w:pPr><w:keepNext/><w:spacing w:before="${n === 1 ? 360 : 280}" w:after="120"/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${tam}"/></w:rPr>`,
    );
  const mono = '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>';
  poe(
    'word/styles.xml',
    `<w:styles xmlns:w="${WORD}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${[40, 30, 25, 23, 22, 22].map((t, i) => tit(i + 1, t)).join('')}${estilo('Lista', 'List Paragraph', 'paragraph', '<w:pPr><w:spacing w:after="60"/></w:pPr>')}${estilo('Quote', 'Quote', 'paragraph', '<w:pPr><w:pBdr><w:left w:val="single" w:sz="12" w:space="10" w:color="9A9AB0"/></w:pBdr><w:ind w:left="360"/></w:pPr><w:rPr><w:i/></w:rPr>')}${estilo('BlocoDeCodigo', 'Bloco de codigo', 'paragraph', `<w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F2F2F6"/><w:spacing w:after="0"/></w:pPr><w:rPr>${mono}<w:sz w:val="19"/></w:rPr>`)}${estilo('Celula', 'Celula', 'paragraph', '<w:pPr><w:spacing w:after="0"/></w:pPr>')}${estilo('Cabecalho', 'Cabecalho de tabela', 'paragraph', '<w:rPr><w:b/></w:rPr>', 'Celula')}${estilo('Codigo', 'Codigo', 'character', `<w:rPr>${mono}<w:shd w:val="clear" w:color="auto" w:fill="EEEEF2"/></w:rPr>`)}${estilo('Hyperlink', 'Hyperlink', 'character', '<w:rPr><w:color w:val="3B4FD1"/><w:u w:val="single"/></w:rPr>')}<w:style w:type="table" w:styleId="Grade"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((l) => `<w:${l} w:val="single" w:sz="4" w:space="0" w:color="B8B8C4"/>`).join('')}</w:tblBorders><w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`,
  );
  const niveis = (ordem: boolean) =>
    Array.from(
      { length: 9 },
      (_, i) =>
        `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${ordem ? ['decimal', 'lowerLetter', 'lowerRoman'][i % 3] : 'bullet'}"/><w:lvlText w:val="${ordem ? `%${i + 1}.` : ['•', '◦', '▪'][i % 3]}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 * (i + 1)}" w:hanging="360"/></w:pPr></w:lvl>`,
    ).join('');
  poe(
    'word/numbering.xml',
    `<w:numbering xmlns:w="${WORD}"><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${niveis(false)}</w:abstractNum><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${niveis(true)}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${Array.from({ length: listas - 1 }, (_, i) => `<w:num w:numId="${i + 2}"><w:abstractNumId w:val="1"/>${Array.from({ length: 9 }, (_, n) => `<w:lvlOverride w:ilvl="${n}"><w:startOverride w:val="1"/></w:lvlOverride>`).join('')}</w:num>`).join('')}</w:numbering>`,
  );
  poe(
    'word/document.xml',
    `<w:document xmlns:w="${WORD}" xmlns:r="${OFFICE}" xmlns:wp="${DESENHO}/wordprocessingDrawing" xmlns:a="${DESENHO}/main" xmlns:pic="${DESENHO}/picture"><w:body>${corpo}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1273" w:right="1273" w:bottom="1273" w:left="1273" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  );
  poe(
    'word/_rels/document.xml.rels',
    `<Relationships xmlns="${PACOTE}/relationships">${liga.map(([i, t, a, fora]) => `<Relationship Id="${i}" Type="${OFFICE}/${t}" Target="${escapa(a)}"${fora ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`,
  );
  poe(
    'docProps/core.xml',
    `<cp:coreProperties xmlns:cp="${PACOTE}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${escapa(titulo)}</dc:title></cp:coreProperties>`,
  );
  poe(
    '_rels/.rels',
    `<Relationships xmlns="${PACOTE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="${PACOTE}/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
  );
  const T = 'application/vnd.openxmlformats-officedocument.wordprocessingml';
  poe(
    '[Content_Types].xml',
    `<Types xmlns="${PACOTE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="${T}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${T}.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="${T}.numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
  );
  return zipSync(arq, { level: 6 });
};
