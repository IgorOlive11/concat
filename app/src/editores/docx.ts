// Documento do Word, feito a partir do que esta no editor.
import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type IRunOptions,
  type ParagraphChild,
} from 'docx';

export type No = {
  type: string;
  attrs?: Record<string, unknown>;
  content?: No[];
  text?: string;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
};
export type Foto = { dados: Uint8Array; tipo: 'png' | 'jpg' | 'gif' | 'bmp'; w: number; h: number };
const NIVEIS = [
  HeadingLevel.HEADING_1,
  HeadingLevel.HEADING_2,
  HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4,
  HeadingLevel.HEADING_5,
  HeadingLevel.HEADING_6,
];
const LARGURA = 620;

export const fazDocx = async (doc: No, fotos: Map<string, Foto>, titulo: string) => {
  let listas = 0;
  const numeradas: string[] = [];
  const pedaco = (n: No, base: IRunOptions = {}): ParagraphChild[] => {
    if (n.type === 'hardBreak') return [new TextRun({ break: 1 })];
    if (n.type === 'image') {
      const f = fotos.get(String(n.attrs?.src));
      if (!f) return [];
      const k = Math.min(1, LARGURA / f.w);
      return [new ImageRun({ type: f.tipo, data: f.dados, transformation: { width: Math.round(f.w * k), height: Math.round(f.h * k) } })];
    }
    if (n.type !== 'text') return (n.content ?? []).flatMap((x) => pedaco(x, base));
    const m = new Set(n.marks?.map((x) => x.type));
    const link = n.marks?.find((x) => x.type === 'link')?.attrs?.href as string | undefined;
    const r = new TextRun({
      ...base,
      text: n.text,
      ...(m.has('bold') && { bold: true }),
      ...(m.has('italic') && { italics: true }),
      ...(m.has('strike') && { strike: true }),
      ...(m.has('code') && { font: 'Consolas', shading: { type: ShadingType.CLEAR, fill: 'EEEEF2' } }),
      ...(link && { style: 'Hyperlink' }),
    });
    return link && /^(https?|mailto):/.test(link) ? [new ExternalHyperlink({ link, children: [r] })] : [r];
  };
  const dentro = (n: No, base?: IRunOptions) => (n.content ?? []).flatMap((x) => pedaco(x, base));
  const lista = (n: No, nivel: number): (Paragraph | Table)[] => {
    const ordem = n.type === 'orderedList';
    const ref = ordem ? (nivel ? numeradas.at(-1)! : `lista${++listas}`) : '';
    if (ordem && !numeradas.includes(ref)) numeradas.push(ref);
    return (n.content ?? []).flatMap((item) =>
      (item.content ?? []).flatMap((x, i) => {
        if (/List$/.test(x.type)) return lista(x, nivel + 1);
        if (x.type !== 'paragraph') return bloco(x);
        const marca: ParagraphChild[] =
          item.type === 'taskItem' && !i ? [new TextRun({ text: item.attrs?.checked ? '☒ ' : '☐ ', font: 'Segoe UI Symbol' })] : [];
        const recuo = 360 * (nivel + 1);
        return [
          new Paragraph({
            children: [...marca, ...dentro(x)],
            spacing: { after: 60 },
            ...(i || item.type === 'taskItem'
              ? { indent: { left: recuo + (i ? 360 : 0) } }
              : ordem
                ? { numbering: { reference: ref, level: nivel } }
                : { bullet: { level: Math.min(nivel, 8) } }),
          }),
        ];
      }),
    );
  };
  const bloco = (n: No): (Paragraph | Table)[] => {
    switch (n.type) {
      case 'heading':
        return [
          new Paragraph({
            heading: NIVEIS[Number(n.attrs?.level ?? 1) - 1],
            children: dentro(n),
            spacing: { before: 280, after: 120 },
            keepNext: true,
          }),
        ];
      case 'paragraph':
        return [new Paragraph({ children: dentro(n), spacing: { after: 160 } })];
      case 'image':
        return [new Paragraph({ children: pedaco(n), spacing: { after: 160 } })];
      case 'bulletList':
      case 'orderedList':
      case 'taskList':
        return lista(n, 0);
      case 'blockquote':
        return (n.content ?? []).flatMap((x) =>
          x.type === 'paragraph'
            ? [
                new Paragraph({
                  children: dentro(x, { italics: true }),
                  indent: { left: 360 },
                  border: { left: { style: BorderStyle.SINGLE, size: 12, space: 10, color: '9A9AB0' } },
                  spacing: { after: 120 },
                }),
              ]
            : bloco(x),
        );
      case 'codeBlock':
        return (n.content?.[0]?.text ?? '')
          .split('\n')
          .map(
            (l) =>
              new Paragraph({
                children: [new TextRun({ text: l || ' ', font: 'Consolas', size: 19 })],
                shading: { type: ShadingType.CLEAR, fill: 'F2F2F6' },
                spacing: { after: 0 },
              }),
          );
      case 'horizontalRule':
        return [
          new Paragraph({
            children: [],
            border: { bottom: { style: BorderStyle.SINGLE, size: 6, space: 1, color: 'B8B8C4' } },
            spacing: { after: 160 },
          }),
        ];
      case 'table':
        return [
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: (n.content ?? []).map(
              (r, i) =>
                new TableRow({
                  tableHeader: !i,
                  children: (r.content ?? []).map(
                    (c) =>
                      new TableCell({
                        margins: { top: 60, bottom: 60, left: 100, right: 100 },
                        ...(c.type === 'tableHeader' && { shading: { type: ShadingType.CLEAR, fill: 'EEEEF2' } }),
                        columnSpan: Number(c.attrs?.colspan ?? 1),
                        rowSpan: Number(c.attrs?.rowspan ?? 1),
                        children: (c.content ?? []).flatMap((x) =>
                          x.type === 'paragraph'
                            ? [new Paragraph({ children: dentro(x, c.type === 'tableHeader' ? { bold: true } : {}) })]
                            : bloco(x),
                        ),
                      }),
                  ),
                }),
            ),
          }),
          new Paragraph({ children: [], spacing: { after: 80 } }),
        ];
      default:
        return n.content ? n.content.flatMap(bloco) : [];
    }
  };
  const filhos = (doc.content ?? []).flatMap(bloco);
  const d = new Document({
    title: titulo,
    creator: '',
    styles: {
      default: {
        document: { run: { font: 'Calibri', size: 22 }, paragraph: { spacing: { line: 276 } } },
        heading1: { run: { size: 40, bold: true, font: 'Calibri' } },
        heading2: { run: { size: 30, bold: true, font: 'Calibri' } },
        heading3: { run: { size: 25, bold: true, font: 'Calibri' } },
      },
    },
    numbering: {
      config: numeradas.map((reference) => ({
        reference,
        levels: Array.from({ length: 6 }, (_, level) => ({
          level,
          format: [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN][level % 3],
          text: `%${level + 1}.`,
          alignment: AlignmentType.START,
          style: { paragraph: { indent: { left: 360 * (level + 2), hanging: 360 } } },
        })),
      })),
    },
    sections: [{ children: filhos.length ? filhos : [new Paragraph('')] }],
  });
  return new Uint8Array(await (await Packer.toBlob(d)).arrayBuffer());
};
