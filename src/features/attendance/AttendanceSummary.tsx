import { cn } from '@/lib/utils'

/** Status filters a card can apply; 'all' clears the filter. */
export type SummaryFilter = 'all' | 'present' | 'late' | 'early' | 'absent'

export type AttendanceSummaryCounts = {
  total: number
  present: number
  stillIn: number
  late: number
  pendingLate: number
  early: number
  absent: number
}

type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info'

const DOT: Record<Tone, string> = {
  neutral: 'bg-neutral-400',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  info: 'bg-info',
}

function SummaryCard({
  label,
  value,
  hint,
  tone,
  loading,
  active,
  onClick,
}: {
  label: string
  value: number
  hint?: string
  tone: Tone
  loading: boolean
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={active ? 'إلغاء الفلتر' : `عرض: ${label}`}
      className={cn(
        'flex min-w-0 cursor-pointer flex-col gap-1.5 rounded-2xl border bg-white px-4 py-3.5 text-start shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-foreground/20 max-[720px]:rounded-xl max-[720px]:px-3 max-[720px]:py-3',
        active
          ? 'border-foreground ring-1 ring-foreground'
          : 'border-border hover:border-neutral-300 hover:bg-hover',
      )}
    >
      <div className="flex items-center gap-2 text-[13px] text-muted">
        <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', DOT[tone])} aria-hidden />
        <span className="truncate">{label}</span>
      </div>
      {loading ? (
        <span className="h-8 w-12 animate-pulse rounded-md bg-neutral-100" aria-hidden />
      ) : (
        <span className="text-[28px] font-bold leading-8 tabular-nums text-foreground max-[720px]:text-2xl">
          {value}
        </span>
      )}
      <span className="min-h-4 truncate text-xs text-muted">{loading ? '' : hint}</span>
    </button>
  )
}

export function AttendanceSummary({
  counts,
  loading,
  filter,
  onFilterChange,
}: {
  counts: AttendanceSummaryCounts
  loading: boolean
  filter: string
  onFilterChange: (next: SummaryFilter) => void
}) {
  // Clicking the active card clears the filter; the total card always clears it.
  const card = (key: SummaryFilter) => ({
    active: key !== 'all' && filter === key,
    onClick: () => onFilterChange(key === 'all' || filter === key ? 'all' : key),
  })
  const rate = counts.total > 0 ? Math.round((counts.present / counts.total) * 100) : 0

  return (
    <section
      aria-label="ملخص الحضور"
      className="grid grid-cols-5 gap-3 max-[1100px]:grid-cols-3 max-[720px]:grid-cols-2 max-[720px]:gap-2"
    >
      <SummaryCard label="إجمالي الموظفين" value={counts.total} tone="neutral" loading={loading} {...card('all')} />
      <SummaryCard
        label="حاضر"
        value={counts.present}
        hint={`نسبة الحضور ${rate}% · ${counts.stillIn} لم ينصرف`}
        tone="success"
        loading={loading}
        {...card('present')}
      />
      <SummaryCard
        label="متأخر"
        value={counts.late}
        hint={counts.pendingLate > 0 ? `${counts.pendingLate} بانتظار المراجعة` : undefined}
        tone="warning"
        loading={loading}
        {...card('late')}
      />
      <SummaryCard label="انصراف مبكر" value={counts.early} tone="info" loading={loading} {...card('early')} />
      <SummaryCard label="غائب" value={counts.absent} tone="danger" loading={loading} {...card('absent')} />
    </section>
  )
}
