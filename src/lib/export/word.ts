import logo from '@/assets/logo.webp'
import {
  COMPANY,
  COMPANY_DEPARTMENT,
  fileName,
  isLandscape,
  logoPng,
  pairInfo,
  saveFile,
  type ExportCell,
  type ExportDocument,
} from '@/lib/export/document'

/** A4 in twentieths of a point, less the margins. */
const PORTRAIT_WIDTH = 11906
const LANDSCAPE_WIDTH = 16838
const MARGIN = 720

const ARABIC = /[\u0600-\u06FF]/

export async function exportWord(doc: ExportDocument): Promise<void> {
  const [docx, image] = await Promise.all([import('docx'), logoPng(logo)])
  const { AlignmentType, BorderStyle, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, VerticalAlign, WidthType } = docx
  const landscape = isLandscape(doc)
  const width = (landscape ? LANDSCAPE_WIDTH : PORTRAIT_WIDTH) - MARGIN * 2

  type Align = (typeof AlignmentType)[keyof typeof AlignmentType]
  const text = (value: ExportCell, size: number, bold = false, color = '000000') =>
    new TextRun({ text: String(value), size: size * 2, bold, color, rightToLeft: ARABIC.test(String(value)) })
  const paragraph = (
    value: ExportCell,
    { size = 9.5, bold = false, color, align = AlignmentType.START, before = 0, after = 0, keepNext = false }: {
      size?: number
      bold?: boolean
      color?: string
      align?: Align
      before?: number
      after?: number
      keepNext?: boolean
    } = {},
  ) =>
    new Paragraph({
      bidirectional: true,
      alignment: align,
      keepNext,
      spacing: { before, after },
      children: [text(value, size, bold, color)],
    })

  const line = { style: BorderStyle.SINGLE, size: 6, color: '000000' }
  const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
  const ruled = { top: line, bottom: line, left: line, right: line }
  const cell = (
    value: ExportCell,
    cellWidth: number,
    { size = 9.5, bold = false, shade, center = false }: { size?: number; bold?: boolean; shade?: string; center?: boolean } = {},
  ) =>
    new TableCell({
      width: { size: cellWidth, type: WidthType.DXA },
      borders: ruled,
      verticalAlign: VerticalAlign.CENTER,
      margins: { top: 45, bottom: 45, left: 90, right: 90 },
      shading: shade ? { type: ShadingType.CLEAR, fill: shade, color: 'auto' } : undefined,
      children: [paragraph(value, { size, bold, align: center ? AlignmentType.CENTER : AlignmentType.START })],
    })
  const grid = (widths: number[], rows: InstanceType<typeof TableRow>[]) =>
    new Table({
      visuallyRightToLeft: true,
      width: { size: width, type: WidthType.DXA },
      columnWidths: widths,
      layout: docx.TableLayoutType.FIXED,
      rows,
    })
  const share = (parts: number[]) => {
    const sum = parts.reduce((a, b) => a + b, 0)
    return parts.map((part) => Math.floor((part / sum) * width))
  }
  const pairs = (lines: [string, string, string, string][]) => {
    const widths = share([23, 27, 23, 27])
    return grid(
      widths,
      lines.map(
        ([a, b, c, d]) =>
          new TableRow({
            cantSplit: true,
            children: [
              cell(a, widths[0], { bold: true, shade: 'F2F2F2' }),
              cell(b, widths[1]),
              cell(c, widths[2], { bold: true, shade: 'F2F2F2' }),
              cell(d, widths[3]),
            ],
          }),
      ),
    )
  }
  const heading = (value: string) => paragraph(value, { size: 11, bold: true, before: 220, after: 80, keepNext: true })

  // Letterhead: company on the right, title on the left, ruled underneath.
  const under = { top: none, left: none, right: none, bottom: { style: BorderStyle.SINGLE, size: 16, color: '000000' } }
  const head = share([9, 45, 46])
  const letterhead = grid(head, [
    new TableRow({
      children: [
        new TableCell({
          width: { size: head[0], type: WidthType.DXA },
          borders: under,
          verticalAlign: VerticalAlign.CENTER,
          children: [
            new Paragraph({
              bidirectional: true,
              spacing: { after: 80 },
              children: [
                new docx.ImageRun({
                  type: 'png',
                  data: image.data,
                  transformation: { width: Math.round(44 * image.ratio), height: 44 },
                }),
              ],
            }),
          ],
        }),
        new TableCell({
          width: { size: head[1], type: WidthType.DXA },
          borders: under,
          verticalAlign: VerticalAlign.CENTER,
          children: [paragraph(COMPANY, { size: 13, bold: true }), paragraph(COMPANY_DEPARTMENT, { size: 9, color: '444444' })],
        }),
        new TableCell({
          width: { size: head[2], type: WidthType.DXA },
          borders: under,
          verticalAlign: VerticalAlign.CENTER,
          children: [
            paragraph(doc.title, { size: 16, bold: true, align: AlignmentType.END }),
            ...(doc.subtitle ? [paragraph(doc.subtitle, { size: 10.5, align: AlignmentType.END })] : []),
          ],
        }),
      ],
    }),
  ])

  const { columns, rows } = doc.table
  const widths = share(columns.map((column) => column.width))
  const size = columns.length > 8 ? 8 : 9
  const list = grid(widths, [
    new TableRow({
      tableHeader: true,
      cantSplit: true,
      children: columns.map((column, i) => cell(column.header, widths[i], { size, bold: true, shade: 'E5E5E5', center: true })),
    }),
    ...rows.map(
      (row) =>
        new TableRow({
          cantSplit: true,
          children: row.map((value, i) => cell(value, widths[i], { size, bold: i === 0, center: columns[i].compact })),
        }),
    ),
  ])

  const signatureWidths = share((doc.signatures ?? []).map(() => 1))
  const file = new docx.Document({
    creator: COMPANY,
    title: doc.title,
    styles: { default: { document: { run: { font: 'Arial' } } } },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: PORTRAIT_WIDTH,
              height: LANDSCAPE_WIDTH,
              orientation: landscape ? docx.PageOrientation.LANDSCAPE : docx.PageOrientation.PORTRAIT,
            },
            margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN },
          },
        },
        footers: {
          default: new docx.Footer({
            children: [
              new Paragraph({
                bidirectional: true,
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    size: 16,
                    color: '6B7280',
                    rightToLeft: true,
                    children: ['صفحة ', docx.PageNumber.CURRENT, ' من ', docx.PageNumber.TOTAL_PAGES],
                  }),
                ],
              }),
            ],
          }),
        },
        children: [
          letterhead,
          paragraph('', { size: 5 }),
          pairs(pairInfo(doc.info)),
          ...(doc.sections ?? []).flatMap((section) => [
            heading(section.heading),
            ...('pairs' in section ? [pairs(section.pairs)] : section.lines.map((value) => paragraph(value, { size: 10, after: 40 }))),
          ]),
          doc.tableHeading ? heading(doc.tableHeading) : paragraph('', { size: 6 }),
          list,
          ...(doc.signatures
            ? [
                paragraph('', { size: 24 }),
                grid(signatureWidths, [
                  new TableRow({
                    cantSplit: true,
                    children: doc.signatures.map(
                      (name, i) =>
                        new TableCell({
                          width: { size: signatureWidths[i], type: WidthType.DXA },
                          borders: { top: none, bottom: none, left: none, right: none },
                          children: [
                            paragraph('............................', { align: AlignmentType.CENTER }),
                            paragraph(name, { size: 9, align: AlignmentType.CENTER }),
                          ],
                        }),
                    ),
                  }),
                ]),
              ]
            : []),
          paragraph(doc.footnote, { size: 8, color: '555555', align: AlignmentType.CENTER, before: 240 }),
        ],
      },
    ],
  })

  saveFile(
    await docx.Packer.toBlob(file),
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    fileName(doc, 'docx'),
  )
}
