import { useContext, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { DepartmentScope } from '@/lib/department-scope'
import { monthlyReportPath } from '@/lib/report-period'
import { cn } from '@/lib/utils'

/**
 * An employee's name that opens their monthly report.
 * Plain text when the viewer cannot open reports, or when the person may be outside the
 * viewer's departments (`anyDepartment`, for reviewers, admins and actors) and the viewer
 * only sees their own departments.
 */
export function EmployeeLink({
  id,
  children,
  anyDepartment = false,
  className,
  title,
}: {
  id: number | null | undefined
  children: ReactNode
  anyDepartment?: boolean
  className?: string
  title?: string
}) {
  const { canOpenReports, seesEveryone } = useContext(DepartmentScope)
  if (!id || !canOpenReports || (anyDepartment && !seesEveryone)) {
    return (
      <span className={className} title={title}>
        {children}
      </span>
    )
  }
  return (
    <Link
      to={monthlyReportPath(id)}
      title={title ?? 'عرض التقرير الشهري'}
      onClick={(event) => event.stopPropagation()}
      className={cn(
        'cursor-pointer rounded-sm underline decoration-neutral-300 decoration-1 underline-offset-4 transition-colors hover:decoration-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900',
        className,
      )}
    >
      {children}
    </Link>
  )
}
