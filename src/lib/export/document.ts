/** One export, three designs: the same document is drawn as PDF, Word and Excel. */

export const COMPANY = 'اللواء للخدمات القانونية'
export const COMPANY_DEPARTMENT = 'إدارة الموارد البشرية'

export type ExportCell = string | number

export interface ExportColumn<T> {
  header: string
  value: (row: T) => ExportCell | null | undefined
  /** Share of the page width, about the number of letters to fit. Default 14. */
  width?: number
  /** Codes, times and numbers: centred and kept on one line. */
  compact?: boolean
}

export interface ExportTable {
  columns: { header: string; width: number; compact: boolean }[]
  rows: ExportCell[][]
}

export type ExportSection =
  /** Two label/value pairs on each line. */
  | { heading: string; pairs: [string, string, string, string][] }
  | { heading: string; lines: string[] }

export interface ExportDocument {
  title: string
  subtitle?: string
  /** Box under the letterhead: applied filters, dates, number of rows. */
  info: [label: string, value: string][]
  /** Shown before the table, in the monthly report. */
  sections?: ExportSection[]
  tableHeading?: string
  table: ExportTable
  /** Wide tables turn the page on its side unless this is set. */
  portrait?: boolean
  signatures?: string[]
  footnote: string
}

export function buildTable<T>(columns: ExportColumn<T>[], rows: T[], empty = '—'): ExportTable {
  return {
    columns: columns.map(({ header, width = 14, compact = false }) => ({ header, width, compact })),
    rows: rows.map((row) =>
      columns.map(({ value }) => {
        const cell = value(row)
        return cell === null || cell === undefined || cell === '' ? empty : cell
      }),
    ),
  }
}

export function isLandscape(doc: ExportDocument): boolean {
  return !doc.portrait && doc.table.columns.length > 5
}

/** Info box laid out as two label/value pairs per line. */
export function pairInfo(info: ExportDocument['info']): [string, string, string, string][] {
  const lines: [string, string, string, string][] = []
  for (let i = 0; i < info.length; i += 2) {
    const [label, value] = info[i]
    const [label2, value2] = info[i + 1] ?? ['', '']
    lines.push([label, value, label2, value2])
  }
  return lines
}

/** Safe on every system: no characters a file name cannot hold. */
export function fileName(doc: ExportDocument, extension: string): string {
  const name = [doc.title, doc.subtitle].filter(Boolean).join(' - ')
  return `${name.replace(/[\\/:*?"<>|]/g, '-')}.${extension}`
}

export function saveFile(data: BlobPart, type: string, name: string): void {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** Word and Excel cannot show WebP, so the logo is redrawn as PNG. */
export async function logoPng(src: string): Promise<{ data: ArrayBuffer; ratio: number }> {
  const image = new Image()
  image.src = src
  await image.decode()
  const canvas = document.createElement('canvas')
  // Sharp in print at its small size, without adding hundreds of kilobytes to every file.
  canvas.height = 200
  canvas.width = Math.round((200 * image.naturalWidth) / image.naturalHeight)
  const context = canvas.getContext('2d')!
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((result) => (result ? resolve(result) : reject(new Error('logo'))), 'image/png'),
  )
  return { data: await blob.arrayBuffer(), ratio: image.naturalWidth / image.naturalHeight }
}

/** The most the API gives in one request. */
const PAGE_SIZE = 500
/** Requests sent together, so a very long list does not flood the server. */
const BATCH = 4

/** Every row that matches the filters, whatever page is on screen. */
export async function loadAllPages<T>(
  loadPage: (params: { page: number; limit: number }) => Promise<{ data: T[]; totalPages: number }>,
): Promise<T[]> {
  const first = await loadPage({ page: 1, limit: PAGE_SIZE })
  const rows = [...first.data]
  for (let page = 2; page <= first.totalPages; page += BATCH) {
    const count = Math.min(BATCH, first.totalPages - page + 1)
    const results = await Promise.all(
      Array.from({ length: count }, (_, index) => loadPage({ page: page + index, limit: PAGE_SIZE })),
    )
    for (const result of results) rows.push(...result.data)
  }
  return rows
}
