import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ROWS_PER_PAGE_OPTIONS, type usePagination } from '@/lib/use-pagination'
import { cn } from '@/lib/utils'

/** At most 7 slots, so the bar keeps its width: 1 … 4 [5] 6 … 12. `null` is a gap. */
function pageSlots(page: number, totalPages: number): (number | null)[] {
  const range = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, index) => from + index)
  if (totalPages <= 7) return range(1, totalPages)
  if (page <= 4) return [...range(1, 5), null, totalPages]
  if (page >= totalPages - 3) return [1, null, ...range(totalPages - 4, totalPages)]
  return [1, null, page - 1, page, page + 1, null, totalPages]
}

const buttonClass =
  'inline-flex h-9 min-w-9 cursor-pointer items-center justify-center rounded-[10px] px-2 text-sm font-semibold tabular-nums text-foreground outline-none transition-colors hover:bg-neutral-200 focus-visible:shadow-[0_0_0_2px_rgba(17,17,17,0.25)] disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent [&_svg]:h-4 [&_svg]:w-4 max-[720px]:min-w-8 max-[720px]:px-1'

/** Footer of every paged table: results shown and rows per page on one side, pages on the other. */
export function Pagination({
  pagination: { page, limit, setPage, setLimit },
  total,
  totalPages,
  loading,
  allOnOnePage,
}: {
  pagination: ReturnType<typeof usePagination>
  total: number
  totalPages: number
  loading?: boolean
  /** The rows were filtered in the browser, so there is nothing to page through. */
  allOnOnePage?: boolean
}) {
  if (total === 0) return <p className="m-0 flex min-h-9 items-center text-sm text-foreground">لا توجد نتائج</p>

  const from = allOnOnePage ? 1 : (page - 1) * limit + 1
  const to = allOnOnePage ? total : Math.min(page * limit, total)

  return (
    <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-6 gap-y-3 text-sm text-foreground max-[720px]:flex-col-reverse">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 max-[720px]:w-full max-[720px]:justify-between">
        <span className="tabular-nums" aria-live="polite">
          عرض <strong>{from}</strong> إلى <strong>{to}</strong> من <strong>{total}</strong>
        </span>
        {allOnOnePage ? null : (
          <div className="flex items-center gap-2">
            <span>صفوف الصفحة</span>
            <Select value={String(limit)} onValueChange={(value) => setLimit(Number(value))}>
              <SelectTrigger className="h-9 min-w-[72px] font-semibold tabular-nums" aria-label="عدد الصفوف في الصفحة">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROWS_PER_PAGE_OPTIONS.map((option) => (
                  <SelectItem key={option} value={String(option)}>
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      {allOnOnePage || (totalPages <= 1 && page <= 1) ? null : (
        <nav aria-label="صفحات الجدول" className="flex items-center gap-1 max-[720px]:w-full max-[720px]:gap-0 max-[720px]:justify-between">
          <button
            type="button"
            className={buttonClass}
            aria-label="الصفحة السابقة"
            title="الصفحة السابقة"
            disabled={loading || page <= 1}
            onClick={() => setPage(page - 1)}
          >
            <ChevronRight />
          </button>
          {pageSlots(page, totalPages).map((slot, index) =>
            slot === null ? (
              <span key={`gap-${index}`} aria-hidden className="inline-flex min-w-5 justify-center">
                …
              </span>
            ) : (
              <button
                key={slot}
                type="button"
                className={cn(buttonClass, slot === page && 'bg-neutral-900 text-white hover:bg-neutral-900')}
                aria-label={`صفحة ${slot}`}
                aria-current={slot === page ? 'page' : undefined}
                onClick={() => setPage(slot)}
              >
                {slot}
              </button>
            ),
          )}
          <button
            type="button"
            className={buttonClass}
            aria-label="الصفحة التالية"
            title="الصفحة التالية"
            disabled={loading || page >= totalPages}
            onClick={() => setPage(page + 1)}
          >
            <ChevronLeft />
          </button>
        </nav>
      )}
    </div>
  )
}
