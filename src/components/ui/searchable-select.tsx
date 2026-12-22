import { useId, useMemo, useState } from 'react'
import { Check, ChevronsUpDown, Search } from 'lucide-react'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

export type SearchableSelectOption = {
  value: string
  label: string
  /** Extra text used only for filtering (e.g. employee code). */
  keywords?: string
}

type SearchableSelectProps = {
  value?: string
  onValueChange: (value: string) => void
  options: SearchableSelectOption[]
  placeholder?: string
  searchPlaceholder?: string
  emptyText?: string
  className?: string
  disabled?: boolean
  'aria-label'?: string
}

/** shadcn-style combobox: a trigger button and a floating, searchable list (Radix Popover). */
export function SearchableSelect({
  value,
  onValueChange,
  options,
  placeholder = 'اختر…',
  searchPlaceholder = 'بحث بالاسم…',
  emptyText = 'لا توجد نتائج',
  className,
  disabled,
  'aria-label': ariaLabel,
}: SearchableSelectProps) {
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)

  const selected = options.find((o) => o.value === value)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return options
    return options.filter((o) => `${o.label} ${o.keywords ?? ''}`.toLowerCase().includes(q))
  }, [options, query])

  const change = (next: boolean) => {
    setOpen(next)
    if (!next) setQuery('')
    setActive(0)
  }
  const pick = (option: SearchableSelectOption | undefined) => {
    if (!option) return
    onValueChange(option.value)
    change(false)
  }

  return (
    <Popover open={open} onOpenChange={change}>
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-label={ariaLabel}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listId}
          disabled={disabled}
          className={cn(
            'inline-flex h-10 w-full min-w-[220px] cursor-pointer items-center justify-between gap-2 rounded-[10px] border border-border bg-white px-3 text-sm text-foreground outline-none transition-[border-color,box-shadow] hover:bg-[#fafafa] focus-visible:border-neutral-900 focus-visible:shadow-[0_0_0_2px_rgba(17,17,17,0.12)] disabled:cursor-not-allowed disabled:opacity-55 data-[state=open]:border-neutral-900 data-[state=open]:shadow-[0_0_0_2px_rgba(17,17,17,0.12)]',
            className,
          )}
        >
          <span className={cn('truncate text-start', !selected && 'text-muted')}>{selected?.label ?? placeholder}</span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 text-muted" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] min-w-[220px] overflow-hidden p-0">
        <div className="flex items-center gap-2 border-b border-border px-2.5 py-2">
          <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActive(0)
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                const step = e.key === 'ArrowDown' ? 1 : -1
                setActive((i) => (filtered.length ? (i + step + filtered.length) % filtered.length : 0))
                return
              }
              if (e.key !== 'Enter') return
              // Enter picks the highlighted match; it must never submit the form around the picker.
              e.preventDefault()
              e.stopPropagation()
              pick(filtered[active] ?? filtered[0])
            }}
            placeholder={searchPlaceholder}
            className="h-8 w-full border-0 bg-transparent text-sm text-foreground outline-none placeholder:text-neutral-500"
            aria-autocomplete="list"
            aria-controls={listId}
            aria-activedescendant={filtered[active] ? `${listId}-${active}` : undefined}
          />
        </div>
        <ScrollArea className="max-h-60">
          <ul id={listId} role="listbox" aria-label={ariaLabel ?? placeholder} className="m-0 list-none p-1.5">
            {filtered.length === 0 ? (
              <li className="px-2.5 py-3 text-center text-[13px] text-muted">{emptyText}</li>
            ) : (
              filtered.map((option, index) => {
                const isSelected = option.value === value
                return (
                  <li key={option.value} id={`${listId}-${index}`} role="option" aria-selected={isSelected}>
                    <button
                      type="button"
                      tabIndex={-1}
                      onMouseEnter={() => setActive(index)}
                      className={cn(
                        'flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-start text-sm text-foreground outline-none',
                        (index === active || isSelected) && 'bg-hover',
                      )}
                      onClick={() => pick(option)}
                    >
                      <span className="min-w-0 truncate">{option.label}</span>
                      {isSelected ? <Check className="h-4 w-4 shrink-0 text-foreground" aria-hidden /> : null}
                    </button>
                  </li>
                )
              })
            )}
          </ul>
        </ScrollArea>
      </PopoverContent>
    </Popover>
  )
}
