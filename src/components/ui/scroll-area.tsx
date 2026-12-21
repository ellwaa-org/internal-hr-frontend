import * as ScrollAreaPrimitive from '@radix-ui/react-scroll-area'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

function ScrollBar({ orientation }: { orientation: 'vertical' | 'horizontal' }) {
  return (
    <ScrollAreaPrimitive.Scrollbar
      orientation={orientation}
      className={cn(
        'z-[3] flex touch-none select-none p-0.5 transition-colors hover:bg-neutral-200/60',
        orientation === 'vertical' ? 'h-full w-2.5' : 'h-2.5 flex-col',
      )}
    >
      <ScrollAreaPrimitive.Thumb className="relative flex-1 rounded-full bg-neutral-400 hover:bg-neutral-500" />
    </ScrollAreaPrimitive.Scrollbar>
  )
}

/**
 * shadcn scroll area. Give it a height or `max-h-*`; the bar shows only when the content does not fit.
 * Vertical by default, `horizontal` for wide content such as tables, `both` for code.
 */
export function ScrollArea({
  children,
  className,
  viewportClassName,
  orientation = 'vertical',
  dir = 'rtl',
}: {
  children: ReactNode
  className?: string
  viewportClassName?: string
  orientation?: 'vertical' | 'horizontal' | 'both'
  dir?: 'rtl' | 'ltr'
}) {
  return (
    <ScrollAreaPrimitive.Root type="auto" dir={dir} className={cn('relative flex min-w-0 flex-col overflow-hidden', className)}>
      <ScrollAreaPrimitive.Viewport
        className={cn(
          'min-h-0 w-full grow rounded-[inherit]',
          // The wrapper is a table by default, which stops long text from being cut to the width.
          orientation === 'vertical' && '[&>div]:!block',
          viewportClassName,
        )}
      >
        {children}
      </ScrollAreaPrimitive.Viewport>
      {orientation !== 'horizontal' && <ScrollBar orientation="vertical" />}
      {orientation !== 'vertical' && <ScrollBar orientation="horizontal" />}
      <ScrollAreaPrimitive.Corner />
    </ScrollAreaPrimitive.Root>
  )
}
