import { createContext, useContext } from 'react'
import { hasPermission } from '@/lib/permissions'

export interface Scope {
  departments: string[]
  permissions: string[]
  role?: string
  /** May open the monthly report (of their own staff, or of everyone). */
  canOpenReports?: boolean
  /** Sees every department, not only their own. */
  seesEveryone?: boolean
  /** The signed-in person. */
  userId?: number
}

/** Given by the dashboard shell around every page. */
export const DepartmentScope = createContext<Scope>({ departments: [], permissions: [] })

/**
 * The departments a page is limited to, as words for its title ("خدمة العملاء" or "أ وب"),
 * or nothing when the person sees everyone through `everyone` (or as HR or an admin).
 */
export function useDepartmentScope(everyone: string): string | undefined {
  const { departments, permissions, role } = useContext(DepartmentScope)
  if (!departments.length || hasPermission(permissions, everyone) || role === 'HR' || role === 'ADMIN') return undefined
  return departments.length === 1 ? departments[0] : `${departments.slice(0, -1).join('، ')} و${departments.at(-1)}`
}

/** HR, system admins and anyone allowed to read everyone: they can pick a department in filters. */
export function useSeesAllDepartments(): boolean {
  const { permissions, role } = useContext(DepartmentScope)
  return role === 'HR' || role === 'ADMIN' || hasPermission(permissions, 'user.readAll') || hasPermission(permissions, 'attendance.readAll')
}

/**
 * Whether the signed-in person may accept or reject this person's late arrivals, early leaves and absences:
 * HR for anyone, a department admin for their own staff but never for themselves.
 */
export function useCanReviewAttendance(): (personId?: number) => boolean {
  const { departments, permissions, userId } = useContext(DepartmentScope)
  const hr = hasPermission(permissions, 'attendance.justificationManage')
  return (personId) => hr || (departments.length > 0 && personId !== userId)
}
