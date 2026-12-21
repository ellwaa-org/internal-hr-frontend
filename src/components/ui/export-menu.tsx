import { useState, type ReactNode } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { ChevronDown, FileSpreadsheet, FileText, FileType, Loader2, Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { PrintableList } from '@/components/ui/printable-list'
import { formatDate, todayIsoDate } from '@/lib/datetime'
import { buildTable, type ExportColumn, type ExportDocument } from '@/lib/export/document'
import { notify } from '@/lib/toast'

export function ExportMenuItem({
  icon,
  label,
  hint,
  onSelect,
}: {
  icon: ReactNode
  label: string
  hint: string
  onSelect: () => void
}) {
  return (
    <DropdownMenuItem onSelect={onSelect}>
      {icon}
      <div className="flex flex-col">
        <span>{label}</span>
        <span className="text-xs text-muted">{hint}</span>
      </div>
    </DropdownMenuItem>
  )
}

/** The "تصدير" button with its three file types. `children` adds page-specific choices. */
export function ExportMenu({
  onPdf,
  onWord,
  onExcel,
  busy,
  disabled,
  children,
}: {
  onPdf: () => void
  onWord: () => void
  onExcel: () => void
  busy?: boolean
  disabled?: boolean
  children?: ReactNode
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="secondary" disabled={busy || disabled} fullOnMobile>
          {busy ? <Loader2 className="animate-spin" /> : <Download />}
          تصدير
          <ChevronDown className="opacity-70" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[230px]">
        <ExportMenuItem icon={<FileText />} label="PDF" hint="طباعة أو حفظ PDF" onSelect={onPdf} />
        <ExportMenuItem icon={<FileType />} label="Word" hint="مستند قابل للتعديل" onSelect={onWord} />
        <ExportMenuItem icon={<FileSpreadsheet />} label="Excel" hint="جدول بيانات" onSelect={onExcel} />
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Exports every row that matches the current filters, as PDF, Word or Excel. */
export function ListExport<T>({
  title,
  subtitle,
  filters,
  columns,
  load,
  onError,
  children,
}: {
  title: string
  subtitle?: string
  /** Applied filters; empty values are left out. */
  filters: [label: string, value: string | false | null | undefined][]
  columns: ExportColumn<T>[]
  /** Every row that matches the filters, not only the page on screen. */
  load: () => Promise<T[]>
  onError: (error: unknown, fallback: string) => void
  children?: ReactNode
}) {
  const [busy, setBusy] = useState(false)
  const [printing, setPrinting] = useState<ExportDocument | null>(null)

  const run = async (draw: (doc: ExportDocument) => Promise<void>) => {
    setBusy(true)
    const toastId = notify.loading('جارٍ تجهيز الملف...')
    try {
      const rows = await load()
      if (rows.length === 0) {
        notify.info('لا توجد بيانات لتصديرها')
        return
      }
      const issued = formatDate(todayIsoDate())
      await draw({
        title,
        subtitle,
        info: [
          ['تاريخ الإصدار', issued],
          ['عدد السجلات', String(rows.length)],
          ...filters.flatMap(([label, value]): [string, string][] => (value ? [[label, value]] : [])),
        ],
        table: buildTable(columns, rows),
        footnote: `أُعدّ هذا المستند آلياً من نظام الموارد البشرية بتاريخ ${issued}.`,
      })
    } catch (error) {
      onError(error, 'تعذر تصدير القائمة')
    } finally {
      notify.dismiss(toastId)
      setBusy(false)
    }
  }

  const print = async (doc: ExportDocument) => {
    flushSync(() => setPrinting(doc))
    await document.querySelector<HTMLImageElement>('.print-portal img')?.decode()
    // The PDF file name comes from the document title.
    const previous = document.title
    document.title = [doc.title, doc.subtitle].filter(Boolean).join(' - ')
    window.addEventListener(
      'afterprint',
      () => {
        document.title = previous
        setPrinting(null)
      },
      { once: true },
    )
    // Not awaited: print() blocks until the dialog closes.
    window.setTimeout(() => window.print(), 200)
  }

  return (
    <>
      <ExportMenu
        busy={busy}
        onPdf={() => void run(print)}
        onWord={() => void run(async (doc) => (await import('@/lib/export/word')).exportWord(doc))}
        onExcel={() => void run(async (doc) => (await import('@/lib/export/excel')).exportExcel(doc))}
      >
        {children}
      </ExportMenu>
      {printing
        ? createPortal(
            <div className="print-portal">
              <PrintableList doc={printing} />
            </div>,
            document.body,
          )
        : null}
    </>
  )
}
