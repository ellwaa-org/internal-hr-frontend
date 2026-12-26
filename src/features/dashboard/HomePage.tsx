import { waitingNotificationIds } from './notification-read'
import { lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from 'react'
import {
  BookText,
  Briefcase,
  Building2,
  CalendarCheck,
  ChevronUp,
  FileBarChart,
  Inbox,
  MessageSquareWarning,
  Banknote,
  BellRing,
  Loader2,
  LogOut,
  Megaphone,
  MapPin,
  RefreshCw,
  ScrollText,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react'
import { Navigate, NavLink, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { ScrollArea } from '@/components/ui/scroll-area'
import { clearToken, complaintsWaitingCount, getAlerts, getProfile, getUnanswered, logout, type Profile } from '@/lib/api'
import { useQuery } from '@tanstack/react-query'
import { NotificationBell } from '@/features/dashboard/NotificationBell'
import { isUnauthorizedError } from '@/lib/errors'
import { DepartmentScope } from '@/lib/department-scope'
import { NAV_PATHS, NAV_TITLES, canAccessNavPage, firstAllowedPage, navPageFromPath, seesWholeCompany, type NavPage } from '@/lib/nav'
import { hasPermission, roleLabel } from '@/lib/permissions'
import { useApiError } from '@/features/policies/use-api-error'
import { notify } from '@/lib/toast'
import AttendancePage from '@/features/attendance/AttendancePage'
import LeavePage from '@/features/leave/LeavePage'
import AuditLogsPage from '@/features/audit/AuditLogsPage'
import DepartmentsPage from '@/features/departments/DepartmentsPage'
import EmployeesPage from '@/features/employees/EmployeesPage'
import OfficesPage from '@/features/offices/OfficesPage'
import RolesPage from '@/features/roles/RolesPage'
import SettingsPage from '@/features/settings/SettingsPage'
import TasksPage from '@/features/tasks/TasksPage'
import MonthlyReportPage from '@/features/reports/MonthlyReportPage'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Sidebar,
  SidebarClose,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarSeparator,
  SidebarTrigger,
} from '@/components/ui/sidebar'
import { useSidebar } from '@/components/ui/sidebar-context'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import logo from '@/assets/logo.webp'

// The text editor is large, so it is loaded only when a policy is opened.
const PoliciesPage = lazy(() => import('@/features/policies/PoliciesPage'))
const PolicyPage = lazy(() => import('@/features/policies/PolicyPage'))
const PolicyForm = lazy(() => import('@/features/policies/PolicyForm').then((module) => ({ default: module.PolicyForm })))
const PostsPage = lazy(() => import('@/features/posts/PostsPage'))
const UnansweredPage = lazy(() => import('@/features/unanswered/UnansweredPage'))
const AlertsPage = lazy(() => import('@/features/alerts/AlertsPage'))
const ComplaintsPage = lazy(() => import('@/features/complaints/ComplaintsPage'))
const PayrollPage = lazy(() => import('@/features/payroll/PayrollPage'))

const NAV_ICONS: Record<NavPage, typeof Users> = {
  employees: Users,
  departments: Building2,
  offices: MapPin,
  attendance: CalendarCheck,
  policies: BookText,
  posts: Megaphone,
  leave: CalendarCheck,
  tasks: Briefcase,
  reports: FileBarChart,
  unanswered: Inbox,
  complaints: MessageSquareWarning,
  payroll: Banknote,
  alerts: BellRing,
  roles: ShieldCheck,
  auditLogs: ScrollText,
  settings: Settings,
}

const NAV_GROUPS: { label: string; pages: NavPage[] }[] = [
  { label: 'المتابعة اليومية', pages: ['attendance', 'unanswered', 'complaints', 'alerts', 'leave', 'tasks', 'reports'] },
  { label: 'الشركة', pages: ['policies', 'posts'] },
  { label: 'الإدارة', pages: ['employees', 'payroll', 'departments', 'offices'] },
  { label: 'النظام', pages: ['auditLogs', 'settings'] },
]

function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join('')
    .toUpperCase()
}

function UserFooter({
  profile,
  onSignOut,
  onRefreshPermissions,
  refreshingPermissions,
}: {
  profile: Profile | null
  onSignOut: () => void
  onRefreshPermissions: () => void
  refreshingPermissions: boolean
}) {
  const { collapsed } = useSidebar()
  const name = profile?.fullName ?? 'الملف الشخصي'
  const role = roleLabel(profile?.role)

  const trigger = (
    <DropdownMenuTrigger asChild>
      <button
        type="button"
        className={cn(
          'flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] border-none bg-transparent p-2 text-start text-inherit transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent',
          collapsed && 'justify-center',
        )}
      >
        <Avatar>
          <AvatarImage src="" alt={name} />
          <AvatarFallback>{initialsOf(name)}</AvatarFallback>
        </Avatar>
        {!collapsed && (
          <>
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-sm font-semibold text-foreground">{name}</span>
              <span className="truncate text-xs text-muted">{role}</span>
            </span>
            <ChevronUp className="ms-auto h-4 w-4 shrink-0 text-muted" />
          </>
        )}
      </button>
    </DropdownMenuTrigger>
  )

  return (
    <DropdownMenu>
      {collapsed ? (
        <Tooltip>
          <TooltipTrigger asChild>{trigger}</TooltipTrigger>
          <TooltipContent side="left">{name}</TooltipContent>
        </Tooltip>
      ) : (
        trigger
      )}
      <DropdownMenuContent side="top" align="end" className="min-w-[220px]">
        <DropdownMenuLabel>الملف الشخصي</DropdownMenuLabel>
        <div className="flex flex-col gap-0.5 px-2.5 pt-1 pb-2.5">
          <span className="text-sm font-semibold text-foreground">{name}</span>
          {role && <span className="text-xs text-muted">{role}</span>}
          {!!profile?.managedDepartments?.length && (
            <span className="text-xs text-muted">
              مسؤول إدارة: {profile.managedDepartments.map(({ name }) => name).join('، ')}
            </span>
          )}
          {profile && <span className="text-xs text-muted">كود الموظف: {profile.employeeCode}</span>}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={refreshingPermissions} onSelect={onRefreshPermissions}>
          <RefreshCw className={cn(refreshingPermissions && 'animate-spin')} />
          تحديث الصلاحيات
        </DropdownMenuItem>
        <DropdownMenuItem variant="danger" onSelect={onSignOut}>
          <LogOut />
          تسجيل الخروج
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Route guard — hides nothing from the URL bar, but blocks pages without permission. */
function RequirePermission({
  profile,
  page,
  children,
}: {
  profile: Profile
  page: NavPage
  children: ReactNode
}) {
  if (!canAccessNavPage(profile, page)) {
    return (
      <div className="m-6 max-w-[480px] rounded-2xl border border-border bg-white p-7 shadow-card">
        <div className="mb-2 flex items-center gap-2 text-warning">
          <ShieldAlert className="h-5 w-5" />
          <span className="text-sm font-bold">403 — لا تملك صلاحية الوصول</span>
        </div>
        <p className="m-0 text-sm leading-relaxed text-muted">
          لا تملك صلاحية عرض صفحة «{NAV_TITLES[page]}». تواصل مع المسؤول إذا كنت تعتقد أن هذا خطأ.
        </p>
        <a
          className="mt-4 inline-flex h-10 items-center rounded-[10px] bg-neutral-900 px-4 text-sm font-semibold text-white no-underline"
          href={NAV_PATHS[firstAllowedPage(profile)]}
        >
          العودة للصفحة الرئيسية
        </a>
      </div>
    )
  }
  return <>{children}</>
}

function HomeShell({
  profile,
  token,
  onSignOut,
  onRefreshPermissions,
  refreshingPermissions,
}: {
  profile: Profile
  token: string
  onSignOut: () => void
  onRefreshPermissions: () => void
  refreshingPermissions: boolean
}) {
  const { setOpenMobile } = useSidebar()
  // How many items wait for an answer, shown next to "بانتظار الرد".
  const unanswered = useQuery({
    queryKey: ['unanswered', 'current', profile.id],
    queryFn: () => getUnanswered(token),
    enabled: canAccessNavPage(profile, 'unanswered'),
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  }).data
  const waiting = unanswered?.total
  const openAlerts = useQuery({
    queryKey: ['alerts', 'open', profile.id],
    queryFn: () => getAlerts(token, 'open'),
    enabled: canAccessNavPage(profile, 'alerts'),
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  }).data
  const complaintsWaiting = useQuery({
    queryKey: ['complaints-waiting', profile.id],
    queryFn: () => complaintsWaitingCount(token),
    enabled: canAccessNavPage(profile, 'complaints'),
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  }).data
  const counts: Partial<Record<NavPage, number | undefined>> = {
    unanswered: waiting,
    alerts: openAlerts?.length,
    complaints: complaintsWaiting,
  }
  const location = useLocation()
  const fallbackPage = firstAllowedPage(profile)
  const page = navPageFromPath(location.pathname) ?? fallbackPage
  const closeMobile = () => setOpenMobile(false)

  return (
    <>
      <Sidebar>
        <SidebarHeader>
          <img
            src={logo}
            className="h-[34px] w-[34px] shrink-0 object-contain"
            alt="شعار اللواء للخدمات القانونية"
          />
          <SidebarLabel className="text-[15px] font-bold text-foreground">
            اللواء للخدمات القانونية
          </SidebarLabel>
          <SidebarClose />
        </SidebarHeader>

        <SidebarContent>
          <SidebarMenu>
            {NAV_GROUPS.map((group) => {
              const visible = group.pages.filter((p) => canAccessNavPage(profile, p))
              if (visible.length === 0) return null
              return (
                <SidebarGroup key={group.label}>
                  <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
                  {visible.map((item) => {
                    const Icon = NAV_ICONS[item]
                    return (
                      <SidebarMenuItem key={item}>
                        <SidebarMenuButton
                          asChild
                          isActive={page === item}
                          tooltip={NAV_TITLES[item]}
                          onClick={closeMobile}
                        >
                          <NavLink to={NAV_PATHS[item]}>
                            <Icon />
                            <SidebarLabel>{NAV_TITLES[item]}</SidebarLabel>
                            {counts[item] ? (
                              <span className="ms-auto rounded-full bg-warning-soft px-1.5 text-xs font-bold text-warning">{counts[item]}</span>
                            ) : null}
                          </NavLink>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    )
                  })}
                </SidebarGroup>
              )
            })}
          </SidebarMenu>
        </SidebarContent>

        <SidebarFooter>
          <SidebarSeparator />
          <UserFooter
            profile={profile}
            onSignOut={onSignOut}
            onRefreshPermissions={onRefreshPermissions}
            refreshingPermissions={refreshingPermissions}
          />
        </SidebarFooter>
      </Sidebar>

      <div className="flex min-h-0 min-w-0 max-w-full flex-1 flex-col overflow-hidden">
        <header className="sticky top-0 z-10 flex h-16 shrink-0 items-center gap-3 border-b border-border bg-white px-5 max-md:gap-2 max-md:px-3">
          <SidebarTrigger />
          <NotificationBell
            userId={profile.id}
            waitingIds={canAccessNavPage(profile, 'unanswered') ? waitingNotificationIds(unanswered) : []}
            alerts={openAlerts}
            waiting={canAccessNavPage(profile, 'unanswered') ? (waiting ?? 0) : undefined}
            complaints={complaintsWaiting}
          />
        </header>
        <ScrollArea className="min-h-0 max-w-full flex-1">
          <main className="p-7 max-md:px-3 max-md:pt-3.5 max-md:pb-5">
            <Suspense fallback={<Loader2 className="mx-auto h-6 w-6 animate-spin text-muted" aria-label="جارٍ التحميل" />}>
              <DepartmentScope.Provider
                value={{
                  departments: (profile?.managedDepartments ?? []).map(({ name }) => name),
                  permissions: profile?.permissions ?? [],
                  role: profile?.role,
                  canOpenReports: !!profile && canAccessNavPage(profile, 'reports'),
                  seesEveryone: !!profile && seesWholeCompany(profile),
                  userId: profile?.id,
                }}
              >
                <Outlet />
              </DepartmentScope.Provider>
            </Suspense>
          </main>
        </ScrollArea>
      </div>
    </>
  )
}

function HomePage({ token, onSignOut }: { token: string; onSignOut: () => void }) {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [refreshingPermissions, setRefreshingPermissions] = useState(false)

  useEffect(() => {
    let cancelled = false
    getProfile(token)
      .then((data) => {
        if (cancelled) return
        setProfile(data)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        if (isUnauthorizedError(err)) {
          notify.error(err, 'انتهت الجلسة. يرجى تسجيل الدخول مرة أخرى.')
          clearToken()
          onSignOut()
          return
        }
        // A busy or unreachable server does not end the session.
        setLoadFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [token, onSignOut, attempt])

  const handleRefreshPermissions = useCallback(() => {
    if (!token || refreshingPermissions) return
    setRefreshingPermissions(true)
    const toastId = notify.loading('جارٍ تحديث الصلاحيات...')
    getProfile(token)
      .then((data) => {
        notify.dismiss(toastId)
        setProfile(data)
        notify.success('تم تحديث الصلاحيات')
      })
      .catch((err: unknown) => {
        notify.dismiss(toastId)
        if (isUnauthorizedError(err)) {
          notify.error(err, 'انتهت الجلسة. يرجى تسجيل الدخول مرة أخرى.')
          clearToken()
          onSignOut()
          return
        }
        notify.error(err, 'تعذر تحديث الصلاحيات.')
      })
      .finally(() => setRefreshingPermissions(false))
  }, [token, refreshingPermissions, onSignOut])

  const handlePolicyError = useApiError(onSignOut)
  const handleSignOut = () => {
    // Fire-and-forget: records the logout audit row before the token is dropped.
    logout(token)
    clearToken()
    notify.info('تم تسجيل الخروج', 'نراك قريباً.')
    onSignOut()
  }

  if (!profile) {
    return (
      <div className="m-6 flex max-w-[480px] flex-col items-start gap-4 rounded-2xl border border-border bg-white p-7 shadow-card">
        <p className="m-0 text-sm text-foreground">
          {loadFailed ? 'تعذر الاتصال بالنظام الآن. انتظر قليلاً ثم أعد المحاولة.' : 'جارٍ التحقق من الصلاحيات...'}
        </p>
        {loadFailed && (
          <div className="flex gap-2">
            <Button
              variant="primary"
              onClick={() => {
                setLoadFailed(false)
                setAttempt((count) => count + 1)
              }}
            >
              إعادة المحاولة
            </Button>
            <Button onClick={handleSignOut}>تسجيل الخروج</Button>
          </div>
        )}
      </div>
    )
  }

  const managedDepartments = profile.managedDepartments ?? []
  const managesDepartments = managedDepartments.length > 0
  const homePath = NAV_PATHS[firstAllowedPage(profile)]

  return (
    <SidebarProvider>
      <Routes>
        <Route
          element={
            <HomeShell
              profile={profile}
              token={token}
              onSignOut={handleSignOut}
              onRefreshPermissions={handleRefreshPermissions}
              refreshingPermissions={refreshingPermissions}
            />
          }
        >
          <Route
            path={NAV_PATHS.employees}
            element={
              <RequirePermission profile={profile} page="employees">
                <EmployeesPage
                  token={token}
                  permissions={profile.permissions}
                  managedDepartments={managedDepartments}
                  onUnauthorized={handleSignOut}
                />
              </RequirePermission>
            }
          />
          <Route
            path={NAV_PATHS.departments}
            element={
              <RequirePermission profile={profile} page="departments">
                <DepartmentsPage token={token} permissions={profile.permissions} onUnauthorized={handleSignOut} />
              </RequirePermission>
            }
          />
          <Route
            path={NAV_PATHS.offices}
            element={
              <RequirePermission profile={profile} page="offices">
                <OfficesPage token={token} permissions={profile.permissions} onUnauthorized={handleSignOut} />
              </RequirePermission>
            }
          />
          <Route
            path={NAV_PATHS.attendance}
            element={
              <RequirePermission profile={profile} page="attendance">
                <AttendancePage token={token} permissions={profile.permissions} onUnauthorized={handleSignOut} />
              </RequirePermission>
            }
          />
          <Route path={NAV_PATHS.leave} element={<RequirePermission profile={profile} page="leave"><LeavePage token={token} permissions={profile.permissions} role={profile.role} managesDepartments={managesDepartments} /></RequirePermission>} />
          <Route
            path={NAV_PATHS.tasks}
            element={
              <RequirePermission profile={profile} page="tasks">
                <TasksPage token={token} permissions={profile.permissions} onUnauthorized={handleSignOut} />
              </RequirePermission>
            }
          />
          <Route
            path={NAV_PATHS.payroll}
            element={
              <RequirePermission profile={profile} page="payroll">
                <PayrollPage token={token} onUnauthorized={handleSignOut} />
              </RequirePermission>
            }
          />
          <Route
            path={NAV_PATHS.complaints}
            element={
              <RequirePermission profile={profile} page="complaints">
                <ComplaintsPage token={token} onUnauthorized={handleSignOut} />
              </RequirePermission>
            }
          />
          <Route
            path={NAV_PATHS.alerts}
            element={
              <RequirePermission profile={profile} page="alerts">
                <AlertsPage token={token} permissions={profile.permissions ?? []} onUnauthorized={handleSignOut} />
              </RequirePermission>
            }
          />
          <Route
            path={NAV_PATHS.unanswered}
            element={
              <RequirePermission profile={profile} page="unanswered">
                <UnansweredPage token={token} onUnauthorized={handleSignOut} />
              </RequirePermission>
            }
          />
          <Route
            path={NAV_PATHS.reports}
            element={
              <RequirePermission profile={profile} page="reports">
                <MonthlyReportPage token={token} onUnauthorized={handleSignOut} />
              </RequirePermission>
            }
          />
          <Route
            path={NAV_PATHS.roles}
            element={
              <RequirePermission profile={profile} page="roles">
                <RolesPage token={token} permissions={profile.permissions} onUnauthorized={handleSignOut} />
              </RequirePermission>
            }
          />
          <Route
            path={NAV_PATHS.auditLogs}
            element={
              <RequirePermission profile={profile} page="auditLogs">
                <AuditLogsPage
                  token={token}
                  permissions={profile.permissions}
                  onUnauthorized={handleSignOut}
                />
              </RequirePermission>
            }
          />
          <Route
            path={NAV_PATHS.settings}
            element={
              <RequirePermission profile={profile} page="settings">
                <SettingsPage
                  token={token}
                  profile={profile}
                  onUnauthorized={handleSignOut}
                  onProfileUpdated={setProfile}
                />
              </RequirePermission>
            }
          />
          <Route path={NAV_PATHS.policies} element={<PoliciesPage token={token} permissions={profile.permissions ?? []} onUnauthorized={handleSignOut} />} />
          {hasPermission(profile, 'policy.manage') ? (
            <>
              <Route path="/policies/new" element={<PolicyForm token={token} onError={handlePolicyError} />} />
              <Route path="/policies/:id/edit" element={<PolicyPage token={token} permissions={profile.permissions ?? []} editing onUnauthorized={handleSignOut} />} />
            </>
          ) : (
            <Route path="/policies/new" element={<Navigate to={NAV_PATHS.policies} replace />} />
          )}
          <Route path="/policies/:id" element={<PolicyPage token={token} permissions={profile.permissions ?? []} onUnauthorized={handleSignOut} />} />
          <Route path={NAV_PATHS.posts} element={<PostsPage token={token} permissions={profile.permissions ?? []} onUnauthorized={handleSignOut} />} />
          <Route path="/" element={<Navigate to={homePath} replace />} />
          <Route path="*" element={<Navigate to={homePath} replace />} />
        </Route>
      </Routes>
    </SidebarProvider>
  )
}

export default HomePage
