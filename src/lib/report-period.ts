/** Monthly-report periods (mirror of the backend's monthly-report.service). */

const pad = (n: number) => String(n).padStart(2, '0')
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()

/** Report month (`YYYY-MM`) whose period contains `date` (`YYYY-MM-DD`). */
export function monthContaining(date: string, closeDay: number): string {
  const [y, m, d] = date.split('-').map(Number)
  if (d <= Math.min(closeDay, daysInMonth(y, m))) return `${y}-${pad(m)}`
  return m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1 + delta, 1))
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}`
}

/** Link to an employee's monthly report, optionally for the month containing `date`. */
export function monthlyReportPath(userId: number, date?: string, closeDay?: number): string {
  const qs = new URLSearchParams({ userId: String(userId) })
  if (date && closeDay) qs.set('month', monthContaining(date, closeDay))
  return `/reports?${qs.toString()}`
}
