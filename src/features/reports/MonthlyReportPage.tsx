import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ChevronDown, FileBarChart, FileSpreadsheet, FileText, Loader2, Printer, RefreshCw } from 'lucide-react'
import {
  exportMonthlyReportExcel,
  getMonthlyReport,
  getSystemSettings,
  listUsers,
  type MonthlyReport,
  type ReportDay,
  type ReportDayStatus,
} from '@/lib/api'
import { isForbiddenError, isUnauthorizedError } from '@/lib/errors'
import { formatTime12, todayIsoDate } from '@/lib/datetime'
import { monthContaining, shiftMonth } from '@/lib/report-period'
import { PrintableReport } from '@/features/reports/PrintableReport'
import {
  counted,
  DAYS_W,
  dayMonth,
  duration,
  hours,
  monthLabel,
  TASKS_W,
  TIMES_W,
  WEEKDAYS,
} from '@/features/reports/report-format'
import { queryKeys, QUERY_STALE_TIME_FREQUENT } from '@/lib/query-client'
import { notify } from '@/lib/toast'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { FiltersBar, PageHeader, PageShell } from '@/components/ui/page'
import { SearchableSelect } from '@/components/ui/searchable-select'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableMessage, TableSection, Td, Th, Tr } from '@/components/ui/table'

/* ---------- day status ---------- */

type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info'

const PILL: Record<Tone, string> = {
  neutral: 'bg-neutral-100 text-neutral-600',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-red-700',
  info: 'bg-info-soft text-info',
}

function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className={cn('inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold', PILL[tone])}>
      {children}
    </span>
  )
}

const STATUS: Record<ReportDayStatus, { label: string; tone: Tone }> = {
  present: { label: 'حاضر', tone: 'success' },
  absent: { label: 'غائب', tone: 'danger' },
  leave: { label: 'إجازة', tone: 'info' },
  weekend: { label: 'عطلة', tone: 'neutral' },
  upcoming: { label: 'لم يأتِ بعد', tone: 'neutral' },
  not_employed: { label: 'قبل التعيين', tone: 'neutral' },
}

const JUSTIFICATION: Record<string, { label: string; tone: Tone }> = {
  awaiting_reason: { label: 'بدون سبب', tone: 'neutral' },
  pending: { label: 'قيد المراجعة', tone: 'warning' },
  approved: { label: 'مقبول', tone: 'success' },
  rejected: { label: 'مرفوض', tone: 'danger' },
}

/* ---------- summary ---------- */

function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 bg-white px-4 py-3 max-[720px]:px-3">
      <span className="truncate text-xs text-muted">{label}</span>
      <span className="text-xl font-semibold leading-7 tabular-nums text-foreground">{value}</span>
      {hint ? (
        <span className="truncate text-[11px] text-neutral-400" title={hint}>
          {hint}
        </span>
      ) : null}
    </div>
  )
}

function SummaryCards({ report }: { report: MonthlyReport }) {
  const s = report.summary
  return (
    <section
      aria-label="أرقام الشهر"
      // gap-px over a border-coloured background draws hairline dividers between cells
      className="grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-border bg-border min-[1280px]:grid-cols-9"
    >
      <Stat label="نسبة الالتزام" value={`${s.commitmentRate}%`} hint={`الانضباط ${s.punctualityRate}%`} />
      <Stat label="الحضور" value={s.presentDays} hint={`من ${s.elapsedWorkingDays} يوم عمل`} />
      <Stat label="الغياب" value={s.absentDays} hint={s.absentPending ? `${s.absentPending} للمراجعة` : undefined} />
      <Stat label="الإجازات" value={s.leaveDays} />
      <Stat label="التأخير" value={s.lateCount} hint={s.lateCount ? duration(s.lateMinutes) : undefined} />
      <Stat label="الانصراف المبكر" value={s.earlyCount} hint={s.earlyCount ? duration(s.earlyMinutes) : undefined} />
      <Stat label="ساعات العمل" value={hours(s.totalWorkMinutes)} hint={`متوسط ${duration(s.avgWorkMinutes)}`} />
      <Stat label="ساعات إضافية" value={hours(s.overtimeMinutes)} />
      <Stat label="المهام الخارجية" value={s.taskCount} hint={s.taskCount ? duration(s.taskMinutes) : undefined} />
    </section>
  )
}

/** Plain-Arabic narrative of the month. Gender-neutral (nominal sentences). */
function narrative(report: MonthlyReport): string[] {
  const s = report.summary
  const p = report.period
  const [ty] = p.to.split('-')
  const lines: string[] = []

  lines.push(
    `تغطي هذه الفترة من ${dayMonth(p.from)} إلى ${dayMonth(p.to)} ${ty}${p.isCurrent ? ' (الفترة الحالية، والأرقام حتى اليوم)' : ''}.`,
  )
  lines.push(
    `بلغ عدد أيام الحضور ${counted(s.presentDays, DAYS_W)} من أصل ${counted(s.elapsedWorkingDays, DAYS_W)} عمل منقضية، بنسبة التزام ${s.commitmentRate}%` +
      (s.weekendWorkDays ? `، إضافةً إلى ${counted(s.weekendWorkDays, DAYS_W)} عمل في أيام العطلة.` : '.'),
  )
  if (s.absentDays) {
    const parts = [
      s.absentPending && `${s.absentPending} بانتظار المراجعة`,
      s.absentExcused && `${s.absentExcused} مقبول`,
      s.absentUnexcused && `${s.absentUnexcused} مرفوض`,
    ].filter(Boolean)
    lines.push(`سُجّل غياب ${counted(s.absentDays, DAYS_W)}${parts.length ? ` (${parts.join('، ')})` : ''}.`)
  } else {
    lines.push('لا توجد أيام غياب خلال الفترة.')
  }
  if (s.leaveDays) lines.push(`الإجازات المعتمدة: ${counted(s.leaveDays, DAYS_W)}.`)
  lines.push(
    s.lateCount
      ? `التأخير ${counted(s.lateCount, TIMES_W)} بإجمالي ${duration(s.lateMinutes)}${s.lateExcused ? `، قُبل التبرير في ${counted(s.lateExcused, TIMES_W)}` : ''}، ونسبة الانضباط في المواعيد ${s.punctualityRate}%.`
      : 'لا يوجد أي تأخير في الحضور.',
  )
  lines.push(
    s.earlyCount
      ? `الانصراف المبكر ${counted(s.earlyCount, TIMES_W)} بإجمالي ${duration(s.earlyMinutes)}.`
      : 'لا يوجد انصراف مبكر.',
  )
  if (s.presentDays) {
    lines.push(
      `إجمالي ساعات العمل ${duration(s.totalWorkMinutes)} بمتوسط ${duration(s.avgWorkMinutes)} يومياً` +
        (s.overtimeMinutes ? `، منها ${duration(s.overtimeMinutes)} ساعات إضافية.` : '.'),
    )
  }
  if (s.taskCount) lines.push(`المهام الخارجية: ${counted(s.taskCount, TASKS_W)} استغرقت ${duration(s.taskMinutes)}.`)
  if (s.offlineCount) lines.push(`تسجيلات بدون اتصال بالإنترنت: ${counted(s.offlineCount, TIMES_W)}.`)
  if (p.isCurrent && s.remainingWorkingDays) lines.push(`متبقٍ في الفترة ${counted(s.remainingWorkingDays, DAYS_W)} عمل.`)
  return lines
}

/* ---------- daily table ---------- */

function dayNote(day: ReportDay): ReactNode {
  const notes: ReactNode[] = []
  if (day.status === 'leave' && day.leaveReason) notes.push(day.leaveReason)
  if (day.status === 'absent') {
    const r = day.absenceReview ?? 'pending'
    notes.push(
      <span key="abs" className="inline-flex items-center gap-1.5">
        <Pill tone={JUSTIFICATION[r].tone}>{r === 'pending' ? 'بانتظار المراجعة' : JUSTIFICATION[r].label}</Pill>
        {day.absenceNote}
      </span>,
    )
  }
  if (day.lateReason) notes.push(`تأخير: ${day.lateReason}`)
  if (day.earlyReason) notes.push(`انصراف مبكر: ${day.earlyReason}`)
  if (day.isOffline) notes.push('تسجيل بدون إنترنت')
  if (!notes.length) return <span className="text-muted">—</span>
  return (
    <div className="flex flex-col gap-1 text-[13px] leading-snug text-muted">
      {notes.map((n, i) => (
        <div key={i}>{n}</div>
      ))}
    </div>
  )
}

function Times({ a, b, open }: { a: string | null; b?: string | null; open?: boolean }) {
  return (
    <div className="flex flex-col gap-0.5 tabular-nums">
      <span>{a ? formatTime12(a) : open ? <span className="text-info">لم ينصرف</span> : '—'}</span>
      {b ? <span className="text-xs text-muted">{formatTime12(b)}</span> : null}
    </div>
  )
}

function DailyTable({ days }: { days: ReportDay[] }) {
  return (
    <TableSection>
      <Table>
        <thead>
          <tr>
            <Th>اليوم</Th>
            <Th>الحالة</Th>
            <Th>المكتب</Th>
            <Th>الحضور</Th>
            <Th>الانصراف</Th>
            <Th>ساعات العمل</Th>
            <Th>التأخير</Th>
            <Th>الانصراف المبكر</Th>
            <Th>المهام الخارجية</Th>
            <Th className="min-w-[200px]">ملاحظات</Th>
          </tr>
        </thead>
        <tbody>
          {days.length === 0 ? (
            <TableMessage colSpan={10}>لا توجد أيام في هذه الفترة</TableMessage>
          ) : (
            days.map((day) => {
              const status = STATUS[day.status]
              const quiet = day.status === 'weekend' || day.status === 'upcoming' || day.status === 'not_employed'
              const present = day.status === 'present'
              return (
                <Tr key={day.date} className={cn(quiet && 'bg-neutral-50/60 text-muted')}>
                  <Td className="whitespace-nowrap">
                    <div className="flex flex-col">
                      <span className={cn('font-semibold', quiet ? 'text-muted' : 'text-foreground')}>{WEEKDAYS[day.weekday]}</span>
                      <span className="text-xs text-muted tabular-nums">{dayMonth(day.date)}</span>
                    </div>
                  </Td>
                  <Td>
                    <Pill tone={status.tone}>{status.label}</Pill>
                  </Td>
                  <Td className="max-w-[180px] truncate text-muted" title={day.officeName ?? undefined}>
                    {day.officeName ?? '—'}
                  </Td>
                  <Td>{present ? <Times a={day.checkIn} b={day.secondCheckIn} /> : '—'}</Td>
                  <Td>
                    {present ? (
                      <Times
                        a={day.secondCheckIn ? day.secondCheckOut : day.checkOut}
                        b={day.secondCheckIn ? day.checkOut : null}
                        open={day.stillCheckedIn}
                      />
                    ) : (
                      '—'
                    )}
                  </Td>
                  <Td className="whitespace-nowrap tabular-nums">
                    {present ? (
                      <div className="flex flex-col gap-0.5">
                        <span>{duration(day.workMinutes)}</span>
                        {day.overtimeMinutes ? <span className="text-xs text-success">+{duration(day.overtimeMinutes)} إضافي</span> : null}
                      </div>
                    ) : (
                      '—'
                    )}
                  </Td>
                  <Td className="whitespace-nowrap">
                    {day.isLate ? (
                      <div className="flex flex-col items-start gap-1">
                        <span className="tabular-nums text-warning">{duration(day.lateMinutes)}</span>
                        {day.lateStatus && JUSTIFICATION[day.lateStatus] ? (
                          <Pill tone={JUSTIFICATION[day.lateStatus].tone}>{JUSTIFICATION[day.lateStatus].label}</Pill>
                        ) : null}
                      </div>
                    ) : (
                      '—'
                    )}
                  </Td>
                  <Td className="whitespace-nowrap">
                    {day.isEarlyLeave ? (
                      <div className="flex flex-col items-start gap-1">
                        <span className="tabular-nums text-warning">{duration(day.earlyMinutes)}</span>
                        {day.earlyStatus && JUSTIFICATION[day.earlyStatus] ? (
                          <Pill tone={JUSTIFICATION[day.earlyStatus].tone}>{JUSTIFICATION[day.earlyStatus].label}</Pill>
                        ) : null}
                      </div>
                    ) : (
                      '—'
                    )}
                  </Td>
                  <Td className="max-w-[220px]">
                    {day.tasks.length ? (
                      <div className="flex flex-col gap-1 text-[13px] leading-snug">
                        {day.tasks.map((t, i) => (
                          <div key={i} className="min-w-0">
                            <div className="truncate text-foreground" title={t.address ?? t.name}>
                              {t.name}
                            </div>
                            <div className="text-xs text-muted tabular-nums">
                              {formatTime12(t.start)} · {t.end ? duration(t.minutes) : 'جارية'}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      '—'
                    )}
                  </Td>
                  <Td>{dayNote(day)}</Td>
                </Tr>
              )
            })
          )}
        </tbody>
      </Table>
    </TableSection>
  )
}

function ReportBody({ report, lines }: { report: MonthlyReport; lines: string[] }) {
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-border pb-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="m-0 text-lg font-bold text-foreground">{report.employee.fullName}</h2>
          <span className="text-sm text-muted tabular-nums">{report.employee.employeeCode}</span>
          {report.employee.departmentName ? (
            <span className="text-sm text-muted">· {report.employee.departmentName}</span>
          ) : null}
          {report.employee.offices.length ? (
            <span className="text-sm text-muted">· {report.employee.offices.join('، ')}</span>
          ) : null}
          {!report.employee.isActive ? <Pill tone="danger">موقوف</Pill> : null}
        </div>
        <span className="text-sm text-muted">
          {monthLabel(report.period.month)} · من {dayMonth(report.period.from)} إلى {dayMonth(report.period.to)}
        </span>
      </div>

      <SummaryCards report={report} />

      <section className="rounded-2xl border border-border bg-white px-5 py-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)] max-[720px]:rounded-xl max-[720px]:px-4">
        <h3 className="m-0 mb-2 text-sm font-bold text-foreground">ملخص الشهر</h3>
        <div className="flex flex-col gap-1 text-sm leading-7 text-neutral-700">
          {lines.map((line, i) => (
            <p key={i} className="m-0">
              {line}
            </p>
          ))}
        </div>
      </section>

      <div className="flex items-center justify-between">
        <h3 className="m-0 text-sm font-bold text-foreground">التفاصيل اليومية</h3>
        <span className="text-xs text-muted">{report.days.length} يوماً</span>
      </div>
      <DailyTable days={report.days} />
    </>
  )
}

/* ---------- page ---------- */

function MonthlyReportPage({ token, onUnauthorized }: { token: string; onUnauthorized: () => void }) {
  const today = useMemo(() => todayIsoDate(), [])
  // Employee + month live in the URL so other pages can deep-link (/reports?userId=17).
  const [searchParams, setSearchParams] = useSearchParams()
  const userId = searchParams.get('userId') ?? ''
  const month = searchParams.get('month') ?? ''
  const setParam = useCallback(
    (key: 'userId' | 'month', value: string) =>
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          if (value) next.set(key, value)
          else next.delete(key)
          return next
        },
        { replace: true },
      ),
    [setSearchParams],
  )
  const setUserId = (v: string) => setParam('userId', v)
  const setMonth = (v: string) => setParam('month', v)
  const [exporting, setExporting] = useState(false)

  const settingsQuery = useQuery({
    queryKey: queryKeys.settings.all,
    queryFn: () => getSystemSettings(token),
  })
  const closeDay = settingsQuery.data?.monthCloseDay ?? 28
  const currentMonth = monthContaining(today, closeDay)
  const selectedMonth = month || currentMonth
  const monthOptions = useMemo(
    () => Array.from({ length: 12 }, (_, i) => shiftMonth(currentMonth, -i)),
    [currentMonth],
  )

  const usersQuery = useQuery({
    queryKey: queryKeys.users.directory({ limit: 500 }),
    staleTime: QUERY_STALE_TIME_FREQUENT,
    queryFn: async () => {
      const first = await listUsers(token, { page: 1, limit: 100 })
      if (first.totalPages <= 1) return first.data
      const rest = await Promise.all(
        Array.from({ length: Math.min(first.totalPages, 5) - 1 }, (_, i) =>
          listUsers(token, { page: i + 2, limit: 100 }),
        ),
      )
      return [...first.data, ...rest.flatMap((p) => p.data)]
    },
  })
  const employeeOptions = useMemo(
    () =>
      (usersQuery.data ?? []).map((u) => ({
        value: String(u.id),
        label: u.fullName || `موظف #${u.id}`,
        keywords: u.employeeCode,
      })),
    [usersQuery.data],
  )

  const reportQuery = useQuery({
    queryKey: queryKeys.reports.monthly(Number(userId), selectedMonth),
    enabled: Boolean(userId) && settingsQuery.isSuccess,
    staleTime: QUERY_STALE_TIME_FREQUENT,
    queryFn: () => getMonthlyReport(token, { userId: Number(userId), month: selectedMonth }),
  })

  useEffect(() => {
    const err = reportQuery.error ?? usersQuery.error ?? settingsQuery.error
    if (!err || isForbiddenError(err)) return
    if (isUnauthorizedError(err)) {
      notify.error(err, 'انتهت الجلسة. يرجى تسجيل الدخول مرة أخرى.')
      onUnauthorized()
      return
    }
    notify.error(err, 'تعذر تحميل التقرير')
  }, [reportQuery.error, usersQuery.error, settingsQuery.error, onUnauthorized])

  const report = reportQuery.data
  const lines = useMemo(() => (report ? narrative(report) : []), [report])

  const printDocument = () => {
    if (!report) return
    // The PDF file name comes from the document title.
    const previous = document.title
    document.title = `التقرير الشهري - ${report.employee.fullName} - ${monthLabel(report.period.month)}`
    window.addEventListener('afterprint', () => (document.title = previous), { once: true })
    // Let the export menu close first; print() blocks rendering while the dialog is open.
    window.setTimeout(() => window.print(), 200)
  }

  const exportSheet = async () => {
    if (!report) return
    setExporting(true)
    const toastId = notify.loading('جارٍ تجهيز ملف Excel...')
    try {
      await exportMonthlyReportExcel(token, { userId: report.employee.id, month: report.period.month })
      notify.dismiss(toastId)
      notify.success('تم تنزيل التقرير')
    } catch (err) {
      notify.dismiss(toastId)
      if (isUnauthorizedError(err)) onUnauthorized()
      else if (!isForbiddenError(err)) notify.error(err, 'تعذر تصدير التقرير')
    } finally {
      setExporting(false)
    }
  }

  return (
    <PageShell>
      <PageHeader
        title="التقرير الشهري"
        subtitle={`ملخص شهري لكل موظف · يُغلق الشهر يوم ${closeDay} (يمكن تغييره من الإعدادات)`}
        action={
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="primary" disabled={!report || exporting} fullOnMobile>
                {exporting ? <Loader2 className="animate-spin" /> : <Printer />}
                طباعة وتصدير
                <ChevronDown className="opacity-70" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[230px]">
              <DropdownMenuItem onSelect={printDocument}>
                <FileText />
                <div className="flex flex-col">
                  <span>مستند</span>
                  <span className="text-xs text-muted">طباعة أو حفظ PDF</span>
                </div>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void exportSheet()}>
                <FileSpreadsheet />
                <div className="flex flex-col">
                  <span>جدول</span>
                  <span className="text-xs text-muted">تنزيل ملف Excel</span>
                </div>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        }
      />

      <FiltersBar>
        <SearchableSelect
          value={userId}
          onValueChange={setUserId}
          options={employeeOptions}
          placeholder={usersQuery.isLoading ? 'جارٍ تحميل الموظفين…' : 'اختر الموظف'}
          searchPlaceholder="بحث بالاسم أو الكود…"
          className="min-w-[240px] max-[720px]:w-full"
          aria-label="الموظف"
        />
        <Select value={selectedMonth} onValueChange={setMonth}>
          <SelectTrigger className="min-w-[180px] max-[720px]:w-full" aria-label="الشهر">
            <SelectValue placeholder="الشهر" />
          </SelectTrigger>
          <SelectContent>
            {monthOptions.map((m) => (
              <SelectItem key={m} value={m}>
                {monthLabel(m)}
                {m === currentMonth ? ' (الحالي)' : ''}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {userId ? (
          <Button
            type="button"
            variant="secondary"
            className="w-10 p-0"
            aria-label="تحديث"
            title="تحديث"
            onClick={() => void reportQuery.refetch()}
          >
            {reportQuery.isFetching ? <Loader2 className="animate-spin" /> : <RefreshCw />}
          </Button>
        ) : null}
      </FiltersBar>

      {!userId ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border bg-white px-6 py-16 text-center">
          <FileBarChart className="h-8 w-8 text-neutral-300" aria-hidden />
          <p className="m-0 font-semibold text-foreground">اختر موظفاً لعرض تقريره الشهري</p>
          <p className="m-0 text-sm text-muted">يظهر الملخص بالأرقام أولاً ثم تفاصيل كل يوم.</p>
        </div>
      ) : reportQuery.isLoading || !report ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-border bg-white py-16 text-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          جارٍ إعداد التقرير...
        </div>
      ) : (
        <>
          <ReportBody report={report} lines={lines} />
        </>
      )}

      {report
        ? createPortal(
            <div className="print-portal">
              <PrintableReport report={report} lines={lines} issuedOn={today} />
            </div>,
            document.body,
          )
        : null}
    </PageShell>
  )
}

export default MonthlyReportPage
