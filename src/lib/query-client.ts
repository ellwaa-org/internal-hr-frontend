import { QueryClient } from '@tanstack/react-query'

/** Frequent pages: الموظفون، الحضور والانصراف، المهام الخارجية */
export const QUERY_STALE_TIME_FREQUENT = 1000 * 60 * 5

/** Other pages: الإدارات، المكاتب، … */
export const QUERY_STALE_TIME_DEFAULT = 1000 * 60 * 30

/** @deprecated Prefer QUERY_STALE_TIME_DEFAULT or QUERY_STALE_TIME_FREQUENT */
export const QUERY_STALE_TIME = QUERY_STALE_TIME_DEFAULT

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: QUERY_STALE_TIME_DEFAULT,
      gcTime: QUERY_STALE_TIME_DEFAULT * 2,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
})

export const queryKeys = {
  users: {
    all: ['users'] as const,
    list: (params: {
      page: number
      limit: number
      search: string
      role: string
      status: string
      department?: string
      absentStreak?: number
    }) => [...queryKeys.users.all, 'list', params] as const,
    directory: (params?: { limit?: number; role?: string; search?: string }) =>
      [...queryKeys.users.all, 'directory', params ?? {}] as const,
  },
  departments: {
    all: ['departments'] as const,
    list: (params: { page: number; limit: number; search: string; withoutAdmin?: boolean }) =>
      [...queryKeys.departments.all, 'list', params] as const,
    options: () => [...queryKeys.departments.all, 'options'] as const,
    tree: () => [...queryKeys.departments.all, 'tree'] as const,
    unassigned: () => [...queryKeys.departments.all, 'unassigned'] as const,
    users: (departmentId: number, params?: { page?: number; search?: string }) =>
      [...queryKeys.departments.all, 'users', departmentId, params ?? {}] as const,
  },
  offices: {
    all: ['offices'] as const,
    list: (params: {
      page: number
      limit: number
      search: string
      acceptRewards: string
      requireWifiCheck: string
    }) => [...queryKeys.offices.all, 'list', params] as const,
    options: () => [...queryKeys.offices.all, 'options'] as const,
    users: (officeId: number, params?: { page?: number; search?: string }) =>
      [...queryKeys.offices.all, 'users', officeId, params ?? {}] as const,
  },
  attendance: {
    all: ['attendance'] as const,
    list: (params: {
      page: number
      limit: number
      from: string
      to: string
      dayStatus: string
      officeId: string
      type?: string
      userId?: string
    }) => [...queryKeys.attendance.all, 'list', params] as const,
    users: (params: {
      page: number
      limit: number
      today: boolean
      from: string
      to: string
      status: string
      officeId: string
      departmentId: string
      type?: string
      search?: string
    }) => [...queryKeys.attendance.all, 'users', params] as const,
    detail: (id: string) => [...queryKeys.attendance.all, 'detail', id] as const,
    user: (
      userId: number,
      params: { page: number; limit: number; from: string; to: string; type?: string },
    ) => [...queryKeys.attendance.all, 'user', userId, params] as const,
  },
  roles: {
    all: ['roles'] as const,
    list: (params: { page: number; limit: number; search: string }) =>
      [...queryKeys.roles.all, 'list', params] as const,
    /** GET /roles/permissions — full permission catalog for the role editor. */
    catalog: () => [...queryKeys.roles.all, 'catalog'] as const,
    /** Flat role options for selects (requires role.readAll). */
    options: () => [...queryKeys.roles.all, 'options'] as const,
  },
  profile: {
    me: ['profile', 'me'] as const,
  },
  securityLogs: {
    all: ['security-logs'] as const,
    devices: (userId: number) => [...queryKeys.securityLogs.all, 'devices', userId] as const,
    attendance: (userId: number) =>
      [...queryKeys.securityLogs.all, 'attendance', userId] as const,
  },
  auditLogs: {
    all: ['audit-logs'] as const,
    list: (params: {
      page: number
      limit: number
      action?: string
      module?: string
      actorId?: number
      actorType?: string
      entityId?: string
      startDate?: string
      endDate?: string
      sortOrder?: string
    }) => [...queryKeys.auditLogs.all, 'list', params] as const,
    /** Wide probe page — distinct entityType values power the module filter. */
    modules: () => [...queryKeys.auditLogs.all, 'modules'] as const,
  },
  settings: {
    all: ['settings'] as const,
  },
  reports: {
    all: ['reports'] as const,
    monthly: (userId: number, month: string) =>
      [...queryKeys.reports.all, 'monthly', userId, month] as const,
  },
}
