import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Paperclip } from 'lucide-react'
import {
  getMonthlyReport,
  listComplaints,
  openComplaintAttachment,
  reviewComplaint,
  type Complaint,
  type ComplaintKind,
  type ComplaintStatus,
} from '@/lib/api'
import { isUnauthorizedError } from '@/lib/errors'
import { useDepartmentScope, useSeesAllDepartments } from '@/lib/department-scope'
import { formatTime12 } from '@/lib/datetime'
import { notify } from '@/lib/toast'
import { dayMonth, monthLabel } from '@/features/reports/report-format'
import { PageHeader, PageShell } from '@/components/ui/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { EmployeeLink } from '@/components/ui/employee-link'
import { ListExport } from '@/components/ui/export-menu'
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Table, TableMessage, TableSection, Td, Th, Tr } from '@/components/ui/table'
import { KIND_LABEL, STATUS } from '@/features/complaints/labels'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

const money = (n: number | null) => (n == null ? '—' : `${n.toLocaleString('ar-EG')} ج.م`)
const what = (c: Complaint) => (c.dates?.length ? c.dates.map(dayMonth).join('، ') : c.amount != null ? money(c.amount) : '—')
const age = (iso: string) => {
  const days = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000))
  return days === 0 ? 'اليوم' : days === 1 ? 'منذ يوم' : days === 2 ? 'منذ يومين' : `منذ ${days} أيام`
}
/** The reference keeps its reading order inside Arabic text. */
const Ref = ({ value }: { value: string }) => (
  <bdi dir="ltr" className="whitespace-nowrap">
    {value}
  </bdi>
)

function StatusChip({ status }: { status: ComplaintStatus }) {
  return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-bold ${STATUS[status].className}`}>{STATUS[status].label}</span>
}

function ReviewDialog({ complaint, token, isHr, onDone }: { complaint: Complaint; token: string; isHr: boolean; onDone: () => void }) {
  const [note, setNote] = useState('')
  const [picked, setPicked] = useState<string[]>(complaint.dates ?? [])
  const [amount, setAmount] = useState(String(complaint.amount ?? ''))
  const [busy, setBusy] = useState(false)
  const days = complaint.dates ?? []
  const report = useQuery({
    queryKey: ['monthly-report', complaint.userId, complaint.month],
    queryFn: () => getMonthlyReport(token, { userId: complaint.userId, month: complaint.month }),
    enabled: days.length > 0,
  })
  const byDate = new Map((report.data?.days ?? []).map((d) => [d.date, d]))
  const waitsForDepartment = complaint.status === 'pending_department'
  const open = complaint.status === 'pending_department' || complaint.status === 'pending_hr'
  const mayDecide = open && (isHr || waitsForDepartment)

  const send = async (decision: 'confirm' | 'deny' | 'accept' | 'partial' | 'reject') => {
    if (decision === 'reject' && !note.trim()) {
      notify.error('اكتب سبب الرفض')
      return
    }
    setBusy(true)
    try {
      await reviewComplaint(token, complaint.id, {
        decision,
        note: note.trim() || undefined,
        ...(decision === 'partial' ? { acceptedDates: picked } : {}),
        ...(decision === 'accept' && complaint.kind === 'salary' && amount ? { correctedAmount: Number(amount) } : {}),
      })
      notify.success('تم إرسال الرد')
      onDone()
    } catch (err) {
      notify.error('تعذر إرسال الرد', err instanceof Error ? err.message : undefined)
    } finally {
      setBusy(false)
    }
  }

  const partial = picked.length > 0 && picked.length < days.length

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          <Ref value={complaint.ref} /> · {KIND_LABEL[complaint.kind]}
        </DialogTitle>
        <DialogDescription>
          {complaint.fullName} ({complaint.employeeCode}) · {monthLabel(complaint.month)} · {age(complaint.createdAt)}
        </DialogDescription>
      </DialogHeader>
      <DialogBody className="flex flex-col gap-3 text-sm">
        <div className="flex items-center gap-2">
          <StatusChip status={complaint.status} />
          {complaint.overdue && <span className="text-xs font-bold text-danger">متأخر في الرد</span>}
        </div>
        <div className="rounded-xl border border-border bg-[#fcfcfc] p-3">
          <div className="mb-1 text-xs text-muted">سبب التظلم</div>
          <p className="m-0 whitespace-pre-wrap">{complaint.reason}</p>
          {complaint.hasAttachment && (
            <Button type="button" size="sm" variant="ghost" className="mt-2" onClick={() => void openComplaintAttachment(token, complaint.id)}>
              <Paperclip />
              {complaint.attachmentName ?? 'المرفق'}
            </Button>
          )}
        </div>

        {days.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <div className="text-xs text-muted">
              الأيام{isHr && open ? ' (أزل علامة ما لا تقبله للقبول الجزئي)' : ''}
            </div>
            {days.map((date) => {
              const d = byDate.get(date)
              const accepted = complaint.acceptedDates?.includes(date)
              return (
                <label key={date} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2">
                  {isHr && open ? (
                    <input
                      type="checkbox"
                      checked={picked.includes(date)}
                      onChange={(e) => setPicked(e.target.checked ? [...picked, date].sort() : picked.filter((x) => x !== date))}
                    />
                  ) : null}
                  <span className="min-w-[90px] font-semibold">{dayMonth(date)}</span>
                  <span className="text-xs text-muted">
                    {report.isLoading
                      ? '…'
                      : d?.checkIn
                        ? `حضور ${formatTime12(d.checkIn)}${d.checkOut ? ` · انصراف ${formatTime12(d.checkOut)}` : ''}${d.isLate ? ' · متأخر' : ''}${d.isEarlyLeave ? ' · انصراف مبكر' : ''}`
                        : 'لا يوجد حضور مسجل'}
                  </span>
                  {complaint.acceptedDates && (
                    <span className={`ms-auto text-xs font-bold ${accepted ? 'text-success' : 'text-danger'}`}>{accepted ? 'قُبل' : 'لم يُقبل'}</span>
                  )}
                </label>
              )
            })}
          </div>
        )}
        {complaint.kind === 'salary' && (
          <div className="text-sm">
            المبلغ المطلوب: <b>{money(complaint.amount)}</b>
            {complaint.correctedAmount != null && <> · المبلغ المعتمد: <b>{money(complaint.correctedAmount)}</b></>}
          </div>
        )}

        {complaint.departmentReviewedAt && (
          <div className="rounded-xl border border-border p-3">
            <div className="text-xs text-muted">مسؤول الإدارة: {complaint.departmentReviewerName}</div>
            <div className="font-semibold">{complaint.departmentConfirmed ? 'أكّد صحة التظلم' : 'نفى صحة التظلم'}</div>
            {complaint.departmentNote && <p className="m-0 mt-1 whitespace-pre-wrap">{complaint.departmentNote}</p>}
          </div>
        )}
        {complaint.reviewedAt && (
          <div className="rounded-xl border border-border p-3">
            <div className="text-xs text-muted">الموارد البشرية: {complaint.reviewerName}</div>
            {complaint.reviewNote && <p className="m-0 mt-1 whitespace-pre-wrap">{complaint.reviewNote}</p>}
          </div>
        )}

        {mayDecide && (
          <div className="flex flex-col gap-2">
            {isHr && complaint.kind === 'salary' && (
              <label className="flex flex-col gap-1.5 text-[13px] text-muted">
                <span>المبلغ المعتمد عند القبول</span>
                <Input type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} />
              </label>
            )}
            <label className="flex flex-col gap-1.5 text-[13px] text-muted">
              <span>{isHr ? 'الرد (مطلوب عند الرفض)' : 'ملاحظة للموارد البشرية (اختياري)'}</span>
              <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
            </label>
          </div>
        )}
      </DialogBody>
      {mayDecide && (
        <DialogFooter className="flex-wrap gap-2">
          {isHr ? (
            <>
              <Button type="button" variant="primary" disabled={busy || (days.length > 0 && picked.length === 0)} onClick={() => void send(partial ? 'partial' : 'accept')}>
                {busy ? <Loader2 className="animate-spin" /> : null}
                {partial ? `قبول ${picked.length} من ${days.length} أيام` : 'قبول'}
              </Button>
              <Button type="button" variant="danger" disabled={busy} onClick={() => void send('reject')}>
                رفض
              </Button>
            </>
          ) : (
            <>
              <Button type="button" variant="primary" disabled={busy} onClick={() => void send('confirm')}>
                تأكيد صحة التظلم
              </Button>
              <Button type="button" variant="secondary" disabled={busy} onClick={() => void send('deny')}>
                نفي
              </Button>
            </>
          )}
        </DialogFooter>
      )}
    </>
  )
}

export default function ComplaintsPage({ token, onUnauthorized }: { token: string; onUnauthorized: () => void }) {
  const [status, setStatus] = useState('pending')
  const [kind, setKind] = useState('')
  const [month, setMonth] = useState('')
  const [opened, setOpened] = useState<Complaint | null>(null)
  const queryClient = useQueryClient()
  const scope = useDepartmentScope('attendance.justificationManage')
  const isHr = useSeesAllDepartments()
  const filters = { status: status || undefined, kind: kind || undefined, month: month || undefined }
  const query = useQuery({ queryKey: ['complaints', filters], queryFn: () => listComplaints(token, filters) })
  if (query.error && isUnauthorizedError(query.error)) onUnauthorized()
  const rows = query.data ?? []
  const months = [...new Set(rows.map((r) => r.month))]
  const decided = rows.filter((r) => r.status === 'accepted' || r.status === 'partially_accepted')

  return (
    <PageShell>
      <PageHeader
        title="التظلمات"
        scope={scope}
        subtitle="تظلمات الموظفين من الغياب والتأخير وخصومات المرتب. قبول التظلم يصحح الأيام تلقائيًا."
        action={
          <ListExport
            title="التظلمات"
            filters={[
              ['الحالة', status === 'pending' ? 'بانتظار الرد' : status && STATUS[status as ComplaintStatus]?.label],
              ['النوع', kind && KIND_LABEL[kind as ComplaintKind]],
              ['الشهر', month && monthLabel(month)],
            ]}
            columns={[
              { header: 'المرجع', value: (r: Complaint) => r.ref, width: 16 },
              { header: 'الموظف', value: (r: Complaint) => `${r.fullName} (${r.employeeCode})`, width: 24 },
              { header: 'الشهر', value: (r: Complaint) => monthLabel(r.month), width: 12 },
              { header: 'النوع', value: (r: Complaint) => KIND_LABEL[r.kind], width: 18 },
              { header: 'الأيام أو المبلغ', value: (r: Complaint) => what(r), width: 28 },
              { header: 'السبب', value: (r: Complaint) => r.reason, width: 36 },
              { header: 'الحالة', value: (r: Complaint) => STATUS[r.status].label, width: 18 },
              { header: 'الرد', value: (r: Complaint) => [r.departmentNote, r.reviewNote].filter(Boolean).join(' / '), width: 30 },
            ]}
            load={async () => rows}
            onError={(err, fallback) => notify.error(fallback, err instanceof Error ? err.message : undefined)}
          />
        }
      />
      <div className="flex flex-wrap gap-2">
        <Select value={status || 'all'} onValueChange={(v) => setStatus(v === 'all' ? '' : v)}>
          <SelectTrigger className="min-w-[170px] max-[720px]:w-full" aria-label="الحالة">
            <SelectValue placeholder="الحالة" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="pending">بانتظار الرد</SelectItem>
            <SelectItem value="all">كل الحالات</SelectItem>
            {Object.entries(STATUS).map(([value, s]) => (
              <SelectItem key={value} value={value}>
                {s.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={kind || 'all'} onValueChange={(v) => setKind(v === 'all' ? '' : v)}>
          <SelectTrigger className="min-w-[170px] max-[720px]:w-full" aria-label="النوع">
            <SelectValue placeholder="النوع" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الأنواع</SelectItem>
            {Object.entries(KIND_LABEL)
              .filter(([value]) => isHr || value === 'absence' || value === 'late')
              .map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
        <Select value={month || 'all'} onValueChange={(v) => setMonth(v === 'all' ? '' : v)}>
          <SelectTrigger className="min-w-[150px] max-[720px]:w-full" aria-label="الشهر">
            <SelectValue placeholder="الشهر" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الشهور</SelectItem>
            {[...new Set([month, ...months].filter(Boolean))].map((m) => (
              <SelectItem key={m} value={m}>
                {monthLabel(m)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {status !== 'pending' && rows.length > 0 && (
          <span className="flex items-center text-sm text-muted">
            {rows.length} تظلم · مقبول {decided.length} · أيام صُححت{' '}
            {decided.reduce((n, r) => n + (r.acceptedDates?.length ?? 0), 0)}
            {isHr ? ` · مبالغ معتمدة ${money(decided.reduce((n, r) => n + (r.correctedAmount ?? 0), 0))}` : ''}
          </span>
        )}
      </div>
      <TableSection>
        <Table compact className="min-w-[860px]">
          <thead>
            <tr>
              <Th>المرجع</Th>
              <Th>الموظف</Th>
              <Th>النوع</Th>
              <Th>الأيام أو المبلغ</Th>
              <Th>الحالة</Th>
              <Th>منذ</Th>
            </tr>
          </thead>
          <tbody>
            {query.isLoading ? (
              <TableMessage colSpan={6}>
                <Loader2 className="mx-auto h-5 w-5 animate-spin" aria-label="جارٍ التحميل" />
              </TableMessage>
            ) : rows.length === 0 ? (
              <TableMessage colSpan={6}>لا توجد تظلمات</TableMessage>
            ) : (
              rows.map((c) => (
                <Tr key={c.id} className="cursor-pointer hover:bg-hover" onClick={() => setOpened(c)}>
                  <Td className="font-semibold">
                    <Ref value={c.ref} />
                  </Td>
                  <Td>
                    <EmployeeLink id={c.userId} className="font-semibold text-foreground">
                      {c.fullName}
                    </EmployeeLink>
                    <div className="text-xs text-muted">
                      {c.employeeCode} · {monthLabel(c.month)}
                    </div>
                  </Td>
                  <Td>
                    {KIND_LABEL[c.kind]}
                    {c.hasAttachment && <Paperclip className="ms-1 inline h-3.5 w-3.5 text-muted" aria-label="مرفق" />}
                  </Td>
                  <Td className="max-w-[260px] text-xs">{what(c)}</Td>
                  <Td>
                    <StatusChip status={c.status} />
                  </Td>
                  <Td className={`whitespace-nowrap text-xs ${c.overdue ? 'font-bold text-danger' : 'text-muted'}`}>{age(c.createdAt)}</Td>
                </Tr>
              ))
            )}
          </tbody>
        </Table>
      </TableSection>

      <Dialog open={opened !== null} onOpenChange={(o) => !o && setOpened(null)}>
        <DialogContent size="md">
          {opened ? (
            <ReviewDialog
              key={opened.id}
              complaint={opened}
              token={token}
              isHr={isHr}
              onDone={() => {
                setOpened(null)
                void queryClient.invalidateQueries({ queryKey: ['complaints'] })
                void queryClient.invalidateQueries({ queryKey: ['complaints-waiting'] })
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </PageShell>
  )
}
