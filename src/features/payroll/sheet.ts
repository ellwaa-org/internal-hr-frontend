import type { PayslipSheetRow } from '@/lib/api'

/** The payroll sheet's column headings (lower case, no dots or extra spaces) → payslip field. */
const HEADERS: Record<string, string> = {
  'emp code': 'employeeCode',
  'employee code': 'employeeCode',
  'كود الموظف': 'employeeCode',
  name: 'name',
  'basic salary': 'basic',
  'day rate': 'dayRate',
  'bonus / extra amounts': 'bonus',
  'notes for bonus / extra amounts': 'bonusNote',
  allowance: 'allowance',
  'total earning': 'totalEarning',
  absence: 'absenceDays',
  'abs value': 'absenceValue',
  loans: 'loans',
  'lateness penalties': 'latenessDays',
  'lp value': 'latenessValue',
  'absence without permission': 'awpDays',
  'awp value': 'awpValue',
  'sick leave days': 'sickDays',
  'sl value': 'sickValue',
  'total deductions': 'totalDeductions',
  'net salary': 'net',
  kpi: 'kpi',
  bank: 'bank',
  'سبب الخصم': 'deductionNote',
}
const norm = (s: string) => s.toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ').trim()

/** A cell's shown value: a formula's last result, rich text joined, empty for errors. */
function cellValue(value: unknown): string | number | null {
  if (value == null) return null
  if (typeof value === 'number') return value
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  if (typeof value === 'object') {
    const v = value as { result?: unknown; richText?: { text: string }[]; text?: string; error?: string; formula?: string; sharedFormula?: string }
    if (v.richText) return v.richText.map((p) => p.text).join('').trim() || null
    if (v.error) return null
    if ('result' in v) return cellValue(v.result)
    if (v.formula || v.sharedFormula) return null
    if (v.text !== undefined) return String(v.text).trim() || null
  }
  const s = String(value).trim()
  return s === '' ? null : s
}

/** Reads the payroll sheet: the first sheet whose first row has an employee code column. */
export async function readPayrollSheet(file: File): Promise<{ rows: PayslipSheetRow[]; sheetName: string; columns: string[] }> {
  const { default: ExcelJS } = await import('exceljs')
  const book = new ExcelJS.Workbook()
  await book.xlsx.load(await file.arrayBuffer())
  for (const sheet of book.worksheets) {
    const header = (sheet.getRow(1).values as unknown[]).map((v) => {
      const val = cellValue(v)
      return val == null ? '' : norm(String(val))
    })
    const columns: { col: number; key: string }[] = []
    header.forEach((h, col) => {
      if (HEADERS[h]) columns.push({ col, key: HEADERS[h] })
    })
    if (!columns.some((c) => c.key === 'employeeCode')) continue
    const rows: PayslipSheetRow[] = []
    sheet.eachRow((row, number) => {
      if (number === 1) return
      const out: PayslipSheetRow = { row: number }
      for (const { col, key } of columns) {
        const v = cellValue(row.getCell(col).value)
        if (v != null) out[key] = key === 'employeeCode' || key === 'name' ? String(v).trim() : v
      }
      // Rows with no code and no name are empty lines or totals.
      if (out.employeeCode || out.name) rows.push(out)
    })
    return { rows, sheetName: sheet.name, columns: columns.map((c) => c.key) }
  }
  throw new Error('لم يتم العثور على عمود "Emp. Code" في أي ورقة من الملف')
}
