import { hasAnyPermission, type Permission, type PermissionHolder } from './permissions'

type NavUser = PermissionHolder & { managedDepartments?: unknown[]; canAccessDashboard?: boolean; role?: string }

/** In sidebar order; the first one a person can open is where they land. */
export const NAV_PAGES = [
  'attendance',
  'leave',
  'tasks',
  'reports',
  'unanswered',
  'complaints',
  'alerts',
  'payroll',
  'policies',
  'posts',
  'employees',
  'departments',
  'offices',
  'roles',
  'auditLogs',
  'settings',
] as const

export type NavPage = (typeof NAV_PAGES)[number]

export const NAV_PATHS = {
  employees: '/employees',
  departments: '/departments',
  offices: '/offices',
  attendance: '/attendance',
  policies: '/policies',
  posts: '/posts',
  leave: '/leave',
  tasks: '/tasks',
  reports: '/reports',
  unanswered: '/unanswered',
  complaints: '/complaints',
  alerts: '/alerts',
  payroll: '/payroll',
  roles: '/roles',
  auditLogs: '/audit-logs',
  settings: '/settings',
} as const satisfies Record<NavPage, string>

export const NAV_TITLES: Record<NavPage, string> = {
  employees: 'الموظفون',
  departments: 'الإدارات',
  offices: 'المكاتب',
  attendance: 'الحضور والانصراف',
  policies: 'السياسات',
  posts: 'القرارات والتصريحات',
  leave: 'الإجازات',
  tasks: 'المهام الخارجية',
  reports: 'التقرير الشهري',
  unanswered: 'بانتظار الرد',
  complaints: 'التظلمات',
  alerts: 'التنبيهات',
  payroll: 'مفردات المرتب',
  roles: 'الأدوار والصلاحيات',
  auditLogs: 'سجل التغييرات',
  settings: 'الإعدادات',
}

/**
 * Permissions required to open each page (any-of). `null` = always visible to
 * signed-in users. Keys mirror specific backend pages, so hardcoding here is fine.
 */
export const NAV_PERMISSIONS: Record<NavPage, readonly Permission[] | null> = {
  employees: ['user.readAll'],
  departments: ['department.read', 'department.readAll'],
  offices: ['office.read', 'office.readAll'],
  attendance: ['attendance.readAll'],
  policies: null,
  posts: null,
  leave: null,
  tasks: ['attendance.readAll'],
  reports: ['attendance.readAll'],
  unanswered: ['attendance.justificationManage'],
  complaints: ['attendance.justificationManage'],
  alerts: ['user.readAll'],
  payroll: ['user.update'],
  roles: ['role.read', 'role.readAll', 'role.create', 'role.update', 'role.delete'],
  auditLogs: ['auditLog.read'],
  settings: null,
}

/** What a department admin opens without a company-wide permission; the API limits it to their staff. */
const DEPARTMENT_ADMIN_PAGES: readonly NavPage[] = ['employees', 'attendance', 'leave', 'tasks', 'reports', 'unanswered', 'complaints', 'alerts']

/** All that someone without dashboard access sees; the API limits it to their own departments. */
const EVERYONE_PAGES: readonly NavPage[] = ['policies', 'posts']

/** HR, system admins and anyone allowed to read every employee or every attendance. */
export function seesWholeCompany(user: NavUser): boolean {
  return user.role === 'HR' || user.role === 'ADMIN' || hasAnyPermission(user, 'user.readAll', 'attendance.readAll')
}

export function navPageFromPath(pathname: string): NavPage | null {
  const normalized = pathname.replace(/\/+$/, '') || '/'
  for (const page of NAV_PAGES) {
    if (normalized === NAV_PATHS[page] || normalized.startsWith(`${NAV_PATHS[page]}/`)) return page
  }
  return null
}

/** Access decision for a nav entry / route — permissions only, never role names. */
export function canAccessNavPage(user: NavUser | null | undefined, page: NavPage): boolean {
  if (user?.canAccessDashboard === false && !EVERYONE_PAGES.includes(page)) return false
  // A department admin who is not HR or a system admin sees their department's pages and nothing else.
  if (user?.managedDepartments?.length && !seesWholeCompany(user)) return DEPARTMENT_ADMIN_PAGES.includes(page) || EVERYONE_PAGES.includes(page)
  if (user?.managedDepartments?.length && DEPARTMENT_ADMIN_PAGES.includes(page)) return true
  const required = NAV_PERMISSIONS[page]
  if (!required || required.length === 0) return true
  return hasAnyPermission(user, ...required)
}

export function visibleNavPages(user: NavUser | null | undefined): NavPage[] {
  return NAV_PAGES.filter((page) => canAccessNavPage(user, page))
}

/** Landing page after signing in: department admins start on their department's attendance, everyone else on the first page they can open. */
export function firstAllowedPage(user: NavUser | null | undefined): NavPage {
  if (user?.managedDepartments?.length && canAccessNavPage(user, 'attendance')) return 'attendance'
  return visibleNavPages(user)[0] ?? 'policies'
}
