import { useDepartmentScope } from '@/lib/department-scope'
import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createLeaveRequest, listLeaveRequests, reviewLeaveRequest, type LeaveRequest } from '@/lib/api'
import { ApiError } from '@/lib/errors'
import { formatDate } from '@/lib/datetime'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/input'
import { ListExport } from '@/components/ui/export-menu'
import { PageHeader, PageShell } from '@/components/ui/page'

const STATUS = {
  approved: { label: 'معتمدة', className: 'bg-success-soft text-success' },
  rejected: { label: 'مرفوضة', className: 'bg-danger-soft text-red-700' },
  pending: { label: 'قيد المراجعة', className: 'bg-warning-soft text-warning' },
}

const cardClass = 'rounded-2xl border border-border bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] max-[720px]:p-4'

export default function LeavePage({ token, permissions, role, managesDepartments }: { token: string; permissions: string[]; role: string; managesDepartments: boolean }) {
  const departmentScope = useDepartmentScope('attendance.readAll')
  const canReview = role === 'ADMIN'
  const canViewAll = canReview || role === 'HR' || managesDepartments
  const canSubmitForOthers = permissions.includes('attendance.justificationManage')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [reason, setReason] = useState('')
  const [employeeCode, setEmployeeCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const client = useQueryClient()
  const mine = useQuery({ queryKey: ['leave', 'mine'], queryFn: () => listLeaveRequests(token) })
  const all = useQuery({ queryKey: ['leave', 'all'], queryFn: () => listLeaveRequests(token, true), enabled: canViewAll })
  const refresh = () => client.invalidateQueries({ queryKey: ['leave'] })
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError(''); setBusy(true)
    try {
      await createLeaveRequest(token, { startDate, endDate, reason: reason.trim(), ...(canSubmitForOthers && employeeCode.trim() ? { employeeCode: employeeCode.trim() } : {}) })
      setStartDate(''); setEndDate(''); setReason(''); setEmployeeCode(''); await refresh()
    } catch (err) { setError(err instanceof ApiError && err.status === 404 && employeeCode.trim() ? 'لم يتم العثور على موظف نشط بهذا الكود. تحقق من كود الموظف وحاول مرة أخرى.' : err instanceof ApiError && err.status === 403 ? 'لا تملك صلاحية تقديم طلب إجازة لموظف آخر.' : 'تعذر إرسال طلب الإجازة. تحقق من البيانات وحاول مرة أخرى.') }
    finally { setBusy(false) }
  }
  const review = async (id: number, status: 'approved' | 'rejected') => {
    setError(''); setBusy(true)
    try { await reviewLeaveRequest(token, id, status); await refresh() }
    catch { setError('تعذر تسجيل القرار. قد يكون الطلب قد تمت مراجعته أو لا تملك صلاحية مراجعته.') }
    finally { setBusy(false) }
  }
  const rows = (data: LeaveRequest[], showEmployee: boolean, allowReview: boolean) =>
    data.length === 0 ? (
      <p className="m-0 mt-3 text-sm text-muted">لا توجد طلبات.</p>
    ) : (
      <ul className="m-0 mt-2 list-none divide-y divide-border p-0">
        {data.map((row) => {
          const status = STATUS[row.status as keyof typeof STATUS] ?? STATUS.pending
          return (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5 text-sm">
              <div className="min-w-0">
                <p className="m-0 font-semibold tabular-nums">
                  {row.startDate} — {row.endDate}
                </p>
                <p className="m-0 mt-1 text-muted">
                  {row.reason} {showEmployee && `· ${row.employeeName ?? `رقم الموظف ${row.userId}`}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className={cn('inline-flex items-center rounded-full px-2.5 py-1 text-[13px] font-semibold', status.className)}>
                  {status.label}
                </span>
                {allowReview && row.status === 'pending' && (
                  <>
                    <Button size="sm" variant="primary" disabled={busy} onClick={() => review(row.id, 'approved')}>
                      موافقة
                    </Button>
                    <Button size="sm" disabled={busy} onClick={() => review(row.id, 'rejected')}>
                      رفض
                    </Button>
                  </>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    )

  const list = (title: string, query: typeof mine, showEmployee: boolean, allowReview: boolean) => (
    <section className={cardClass}>
      <h2 className="m-0 text-base font-bold">{title}</h2>
      {query.isLoading ? (
        <p className="m-0 mt-3 text-sm text-muted">جارٍ التحميل…</p>
      ) : query.isError ? (
        <p role="alert" className="m-0 mt-3 text-sm text-red-700">
          تعذر تحميل الطلبات.
        </p>
      ) : (
        rows(query.data ?? [], showEmployee, allowReview)
      )}
    </section>
  )

  return (
    <PageShell>
      <PageHeader
        title="الإجازات"
        scope={departmentScope}
        subtitle="قدّم طلب إجازة وتابع حالة مراجعته."
        action={
          <ListExport
            title={canViewAll ? 'طلبات الإجازات' : 'طلبات إجازاتي'}
            filters={[]}
            columns={[
              ...(canViewAll
                ? [{ header: 'الموظف', value: (row: LeaveRequest) => row.employeeName ?? `رقم الموظف ${row.userId}`, width: 22 }]
                : []),
              { header: 'من', value: (row) => formatDate(row.startDate), width: 25, compact: true },
              { header: 'إلى', value: (row) => formatDate(row.endDate), width: 25, compact: true },
              { header: 'السبب', value: (row) => row.reason, width: 34 },
              { header: 'الحالة', value: (row) => STATUS[row.status].label, width: 18, compact: true },
            ]}
            load={() => listLeaveRequests(token, canViewAll)}
            onError={(err, fallback) => setError(err instanceof ApiError ? err.message : fallback)}
          />
        }
      />
      {error && (
        <p role="alert" className="m-0 rounded-[10px] bg-danger-soft p-3 text-sm text-red-700">
          {error}
        </p>
      )}
      <form onSubmit={submit} className={cn(cardClass, 'grid gap-4 sm:grid-cols-2')}>
        <Field label="من">
          <Input type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </Field>
        <Field label="إلى">
          <Input type="date" required min={startDate} value={endDate} onChange={(e) => setEndDate(e.target.value)} />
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
        <Button type="submit" variant="primary" fullOnMobile disabled={busy || !reason.trim()} className="w-fit">
          إرسال الطلب
        </Button>
      </form>
      {list('طلباتي', mine, false, false)}
      {canViewAll && list('طلبات الإجازات', all, true, canReview)}
    </PageShell>
  )
}
