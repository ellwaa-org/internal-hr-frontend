import { useRef, useState } from 'react'
import { Download, FileSpreadsheet, Loader2, Upload } from 'lucide-react'
import { importEmployees, type ImportResult, type ImportSheetRow } from '@/lib/api'
import { saveFile } from '@/lib/export/document'
import { notify } from '@/lib/toast'
import { Button } from '@/components/ui/button'
import { DialogBody, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Table, TableSection, Td, Th, Tr } from '@/components/ui/table'

/** Sheet columns, in order: header text → field. */
const COLUMNS: [string, keyof Omit<ImportSheetRow, 'row'>, string][] = [
  ['كود الموظف', 'employeeCode', '1050'],
  ['الاسم', 'fullName', 'أحمد محمد'],
  ['الهاتف', 'phoneNumber', '01012345678'],
  ['الإدارة', 'departments', 'خدمة العملاء'],
  ['المكتب', 'offices', ''],
  ['تاريخ بداية العمل', 'hireDate', '2026-01-15'],
  ['تاريخ توقيع العقد', 'contractDate', '2026-01-15'],
  ['مدة العقد بالأشهر', 'contractMonths', '12'],
]

const FIELD_LABELS: Record<string, string> = {
  fullName: 'الاسم',
  phoneNumber: 'الهاتف',
  departments: 'الإدارة',
  offices: 'المكتب',
  hireDate: 'بداية العمل',
  contractDate: 'توقيع العقد',
  contractMonths: 'مدة العقد',
}

const ACTION: Record<ImportResult['rows'][number]['action'], { label: string; className: string }> = {
  create: { label: 'جديد', className: 'bg-success-soft text-success' },
  update: { label: 'تحديث', className: 'bg-info-soft text-info' },
  unchanged: { label: 'بلا تغيير', className: 'bg-[#f4f4f5] text-muted' },
  error: { label: 'مشكلة', className: 'bg-danger-soft text-danger' },
}

const show = (v: unknown) => (Array.isArray(v) ? v.join('، ') : v == null || v === '' ? '—' : String(v))

/** A cell as text; Excel dates become YYYY-MM-DD. */
function cellText(value: unknown): string {
  if (value == null) return ''
  if (value instanceof Date) {
    // Excel keeps dates at midnight UTC.
    return value.toISOString().slice(0, 10)
  }
  if (typeof value === 'object') {
    const v = value as { text?: string; result?: unknown; richText?: { text: string }[] }
    if (v.richText) return v.richText.map((part) => part.text).join('')
    if (v.text !== undefined) return String(v.text)
    if (v.result !== undefined) return cellText(v.result)
  }
  return String(value).trim()
}

async function downloadTemplate(departments: string[], offices: string[]) {
  const { default: ExcelJS } = await import('exceljs')
  const book = new ExcelJS.Workbook()
  const sheet = book.addWorksheet('الموظفون', { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }] })
  sheet.columns = COLUMNS.map(([header]) => ({ header, width: 22 }))
  sheet.getRow(1).font = { bold: true }
  sheet.addRow(COLUMNS.map(([, , example]) => example))
  for (const c of [6, 7]) sheet.getColumn(c).numFmt = 'yyyy-mm-dd'
  const lists = book.addWorksheet('القوائم', { views: [{ rightToLeft: true }] })
  lists.columns = [
    { header: 'الإدارات', width: 30 },
    { header: 'المكاتب', width: 30 },
  ]
  lists.getRow(1).font = { bold: true }
  for (let i = 0; i < Math.max(departments.length, offices.length); i++) lists.addRow([departments[i] ?? '', offices[i] ?? ''])
  const data = await book.xlsx.writeBuffer()
  saveFile(data, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'قالب بيانات الموظفين.xlsx')
}

async function readSheet(file: File): Promise<ImportSheetRow[]> {
  const { default: ExcelJS } = await import('exceljs')
  const book = new ExcelJS.Workbook()
  await book.xlsx.load(await file.arrayBuffer())
  const sheet = book.worksheets[0]
  if (!sheet) throw new Error('الملف لا يحتوي على أوراق.')
  const header = (sheet.getRow(1).values as unknown[]).map(cellText)
  const positions = COLUMNS.map(([title, field]) => [field, header.findIndex((h) => h === title)] as const)
  const missing = COLUMNS.filter(([title]) => !header.includes(title)).map(([title]) => title)
  if (missing.includes('كود الموظف')) throw new Error('عمود «كود الموظف» غير موجود في الصف الأول. استخدم القالب.')
  const rows: ImportSheetRow[] = []
  sheet.eachRow((row, number) => {
    if (number === 1) return
    const values = row.values as unknown[]
    const item: ImportSheetRow = { row: number }
    for (const [field, index] of positions) if (index > 0) item[field] = cellText(values[index])
    if (Object.entries(item).some(([k, v]) => k !== 'row' && v)) rows.push(item)
  })
  return rows
}

export function EmployeeImportDialog({
  token,
  departments,
  offices,
  onSaved,
}: {
  token: string
  departments: string[]
  offices: string[]
  onSaved: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [fileName, setFileName] = useState('')
  const [rows, setRows] = useState<ImportSheetRow[]>([])
  const [result, setResult] = useState<ImportResult | null>(null)
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)

  const pick = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    setResult(null)
    setSaved(false)
    try {
      const read = await readSheet(file)
      if (!read.length) throw new Error('لا توجد صفوف بعد صف العناوين.')
      setFileName(file.name)
      setRows(read)
      setResult(await importEmployees(token, read, false))
    } catch (err) {
      notify.error('تعذر قراءة الملف', err instanceof Error ? err.message : undefined)
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  const save = async () => {
    setBusy(true)
    try {
      const done = await importEmployees(token, rows, true)
      setResult(done)
      setSaved(true)
      notify.success(`تم حفظ ${done.summary.saved} صفًا`, done.summary.error ? `${done.summary.error} صفوف بها مشاكل لم تُحفظ.` : undefined)
      onSaved()
    } catch (err) {
      notify.error('تعذر الحفظ', err instanceof Error ? err.message : undefined)
    } finally {
      setBusy(false)
    }
  }

  const toSave = result ? result.summary.create + result.summary.update : 0

  return (
    <>
      <DialogHeader>
        <DialogTitle>رفع بيانات الموظفين</DialogTitle>
        <DialogDescription>
          حمّل القالب واملأه ثم ارفعه. يُطابَق كل صف بكود الموظف: الكود الجديد يُضاف (كلمة المرور 4444)، والموجود تُحدَّث خاناته المملوءة فقط. لا يُحفظ شيء قبل المراجعة.
        </DialogDescription>
      </DialogHeader>
      <DialogBody className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={() => void downloadTemplate(departments, offices)}>
            <Download />
            تحميل القالب
          </Button>
          <Button type="button" variant="primary" disabled={busy} onClick={() => input.current?.click()}>
            {busy && !result ? <Loader2 className="animate-spin" /> : <Upload />}
            {fileName ? 'رفع ملف آخر' : 'رفع الملف'}
          </Button>
          <input ref={input} type="file" accept=".xlsx" hidden onChange={(e) => void pick(e.target.files?.[0])} />
          {fileName && (
            <span className="flex items-center gap-1 text-sm text-muted">
              <FileSpreadsheet className="h-4 w-4" />
              {fileName}
            </span>
          )}
        </div>

        {result && (
          <>
            <div className="flex flex-wrap gap-2 text-sm">
              {(['create', 'update', 'unchanged', 'error'] as const).map((a) => (
                <span key={a} className={`rounded-full px-2.5 py-0.5 font-semibold ${ACTION[a].className}`}>
                  {ACTION[a].label}: {result.summary[a]}
                </span>
              ))}
              {saved && <span className="rounded-full bg-success-soft px-2.5 py-0.5 font-semibold text-success">تم الحفظ: {result.summary.saved}</span>}
            </div>
            <TableSection>
              <Table compact className="min-w-[640px]">
                <thead>
                  <tr>
                    <Th>الصف</Th>
                    <Th>الموظف</Th>
                    <Th>الحالة</Th>
                    <Th>التفاصيل</Th>
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((r) => (
                    <Tr key={r.row}>
                      <Td className="text-muted">{r.row}</Td>
                      <Td>
                        <div className="font-semibold">{r.fullName || '—'}</div>
                        <div className="text-xs text-muted">{r.employeeCode || '—'}</div>
                      </Td>
                      <Td>
                        <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${ACTION[r.action].className}`}>
                          {saved && r.saved ? 'حُفظ' : ACTION[r.action].label}
                        </span>
                      </Td>
                      <Td className="text-xs">
                        {r.errors.length ? (
                          <ul className="m-0 list-disc ps-4 text-danger">
                            {r.errors.map((e) => (
                              <li key={e}>{e}</li>
                            ))}
                          </ul>
                        ) : r.action === 'unchanged' ? (
                          <span className="text-muted">لا يوجد تغيير</span>
                        ) : (
                          <ul className="m-0 list-none p-0">
                            {Object.entries(r.changes).map(([field, c]) => (
                              <li key={field}>
                                <span className="text-muted">{FIELD_LABELS[field] ?? field}: </span>
                                {r.action === 'update' && <span className="text-muted line-through">{show(c.from)}</span>}
                                {r.action === 'update' && ' ← '}
                                <span className="font-semibold">{show(c.to)}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </TableSection>
          </>
        )}
      </DialogBody>
      {result && !saved && (
        <DialogFooter>
          <Button type="button" variant="primary" disabled={busy || toSave === 0} onClick={() => void save()}>
            {busy ? <Loader2 className="animate-spin" /> : null}
            {toSave ? `حفظ ${toSave} صفوف` : 'لا يوجد ما يُحفظ'}
          </Button>
        </DialogFooter>
      )}
    </>
  )
}
