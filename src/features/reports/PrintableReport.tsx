/**
 * Paper version of the monthly report — a formal A4 document, deliberately
 * NOT the on-screen layout: letterhead, bordered info box, ruled summary
 * table, written summary, gridded daily sheet and signature block.
 * Styles live under `.print-doc` in styles/index.css. Points are omitted.
 */
import type { ReactNode } from 'react'
import type { MonthlyReport, ReportDay } from '@/lib/api'
import { formatTime12 } from '@/lib/datetime'
import logo from '@/assets/logo.webp'
import { dayMonth, duration, hours, monthLabel, WEEKDAYS } from '@/features/reports/report-format'

const COMPANY = 'اللواء للخدمات القانونية'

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

export function PrintableReport({
  report,
  lines,
  issuedOn,
}: {
  report: MonthlyReport
  lines: string[]
  issuedOn: string
}) {
  const { employee: e, period: p, summary: s } = report

  const summaryRows: [string, ReactNode, string, ReactNode][] = [
    ['نسبة الالتزام', `${s.commitmentRate}%`, 'الانضباط في المواعيد', `${s.punctualityRate}%`],
    ['أيام العمل المنقضية', `${s.elapsedWorkingDays} من ${s.workingDays}`, 'أيام الحضور', String(s.presentDays)],
    ['أيام الغياب', String(s.absentDays), 'منها بانتظار المراجعة', String(s.absentPending)],
    ['الإجازات المعتمدة', String(s.leaveDays), 'العمل في أيام العطلة', String(s.weekendWorkDays)],
    ['مرات التأخير', String(s.lateCount), 'إجمالي التأخير', duration(s.lateMinutes)],
    ['مرات الانصراف المبكر', String(s.earlyCount), 'إجمالي الانصراف المبكر', duration(s.earlyMinutes)],
    ['ساعات العمل', `${hours(s.totalWorkMinutes)} ساعة`, 'متوسط اليوم', duration(s.avgWorkMinutes)],
    ['الساعات الإضافية', `${hours(s.overtimeMinutes)} ساعة`, 'المهام الخارجية', s.taskCount ? (
        // <bdi> keeps each number group in order inside the RTL cell.
        <>
          <bdi>{s.taskCount} مهمة</bdi> · <bdi>{duration(s.taskMinutes)}</bdi>
        </>
      ) : (
        '0'
      )],
  ]

  return (
    <div className="print-doc">
      <header className="pd-letterhead">
        <div className="pd-brand">
          <img src={logo} alt="" />
          <div>
            <div className="pd-company">{COMPANY}</div>
            <div className="pd-dept">إدارة الموارد البشرية</div>
          </div>
        </div>
        <div className="pd-title">
          <h1>تقرير الحضور الشهري</h1>
          <div>{monthLabel(p.month)}</div>
        </div>
      </header>

      <table className="pd-info">
        <tbody>
          <tr>
            <th>اسم الموظف</th>
            <td>{e.fullName}</td>
            <th>كود الموظف</th>
            <td className="pd-num">{e.employeeCode}</td>
          </tr>
          <tr>
            <th>الإدارة</th>
            <td>{e.departmentName ?? '—'}</td>
            <th>المكتب</th>
            <td>{e.offices.join('، ') || '—'}</td>
          </tr>
          <tr>
            <th>فترة التقرير</th>
            <td>
              من {dayMonth(p.from)} إلى {dayMonth(p.to)}
              {p.isCurrent ? ' (حتى تاريخه)' : ''}
            </td>
            <th>تاريخ الإصدار</th>
            <td>{dayMonth(issuedOn)}</td>
          </tr>
        </tbody>
      </table>

      <h2 className="pd-h2">أولاً: ملخص الأرقام</h2>
      <table className="pd-summary">
        <tbody>
          {summaryRows.map(([l1, v1, l2, v2]) => (
            <tr key={l1}>
              <th>{l1}</th>
              <td>{v1}</td>
              <th>{l2}</th>
              <td>{v2}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 className="pd-h2">ثانياً: ملخص الشهر</h2>
      <div className="pd-narrative">
        {lines.map((line, i) => (
          <p key={i}>{line}</p>
        ))}
      </div>

      <h2 className="pd-h2">ثالثاً: التفاصيل اليومية</h2>
      <table className="pd-grid">
        <thead>
          <tr>
            <th>التاريخ</th>
            <th>اليوم</th>
            <th>الحالة</th>
            <th>الحضور</th>
            <th>الانصراف</th>
            <th>ساعات العمل</th>
            <th>التأخير</th>
            <th>الانصراف المبكر</th>
            <th className="pd-notes">ملاحظات</th>
          </tr>
        </thead>
        <tbody>
          {report.days.map((d) => {
            const present = d.status === 'present'
            const lastOut = d.secondCheckIn ? d.secondCheckOut : d.checkOut
            return (
              <tr key={d.date} className={`pd-row-${d.status}`}>
                <td className="pd-num">{dayMonth(d.date)}</td>
                <td>{WEEKDAYS[d.weekday]}</td>
                <td className="pd-status">{STATUS_TEXT[d.status]}</td>
                <td className="pd-num">{present ? formatTime12(d.checkIn) : ''}</td>
                <td className="pd-num">{present ? (lastOut ? formatTime12(lastOut) : '') : ''}</td>
                <td className="pd-num">{present ? duration(d.workMinutes) : ''}</td>
                <td className="pd-num">{d.isLate ? minutesWithStatus(d.lateMinutes, d.lateStatus) : ''}</td>
                <td className="pd-num">{d.isEarlyLeave ? minutesWithStatus(d.earlyMinutes, d.earlyStatus) : ''}</td>
                <td className="pd-notes">{notesFor(d)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>

      <section className="pd-signatures">
        <div>
          <span>توقيع الموظف</span>
        </div>
        <div>
          <span>مسؤول الموارد البشرية</span>
        </div>
        <div>
          <span>الاعتماد</span>
        </div>
      </section>

      <footer className="pd-footnote">
        يُحسب الشهر حتى يوم {p.closeDay} · أُعدّ هذا التقرير آلياً من نظام الموارد البشرية بتاريخ {dayMonth(issuedOn)}.
      </footer>
    </div>
  )
}
