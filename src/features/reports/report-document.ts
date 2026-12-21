/** Wording and columns of the monthly report on paper, shared by its PDF and Word versions. */
import type { MonthlyReport, ReportDay } from '@/lib/api'
import { formatTime12 } from '@/lib/datetime'
import { buildTable, type ExportColumn, type ExportDocument } from '@/lib/export/document'
import { dayMonth, duration, hours, monthLabel, WEEKDAYS } from '@/features/reports/report-format'

export const REPORT_TITLE = 'تقرير الحضور الشهري'
export const SIGNATURES = ['توقيع الموظف', 'مسؤول الموارد البشرية', 'الاعتماد']

const STATUS_TEXT: Record<ReportDay['status'], string> = {
  present: 'حاضر',
  absent: 'غائب',
  leave: 'إجازة',
  weekend: 'عطلة',
  upcoming: '—',
  not_employed: 'قبل التعيين',
}

const JUSTIFICATION_TEXT: Record<string, string> = {
  awaiting_reason: 'بدون سبب',
  pending: 'قيد المراجعة',
  approved: 'مقبول',
  rejected: 'مرفوض',
}

function minutesWithStatus(minutes: number, status: string | null): string {
  const label = status ? JUSTIFICATION_TEXT[status] : null
  return label ? `${minutes} د (${label})` : `${minutes} د`
}

function notesFor(day: ReportDay): string {
  const notes: string[] = []
  if (day.status === 'leave' && day.leaveReason) notes.push(day.leaveReason)
  if (day.status === 'absent') {
    const r = day.absenceReview
    notes.push(`غياب ${r === 'approved' ? 'مقبول' : r === 'rejected' ? 'مرفوض' : 'بانتظار المراجعة'}`)
    if (day.absenceNote) notes.push(day.absenceNote)
  }
  if (day.lateReason) notes.push(`تأخير: ${day.lateReason}`)
  if (day.earlyReason) notes.push(`انصراف: ${day.earlyReason}`)
  for (const t of day.tasks) notes.push(`مهمة: ${t.name}${t.end ? ` (${duration(t.minutes)})` : ' (جارية)'}`)
  if (day.isOffline) notes.push('بدون إنترنت')
  if (day.stillCheckedIn) notes.push('لم ينصرف بعد')
  return notes.join(' · ')
}

export function reportSummaryRows({ summary: s }: MonthlyReport): [string, string, string, string][] {
  return [
    ['نسبة الالتزام', `${s.commitmentRate}%`, 'الانضباط في المواعيد', `${s.punctualityRate}%`],
    ['أيام العمل المنقضية', `${s.elapsedWorkingDays} من ${s.workingDays}`, 'أيام الحضور', String(s.presentDays)],
    ['أيام الغياب', String(s.absentDays), 'منها بانتظار المراجعة', String(s.absentPending)],
    ['الإجازات المعتمدة', String(s.leaveDays), 'العمل في أيام العطلة', String(s.weekendWorkDays)],
    ['مرات التأخير', String(s.lateCount), 'إجمالي التأخير', duration(s.lateMinutes)],
    ['مرات الانصراف المبكر', String(s.earlyCount), 'إجمالي الانصراف المبكر', duration(s.earlyMinutes)],
    ['ساعات العمل', `${hours(s.totalWorkMinutes)} ساعة`, 'متوسط اليوم', duration(s.avgWorkMinutes)],
    [
      'الساعات الإضافية',
      `${hours(s.overtimeMinutes)} ساعة`,
      'المهام الخارجية',
      s.taskCount ? `${s.taskCount} مهمة (${duration(s.taskMinutes)})` : '0',
    ],
  ]
}

export function reportPeriod({ period: p }: MonthlyReport): string {
  return `من ${dayMonth(p.from)} إلى ${dayMonth(p.to)}${p.isCurrent ? ' (حتى تاريخه)' : ''}`
}

export function reportFootnote({ period: p }: MonthlyReport, issuedOn: string): string {
  return `يُحسب الشهر حتى يوم ${p.closeDay} · أُعدّ هذا التقرير آلياً من نظام الموارد البشرية بتاريخ ${dayMonth(issuedOn)}.`
}

const present = (day: ReportDay) => day.status === 'present'

export const DAILY_COLUMNS: (ExportColumn<ReportDay> & { value: (day: ReportDay) => string; className?: string })[] = [
  { header: 'التاريخ', value: (d) => dayMonth(d.date), width: 15, className: 'pd-num' },
  { header: 'اليوم', value: (d) => WEEKDAYS[d.weekday], width: 9 },
  { header: 'الحالة', value: (d) => STATUS_TEXT[d.status], width: 9, className: 'pd-status' },
  { header: 'الحضور', value: (d) => (present(d) ? formatTime12(d.checkIn) : ''), width: 11, className: 'pd-num' },
  {
    header: 'الانصراف',
    value: (d) => {
      const lastOut = d.secondCheckIn ? d.secondCheckOut : d.checkOut
      return present(d) && lastOut ? formatTime12(lastOut) : ''
    },
    width: 11,
    className: 'pd-num',
  },
  { header: 'ساعات العمل', value: (d) => (present(d) ? duration(d.workMinutes) : ''), width: 11, className: 'pd-num' },
  { header: 'التأخير', value: (d) => (d.isLate ? minutesWithStatus(d.lateMinutes, d.lateStatus) : ''), width: 13, className: 'pd-num' },
  {
    header: 'الانصراف المبكر',
    value: (d) => (d.isEarlyLeave ? minutesWithStatus(d.earlyMinutes, d.earlyStatus) : ''),
    width: 13,
    className: 'pd-num',
  },
  { header: 'ملاحظات', value: notesFor, width: 30, className: 'pd-notes' },
]

export function reportDocument(report: MonthlyReport, lines: string[], issuedOn: string): ExportDocument {
  const { employee: e, period: p } = report
  return {
    title: REPORT_TITLE,
    subtitle: `${e.fullName} - ${monthLabel(p.month)}`,
    info: [
      ['اسم الموظف', e.fullName],
      ['كود الموظف', e.employeeCode],
      ['الإدارة', e.departmentName ?? '—'],
      ['المكتب', e.offices.join('، ') || '—'],
      ['فترة التقرير', reportPeriod(report)],
      ['تاريخ الإصدار', dayMonth(issuedOn)],
    ],
    sections: [
      { heading: 'أولاً: ملخص الأرقام', pairs: reportSummaryRows(report) },
      { heading: 'ثانياً: ملخص الشهر', lines },
    ],
    tableHeading: 'ثالثاً: التفاصيل اليومية',
    table: buildTable(DAILY_COLUMNS, report.days, ''),
    portrait: true,
    signatures: SIGNATURES,
    footnote: reportFootnote(report, issuedOn),
  }
}
