import { EmployeeLink } from '@/components/ui/employee-link'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { CalendarDays, Check, ClipboardCheck, CalendarRange, FileBarChart, Loader2, RefreshCw, X } from 'lucide-react'
import {
  exportOfficeAttendanceExcel,
  listAttendanceUsers,
  listDepartmentOptions,
  listOfficeOptions,
  officeNamesOf,
  reviewEarlyLeaveJustification,
  reviewLateJustification,
  type AttendanceRecord,
  type AttendanceUserItem,
  type AttendanceUserStatus,
  type DayStatus,
  type DepartmentOption,
  type OfficeOption,
} from '@/lib/api'
import { isForbiddenError, isUnauthorizedError } from '@/lib/errors'
import { formatTime12, startOfMonthIso, todayIsoDate, formatDate } from '@/lib/datetime'
import { monthlyReportPath } from '@/lib/report-period'
import { useSystemSettings } from '@/lib/use-system-settings'
import { useCanReviewAttendance, useDepartmentScope, useSeesAllDepartments } from '@/lib/department-scope'
import { hasPermission } from '@/lib/permissions'
import { queryKeys, QUERY_STALE_TIME_FREQUENT } from '@/lib/query-client'
import { notify } from '@/lib/toast'
import { useDialogState } from '@/lib/use-dialog-state'
import { usePagination } from '@/lib/use-pagination'
import { Button } from '@/components/ui/button'
import { DayPicker } from '@/components/ui/day-picker'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { ExcelExportDialog } from '@/components/ui/excel-export-dialog'
import {
  AttendanceCalendar,
  type AttendanceCalendarUser,
} from '@/features/attendance/AttendanceCalendar'
import { UserReviewDialog, type ReviewDialogUser } from '@/features/employees/UserReviewDialog'
import { AttendanceSummary, type AttendanceSummaryCounts } from '@/features/attendance/AttendanceSummary'
import { loadAllPages, type ExportColumn } from '@/lib/export/document'
import { DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { ExportMenuItem, ListExport } from '@/components/ui/export-menu'
import { Pagination } from '@/components/ui/pagination'
import {
  FiltersBar,
  PageHeader,
  PageShell,
  SearchField,
} from '@/components/ui/page'
import { Table, TableMessage, TableSection, Td, TdActions, Th, ThActions, Tr } from '@/components/ui/table'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

const DAY_STATUS_LABELS: Record<DayStatus, string> = {
  not_started: 'لم يبدأ',
  checked_in: 'تم الحضور',
  completed: 'تم الانصراف',
}

/** UI filter values — "present" means anyone who checked in (API has no single status for that). */
type StatusFilter = 'all' | 'present' | 'checked_in' | 'completed' | 'late' | 'early' | 'absent'

/** Filters the API cannot express — applied to the fetched page in the browser. */
const CLIENT_STATUS_FILTERS: StatusFilter[] = ['present', 'late', 'early']

const STATUS_FILTER_LABELS: Record<Exclude<StatusFilter, 'all'>, string> = {
  present: 'تم الحضور',
  checked_in: 'لم ينصرف',
  completed: 'تم الانصراف',
  late: 'متأخر',
  early: 'انصراف مبكر',
  absent: 'غائب',
}

type AttendanceRow = {
  key: string
  userId: number
  employeeName: string
  employeeCode?: string
  officeName?: string | null
  departmentName?: string | null
  date?: string
  isAbsent: boolean
  record: AttendanceRecord | null
}

function formatTime(value?: string | null): string {
  return formatTime12(value)
}

const STATUS_PILL_TONES = {
  neutral:
    'inline-flex items-center rounded-full px-2 py-1 text-xs font-semibold bg-neutral-100 text-neutral-600',
  success:
    'inline-flex items-center rounded-full px-2 py-1 text-xs font-semibold bg-success-soft text-success',
  warning:
    'inline-flex items-center rounded-full px-2 py-1 text-xs font-semibold bg-warning-soft text-warning',
  danger:
    'inline-flex items-center rounded-full px-2 py-1 text-xs font-semibold bg-danger-soft text-red-700',
  info: 'inline-flex items-center rounded-full px-2 py-1 text-xs font-semibold bg-info-soft text-info',
} as const

function StatusPill({
  tone,
  children,
}: {
  tone: 'neutral' | 'success' | 'warning' | 'danger' | 'info'
  children: ReactNode
}) {
  return <span className={STATUS_PILL_TONES[tone]}>{children}</span>
}

function dayStatusTone(status?: DayStatus): 'neutral' | 'success' | 'warning' | 'info' {
  if (status === 'completed') return 'success'
  if (status === 'checked_in') return 'info'
  if (status === 'not_started') return 'neutral'
  return 'neutral'
}

function pickOfficeRecords(item: AttendanceUserItem): AttendanceRecord[] {
  const officeRecords = item.attendance.filter((r) => r.type !== 'task')
  const pool = officeRecords.length > 0 ? officeRecords : item.attendance
  return [...pool]
    .filter((r) => Boolean(r.checkInAt) || Boolean(r.checkOutAt) || Boolean(r.dayStatus))
    .sort((a, b) => {
      const aTime = a.checkInAt || a.date || ''
      const bTime = b.checkInAt || b.date || ''
      return bTime.localeCompare(aTime)
    })
}

function itemIsAbsent(item: AttendanceUserItem): boolean {
  if (item.isAbsent === true) return true
  const records = pickOfficeRecords(item)
  if (records.length === 0) return true
  return records.every((r) => !r.checkInAt)
}

function itemIsPresent(item: AttendanceUserItem): boolean {
  return !itemIsAbsent(item) && pickOfficeRecords(item).some((r) => Boolean(r.checkInAt))
}

/** Max page size the API accepts; the summary reads the whole day in one request. */
const SUMMARY_LIMIT = 500

function summarize(items: AttendanceUserItem[], total: number): AttendanceSummaryCounts {
  const counts: AttendanceSummaryCounts = {
    total,
    present: 0,
    stillIn: 0,
    late: 0,
    pendingLate: 0,
    early: 0,
    absent: 0,
  }
  for (const item of items) {
    if (!itemIsPresent(item)) {
      counts.absent += 1
      continue
    }
    const records = pickOfficeRecords(item)
    counts.present += 1
    if (records.some((r) => r.checkInAt && !r.checkOutAt)) counts.stillIn += 1
    if (records.some((r) => r.isLate)) counts.late += 1
    if (
      records.some(
        (r) =>
          r.isLate &&
          Boolean(r.lateReason) &&
          (r.lateJustificationStatus === 'pending' || r.lateJustificationStatus == null),
      )
    )
      counts.pendingLate += 1
    if (records.some((r) => r.isEarlyLeave)) counts.early += 1
  }
  return counts
}

function buildRows(
  items: AttendanceUserItem[],
  officesById: Map<number, OfficeOption>,
  departmentsById: Map<number, DepartmentOption>,
  fallbackDate: string,
): AttendanceRow[] {
  const rows: AttendanceRow[] = []

  for (const item of items) {
    const departmentId = item.user.departmentId ?? null
    const officeName = officeNamesOf(item.user, officesById) || null
    const departmentName =
      item.user.department?.name ||
      (departmentId != null ? departmentsById.get(departmentId)?.name : null) ||
      null
    const employeeName = item.user.fullName || `موظف #${item.user.id}`
    const absent = itemIsAbsent(item)
    const records = pickOfficeRecords(item)

    if (absent || records.length === 0) {
      rows.push({
        key: `${item.user.id}-absent`,
        userId: item.user.id,
        employeeName,
        employeeCode: item.user.employeeCode,
        officeName,
        departmentName,
        date: item.from || fallbackDate,
        isAbsent: true,
        record: null,
      })
      continue
    }

    for (const record of records) {
      rows.push({
        key: `${item.user.id}-${record.id}`,
        userId: item.user.id,
        employeeName,
        employeeCode: item.user.employeeCode,
        officeName:
          record.office?.name ||
          (record.officeId != null ? officesById.get(record.officeId)?.name : null) ||
          officeName,
        departmentName,
        date: record.date || item.from || fallbackDate,
        isAbsent: false,
        record,
      })
    }
  }

  return rows
}

function resolveRowStatus(row: AttendanceRow): {
  label: string
  tone: 'neutral' | 'success' | 'warning' | 'danger' | 'info'
} {
  if (row.isAbsent || !row.record) {
    return { label: 'غائب', tone: 'danger' }
  }
  const record = row.record
  if (record.checkInAt && !record.checkOutAt) {
    return { label: 'تم الحضور', tone: 'info' }
  }
  if (record.checkOutAt || record.dayStatus === 'completed') {
    return { label: 'تم الانصراف', tone: 'success' }
  }
  if (record.dayStatus) {
    return {
      label: DAY_STATUS_LABELS[record.dayStatus],
      tone: dayStatusTone(record.dayStatus),
    }
  }
  return { label: '—', tone: 'neutral' }
}

const JUSTIFICATION_TONES: Record<string, { label: string; tone: 'neutral' | 'success' | 'warning' | 'danger' }> = {
  awaiting_reason: { label: 'بانتظار السبب', tone: 'neutral' },
  pending: { label: 'قيد المراجعة', tone: 'warning' },
  approved: { label: 'مقبول', tone: 'success' },
  rejected: { label: 'مرفوض', tone: 'danger' },
}

/** Filters the API cannot express: "present" is anyone who checked in, late and early need the records. */
function filterByStatus(items: AttendanceUserItem[], status: StatusFilter): AttendanceUserItem[] {
  if (status === 'present') return items.filter(itemIsPresent)
  if (status === 'late') return items.filter((i) => itemIsPresent(i) && pickOfficeRecords(i).some((r) => r.isLate))
  if (status === 'early') return items.filter((i) => itemIsPresent(i) && pickOfficeRecords(i).some((r) => r.isEarlyLeave))
  return items
}

function searchRows(rows: AttendanceRow[], search: string): AttendanceRow[] {
  if (!search) return rows
  const q = search.toLowerCase()
  return rows.filter(
    (row) => row.employeeName.toLowerCase().includes(q) || (row.employeeCode || '').toLowerCase().includes(q),
  )
}

function justificationText(happened?: boolean, reason?: string | null, status?: string | null): string | null {
  if (!happened && !reason) return null
  const review = JUSTIFICATION_TONES[status ?? (reason ? 'pending' : 'awaiting_reason')]
  return `${reason || 'لم يُذكر سبب'} (${review?.label ?? status})`
}

const EXPORT_COLUMNS: ExportColumn<AttendanceRow>[] = [
  { header: 'الموظف', value: (row) => row.employeeName, width: 19 },
  { header: 'الكود', value: (row) => row.employeeCode, width: 8, compact: true },
  { header: 'الإدارة', value: (row) => row.departmentName, width: 15 },
  { header: 'المكتب', value: (row) => row.officeName, width: 19 },
  { header: 'الحالة', value: (row) => resolveRowStatus(row).label, width: 11, compact: true },
  { header: 'الحضور', value: (row) => row.record?.checkInAt && formatTime(row.record.checkInAt), width: 11, compact: true },
  { header: 'الانصراف', value: (row) => row.record?.checkOutAt && formatTime(row.record.checkOutAt), width: 11, compact: true },
  {
    header: 'التأخير',
    value: ({ record }) => justificationText(record?.isLate, record?.lateReason, record?.lateJustificationStatus),
    width: 20,
  },
  {
    header: 'الانصراف المبكر',
    value: ({ record }) =>
      justificationText(record?.isEarlyLeave, record?.earlyLeaveReason, record?.earlyLeaveJustificationStatus),
    width: 20,
  },
]

/** One late / early-leave justification: reason, then a status pill or approve/reject buttons. */
function JustificationLine({
  kind,
  reason,
  status,
  needsReview,
  busyKey,
  keyPrefix,
  onReview,
}: {
  kind: string
  reason?: string | null
  status?: string | null
  needsReview: boolean
  busyKey: string | null
  keyPrefix: string
  onReview: (next: 'approved' | 'rejected') => void
}) {
  const badge = status ? JUSTIFICATION_TONES[status] : reason ? JUSTIFICATION_TONES.pending : JUSTIFICATION_TONES.awaiting_reason
  return (
    <div className="flex min-w-0 items-center gap-2">
      <div className="min-w-0 flex-1 text-[13px] leading-snug">
        <span className="text-muted">{kind}: </span>
        <span className={reason ? 'text-foreground' : 'text-muted'} title={reason || undefined}>
          {reason || 'لم يُذكر سبب'}
        </span>
      </div>
      {needsReview ? (
        <div className="flex shrink-0 gap-1">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="h-7 w-7 p-0 text-success"
            disabled={busyKey !== null}
            onClick={() => onReview('approved')}
            aria-label={`قبول ${kind}`}
            title={`قبول ${kind}`}
          >
            {busyKey === `${keyPrefix}-approved` ? <Loader2 className="animate-spin" /> : <Check />}
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="h-7 w-7 p-0 text-red-700"
            disabled={busyKey !== null}
            onClick={() => onReview('rejected')}
            aria-label={`رفض ${kind}`}
            title={`رفض ${kind}`}
          >
            {busyKey === `${keyPrefix}-rejected` ? <Loader2 className="animate-spin" /> : <X />}
          </Button>
        </div>
      ) : badge ? (
        <span className="shrink-0">
          <StatusPill tone={badge.tone}>{badge.label}</StatusPill>
        </span>
      ) : null}
    </div>
  )
}

function apiStatusForFilter(filter: StatusFilter): AttendanceUserStatus | undefined {
  if (filter === 'checked_in') return 'checked_in'
  if (filter === 'completed') return 'completed'
  if (filter === 'absent') return 'absent'
  // all/present/late/early: no API status — filtered client-side
  return undefined
}

function AttendancePage({
  token,
  permissions,
  onUnauthorized,
}: {
  token: string
  permissions: string[]
  onUnauthorized: () => void
}) {
  const departmentScope = useDepartmentScope('attendance.readAll')
  const seesAllDepartments = useSeesAllDepartments()
  const queryClient = useQueryClient()
  const today = useMemo(() => todayIsoDate(), [])
  const pagination = usePagination()
  const { page, limit, setPage } = pagination
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState(today)
  const [status, setStatus] = useState<StatusFilter>('all')
  const [officeId, setOfficeId] = useState<'all' | string>('all')
  const [departmentId, setDepartmentId] = useState<'all' | string>('all')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [exportOpen, setExportOpen] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [selectedUser, setSelectedUser] = useState<AttendanceCalendarUser | null>(null)
  const calendarDialog = useDialogState(selectedUser)
  const [reviewUser, setReviewUser] = useState<ReviewDialogUser | null>(null)
  const reviewDialog = useDialogState(reviewUser)

  const { monthCloseDay: closeDay } = useSystemSettings(token)
  const canExport = hasPermission(permissions, 'attendance.export')
  const canReviewPerson = useCanReviewAttendance()
  const canReviewJustifications = canReviewPerson()

  const handleApiError = useCallback(
    (err: unknown, fallback: string) => {
      // 403 = missing permission: already toasted globally, session stays alive.
      if (isForbiddenError(err)) return
      if (isUnauthorizedError(err)) {
        notify.error(err, 'انتهت الجلسة. يرجى تسجيل الدخول مرة أخرى.')
        onUnauthorized()
        return
      }
      notify.error(err, fallback)
    },
    [onUnauthorized],
  )

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [search])

  const searching = Boolean(debouncedSearch)
  const needsClientStatusFilter = CLIENT_STATUS_FILTERS.includes(status)
  const fetchLimit = searching || needsClientStatusFilter ? 100 : limit
  const isTodayView = from === today && to === today
  const apiStatus = apiStatusForFilter(status)

  const listParams = useMemo(
    () => ({
      page: searching || needsClientStatusFilter ? 1 : page,
      limit: fetchLimit,
      today: isTodayView,
      from,
      to,
      status,
      officeId,
      departmentId,
      type: 'office',
      search: debouncedSearch,
    }),
    [
      page,
      fetchLimit,
      searching,
      needsClientStatusFilter,
      isTodayView,
      from,
      to,
      status,
      officeId,
      departmentId,
      debouncedSearch,
    ],
  )

  const attendanceFilters = {
    today: isTodayView,
    from: isTodayView ? undefined : from || undefined,
    to: isTodayView ? undefined : to || undefined,
    type: 'office',
    status: apiStatus,
    officeId: officeId === 'all' ? undefined : Number(officeId),
    departmentId: departmentId === 'all' ? undefined : Number(departmentId),
  } as const
  const attendanceQuery = useQuery({
    queryKey: queryKeys.attendance.users(listParams),
    staleTime: QUERY_STALE_TIME_FREQUENT,
    refetchInterval: QUERY_STALE_TIME_FREQUENT,
    queryFn: () =>
      listAttendanceUsers(token, {
        ...attendanceFilters,
        page: searching || needsClientStatusFilter ? 1 : page,
        limit: fetchLimit,
      }),
  })

  // Day totals for the summary cards: same day/office/department as the table,
  // but independent of the status filter, search and pagination.
  const summaryParams = useMemo(
    () => ({
      page: 1,
      limit: SUMMARY_LIMIT,
      today: isTodayView,
      from,
      to,
      status: 'all',
      officeId,
      departmentId,
      type: 'office',
      search: '',
    }),
    [isTodayView, from, to, officeId, departmentId],
  )

  const summaryQuery = useQuery({
    queryKey: queryKeys.attendance.users(summaryParams),
    staleTime: QUERY_STALE_TIME_FREQUENT,
    refetchInterval: QUERY_STALE_TIME_FREQUENT,
    queryFn: () =>
      listAttendanceUsers(token, {
        today: isTodayView,
        from: isTodayView ? undefined : from || undefined,
        to: isTodayView ? undefined : to || undefined,
        page: 1,
        limit: SUMMARY_LIMIT,
        type: 'office',
        officeId: officeId === 'all' ? undefined : Number(officeId),
        departmentId: departmentId === 'all' ? undefined : Number(departmentId),
      }),
  })

  const summaryCounts = useMemo(
    () => summarize(summaryQuery.data?.data ?? [], summaryQuery.data?.total ?? 0),
    [summaryQuery.data],
  )

  const officesQuery = useQuery({
    queryKey: queryKeys.offices.options(),
    staleTime: QUERY_STALE_TIME_FREQUENT,
    refetchInterval: QUERY_STALE_TIME_FREQUENT,
    enabled: hasPermission(permissions, 'office.read'),
    queryFn: () => listOfficeOptions(token, { limit: 100 }),
  })

  const departmentsQuery = useQuery({
    queryKey: queryKeys.departments.options(),
    staleTime: QUERY_STALE_TIME_FREQUENT,
    refetchInterval: QUERY_STALE_TIME_FREQUENT,
    queryFn: () => listDepartmentOptions(token, { limit: 100 }),
  })

  useEffect(() => {
    if (attendanceQuery.error) {
      handleApiError(attendanceQuery.error, 'تعذر تحميل سجلات الحضور')
    }
  }, [attendanceQuery.error, handleApiError])

  // Filter-option failures must not look like a table failure: surface a
  // specific message and keep the page (and the other filters) usable.
  useEffect(() => {
    if (departmentsQuery.error && !isForbiddenError(departmentsQuery.error)) {
      notify.error(departmentsQuery.error, 'تعذر تحميل قائمة الإدارات — فلتر الإدارات غير متاح حالياً')
    }
  }, [departmentsQuery.error])

  useEffect(() => {
    if (officesQuery.error && !isForbiddenError(officesQuery.error)) {
      notify.error(officesQuery.error, 'تعذر تحميل قائمة المكاتب — فلتر المكاتب غير متاح حالياً')
    }
  }, [officesQuery.error])

  const offices = officesQuery.data ?? []
  const departments = departmentsQuery.data ?? []

  const officesById = useMemo(() => {
    const map = new Map<number, OfficeOption>()
    for (const office of offices) map.set(office.id, office)
    return map
  }, [offices])

  const departmentsById = useMemo(() => {
    const map = new Map<number, DepartmentOption>()
    for (const department of departments) map.set(department.id, department)
    return map
  }, [departments])

  const items = attendanceQuery.data?.data ?? []
  const filteredItems = useMemo(() => filterByStatus(items, status), [items, status])

  const fallbackDate = from || today
  const allRows = useMemo(
    () => buildRows(filteredItems, officesById, departmentsById, fallbackDate),
    [filteredItems, officesById, departmentsById, fallbackDate],
  )

  const rows = useMemo(() => searchRows(allRows, debouncedSearch), [allRows, debouncedSearch])

  const clientFiltered = searching || needsClientStatusFilter
  const total = clientFiltered ? rows.length : (attendanceQuery.data?.total ?? 0)
  const totalPages = clientFiltered
    ? 1
    : Math.max(1, attendanceQuery.data?.totalPages ?? 1)
  const loading = attendanceQuery.isLoading || (attendanceQuery.isFetching && rows.length === 0)

  const review = async (
    record: AttendanceRecord,
    kind: 'late' | 'early',
    nextStatus: 'approved' | 'rejected',
  ) => {
    setBusyId(`${record.id}-${kind}-${nextStatus}`)
    const toastId = notify.loading(
      nextStatus === 'approved' ? 'جارٍ الموافقة...' : 'جارٍ الرفض...',
    )
    try {
      if (kind === 'late') {
        await reviewLateJustification(token, record.id, nextStatus)
      } else {
        await reviewEarlyLeaveJustification(token, record.id, nextStatus)
      }
      notify.dismiss(toastId)
      notify.success(nextStatus === 'approved' ? 'تمت الموافقة' : 'تم الرفض')
      await queryClient.invalidateQueries({ queryKey: queryKeys.attendance.all })
    } catch (err) {
      notify.dismiss(toastId)
      handleApiError(err, 'تعذر تحديث التبرير')
    } finally {
      setBusyId(null)
    }
  }

  const needsLateReview = (r: AttendanceRecord) =>
    Boolean(r.lateReason) &&
    (r.lateJustificationStatus === 'pending' || r.lateJustificationStatus == null)

  const needsEarlyReview = (r: AttendanceRecord) =>
    Boolean(r.earlyLeaveReason) &&
    (r.earlyLeaveJustificationStatus === 'pending' ||
      r.earlyLeaveJustificationStatus == null)

  const exportExcel = async (range: { from: string; to: string }) => {
    setExporting(true)
    const toastId = notify.loading('جارٍ تصدير ملف Excel...')
    try {
      await exportOfficeAttendanceExcel(token, range)
      notify.dismiss(toastId)
      notify.success('تم تنزيل ملف الحضور')
      setExportOpen(false)
    } catch (err) {
      notify.dismiss(toastId)
      handleApiError(err, 'تعذر تصدير الحضور')
    } finally {
      setExporting(false)
    }
  }

  return (
    <PageShell>
      <PageHeader
        title="الحضور والانصراف"
        scope={departmentScope}
        subtitle="حضور وانصراف الموظفين لليوم المحدد — اضغط على أي رقم للتصفية"
        action={
          // Everyone who can open this page can export what it shows; a department admin's list is already their own staff.
          // The whole-office Excel for a date range needs the export permission.
          (
            <ListExport
              title="كشف الحضور والانصراف"
              subtitle={formatDate(from)}
              filters={[
                ['الحالة', status !== 'all' && STATUS_FILTER_LABELS[status]],
                ['المكتب', officeId !== 'all' && officesById.get(Number(officeId))?.name],
                ['الإدارة', departmentId !== 'all' && departmentsById.get(Number(departmentId))?.name],
                ['البحث', debouncedSearch],
              ]}
              columns={EXPORT_COLUMNS}
              load={async () => {
                const people = await loadAllPages((params) =>
                  listAttendanceUsers(token, { ...attendanceFilters, ...params }),
                )
                return searchRows(
                  buildRows(filterByStatus(people, status), officesById, departmentsById, fallbackDate),
                  debouncedSearch,
                )
              }}
              onError={handleApiError}
            >
              {canExport && (
                <>
                  <DropdownMenuSeparator />
                  <ExportMenuItem
                    icon={<CalendarRange />}
                    label="Excel لفترة محددة"
                    hint="كل البيانات التفصيلية بين تاريخين"
                    onSelect={() => setExportOpen(true)}
                  />
                </>
              )}
            </ListExport>
          )
        }
      />

      <ExcelExportDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        defaultFrom={startOfMonthIso(from)}
        defaultTo={to}
        exporting={exporting}
        onExport={exportExcel}
        title="تصدير حضور المكتب"
        description="اختر الفترة الزمنية لتصدير جدول الحضور والانصراف الكامل لجميع الأيام ضمن النطاق."
      />

      <AttendanceSummary
        counts={summaryCounts}
        loading={summaryQuery.isLoading}
        filter={status}
        onFilterChange={(next) => {
          setPage(1)
          setStatus(next)
        }}
      />

      <FiltersBar>
        <DayPicker
          date={from}
          onChange={(next) => {
            setPage(1)
            setFrom(next)
            setTo(next)
          }}
        />

        <SearchField
          value={search}
          onChange={(e) => {
            setPage(1)
            setSearch(e.target.value)
          }}
          placeholder="بحث باسم الموظف أو الكود..."
          aria-label="بحث باسم الموظف"
        />

        {offices.length > 0 && (
        <Select
          value={officeId}
          onValueChange={(value) => {
            setPage(1)
            setOfficeId(value)
          }}
        >
          <SelectTrigger
            className="min-w-[150px] max-[720px]:w-full max-[720px]:min-w-0"
            aria-label="المكتب"
          >
            <SelectValue placeholder="المكتب" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل المكاتب</SelectItem>
            {offices.map((o) => (
              <SelectItem key={o.id} value={String(o.id)}>
                {o.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        )}

        {seesAllDepartments && (
        <Select
          value={departmentId}
          onValueChange={(value) => {
            setPage(1)
            setDepartmentId(value)
          }}
        >
          <SelectTrigger
            className="min-w-[150px] max-[720px]:w-full max-[720px]:min-w-0"
            aria-label="الإدارة"
          >
            <SelectValue placeholder="الإدارة" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الإدارات</SelectItem>
            {departments.map((d) => (
              <SelectItem key={d.id} value={String(d.id)}>
                {d.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        )}

        {status !== 'all' ? (
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setPage(1)
              setStatus('all')
            }}
            title="إلغاء فلتر الحالة"
          >
            <X />
            {STATUS_FILTER_LABELS[status]}
          </Button>
        ) : null}

        <Button
          type="button"
          onClick={() => {
            void attendanceQuery.refetch()
            void summaryQuery.refetch()
          }}
          variant="secondary"
          className="w-10 p-0"
          aria-label="تحديث"
          title="تحديث"
        >
          {attendanceQuery.isFetching ? <Loader2 className="animate-spin" /> : <RefreshCw />}
        </Button>
      </FiltersBar>

      <TableSection
        footer={
          <Pagination
            pagination={pagination}
            total={total}
            totalPages={totalPages}
            loading={loading}
            allOnOnePage={clientFiltered}
          />
        }
      >
        <Table>
          <thead>
            <tr>
              <Th className="min-w-[200px]">الموظف</Th>
              <Th>الحالة</Th>
              <Th>الحضور</Th>
              <Th>الانصراف</Th>
              <Th className="min-w-[240px]">التبريرات</Th>
              <ThActions>
                <span className="sr-only">إجراءات</span>
              </ThActions>
            </tr>
          </thead>
          <tbody>
            {loading && rows.length === 0 ? (
              <TableMessage colSpan={6}>
                <Loader2 className="me-2 inline-block animate-spin align-[-3px]" />
                جارٍ تحميل السجلات...
              </TableMessage>
            ) : rows.length === 0 ? (
              <TableMessage colSpan={6}>لا توجد سجلات حضور</TableMessage>
            ) : (
              rows.map((row) => {
                const record = row.record
                const rowStatus = resolveRowStatus(row)
                const meta = [row.employeeCode, row.officeName, row.departmentName].filter(Boolean).join(' · ')
                return (
                  <Tr key={row.key}>
                    <Td className="min-w-[200px] max-w-[280px]">
                      <div className="flex min-w-0 flex-col">
                        <EmployeeLink id={row.userId} className="truncate font-semibold text-foreground" title={row.employeeName}>
                          {row.employeeName}
                        </EmployeeLink>
                        {meta ? (
                          <span className="truncate text-xs text-muted" title={meta}>
                            {meta}
                          </span>
                        ) : null}
                      </div>
                    </Td>
                    <Td>
                      <StatusPill tone={rowStatus.tone}>{rowStatus.label}</StatusPill>
                    </Td>
                    <Td className="whitespace-nowrap">
                      {!record?.checkInAt ? (
                        <span className="text-muted">—</span>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <span className="tabular-nums">{formatTime(record.checkInAt)}</span>
                          {record.isLate ? <StatusPill tone="warning">متأخر</StatusPill> : null}
                        </div>
                      )}
                    </Td>
                    <Td className="whitespace-nowrap">
                      {!record?.checkInAt ? (
                        <span className="text-muted">—</span>
                      ) : record.checkOutAt ? (
                        <div className="flex items-center gap-1.5">
                          <span className="tabular-nums">{formatTime(record.checkOutAt)}</span>
                          {record.isEarlyLeave ? <StatusPill tone="warning">مبكر</StatusPill> : null}
                        </div>
                      ) : (
                        <span className="text-muted">لم ينصرف</span>
                      )}
                    </Td>
                    <Td className="min-w-[240px] max-w-[340px]">
                      {record && (record.isLate || record.lateReason || record.isEarlyLeave || record.earlyLeaveReason) ? (
                        <div className="flex flex-col gap-1.5">
                          {record.isLate || record.lateReason ? (
                            <JustificationLine
                              kind="تأخير"
                              reason={record.lateReason}
                              status={record.lateJustificationStatus}
                              needsReview={canReviewPerson(row.userId) && needsLateReview(record)}
                              busyKey={busyId}
                              keyPrefix={`${record.id}-late`}
                              onReview={(next) => void review(record, 'late', next)}
                            />
                          ) : null}
                          {record.isEarlyLeave || record.earlyLeaveReason ? (
                            <JustificationLine
                              kind="انصراف مبكر"
                              reason={record.earlyLeaveReason}
                              status={record.earlyLeaveJustificationStatus}
                              needsReview={canReviewPerson(row.userId) && needsEarlyReview(record)}
                              busyKey={busyId}
                              keyPrefix={`${record.id}-early`}
                              onReview={(next) => void review(record, 'early', next)}
                            />
                          ) : null}
                        </div>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </Td>
                    <TdActions>
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          asChild
                          variant="secondary"
                          size="sm"
                          className="h-8 gap-1.5 px-2.5"
                          title="التقرير الشهري"
                        >
                          <Link to={monthlyReportPath(row.userId, row.date, closeDay)}>
                            <FileBarChart />
                            التقرير
                          </Link>
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0"
                          aria-label={`عرض تقويم ${row.employeeName}`}
                          title="تقويم الحضور"
                          onClick={() =>
                            setSelectedUser({
                              id: row.userId,
                              name: row.employeeName,
                              employeeCode: row.employeeCode,
                            })
                          }
                        >
                          <CalendarDays />
                        </Button>
                        {canReviewPerson(row.userId) ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0"
                            aria-label={`مراجعة الغياب والتأخير لـ ${row.employeeName}`}
                            title="مراجعة الغياب والتأخير والانصراف المبكر"
                            onClick={() =>
                              setReviewUser({
                                id: row.userId,
                                fullName: row.employeeName,
                                employeeCode: row.employeeCode,
                              })
                            }
                          >
                            <ClipboardCheck />
                          </Button>
                        ) : null}
                      </div>
                    </TdActions>
                  </Tr>
                )
              })
            )}
          </tbody>
        </Table>
      </TableSection>

      <UserReviewDialog
        open={reviewDialog.open}
        onOpenChange={(open) => {
          if (!open) setReviewUser(null)
        }}
        token={token}
        user={reviewDialog.data ?? null}
        onUnauthorized={onUnauthorized}
      />

      <Dialog
        open={calendarDialog.open}
        onOpenChange={(open) => {
          if (!open) setSelectedUser(null)
        }}
      >
        <DialogContent size="sm">
          {calendarDialog.data ? (
            <>
              <DialogHeader>
                <DialogTitle>{calendarDialog.data.name}</DialogTitle>
                <DialogDescription>
                  {calendarDialog.data.employeeCode
                    ? `تقويم الحضور · ${calendarDialog.data.employeeCode}`
                    : 'تقويم الحضور والانصراف خلال الشهر'}
                </DialogDescription>
              </DialogHeader>
              <AttendanceCalendar
                key={calendarDialog.data.id}
                token={token}
                user={calendarDialog.data}
                initialDate={from}
                canReview={canReviewJustifications}
              />
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </PageShell>
  )
}

export default AttendancePage
