/** Arabic formatting shared by the report page, its print layout and narrative. */

export const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']
export const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']

/** Arabic counted noun: 1 يوم، 2 يومان، 3–10 أيام، 11+ يوماً. */
export function counted(n: number, [one, two, few, many]: [string, string, string, string]): string {
  if (n === 0) return `0 ${few}`
  if (n === 1) return one
  if (n === 2) return two
  if (n <= 10) return `${n} ${few}`
  return `${n} ${many}`
}
export const DAYS_W: [string, string, string, string] = ['يوم واحد', 'يومان', 'أيام', 'يوماً']
export const TIMES_W: [string, string, string, string] = ['مرة واحدة', 'مرتان', 'مرات', 'مرة']
export const TASKS_W: [string, string, string, string] = ['مهمة واحدة', 'مهمتان', 'مهام', 'مهمة']

export function duration(minutes: number): string {
  if (!minutes) return '—'
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (!h) return `${m} د`
  return m ? `${h} س ${m} د` : `${h} س`
}

export function hours(minutes: number): string {
  const h = minutes / 60
  return Number.isInteger(h) ? String(h) : h.toFixed(1)
}

export function dayMonth(date: string): string {
  const [, m, d] = date.split('-').map(Number)
  return `${d} ${MONTHS[m - 1]}`
}

export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return `${MONTHS[m - 1]} ${y}`
}
