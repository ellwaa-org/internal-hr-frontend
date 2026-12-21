import type { HTMLAttributes, ReactNode, TdHTMLAttributes, ThHTMLAttributes } from 'react'
import { ScrollArea } from '@/components/ui/scroll-area'
import { cn } from '@/lib/utils'

export function TableSection({
  children,
  footer,
  className,
}: {
  children: ReactNode
  footer?: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'flex w-full min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)] max-[720px]:rounded-xl',
        className,
      )}
    >
      <ScrollArea orientation="horizontal" viewportClassName="overscroll-x-contain">
        {children}
      </ScrollArea>
      {footer ? (
        <div className="border-t border-border bg-[#fcfcfc] px-4 py-3 max-[720px]:px-3">{footer}</div>
      ) : null}
    </div>
  )
}

/** Inside a table, secondary text (`text-muted`, `text-xs`) is darker and larger than elsewhere, so rows stay readable. */
export function Table({
  className,
  compact = false,
  ...props
}: HTMLAttributes<HTMLTableElement> & { compact?: boolean }) {
  return (
    <table
      className={cn(
        'w-full border-collapse text-sm [--color-muted:#404040] [--text-xs:13px]',
        compact ? 'min-w-[520px]' : 'min-w-[960px]',
        className,
      )}
      {...props}
    />
  )
}

export function Th({ className, ...props }: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      className={cn(
        'sticky top-0 z-[1] whitespace-nowrap border-b border-border bg-[#f7f7f8] px-4 py-3 text-start align-middle text-[13px] font-bold text-foreground max-[720px]:px-3 max-[720px]:py-2.5',
        className,
      )}
      {...props}
    />
  )
}

export function ThActions({ className, ...props }: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <Th
      className={cn(
        'sticky end-0 z-[2] w-[1%] bg-[#f7f7f8] ps-2 shadow-[6px_0_10px_-8px_rgba(0,0,0,0.12)]',
        className,
      )}
      {...props}
    />
  )
}

export function Td({ className, ...props }: TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td
      className={cn(
        'border-b border-border px-4 py-3.5 text-start align-middle text-sm font-medium text-foreground max-[720px]:px-3 max-[720px]:py-3',
        className,
      )}
      {...props}
    />
  )
}

export function TdActions({ className, ...props }: TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <Td
      className={cn(
        'sticky end-0 z-[1] w-[1%] whitespace-nowrap bg-white ps-2 shadow-[6px_0_10px_-8px_rgba(0,0,0,0.08)]',
        className,
      )}
      {...props}
    />
  )
}

export function Tr({ className, ...props }: HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr
      className={cn(
        'hover:bg-[#fafafa] [&:last-child_td]:border-b-0 [&:hover_td]:bg-[#fafafa]',
        className,
      )}
      {...props}
    />
  )
}

export function TableMessage({
  colSpan,
  children,
}: {
  colSpan: number
  children: ReactNode
}) {
  return (
    <tr>
      <Td colSpan={colSpan} className="px-4 py-14 text-center text-sm text-muted">
        {children}
      </Td>
    </tr>
  )
}
