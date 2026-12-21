import type { Alignment, Borders, Cell, Fill } from 'exceljs'
import logo from '@/assets/logo.webp'
import {
  COMPANY,
  COMPANY_DEPARTMENT,
  fileName,
  isLandscape,
  logoPng,
  pairInfo,
  saveFile,
  type ExportDocument,
} from '@/lib/export/document'

const LINE = { style: 'thin', color: { argb: 'FFBFBFBF' } } as const
const BORDER: Partial<Borders> = { top: LINE, bottom: LINE, left: LINE, right: LINE }
const fill = (argb: string): Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } })
const FONT = { name: 'Arial', size: 10.5 }
const middle = (extra: Partial<Alignment> = {}): Partial<Alignment> => ({
  vertical: 'middle',
  horizontal: 'right',
  wrapText: true,
  readingOrder: 'rtl',
  indent: 1,
  ...extra,
})

export async function exportExcel(doc: ExportDocument): Promise<void> {
  const [{ default: ExcelJS }, image] = await Promise.all([import('exceljs'), logoPng(logo)])
  const { columns, rows } = doc.table
  const count = columns.length
  const workbook = new ExcelJS.Workbook()
  workbook.creator = COMPANY
  workbook.created = new Date()
  const sheet = workbook.addWorksheet(doc.title.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '), {
    pageSetup: {
      paperSize: 9,
      orientation: isLandscape(doc) ? 'landscape' : 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.2, footer: 0.3 },
    },
    headerFooter: { oddFooter: '&C&P / &N' },
  })
  columns.forEach(({ header, width }, index) => {
    const longest = Math.max(header.length + 4, ...rows.map((row) => String(row[index]).length + 5))
    sheet.getColumn(index + 1).width = Math.min(Math.max(longest, 10), Math.max(width * 2, 16))
  })

  // Letterhead. Column 1 is on the right: the sheet reads right to left.
  const wide = (rowNumber: number, text: string, size: number, bold: boolean, height: number) => {
    sheet.mergeCells(rowNumber, 1, rowNumber, count)
    const cell = sheet.getCell(rowNumber, 1)
    cell.value = text
    cell.font = { ...FONT, size, bold }
    cell.alignment = middle({ horizontal: 'center', indent: 0 })
    sheet.getRow(rowNumber).height = height
  }
  wide(1, COMPANY, 14, true, 26)
  wide(2, COMPANY_DEPARTMENT, 10, false, 16)
  wide(3, [doc.title, doc.subtitle].filter(Boolean).join(' — '), 16, true, 30)
  for (let column = 1; column <= count; column++) {
    sheet.getCell(3, column).border = { bottom: { style: 'medium', color: { argb: 'FF000000' } } }
  }
  const imageId = workbook.addImage({ buffer: image.data, extension: 'png' })
  sheet.addImage(imageId, { tl: { col: 0.15, row: 0.15 }, ext: { width: 52 * image.ratio, height: 52 } })

  // Info box: label, value over the rest of the row.
  let next = 5
  const box = (label: string, value: string) => {
    const name = sheet.getCell(next, 1)
    name.value = label
    name.fill = fill('FFF2F2F2')
    if (count > 2) sheet.mergeCells(next, 2, next, count)
    sheet.getCell(next, 2).value = value
    for (let column = 1; column <= count; column++) {
      sheet.getCell(next, column).border = BORDER
      sheet.getCell(next, column).font = { ...FONT, bold: column === 1 }
      sheet.getCell(next, column).alignment = middle()
    }
    sheet.getRow(next).height = 19
    next += 1
  }
  for (const [a, b, c, d] of pairInfo(doc.info)) {
    box(a, b)
    if (c) box(c, d)
  }
  next += 1

  const headerRow = next
  const style = (cell: Cell, compact: boolean) => {
    cell.border = BORDER
    cell.font = FONT
    cell.alignment = middle(compact ? { horizontal: 'center', wrapText: false, indent: 0 } : {})
  }
  columns.forEach(({ header }, index) => {
    const cell = sheet.getCell(headerRow, index + 1)
    cell.value = header
    style(cell, true)
    cell.font = { ...FONT, bold: true }
    cell.fill = fill('FFE5E5E5')
  })
  sheet.getRow(headerRow).height = 24
  rows.forEach((row, rowIndex) => {
    const line = sheet.getRow(headerRow + 1 + rowIndex)
    // Tall enough for the longest wrapped cell: Excel does not work it out for files it did not make.
    const lines = Math.max(
      ...row.map((value, index) => Math.ceil((String(value).length + 3) / (sheet.getColumn(index + 1).width ?? 10))),
    )
    line.height = 5 + 15 * lines
    row.forEach((value, index) => {
      const cell = line.getCell(index + 1)
      cell.value = value
      style(cell, columns[index].compact)
      if (index === 0) cell.font = { ...FONT, bold: true }
      if (rowIndex % 2 === 1) cell.fill = fill('FFFAFAFA')
    })
  })

  // Headings stay in view while scrolling, can be filtered, and repeat on every printed page.
  sheet.views = [{ rightToLeft: true, state: 'frozen', ySplit: headerRow, showGridLines: false }]
  sheet.autoFilter = { from: { row: headerRow, column: 1 }, to: { row: headerRow + rows.length, column: count } }
  sheet.pageSetup.printTitlesRow = `${headerRow}:${headerRow}`

  saveFile(
    await workbook.xlsx.writeBuffer(),
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    fileName(doc, 'xlsx'),
  )
}
