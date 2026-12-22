import { useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { FileSpreadsheet, Loader2, Trash2, Upload } from 'lucide-react'
import {
  deletePayslipMonth,
  getPayslipFields,
  getPayslipMonths,
  getPayslips,
  uploadPayslips,
  type Payslip,
  type PayslipSheetRow,
  type PayslipUpload,
} from '@/lib/api'
import { isUnauthorizedError } from '@/lib/errors'
import { notify } from '@/lib/toast'
import { monthLabel } from '@/features/reports/report-format'
import { PageHeader, PageShell } from '@/components/ui/page'
import { Button } from '@/components/ui/button'
import { EmployeeLink } from '@/components/ui/employee-link'
import { ListExport } from '@/components/ui/export-menu'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Table, TableMessage, TableSection, Td, Th, Tr } from '@/components/ui/table'
import { PayslipCard } from '@/features/payroll/PayslipCard'
import { money } from '@/features/payroll/money'
import { readPayrollSheet } from '@/features/payroll/sheet'

const errText = (err: unknown, fallback: string) => (err instanceof Error && err.message ? err.message : fallback)

/** The last few months and the next one, newest first. */
function monthChoices(): string[] {
  const now = new Date()
  const out: string[] = []
  for (let i = 1; i >= -6; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1)
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
  }
  return out
}

function UploadDialog({ token, onDone }: { token: string; onDone: (month: string) => void }) {
  const choices = useMemo(() => monthChoices(), [])
  const [month, setMonth] = useState(choices[1])
  const [rows, setRows] = useState<PayslipSheetRow[] | null>(null)
  const [fileName, setFileName] = useState('')
  const [preview, setPreview] = useState<PayslipUpload | null>(null)
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  const check = async (sheetRows: PayslipSheetRow[], m: string) => {
    setBusy(true)
    try {
      setPreview(await uploadPayslips(token, m, sheetRows, false))
    } catch (err) {
      notify.error('تعذر فحص الشيت', errText(err, ''))
    } finally {
      setBusy(false)
    }
  }

  const pick = async (file: File) => {
    setBusy(true)
    setPreview(null)
    try {
      const sheet = await readPayrollSheet(file)
      setFileName(`${file.name} · ورقة ${sheet.sheetName}`)
      setRows(sheet.rows)
      await check(sheet.rows, month)
    } catch (err) {
      notify.error('تعذر قراءة الملف', errText(err, ''))
      setBusy(false)
    }
  }

  const save = async () => {
    if (!rows) return
    setBusy(true)
    try {
      const done = await uploadPayslips(token, month, rows, true)
      notify.success(`تم حفظ ${done.summary.saved} مفردات مرتب لشهر ${monthLabel(month)}`)
      onDone(month)
    } catch (err) {
      notify.error('تعذر الحفظ', errText(err, ''))
    } finally {
      setBusy(false)
    }
  }

  const bad = preview?.rows.filter((r) => r.problems.length) ?? []
  return (
    <>
      <DialogHeader>
        <DialogTitle>رفع شيت المرتبات</DialogTitle>
        <DialogDescription>
          ارفع ملف المرتبات كما هو. يُقرأ من الورقة التي بها عمود "Emp. Code"، ويُربط كل سطر بالموظف عن طريق الكود.
        </DialogDescription>
      </DialogHeader>
      <DialogBody className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={month}
            onValueChange={(m) => {
              setMonth(m)
              if (rows) void check(rows, m)
            }}
          >
            <SelectTrigger className="min-w-[170px]" aria-label="شهر المرتب">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {choices.map((m) => (
                <SelectItem key={m} value={m}>
                  مرتب {monthLabel(m)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button type="button" variant="secondary" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? <Loader2 className="animate-spin" /> : <FileSpreadsheet />}
            {rows ? 'اختيار ملف آخر' : 'اختيار ملف Excel'}
          </Button>
          <input
            ref={input}
            type="file"
            accept=".xlsx"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void pick(f)
            }}
          />
          {fileName && <span className="text-xs text-muted">{fileName}</span>}
        </div>

        {preview && (
          <>
            <div className="flex flex-wrap gap-2 text-sm">
              <span className="rounded-full bg-success-soft px-2.5 py-1 font-semibold text-success">جاهز: {preview.summary.ready}</span>
              {preview.summary.problems > 0 && (
                <span className="rounded-full bg-danger-soft px-2.5 py-1 font-semibold text-danger">مشكلة: {preview.summary.problems} (لن تُحفظ)</span>
              )}
              {preview.summary.replacing > 0 && (
                <span className="rounded-full bg-warning-soft px-2.5 py-1 font-semibold text-warning">
                  سيحل محل {preview.summary.replacing} مرفوعة سابقًا لهذا الشهر
                </span>
              )}
            </div>
            <TableSection>
              <Table compact className="min-w-[620px]">
                <thead>
                  <tr>
                    <Th>السطر</Th>
                    <Th>الكود</Th>
                    <Th>الاسم في الشيت</Th>
                    <Th>الموظف في النظام</Th>
                    <Th>الصافي</Th>
                    <Th>الحالة</Th>
                  </tr>
                </thead>
                <tbody>
                  {[...bad, ...preview.rows.filter((r) => !r.problems.length)].map((r) => (
                    <Tr key={r.row}>
                      <Td className="text-xs text-muted">{r.row}</Td>
                      <Td className="whitespace-nowrap font-semibold" dir="ltr">
                        {r.employeeCode || '—'}
                      </Td>
                      <Td className="text-xs">{r.name}</Td>
                      <Td className="text-xs">{r.fullName ?? '—'}</Td>
                      <Td className="tabular-nums">{money(r.net)}</Td>
                      <Td className={`text-xs font-semibold ${r.problems.length ? 'text-danger' : 'text-success'}`}>
                        {r.problems.length ? r.problems.join('، ') : 'جاهز'}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </TableSection>
          </>
        )}
      </DialogBody>
      <DialogFooter>
        <Button type="button" variant="primary" disabled={busy || !preview || preview.summary.ready === 0} onClick={() => void save()}>
          {busy ? <Loader2 className="animate-spin" /> : <Upload />}
          حفظ {preview?.summary.ready ?? ''} لشهر {monthLabel(month)}
        </Button>
      </DialogFooter>
    </>
  )
}

export default function PayrollPage({ token, onUnauthorized }: { token: string; onUnauthorized: () => void }) {
  const queryClient = useQueryClient()
  const [uploading, setUploading] = useState(false)
  const [chosen, setChosen] = useState<string | null>(null)
  const [opened, setOpened] = useState<Payslip | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const fields = useQuery({ queryKey: ['payslip-fields'], queryFn: () => getPayslipFields(token), staleTime: Infinity }).data ?? []
  const months = useQuery({ queryKey: ['payslip-months'], queryFn: () => getPayslipMonths(token) })
  if (months.error && isUnauthorizedError(months.error)) onUnauthorized()
  const month = chosen ?? months.data?.[0]?.month ?? null
  const slips = useQuery({ queryKey: ['payslips', month], queryFn: () => getPayslips(token, month!), enabled: !!month })
  const rows = slips.data ?? []
  const n = (p: Payslip, key: string) => (typeof p.items[key] === 'number' ? (p.items[key] as number) : 0)
  const total = (key: string) => rows.reduce((sum, p) => sum + n(p, key), 0)

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['payslip-months'] })
    void queryClient.invalidateQueries({ queryKey: ['payslips'] })
  }

  return (
    <PageShell>
      <PageHeader
        title="مفردات المرتب"
        subtitle="ارفع شيت المرتبات كل شهر، ويرى كل موظف مفردات مرتبه في التطبيق بكود الموظف بدل إرسال الصور على واتساب."
        action={
          <div className="flex flex-wrap gap-2">
            {month && rows.length > 0 && (
              <ListExport
                title={`مفردات مرتب ${monthLabel(month)}`}
                filters={[]}
                columns={[
                  { header: 'الكود', value: (p: Payslip) => p.employeeCode, width: 12 },
                  { header: 'الموظف', value: (p: Payslip) => p.fullName, width: 26 },
                  ...fields
                    .filter((f) => f.group !== 'count' && f.group !== 'info')
                    .map((f) => ({ header: f.label, value: (p: Payslip) => p.items[f.key] ?? '', width: f.group === 'note' ? 24 : 12 })),
                ]}
                load={async () => rows}
                onError={(err, fallback) => notify.error(fallback, errText(err, ''))}
              />
            )}
            <Button type="button" variant="primary" onClick={() => setUploading(true)}>
              <Upload />
              رفع شيت المرتبات
            </Button>
          </div>
        }
      />

      {months.data && months.data.length > 0 ? (
        <div className="flex flex-wrap items-center gap-3">
          <Select value={month ?? undefined} onValueChange={setChosen}>
            <SelectTrigger className="min-w-[200px]" aria-label="الشهر">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {months.data.map((m) => (
                <SelectItem key={m.month} value={m.month}>
                  {monthLabel(m.month)} · {m.count} موظف
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {rows.length > 0 && (
            <span className="text-sm text-muted">
              إجمالي الصافي <b className="text-foreground">{money(total('net'))}</b> · المحوَّل للبنك{' '}
              <b className="text-foreground">{money(total('bank'))}</b> · الخصومات{' '}
              <b className="text-danger">{money(total('totalDeductions'))}</b>
            </span>
          )}
          <Button type="button" variant="ghost" size="sm" className="ms-auto text-danger" onClick={() => setConfirmDelete(true)}>
            <Trash2 />
            حذف هذا الشهر
          </Button>
        </div>
      ) : null}

      <TableSection>
        <Table compact className="min-w-[860px]">
          <thead>
            <tr>
              <Th>الكود</Th>
              <Th>الموظف</Th>
              <Th>الأساسي</Th>
              <Th>المستحقات</Th>
              <Th>الخصومات</Th>
              <Th>الصافي</Th>
              <Th>المحوَّل للبنك</Th>
              <Th>سبب الخصم</Th>
            </tr>
          </thead>
          <tbody>
            {months.isLoading || slips.isLoading ? (
              <TableMessage colSpan={8}>
                <Loader2 className="mx-auto h-5 w-5 animate-spin" aria-label="جارٍ التحميل" />
              </TableMessage>
            ) : rows.length === 0 ? (
              <TableMessage colSpan={8}>لم يُرفع أي شيت مرتبات بعد. اضغط "رفع شيت المرتبات".</TableMessage>
            ) : (
              rows.map((p) => (
                <Tr key={p.id} className="cursor-pointer hover:bg-hover" onClick={() => setOpened(p)}>
                  <Td className="whitespace-nowrap font-semibold" dir="ltr">
                    {p.employeeCode}
                  </Td>
                  <Td>
                    <EmployeeLink id={p.userId} className="font-semibold text-foreground">
                      {p.fullName}
                    </EmployeeLink>
                  </Td>
                  <Td className="tabular-nums">{money(p.items.basic)}</Td>
                  <Td className="tabular-nums">{money(p.items.totalEarning)}</Td>
                  <Td className="tabular-nums text-danger">{n(p, 'totalDeductions') ? money(p.items.totalDeductions) : '—'}</Td>
                  <Td className="font-semibold tabular-nums">{money(p.items.net)}</Td>
                  <Td className="tabular-nums">{money(p.items.bank)}</Td>
                  <Td className="max-w-[200px] truncate text-xs">{p.items.deductionNote ?? ''}</Td>
                </Tr>
              ))
            )}
          </tbody>
        </Table>
      </TableSection>

      <Dialog open={uploading} onOpenChange={setUploading}>
        <DialogContent size="lg">
          {uploading && (
            <UploadDialog
              token={token}
              onDone={(m) => {
                setUploading(false)
                setChosen(m)
                refresh()
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={opened !== null} onOpenChange={(o) => !o && setOpened(null)}>
        <DialogContent size="md">
          {opened && (
            <>
              <DialogHeader>
                <DialogTitle>{opened.fullName}</DialogTitle>
                <DialogDescription>
                  {opened.employeeCode} · مرتب {monthLabel(opened.month)}
                </DialogDescription>
              </DialogHeader>
              <DialogBody>
                <PayslipCard items={opened.items} fields={fields} />
              </DialogBody>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>حذف مرتبات {month ? monthLabel(month) : ''}؟</DialogTitle>
            <DialogDescription>لن يرى الموظفون مفردات مرتب هذا الشهر حتى يُرفع الشيت مرة أخرى.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="danger"
              onClick={async () => {
                if (!month) return
                try {
                  const removed = await deletePayslipMonth(token, month)
                  notify.success(`تم حذف ${removed}`)
                  setChosen(null)
                  setConfirmDelete(false)
                  refresh()
                } catch (err) {
                  notify.error('تعذر الحذف', errText(err, ''))
                }
              }}
            >
              حذف
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageShell>
  )
}
