import type { InputHTMLAttributes, ReactNode } from 'react'
import { ChevronLeft, Search } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { NAV_PATHS, NAV_TITLES, navPageFromPath } from '@/lib/nav'
import { cn } from '@/lib/utils'

export function SearchField({
  className,
  inputClassName,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { inputClassName?: string }) {
  return (
    <label
      className={cn(
        'flex h-10 min-w-[200px] flex-[1_1_240px] items-center gap-2 rounded-[10px] border border-border bg-white px-3 max-[720px]:min-w-0 max-[720px]:w-full max-[720px]:flex-auto',
        className,
      )}
    >
      <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden />
      <input
        type="search"
        className={cn(
          'min-w-0 flex-1 border-none bg-transparent text-sm text-foreground outline-none placeholder:text-neutral-500',
          inputClassName,
        )}
        {...props}
      />
    </label>
  )
}

/** Where this page sits: home, its section when it is inside one, then the page itself. */
function Breadcrumbs({ title }: { title: string }) {
  const { pathname } = useLocation()
  const page = navPageFromPath(pathname)
  const section = page && pathname.replace(/\/+$/, '') !== NAV_PATHS[page] ? page : null
  const link =
    'rounded text-muted no-underline hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900'
  return (
    <nav aria-label="مسار الصفحة">
      <ol className="m-0 flex min-w-0 list-none flex-wrap items-center gap-1.5 p-0 text-[13px] [&_svg]:h-3.5 [&_svg]:w-3.5 [&_svg]:shrink-0 [&_svg]:text-muted">
        <li><Link to="/" className={link}>الرئيسية</Link></li>
        {section && (
          <li className="flex items-center gap-1.5">
            <ChevronLeft aria-hidden />
            <Link to={NAV_PATHS[section]} className={link}>{NAV_TITLES[section]}</Link>
          </li>
        )}
        <li className="flex min-w-0 items-center gap-1.5">
          <ChevronLeft aria-hidden />
          <span aria-current="page" className="truncate font-semibold text-foreground">{title}</span>
        </li>
      </ol>
    </nav>
  )
}

/** The top of every page: breadcrumbs, title, one line about the page, and its actions. */
export function PageHeader({
  title,
  scope,
  subtitle,
  action,
}: {
  title: string
  /** The department(s) the page is limited to, shown after the title. */
  scope?: string
  subtitle?: string
  action?: ReactNode
}) {
  return (
    <header className="flex w-full min-w-0 flex-col gap-3">
      <Breadcrumbs title={title} />
      <div className="flex flex-wrap items-start justify-between gap-4 max-[720px]:flex-col max-[720px]:items-stretch max-[720px]:gap-3">
        <div className="min-w-0">
          <h1 className="m-0 mb-1 text-2xl font-bold text-foreground [overflow-wrap:anywhere] max-[720px]:text-xl">{title}{scope && <> لقسم {scope}</>}</h1>
          {subtitle ? <p className="m-0 text-sm text-muted max-[720px]:text-[13px]">{subtitle}</p> : null}
        </div>
        {action}
      </div>
    </header>
  )
}

export function PageShell({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex w-full min-w-0 flex-col gap-4 max-[720px]:gap-3', className)}>
      {children}
    </div>
  )
}

export function FiltersBar({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2.5 max-[720px]:flex-col max-[720px]:items-stretch max-[720px]:gap-2">
      {children}
    </div>
  )
}
