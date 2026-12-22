import { useState } from 'react'
import { Calendar as CalendarIcon, X } from 'lucide-react'
import { Calendar } from '@/components/ui/calendar'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { dayCount, formatDate, parseIsoDate, toIsoDate, todayIsoDate } from '@/lib/datetime'
import { cn } from '@/lib/utils'

/** A date field: a button showing the chosen day that opens the calendar. Values are yyyy-mm-dd. */
export function DateField({
  value,
  onChange,
  min,
  max,
  placeholder = 'اختر التاريخ',
  label,
  clearable = false,
  className,
  'aria-label': ariaLabel,
}: {
  value: string
  onChange: (next: string) => void
  min?: string
  max?: string
  placeholder?: string
  /** A short word shown before the date inside the button, such as "من". */
  label?: string
  /** Shows an ✕ that empties the field. */
  clearable?: boolean
  className?: string
  'aria-label'?: string
}) {
  const [open, setOpen] = useState(false)
  const selected = value ? parseIsoDate(value) : undefined
  const [month, setMonth] = useState<Date>(selected ?? parseIsoDate(min && min > todayIsoDate() ? min : todayIsoDate()))
  const disabled = [...(min ? [{ before: parseIsoDate(min) }] : []), ...(max ? [{ after: parseIsoDate(max) }] : [])]

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setMonth(selected ?? parseIsoDate(min && min > todayIsoDate() ? min : todayIsoDate()))
        setOpen(next)
      }}
    >
      <div className={cn('relative w-full', className)}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={ariaLabel ?? label ?? placeholder}
            className={cn(
              'flex h-10 w-full cursor-pointer items-center gap-2 rounded-[10px] border border-border bg-white px-3 text-start text-sm outline-none transition-[border-color,box-shadow] hover:bg-hover focus-visible:border-neutral-900 focus-visible:shadow-[0_0_0_2px_rgba(17,17,17,0.12)] data-[state=open]:border-neutral-900',
              clearable && value && 'pe-9',
            )}
          >
            <CalendarIcon className="h-4 w-4 shrink-0 text-muted" />
            {label && <span className="shrink-0 text-[13px] text-muted">{label}</span>}
            <span
              className={cn('min-w-0 flex-1 truncate', value ? 'font-semibold text-foreground' : 'text-neutral-500')}
            >
              {value ? formatDate(value) : placeholder}
            </span>
          </button>
        </PopoverTrigger>
        {clearable && value && (
          <button
            type="button"
            aria-label="مسح التاريخ"
            title="مسح التاريخ"
            onClick={() => onChange('')}
            className="absolute end-2 top-1/2 flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-hover hover:text-foreground [&_svg]:h-3.5 [&_svg]:w-3.5"
          >
            <X />
          </button>
        )}
      </div>
      <PopoverContent align="start" className="w-auto p-3" dir="rtl">
        <Calendar
          mode="single"
          selected={selected}
          month={month}
          onMonthChange={setMonth}
          disabled={disabled}
          onSelect={(next) => {
            if (!next) return
            onChange(toIsoDate(next))
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}

export type DateRange = { from: string; to: string }

/** One field for a period. One click picks that day; a click on a second day takes every day between them. Values are yyyy-mm-dd. */
export function DateRangeField({
  value,
  onChange,
  min,
  max,
  placeholder = 'اختر الفترة',
  clearable = false,
  className,
  'aria-label': ariaLabel,
}: {
  value: DateRange
  onChange: (next: DateRange) => void
  min?: string
  max?: string
  placeholder?: string
  /** Shows an ✕ that empties the field. */
  clearable?: boolean
  className?: string
  'aria-label'?: string
}) {
  const [open, setOpen] = useState(false)
  const start = () => parseIsoDate(value.from || (min && min > todayIsoDate() ? min : todayIsoDate()))
  const [month, setMonth] = useState<Date>(start)
  const wide = typeof window !== 'undefined' && window.matchMedia('(min-width: 721px)').matches
  const disabled = [...(min ? [{ before: parseIsoDate(min) }] : []), ...(max ? [{ after: parseIsoDate(max) }] : [])]
  const days = value.from && value.to ? dayCount(value.from, value.to) : 0
  const text = !value.from
    ? placeholder
    : !value.to || value.from === value.to
      ? formatDate(value.from)
      : `${formatDate(value.from)} — ${formatDate(value.to)}`

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setMonth(start())
        setOpen(next)
      }}
    >
      <div className={cn('relative w-full', className)}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={ariaLabel ?? placeholder}
            className={cn(
              'flex h-10 w-full cursor-pointer items-center gap-2 rounded-[10px] border border-border bg-white px-3 text-start text-sm outline-none transition-[border-color,box-shadow] hover:bg-hover focus-visible:border-neutral-900 focus-visible:shadow-[0_0_0_2px_rgba(17,17,17,0.12)] data-[state=open]:border-neutral-900',
              clearable && value.from && 'pe-9',
            )}
          >
            <CalendarIcon className="h-4 w-4 shrink-0 text-muted" />
            <span
              className={cn(
                'min-w-0 flex-1 truncate',
                value.from ? 'font-semibold text-foreground' : 'text-neutral-500',
              )}
            >
              {text}
            </span>
            {days > 0 && (
              <span className="shrink-0 rounded-md bg-neutral-900 px-1.5 py-0.5 text-[11px] font-bold text-white tabular-nums">
                {days === 1
                  ? 'يوم'
                  : days === 2
                    ? 'يومان'
                    : `${days.toLocaleString('ar-EG')} ${days <= 10 ? 'أيام' : 'يومًا'}`}
              </span>
            )}
          </button>
        </PopoverTrigger>
        {clearable && value.from && (
          <button
            type="button"
            aria-label="مسح الفترة"
            title="مسح الفترة"
            onClick={() => onChange({ from: '', to: '' })}
            className="absolute end-2 top-1/2 flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-hover hover:text-foreground [&_svg]:h-3.5 [&_svg]:w-3.5"
          >
            <X />
          </button>
        )}
      </div>
      <PopoverContent align="start" className="w-auto p-3" dir="rtl">
        <p className="m-0 mb-2 text-[12px] text-muted">
          اضغط على يوم لاختياره، أو على يوم ثانٍ لاختيار كل الأيام بينهما.
        </p>
        <Calendar
          mode="range"
          numberOfMonths={wide ? 2 : 1}
          selected={
            value.from
              ? { from: parseIsoDate(value.from), to: value.to ? parseIsoDate(value.to) : undefined }
              : undefined
          }
          month={month}
          onMonthChange={setMonth}
          disabled={disabled}
          showOutsideDays={false}
          classNames={{
            months: 'relative flex gap-6',
            selected: '',
            range_middle:
              '[&>button]:rounded-none [&>button]:bg-neutral-200 [&>button]:text-foreground [&>button]:w-9 bg-neutral-200',
          }}
          onSelect={(_range, day) => {
            const picked = toIsoDate(day)
            // First click: that one day. Second click on another day: every day between the two.
            // A click after that starts again from the clicked day.
            if (value.from && value.from === value.to && picked !== value.from) {
              onChange(picked < value.from ? { from: picked, to: value.from } : { from: value.from, to: picked })
            } else {
              onChange({ from: picked, to: picked })
            }
          }}
        />
        <div className="mt-2 flex items-center justify-between gap-3 border-t border-border pt-3">
          <span className="text-sm font-semibold text-foreground">
            {days > 0
              ? days === 1
                ? 'يوم واحد'
                : days === 2
                  ? 'يومان'
                  : `${days.toLocaleString('ar-EG')} ${days <= 10 ? 'أيام' : 'يومًا'}`
              : 'لم تختر أيامًا بعد'}
          </span>
          <div className="flex gap-2">
            {value.from && (
              <button
                type="button"
                onClick={() => onChange({ from: '', to: '' })}
                className="h-8 cursor-pointer rounded-[10px] border border-border bg-white px-3 text-[13px] font-semibold text-foreground hover:bg-hover"
              >
                مسح
              </button>
            )}
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="h-8 cursor-pointer rounded-[10px] bg-neutral-900 px-4 text-[13px] font-semibold text-white hover:bg-black"
            >
              تم
            </button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}

/** Pick separate days: each click adds a day, a second click on it removes it. Values are sorted yyyy-mm-dd. */
export function MultiDayField({
  value,
  onChange,
  min,
  max,
  placeholder = 'اختر الأيام',
  className,
  'aria-label': ariaLabel,
}: {
  value: string[]
  onChange: (next: string[]) => void
  min?: string
  max?: string
  placeholder?: string
  className?: string
  'aria-label'?: string
}) {
  const [open, setOpen] = useState(false)
  const first = () => parseIsoDate(value[0] || (min && min > todayIsoDate() ? min : todayIsoDate()))
  const [month, setMonth] = useState<Date>(first)
  const wide = typeof window !== 'undefined' && window.matchMedia('(min-width: 721px)').matches
  const disabled = [...(min ? [{ before: parseIsoDate(min) }] : []), ...(max ? [{ after: parseIsoDate(max) }] : [])]
  const count = value.length
  const countText =
    count === 1
      ? 'يوم واحد'
      : count === 2
        ? 'يومان'
        : `${count.toLocaleString('ar-EG')} ${count <= 10 ? 'أيام' : 'يومًا'}`

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setMonth(first())
        setOpen(next)
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={ariaLabel ?? placeholder}
          className={cn(
            'flex min-h-10 w-full cursor-pointer flex-wrap items-center gap-1.5 rounded-[10px] border border-border bg-white px-3 py-1.5 text-start text-sm outline-none transition-[border-color,box-shadow] hover:bg-hover focus-visible:border-neutral-900 focus-visible:shadow-[0_0_0_2px_rgba(17,17,17,0.12)] data-[state=open]:border-neutral-900',
            className,
          )}
        >
          <CalendarIcon className="h-4 w-4 shrink-0 text-muted" />
          {count === 0 ? (
            <span className="text-neutral-500">{placeholder}</span>
          ) : (
            <>
              {value.map((day) => (
                <span
                  key={day}
                  className="rounded-md bg-neutral-100 px-2 py-0.5 text-[13px] font-semibold text-foreground"
                >
                  {formatShortDay(day)}
                </span>
              ))}
              <span className="ms-auto shrink-0 rounded-md bg-neutral-900 px-1.5 py-0.5 text-[11px] font-bold text-white">
                {countText}
              </span>
            </>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-3" dir="rtl">
        <p className="m-0 mb-2 text-[12px] text-muted">اضغط على كل يوم تريده. اضغط عليه مرة أخرى لإلغائه.</p>
        <Calendar
          mode="multiple"
          numberOfMonths={wide ? 2 : 1}
          showOutsideDays={false}
          selected={value.map(parseIsoDate)}
          month={month}
          onMonthChange={setMonth}
          disabled={disabled}
          classNames={{ months: 'relative flex gap-6' }}
          onSelect={(_days, day) => {
            const picked = toIsoDate(day)
            onChange(value.includes(picked) ? value.filter((d) => d !== picked) : [...value, picked].sort())
          }}
        />
        <div className="mt-2 flex items-center justify-between gap-3 border-t border-border pt-3">
          <span className="text-sm font-semibold text-foreground">{count ? countText : 'لم تختر أيامًا بعد'}</span>
          <div className="flex gap-2">
            {count > 0 && (
              <button
                type="button"
                onClick={() => onChange([])}
                className="h-8 cursor-pointer rounded-[10px] border border-border bg-white px-3 text-[13px] font-semibold text-foreground hover:bg-hover"
              >
                مسح
              </button>
            )}
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="h-8 cursor-pointer rounded-[10px] bg-neutral-900 px-4 text-[13px] font-semibold text-white hover:bg-black"
            >
              تم
            </button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}

function formatShortDay(value: string): string {
  return parseIsoDate(value).toLocaleDateString('ar-EG', { weekday: 'short', day: 'numeric', month: 'short' })
}
