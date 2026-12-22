import type { PayslipField, PayslipItems } from '@/lib/api'

import { money } from '@/features/payroll/money'

/** One employee's payslip: earnings, deductions, totals and notes, skipping empty lines. */
export function PayslipCard({ items, fields }: { items: PayslipItems; fields: PayslipField[] }) {
  const has = (key: string) => items[key] != null && items[key] !== 0
  const section = (title: string, groups: PayslipField['group'][]) => {
    const list = fields.filter((f) => groups.includes(f.group) && has(f.key))
    if (!list.length) return null
    return (
      <div className="flex flex-col gap-1">
        <div className="text-xs font-semibold text-muted">{title}</div>
        {list.map((f) => (
          <div key={f.key} className="flex items-baseline justify-between gap-3 border-b border-dashed border-border py-1 text-sm last:border-0">
            <span>{f.label}</span>
            <span className={`tabular-nums ${f.group === 'deduction' ? 'text-danger' : ''} ${f.group === 'note' ? 'max-w-[60%] text-end' : 'font-semibold'}`}>
              {f.group === 'note' ? String(items[f.key]) : money(items[f.key])}
            </span>
          </div>
        ))}
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-[#f6f6f6] p-3">
          <div className="text-xs text-muted">صافي الراتب</div>
          <div className="text-xl font-bold tabular-nums">{money(items.net)}</div>
        </div>
        <div className="rounded-xl bg-foreground p-3 text-white">
          <div className="text-xs opacity-70">المحوَّل للبنك</div>
          <div className="text-xl font-bold tabular-nums">{money(items.bank)}</div>
        </div>
      </div>
      {section('المستحقات', ['earning'])}
      {section('الخصومات', ['deduction'])}
      {section('الأيام', ['count'])}
      {section('الإجماليات', ['total', 'info'])}
      {section('ملاحظات', ['note'])}
    </div>
  )
}
