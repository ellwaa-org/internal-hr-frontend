import { hasAnyPermission, type Permission, type PermissionHolder } from './permissions'

type NavUser = PermissionHolder & { managedDepartments?: unknown[]; canAccessDashboard?: boolean }

export const NAV_PAGES = [
  'employees',
  'departments',
  'offices',
  'attendance',
  'policies',
  'posts',
  'leave',
  'tasks',
  'reports',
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
  roles: ['role.read', 'role.readAll', 'role.create', 'role.update', 'role.delete'],
  auditLogs: ['auditLog.read'],
  settings: null,
}

/** What a department admin opens without a company-wide permission; the API limits it to their staff. */
const DEPARTMENT_ADMIN_PAGES: readonly NavPage[] = ['employees', 'attendance', 'leave', 'tasks', 'reports']

/** All that someone without dashboard access sees; the API limits it to their own departments. */
const EVERYONE_PAGES: readonly NavPage[] = ['policies', 'posts']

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
  if (user?.managedDepartments?.length && DEPARTMENT_ADMIN_PAGES.includes(page)) return true
  const required = NAV_PERMISSIONS[page]
  if (!required || required.length === 0) return true
  return hasAnyPermission(user, ...required)
}

export function visibleNavPages(user: NavUser | null | undefined): NavPage[] {
  return NAV_PAGES.filter((page) => canAccessNavPage(user, page))
}

/** Landing page for redirects — first page the user can open (everyone can open policies). */
export function firstAllowedPage(user: NavUser | null | undefined): NavPage {
  return visibleNavPages(user)[0] ?? 'policies'
}
