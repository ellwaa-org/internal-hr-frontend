/** Egyptian pounds as shown on payslips; empty lines show a dash. */
export const money = (n: number | string | null | undefined) =>
  typeof n === 'number' ? n.toLocaleString('ar-EG', { maximumFractionDigits: 2 }) : '—'
