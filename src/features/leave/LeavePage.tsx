import { EmployeeLink } from '@/components/ui/employee-link'
import { useDepartmentScope } from '@/lib/department-scope'
import { useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createLeaveRequest, listLeaveRequests, reviewLeaveRequest, type LeaveRequest } from '@/lib/api'
import { ApiError } from '@/lib/errors'
import { formatDate, leaveDays } from '@/lib/datetime'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/input'
import { ListExport } from '@/components/ui/export-menu'
import { PageHeader, PageShell } from '@/components/ui/page'
import { MultiDayField } from '@/components/ui/date-field'
import { Table, TableMessage, TableSection, Td, TdActions, Th, ThActions, Tr } from '@/components/ui/table'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

const STATUS = {
  approved: { label: 'معتمدة', className: 'bg-success-soft text-success' },
  rejected: { label: 'مرفوضة', className: 'bg-danger-soft text-red-700' },
  pending: { label: 'بانتظار مسؤول الإدارة', className: 'bg-warning-soft text-warning' },
  department_approved: { label: 'بانتظار الموارد البشرية', className: 'bg-info-soft text-info' },
}

/** "الأحد، ٣ يناير ٢٠٢٧ — الثلاثاء، ٥ يناير ٢٠٢٧" for a period, or each day separated by "، " for separate days. */
function describeDays(row: LeaveRequest): string {
  if (row.days?.length) return row.days.map(formatDate).join(' · ')
  return row.startDate === row.endDate
    ? formatDate(row.startDate)
    : `${formatDate(row.startDate)} — ${formatDate(row.endDate)}`
}

export default function LeavePage({
  token,
  permissions,
  role,
  managesDepartments,
}: {
  token: string
  permissions: string[]
  role: string
  managesDepartments: boolean
}) {
  const departmentScope = useDepartmentScope('attendance.readAll')
  // HR, system admins and department admins decide; the backend limits a department admin to their own staff.
  // Two steps: a department admin answers first for their staff; HR or a system admin gives the final answer.
  const canDecideFinally = role === 'ADMIN' || role === 'HR'
  const canReview = canDecideFinally || managesDepartments
  const waitsForMe = (row: LeaveRequest) =>
    !myIds.has(row.id) &&
    (canDecideFinally ? row.status === 'pending' || row.status === 'department_approved' : row.status === 'pending')
  const canViewAll = canReview || role === 'HR' || managesDepartments
  const canSubmitForOthers = permissions.includes('attendance.justificationManage')
  const [days, setDays] = useState<string[]>([])
  const [reason, setReason] = useState('')
  const [employeeCode, setEmployeeCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [deciding, setDeciding] = useState<{
    row: LeaveRequest
    status: 'approved' | 'rejected'
  } | null>(null)
  const [note, setNote] = useState('')
  const [asking, setAsking] = useState(false)
  const client = useQueryClient()
  const mine = useQuery({
    queryKey: ['leave', 'mine'],
    queryFn: () => listLeaveRequests(token),
  })
  const all = useQuery({
    queryKey: ['leave', 'all'],
    queryFn: () => listLeaveRequests(token, true),
    enabled: canViewAll,
  })
  const refresh = () => client.invalidateQueries({ queryKey: ['leave'] })
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      await createLeaveRequest(token, {
        days,
        reason: reason.trim(),
        ...(canSubmitForOthers && employeeCode.trim() ? { employeeCode: employeeCode.trim() } : {}),
      })
      setDays([])
      setReason('')
      setEmployeeCode('')
      setAsking(false)
      await refresh()
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 404 && employeeCode.trim()
          ? 'لم يتم العثور على موظف نشط بهذا الكود. تحقق من كود الموظف وحاول مرة أخرى.'
          : err instanceof ApiError && err.status === 403
            ? 'لا تملك صلاحية تقديم طلب إجازة لموظف آخر.'
            : 'تعذر إرسال طلب الإجازة. تحقق من البيانات وحاول مرة أخرى.',
      )
    } finally {
      setBusy(false)
    }
  }
  const review = async (id: number, status: 'approved' | 'rejected') => {
    setError('')
    setBusy(true)
    try {
      await reviewLeaveRequest(token, id, status, note)
      setDeciding(null)
      setNote('')
      await refresh()
    } catch {
      setError('تعذر تسجيل القرار. قد يكون الطلب قد تمت مراجعته أو لا تملك صلاحية مراجعته.')
    } finally {
      setBusy(false)
    }
  }
  // Nobody decides their own request; those stay in the list without buttons.
  const myIds = new Set((mine.data ?? []).map(({ id }) => id))
  const list = (title: string, query: typeof mine, showEmployee: boolean, allowReview: boolean) => {
    const data = query.data ?? []
    const columns = 4 + (showEmployee ? 1 : 0) + (allowReview ? 1 : 0)
    return (
      <section className="flex min-w-0 flex-col gap-2.5">
        <h2 className="m-0 text-base font-bold">{title}</h2>
        <TableSection>
          <Table compact className={showEmployee ? 'min-w-[860px]' : 'min-w-[680px]'}>
            <thead>
              <tr>
                <Th>الأيام</Th>
                {showEmployee && <Th>الموظف</Th>}
                <Th>السبب</Th>
                <Th>الحالة</Th>
                <Th>رد المراجِع</Th>
                {allowReview && <ThActions>إجراءات</ThActions>}
              </tr>
            </thead>
            <tbody>
              {query.isLoading ? (
                <TableMessage colSpan={columns}>جارٍ التحميل…</TableMessage>
              ) : query.isError ? (
                <TableMessage colSpan={columns}>
                  <span role="alert" className="text-red-700">
                    تعذر تحميل الطلبات.
                  </span>
                </TableMessage>
              ) : data.length === 0 ? (
                <TableMessage colSpan={columns}>لا توجد طلبات.</TableMessage>
              ) : (
                data.map((row) => {
                  const status = STATUS[row.status as keyof typeof STATUS] ?? STATUS.pending
                  const picked = leaveDays(row)
                  const days = picked.length
                  return (
                    <Tr key={row.id}>
                      <Td className="whitespace-nowrap">
                        <div className="flex items-center gap-3">
                          <span
                            aria-label={days === 1 ? 'يوم واحد' : `${days} أيام`}
                            className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-neutral-900 text-white"
                          >
                            <span className="text-lg font-bold leading-none tabular-nums">
                              {days.toLocaleString('ar-EG')}
                            </span>
                            <span className="mt-0.5 text-[11px] leading-none text-white/80">
                              {days === 1 ? 'يوم' : days === 2 ? 'يومان' : days <= 10 ? 'أيام' : 'يومًا'}
                            </span>
                          </span>
                          <span className="min-w-0">
                            {row.days?.length ? (
                              <span className="flex max-w-[260px] flex-wrap gap-1">
                                {picked.map((day) => (
                                  <span
                                    key={day}
                                    className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-[12px] font-semibold text-foreground"
                                  >
                                    {formatDate(day)}
                                  </span>
                                ))}
                              </span>
                            ) : (
                              <>
                                <span className="block font-semibold text-foreground">{formatDate(row.startDate)}</span>
                                {row.endDate !== row.startDate && (
                                  <span className="block text-xs text-muted">حتى {formatDate(row.endDate)}</span>
                                )}
                              </>
                            )}
                          </span>
                        </div>
                      </Td>
                      {showEmployee && (
                        <Td>
                          <EmployeeLink id={row.userId} className="block w-fit font-semibold text-foreground">
                            {row.employeeName ?? `رقم الموظف ${row.userId}`}
                          </EmployeeLink>
                          {row.employeeCode && <span className="block text-xs text-muted">{row.employeeCode}</span>}
                        </Td>
                      )}
                      <Td className="max-w-[280px] [overflow-wrap:anywhere]">{row.reason}</Td>
                      <Td>
                        <span
                          className={cn(
                            'inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-[13px] font-semibold',
                            status.className,
                          )}
                        >
                          {status.label}
                        </span>
                      </Td>
                      <Td className="max-w-[260px] [overflow-wrap:anywhere]">
                        {!row.departmentReviewerName && !row.reviewerName ? (
                          <span className="text-muted">—</span>
                        ) : (
                          <div className="grid gap-1.5">
                            {row.departmentReviewerName && (
                              <span className="block">
                                <span className="block text-xs text-muted">
                                  مسؤول الإدارة ·{' '}
                                  <EmployeeLink id={row.departmentReviewedBy} anyDepartment>
                                    {row.departmentReviewerName}
                                  </EmployeeLink>
                                </span>
                                {row.departmentNote ||
                                  (row.status === 'rejected' && !row.reviewerName ? 'رفض' : 'وافق')}
                              </span>
                            )}
                            {row.reviewerName && (
                              <span className="block">
                                <span className="block text-xs text-muted">الموارد البشرية ·{' '}
                                  <EmployeeLink id={row.reviewedBy} anyDepartment>
                                    {row.reviewerName}
                                  </EmployeeLink></span>
                                {row.reviewNote || (row.status === 'approved' ? 'اعتماد نهائي' : 'رفض')}
                              </span>
                            )}
                          </div>
                        )}
                      </Td>
                      {allowReview && (
                        <TdActions>
                          {waitsForMe(row) && (
                            <div className="flex justify-end gap-2">
                              <Button
                                size="sm"
                                variant="primary"
                                disabled={busy}
                                onClick={() => {
                                  setNote('')
                                  setDeciding({ row, status: 'approved' })
                                }}
                              >
                                موافقة
                              </Button>
                              <Button
                                size="sm"
                                disabled={busy}
                                onClick={() => {
                                  setNote('')
                                  setDeciding({ row, status: 'rejected' })
                                }}
                              >
                                رفض
                              </Button>
                            </div>
                          )}
                        </TdActions>
                      )}
                    </Tr>
                  )
                })
              )}
            </tbody>
          </Table>
        </TableSection>
      </section>
    )
  }

  return (
    <PageShell>
      <PageHeader
        title="الإجازات"
        scope={departmentScope}
        subtitle="قدّم طلب إجازة وتابع حالة مراجعته."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              fullOnMobile
              onClick={() => {
                setError('')
                setAsking(true)
              }}
            >
              <Plus />
              طلب إجازة
            </Button>
            <ListExport
              title={canViewAll ? 'طلبات الإجازات' : 'طلبات إجازاتي'}
              filters={[]}
              columns={[
                {
                  header: 'الأيام المطلوبة',
                  value: (row: LeaveRequest) => describeDays(row),
                  width: 40,
                },
                {
                  header: 'عدد الأيام',
                  value: (row: LeaveRequest) => leaveDays(row).length,
                  width: 8,
                  compact: true,
                },
                ...(canViewAll
                  ? [
                      {
                        header: 'الموظف',
                        value: (row: LeaveRequest) => row.employeeName ?? `رقم الموظف ${row.userId}`,
                        width: 22,
                      },
                    ]
                  : []),
                { header: 'السبب', value: (row) => row.reason, width: 34 },
                {
                  header: 'الحالة',
                  value: (row) => STATUS[row.status].label,
                  width: 18,
                  compact: true,
                },
                {
                  header: 'ملاحظة المراجِع',
                  value: (row) =>
                    [
                      row.departmentReviewerName &&
                        `مسؤول الإدارة ${row.departmentReviewerName}: ${row.departmentNote || 'وافق'}`,
                      row.reviewerName &&
                        `الموارد البشرية ${row.reviewerName}: ${row.reviewNote || (row.status === 'approved' ? 'اعتماد نهائي' : 'رفض')}`,
                    ]
                      .filter(Boolean)
                      .join(' — '),
                  width: 30,
                },
              ]}
              load={() => listLeaveRequests(token, canViewAll)}
              onError={(err, fallback) => setError(err instanceof ApiError ? err.message : fallback)}
            />
          </div>
        }
      />
      {error && !asking && (
        <p role="alert" className="m-0 rounded-[10px] bg-danger-soft p-3 text-sm text-red-700">
          {error}
        </p>
      )}
      <Dialog
        open={asking}
        onOpenChange={(open) => {
          if (!busy) setAsking(open)
        }}
      >
        <DialogContent>
          <form onSubmit={submit}>
            <DialogHeader>
              <DialogTitle>طلب إجازة</DialogTitle>
              <DialogDescription>يصل الطلب إلى مسؤول إدارتك للموافقة عليه.</DialogDescription>
            </DialogHeader>
            <DialogBody className="grid gap-4 sm:grid-cols-2">
              <Field label="الأيام" className="sm:col-span-2">
                <MultiDayField value={days} onChange={setDays} aria-label="أيام الإجازة" />
              </Field>
              <Field label="السبب" className="sm:col-span-2">
                <textarea
                  required
                  maxLength={500}
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full rounded-[10px] border border-border bg-white p-3 text-sm text-foreground outline-none transition-[border-color,box-shadow] focus:border-neutral-900 focus:shadow-[0_0_0_2px_rgba(17,17,17,0.12)]"
                />
              </Field>
              {canSubmitForOthers && (
                <Field label="كود الموظف (اختياري؛ اتركه فارغًا لطلب إجازتك)" className="sm:col-span-2">
                  <Input maxLength={50} value={employeeCode} onChange={(e) => setEmployeeCode(e.target.value)} />
                </Field>
              )}
              {error && (
                <p role="alert" className="m-0 rounded-[10px] bg-danger-soft p-3 text-sm text-red-700 sm:col-span-2">
                  {error}
                </p>
              )}
            </DialogBody>
            <DialogFooter>
              <Button type="button" disabled={busy} onClick={() => setAsking(false)}>
                إلغاء
              </Button>
              <Button type="submit" variant="primary" disabled={busy || !reason.trim() || days.length === 0}>
                إرسال الطلب
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {list('طلباتي', mine, false, false)}
      {canViewAll && list('طلبات الإجازات', all, true, canReview)}
      <Dialog
        open={deciding !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setDeciding(null)
        }}
      >
        <DialogContent>
          {deciding && (
            <form
              onSubmit={(event) => {
                event.preventDefault()
                void review(deciding.row.id, deciding.status)
              }}
            >
              <DialogHeader>
                <DialogTitle>
                  {deciding.status === 'rejected'
                    ? 'رفض الإجازة'
                    : canDecideFinally
                      ? 'الاعتماد النهائي للإجازة'
                      : 'الموافقة وإرسالها للموارد البشرية'}
                </DialogTitle>
                <DialogDescription>
                  {deciding.row.employeeName ?? `رقم الموظف ${deciding.row.userId}`} · {describeDays(deciding.row)}
                </DialogDescription>
              </DialogHeader>
              <DialogBody className="grid gap-3">
                <p className="m-0 rounded-lg bg-hover p-3 text-sm text-foreground">{deciding.row.reason}</p>
                {deciding.row.departmentReviewerName && (
                  <p className="m-0 rounded-lg border border-border p-3 text-sm text-foreground">
                    <span className="block text-xs text-muted">
                      وافق مسؤول الإدارة · {deciding.row.departmentReviewerName}
                    </span>
                    {deciding.row.departmentNote || 'بدون ملاحظة'}
                  </p>
                )}
                <Field label={deciding.status === 'approved' ? 'ملاحظة للموظف (اختياري)' : 'سبب الرفض (اختياري)'}>
                  <textarea
                    autoFocus
                    maxLength={500}
                    rows={3}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    className="w-full rounded-[10px] border border-border bg-white p-3 text-sm text-foreground outline-none focus:border-neutral-900 focus:shadow-[0_0_0_2px_rgba(17,17,17,0.12)]"
                  />
                </Field>
              </DialogBody>
              <DialogFooter>
                <Button type="button" disabled={busy} onClick={() => setDeciding(null)}>
                  إلغاء
                </Button>
                <Button type="submit" variant={deciding.status === 'approved' ? 'primary' : 'danger'} disabled={busy}>
                  {deciding.status === 'approved' ? 'موافقة' : 'رفض'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </PageShell>
  )
}
