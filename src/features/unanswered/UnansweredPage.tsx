import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, ClipboardCheck, Loader2 } from 'lucide-react'
import { getUnanswered, type UnansweredPerson } from '@/lib/api'
import { isUnauthorizedError } from '@/lib/errors'
import { useCanReviewAttendance, useDepartmentScope } from '@/lib/department-scope'
import { shiftMonth } from '@/lib/report-period'
import { counted, dayMonth, monthLabel } from '@/features/reports/report-format'

const ITEMS_W: [string, string, string, string] = ['بند واحد', 'بندان', 'بنود', 'بندًا']
import { UserReviewDialog, type ReviewDialogUser } from '@/features/employees/UserReviewDialog'
import { PageHeader, PageShell } from '@/components/ui/page'
import { Button } from '@/components/ui/button'
import { EmployeeLink } from '@/components/ui/employee-link'
import { Table, TableMessage, TableSection, Td, Th, Tr } from '@/components/ui/table'


function Cell({ days }: { days: string[] }) {
  if (!days.length) return <span className="text-muted">—</span>
  return (
    <span className="flex flex-wrap items-center gap-1">
      <span className="rounded-md bg-warning-soft px-1.5 py-0.5 text-xs font-bold text-warning">{days.length}</span>
      <span className="text-xs text-muted">{days.slice(0, 3).map(dayMonth).join('، ')}{days.length > 3 ? '…' : ''}</span>
    </span>
  )
}

function PeopleTable({
  people,
  onReview,
  canReview,
}: {
  people: UnansweredPerson[]
  onReview: (person: UnansweredPerson) => void
  canReview: (id: number) => boolean
}) {
  return (
    <Table compact className="min-w-[760px]">
      <thead>
        <tr>
          <Th>الموظف</Th>
          <Th>تأخير</Th>
          <Th>انصراف مبكر</Th>
          <Th>غياب</Th>
          <Th>إجازات</Th>
          <Th className="w-[1%]" />
        </tr>
      </thead>
      <tbody>
        {people.length === 0 ? (
          <TableMessage colSpan={6}>لا شيء بانتظار الرد 🎉</TableMessage>
        ) : (
          people.map((p) => (
            <Tr key={p.userId}>
              <Td>
                <EmployeeLink id={p.userId} className="font-semibold text-foreground">
                  {p.fullName}
                </EmployeeLink>
                <div className="text-xs text-muted">{p.employeeCode}</div>
              </Td>
              <Td><Cell days={p.late} /></Td>
              <Td><Cell days={p.early} /></Td>
              <Td><Cell days={p.absent} /></Td>
              <Td>
                {p.leave.length ? (
                  <Link to="/leave" className="text-sm font-semibold text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground">
                    {p.leave.length} طلب
                  </Link>
                ) : (
                  <span className="text-muted">—</span>
                )}
              </Td>
              <Td>
                {canReview(p.userId) && p.late.length + p.early.length + p.absent.length > 0 ? (
                  <Button type="button" size="sm" variant="secondary" onClick={() => onReview(p)}>
                    <ClipboardCheck />
                    مراجعة
                  </Button>
                ) : null}
              </Td>
            </Tr>
          ))
        )}
      </tbody>
    </Table>
  )
}

export default function UnansweredPage({ token, onUnauthorized }: { token: string; onUnauthorized: () => void }) {
  const [month, setMonth] = useState<string | undefined>(undefined)
  const [reviewing, setReviewing] = useState<ReviewDialogUser | null>(null)
  const scope = useDepartmentScope('attendance.justificationManage')
  const canReview = useCanReviewAttendance()
  const query = useQuery({
    queryKey: ['unanswered', month ?? 'current'],
    queryFn: () => getUnanswered(token, month),
  })
  if (query.error && isUnauthorizedError(query.error)) onUnauthorized()
  const data = query.data
  const shown = data?.period.month

  const review = (p: UnansweredPerson) =>
    setReviewing({ id: p.userId, fullName: p.fullName, employeeCode: p.employeeCode, absentDays: p.absent })

  return (
    <PageShell>
      <PageHeader
        title="بانتظار الرد"
        scope={scope}
        subtitle="التأخير والانصراف المبكر والغياب وطلبات الإجازة التي لم يرد عليها مسؤول الإدارة بعد. ما يبقى بلا رد عند إغلاق الشهر يُحسب على المسؤول."
        action={
          shown ? (
            <div className="flex items-center gap-1">
              <Button type="button" variant="ghost" size="sm" aria-label="الشهر السابق" onClick={() => setMonth(shiftMonth(shown, -1))}>
                <ChevronRight />
              </Button>
              <span className="min-w-[110px] text-center text-sm font-semibold">{monthLabel(shown)}</span>
              <Button type="button" variant="ghost" size="sm" aria-label="الشهر التالي" disabled={!data.period.closed} onClick={() => setMonth(shiftMonth(shown, 1))}>
                <ChevronLeft />
              </Button>
            </div>
          ) : null
        }
      />

      {query.isLoading ? (
        <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted" aria-label="جارٍ التحميل" />
      ) : query.error ? (
        <p className="text-sm text-danger">تعذر تحميل البيانات.</p>
      ) : data ? (
        <>
          <div
            className={`rounded-xl border px-4 py-3 text-sm ${data.period.closed ? (data.total ? 'border-danger/30 bg-danger-soft text-danger' : 'border-border bg-white text-muted') : 'border-border bg-white text-foreground'}`}
          >
            من {dayMonth(data.period.from)} إلى {dayMonth(data.period.to)} ·{' '}
            {data.period.closed
              ? data.total
                ? `انتهى الشهر وبقي ${counted(data.total, ITEMS_W)} بلا رد: لم يرد المسؤول.`
                : 'انتهى الشهر ولم يبقَ شيء بلا رد.'
              : `${counted(data.total, ITEMS_W)} بانتظار الرد.`}
          </div>

          {data.departments.map((d) => (
            <section key={d.id} className="flex flex-col gap-2">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h2 className="m-0 text-base font-bold">{d.name}</h2>
                <span className="text-xs text-muted">
                  المسؤول: {d.admins.length ? d.admins.map((a) => a.fullName).join('، ') : 'لا يوجد'}
                </span>
                {d.total ? <span className="rounded-full bg-warning-soft px-2 py-0.5 text-xs font-bold text-warning">{d.total}</span> : null}
              </div>
              <TableSection>
                <PeopleTable people={d.people} onReview={review} canReview={canReview} />
              </TableSection>
            </section>
          ))}

          {data.forHr.length > 0 && (
            <section className="flex flex-col gap-2">
              <div className="flex flex-wrap items-baseline gap-x-3">
                <h2 className="m-0 text-base font-bold">مسؤولو الإدارات</h2>
                <span className="text-xs text-muted">ترد عليها الموارد البشرية، فلا أحد يراجع نفسه.</span>
              </div>
              <TableSection>
                <PeopleTable people={data.forHr} onReview={review} canReview={canReview} />
              </TableSection>
            </section>
          )}
        </>
      ) : null}

      <UserReviewDialog
        open={reviewing !== null}
        onOpenChange={(open) => {
          if (!open) {
            setReviewing(null)
            void query.refetch()
          }
        }}
        token={token}
        user={reviewing}
        onUnauthorized={onUnauthorized}
      />
    </PageShell>
  )
}

