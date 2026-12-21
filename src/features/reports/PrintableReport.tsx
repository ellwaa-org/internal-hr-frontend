/**
 * Paper version of the monthly report — a formal A4 document, deliberately
 * NOT the on-screen layout: letterhead, bordered info box, ruled summary
 * table, written summary, gridded daily sheet and signature block.
 * Styles live under `.print-doc` in styles/index.css. Points are omitted.
 */
import type { MonthlyReport } from '@/lib/api'
import { COMPANY, COMPANY_DEPARTMENT } from '@/lib/export/document'
import logo from '@/assets/logo.webp'
import { dayMonth, monthLabel } from '@/features/reports/report-format'
import { DAILY_COLUMNS, REPORT_TITLE, reportFootnote, reportPeriod, reportSummaryRows, SIGNATURES } from '@/features/reports/report-document'

export function PrintableReport({
  report,
  lines,
  issuedOn,
}: {
  report: MonthlyReport
  lines: string[]
  issuedOn: string
}) {
  const { employee: e, period: p } = report

  const summaryRows = reportSummaryRows(report)

  return (
    <div className="print-doc">
      <header className="pd-letterhead">
        <div className="pd-brand">
          <img src={logo} alt="" />
          <div>
            <div className="pd-company">{COMPANY}</div>
            <div className="pd-dept">{COMPANY_DEPARTMENT}</div>
          </div>
        </div>
        <div className="pd-title">
          <h1>{REPORT_TITLE}</h1>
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
            <td>{reportPeriod(report)}</td>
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
              <td>
                <bdi>{v1}</bdi>
              </td>
              <th>{l2}</th>
              <td>
                <bdi>{v2}</bdi>
              </td>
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
            {DAILY_COLUMNS.map((column) => (
              <th key={column.header} className={column.className === 'pd-notes' ? 'pd-notes' : undefined}>
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {report.days.map((d) => (
            <tr key={d.date} className={`pd-row-${d.status}`}>
              {DAILY_COLUMNS.map((column) => (
                <td key={column.header} className={column.className}>
                  {column.value(d)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <section className="pd-signatures">
        {SIGNATURES.map((name) => (
          <div key={name}>
            <span>{name}</span>
          </div>
        ))}
      </section>

      <footer className="pd-footnote">{reportFootnote(report, issuedOn)}</footer>
    </div>
  )
}
