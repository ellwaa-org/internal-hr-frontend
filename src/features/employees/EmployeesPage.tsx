import { EmployeeLink } from '@/components/ui/employee-link'
import { useCanReviewAttendance, useDepartmentScope, useSeesAllDepartments } from '@/lib/department-scope'
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  KeyRound,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  ArchiveRestore,
  RotateCcw,
  ShieldAlert,
  Smartphone,
  ClipboardCheck,
  FileSpreadsheet,
  Trash2,
  UserPlus,
} from 'lucide-react'
import {
  deleteUser,
  listAllDepartments,
  listOfficeOptions,
  listRoleOptions,
  listUsers,
  officeIdsOf,
  officeNamesOf,
  registerUser,
  resetUserDevice,
  restoreUser,
  resetUserPassword,
  setUserStatus,
  updateUser,
  setAdminOf,
  type DepartmentRecord,
  type OfficeOption,
  type RegisterUserInput,
  type RoleOption,
  type UpdateUserInput,
  type UserRecord,
} from '@/lib/api'
import { ScrollArea } from '@/components/ui/scroll-area'
import { ApiError, isForbiddenError, isUnauthorizedError } from '@/lib/errors'
import { queryKeys, QUERY_STALE_TIME_FREQUENT } from '@/lib/query-client'
import { hasPermission, roleLabel } from '@/lib/permissions'
import {
  registerUserSchema,
  resetPasswordSchema,
  updateUserSchema,
  zodErrorMessage,
} from '@/lib/schemas'
import { notify } from '@/lib/toast'
import { useDialogState } from '@/lib/use-dialog-state'
import { usePagination } from '@/lib/use-pagination'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { DateField } from '@/components/ui/date-field'
import { addMonths } from '@/lib/datetime'
import { loadAllPages, type ExportColumn } from '@/lib/export/document'
import { ListExport } from '@/components/ui/export-menu'
import { Pagination } from '@/components/ui/pagination'
import {
  FiltersBar,
  PageHeader,
  PageShell,
  SearchField,
} from '@/components/ui/page'
import { Table, TableMessage, TableSection, Td, TdActions, Th, ThActions, Tr } from '@/components/ui/table'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { DepartmentPicker, SimpleDepartmentPicker } from '@/features/departments/DepartmentPicker'
import { SecurityLogsDialog } from '@/features/employees/SecurityLogsDialog'
import { PerformanceDialog } from '@/features/employees/PerformanceDialog'
import { AbsenceStreakPanel } from '@/features/employees/AbsenceStreakPanel'
import { UserReviewDialog } from '@/features/employees/UserReviewDialog'
import { EmployeeImportDialog } from '@/features/employees/EmployeeImportDialog'

/** `adminOf`: the departments this person runs, sent separately and only when changed. */
type UpdatePayload = UpdateUserInput & { adminOf?: number[] }

type ModalMode =
  | null
  | { type: 'create' }
  | { type: 'import' }
  | { type: 'update'; user: UserRecord; draft?: UpdatePayload }
  | { type: 'confirm-update'; user: UserRecord; update: UpdatePayload }
  | { type: 'reset-password'; user: UserRecord }
  | { type: 'security-logs'; user: UserRecord }
  | { type: 'review'; user: UserRecord }
  | { type: 'restore' }
  | { type: 'confirm'; action: ConfirmAction; user: UserRecord }

type ConfirmAction = 'delete' | 'toggle' | 'reset-device'

const CONFIRM_SUCCESS: Record<Exclude<ConfirmAction, 'toggle'>, (name: string) => string> = {
  delete: (name) => `تم حذف ${name} بنجاح`,
  'reset-device': (name) => `تمت إعادة تعيين جهاز ${name}`,
}

const CONFIRM_LOADING: Record<ConfirmAction, string> = {
  delete: 'جارٍ حذف الموظف...',
  toggle: 'جارٍ تحديث الحالة...',
  'reset-device': 'جارٍ إعادة تعيين الجهاز...',
}

/** Each department once, marked when the employee is its admin. */
function DepartmentsCell({ user }: { user: UserRecord }) {
  const managed = user.managedDepartments ?? []
  const own = user.departments ?? []
  // An admin may run a department they are not a member of.
  const all = [...own, ...managed.filter((d) => !own.some(({ id }) => id === d.id))]
  if (all.length === 0) return <span className="font-semibold text-amber-800">بلا إدارة</span>
  return (
    <span className="flex flex-col items-start gap-1">
      {all.map((d) => (
        <span key={d.id} className="flex items-center gap-1.5 whitespace-nowrap">
          {d.name}
          {managed.some(({ id }) => id === d.id) && (
            <span className="rounded-md bg-neutral-900 px-1.5 py-0.5 text-xs font-medium text-white">المسؤول</span>
          )}
        </span>
      ))}
    </span>
  )
}

const EXPORT_COLUMNS: ExportColumn<UserRecord>[] = [
  { header: 'الاسم', value: (user) => user.fullName, width: 20 },
  { header: 'كود الموظف', value: (user) => user.employeeCode, width: 10, compact: true },
  { header: 'الدور', value: (user) => (user.roles?.length ? user.roles : [user.role]).map(roleLabel).join('، '), width: 13 },
  { header: 'الإدارة', value: (user) => user.departments?.map((d) => d.name).join('، '), width: 17 },
  { header: 'مسؤول عن', value: (user) => user.managedDepartments?.map((d) => d.name).join('، '), width: 14 },
  { header: 'الهاتف', value: (user) => user.phoneNumber, width: 14, compact: true },
  { header: 'البريد', value: (user) => user.email, width: 23 },
  { header: 'الحالة', value: (user) => (user.isActive ? 'نشط' : 'متوقف'), width: 9, compact: true },
]

function EmployeesPage({
  token,
  permissions,
  managedDepartments,
  onUnauthorized,
}: {
  token: string
  permissions: string[]
  managedDepartments: { id: number; name: string }[]
  onUnauthorized: () => void
}) {
  const departmentScope = useDepartmentScope('user.readAll')
  const seesAllDepartments = useSeesAllDepartments()
  const queryClient = useQueryClient()
  const pagination = usePagination()
  const { page, limit, setPage } = pagination
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState<'all' | string>('all')
  const [departmentFilter, setDepartmentFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all')
  const [modal, setModal] = useState<ModalMode>(null)
  const [busy, setBusy] = useState(false)
  const [performanceUser, setPerformanceUser] = useState<UserRecord | null>(null)

  // Action visibility is decided by permissions only — never by role name.
  const managesDepartments = managedDepartments.length > 0
  const canReadEveryone = hasPermission(permissions, 'user.readAll')
  const canViewPerformance = canReadEveryone || managesDepartments
  const canCreate = hasPermission(permissions, 'user.create')
  const canUpdate = hasPermission(permissions, 'user.update')
  const canSetAdmins = hasPermission(permissions, 'department.update')
  const canToggleStatus = hasPermission(permissions, 'user.toggleStatus')
  const canDelete = hasPermission(permissions, 'user.delete')
  const canResetPassword = hasPermission(permissions, 'user.resetPassword')
  const canResetDevice = hasPermission(permissions, 'user.resetDevice')
  const canReadSecurityLogs = hasPermission(permissions, 'securityLog.read')
  const canListRoles = hasPermission(permissions, 'role.readAll')
  const canReviewPerson = useCanReviewAttendance()
  const canReviewAttendance = canReviewPerson()
  const hasRowActions =
    canViewPerformance || canUpdate || canToggleStatus || canDelete || canResetPassword || canResetDevice || canReadSecurityLogs || canReviewAttendance

  const handleApiError = useCallback(
    (err: unknown, fallback: string) => {
      // 403 = missing permission: already toasted globally, session stays alive.
      if (isForbiddenError(err)) return
      if (isUnauthorizedError(err)) {
        notify.error(err, 'انتهت الجلسة. يرجى تسجيل الدخول مرة أخرى.')
        onUnauthorized()
        return
      }
      notify.error(err, fallback)
    },
    [onUnauthorized],
  )

  const listParams = useMemo(
    () => ({
      page,
      limit,
      search: search.trim(),
      role: roleFilter,
      status: statusFilter,
      department: departmentFilter,
    }),
    [page, limit, search, roleFilter, statusFilter, departmentFilter],
  )

  const userFilters = {
    search: search.trim() || undefined,
    role: roleFilter === 'all' ? undefined : roleFilter,
    isActive: statusFilter === 'all' ? undefined : statusFilter === 'active',
    departmentId: departmentFilter === 'all' ? undefined : Number(departmentFilter),
  }
  const usersQuery = useQuery({
    queryKey: queryKeys.users.list(listParams),
    staleTime: QUERY_STALE_TIME_FREQUENT,
    refetchInterval: QUERY_STALE_TIME_FREQUENT,
    queryFn: () => listUsers(token, { ...userFilters, page, limit }),
  })

  const officesQuery = useQuery({
    queryKey: queryKeys.offices.options(),
    staleTime: QUERY_STALE_TIME_FREQUENT,
    refetchInterval: QUERY_STALE_TIME_FREQUENT,
    enabled: hasPermission(permissions, 'office.read'),
    queryFn: () => listOfficeOptions(token, { limit: 100 }),
  })

  const departmentsQuery = useQuery({
    queryKey: queryKeys.departments.tree(),
    staleTime: QUERY_STALE_TIME_FREQUENT,
    enabled: hasPermission(permissions, 'department.read') || managesDepartments,
    queryFn: () => listAllDepartments(token),
  })

  // Role options require role.readAll; without it the filter falls back to "all".
  const rolesOptionsQuery = useQuery({
    queryKey: queryKeys.roles.options(),
    staleTime: QUERY_STALE_TIME_FREQUENT,
    enabled: canListRoles,
    queryFn: () => listRoleOptions(token, { limit: 100 }),
  })

  useEffect(() => {
    if (usersQuery.error) {
      handleApiError(usersQuery.error, 'تعذر تحميل قائمة الموظفين')
    }
  }, [usersQuery.error, handleApiError])

  const users = usersQuery.data?.data ?? []
  const total = usersQuery.data?.total ?? 0
  const totalPages = Math.max(1, usersQuery.data?.totalPages ?? 1)
  const loading = usersQuery.isLoading || (usersQuery.isFetching && users.length === 0)
  const offices = officesQuery.data ?? []
  const roleOptions = rolesOptionsQuery.data ?? []
  const departments = departmentsQuery.data ?? []

  const invalidateUsers = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.users.all }),
      // Member counts and the "no department" list follow the employees.
      queryClient.invalidateQueries({ queryKey: queryKeys.departments.all }),
    ])
  }, [queryClient])

  const closeModal = () => {
    if (!busy) setModal(null)
  }

  const confirmDialog = useDialogState(modal?.type === 'confirm' ? modal : null)
  const createDialog = useDialogState(modal?.type === 'create' ? modal : null)
  const updateDialog = useDialogState(modal?.type === 'update' ? modal : null)
  const confirmUpdateDialog = useDialogState(modal?.type === 'confirm-update' ? modal : null)
  const resetPasswordDialog = useDialogState(modal?.type === 'reset-password' ? modal : null)
  const securityLogsDialog = useDialogState(modal?.type === 'security-logs' ? modal : null)
  const reviewDialog = useDialogState(modal?.type === 'review' ? modal : null)
  const restoreDialog = useDialogState(modal?.type === 'restore' ? modal : null)

  const runRestore = async (employeeCode: string) => {
    setBusy(true)
    const toastId = notify.loading('جارٍ استعادة الموظف...')
    try {
      await restoreUser(token, employeeCode)
      notify.dismiss(toastId)
      notify.success(`تمت استعادة الموظف ${employeeCode}`, 'أصبح الحساب نشطاً في النظام الآن.')
      setModal(null)
      await invalidateUsers()
    } catch (err) {
      notify.dismiss(toastId)
      handleApiError(err, 'تعذر استعادة الموظف')
    } finally {
      setBusy(false)
    }
  }

  const runConfirm = async (action: ConfirmAction, user: UserRecord) => {
    setBusy(true)
    const toastId = notify.loading(CONFIRM_LOADING[action])
    try {
      if (action === 'delete') {
        await deleteUser(token, user.id)
      } else if (action === 'toggle') {
        await setUserStatus(token, user.id, !user.isActive)
      } else {
        await resetUserDevice(token, user.id)
      }
      notify.dismiss(toastId)
      if (action === 'toggle') {
        notify.success(
          user.isActive ? `تم إيقاف ${user.fullName}` : `تم تفعيل ${user.fullName}`,
          user.isActive ? 'لن يتمكن من تسجيل الدخول حتى إعادة التفعيل.' : 'يمكنه تسجيل الدخول الآن.',
        )
      } else {
        notify.success(CONFIRM_SUCCESS[action as Exclude<ConfirmAction, 'toggle'>](user.fullName))
      }
      setModal(null)
      await invalidateUsers()
    } catch (err) {
      notify.dismiss(toastId)
      handleApiError(err, 'تعذر تنفيذ العملية')
    } finally {
      setBusy(false)
    }
  }

  const runResetPassword = async (user: UserRecord, newPassword: string) => {
    setBusy(true)
    const toastId = notify.loading('جارٍ إعادة تعيين كلمة المرور...')
    try {
      await resetUserPassword(token, { userId: user.id, newPassword })
      notify.dismiss(toastId)
      notify.success(`تمت إعادة تعيين كلمة مرور ${user.fullName}`)
      setModal(null)
      await invalidateUsers()
    } catch (err) {
      notify.dismiss(toastId)
      handleApiError(err, 'تعذر إعادة تعيين كلمة المرور')
    } finally {
      setBusy(false)
    }
  }

  const runUpdateSave = async (user: UserRecord, update: UpdatePayload) => {
    setBusy(true)
    const toastId = notify.loading('جارٍ حفظ التغييرات...')
    try {
      const { adminOf, ...fields } = update
      await updateUser(token, user.id, fields)
      if (adminOf) {
        try {
          await setAdminOf(token, user.id, adminOf)
        } catch (err) {
          // The other changes are saved; only "مسؤول إدارة" was refused.
          if (err instanceof ApiError && err.status === 409) {
            notify.dismiss(toastId)
            notify.error(
              'تم حفظ البيانات، لكن لم يتغير "مسؤول إدارة"',
              'لا يمكن ترك إدارة بدون مسؤول. اختر لها مسؤولًا آخر أولًا، ثم أزل هذا الموظف منها.',
            )
            await invalidateUsers()
            return
          }
          throw err
        }
      }
      notify.dismiss(toastId)
      notify.success(`تم تحديث بيانات ${user.fullName}`, 'تم حفظ التغييرات بنجاح.')
      setModal(null)
      await invalidateUsers()
    } catch (err) {
      notify.dismiss(toastId)
      handleApiError(err, 'تعذر تحديث الموظف')
    } finally {
      setBusy(false)
    }
  }

  return (
    <PageShell>
      <PageHeader
        title="الموظفون"
        scope={departmentScope}
        subtitle={canReadEveryone ? 'إدارة حسابات الموظفين والصلاحيات' : `موظفو ${managedDepartments.map((d) => d.name).join('، ')}`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <ListExport
              title="قائمة الموظفين"
              filters={[
                ['البحث', search.trim()],
                ['الدور', roleFilter !== 'all' && roleLabel(roleFilter)],
                ['الإدارة', departmentFilter !== 'all' && departments.find((d) => String(d.id) === departmentFilter)?.name],
                ['الحالة', statusFilter !== 'all' && (statusFilter === 'active' ? 'نشط' : 'متوقف')],
              ]}
              columns={EXPORT_COLUMNS}
              load={() => loadAllPages((params) => listUsers(token, { ...userFilters, ...params }))}
              onError={handleApiError}
            />
            {canCreate ? (
            <>
              <Button
                type="button"
                onClick={() => setModal({ type: 'restore' })}
                variant="secondary"
                fullOnMobile
              >
                <ArchiveRestore />
                استعادة موظف محذوف
              </Button>
              {canUpdate && (
                <Button type="button" onClick={() => setModal({ type: 'import' })} variant="secondary" fullOnMobile>
                  <FileSpreadsheet />
                  رفع بيانات الموظفين
                </Button>
              )}
              <Button type="button" onClick={() => setModal({ type: 'create' })} variant="primary" fullOnMobile>
                <Plus />
                إضافة موظف
              </Button>
            </>
            ) : null}
          </div>
        }
      />

      <FiltersBar>
        <SearchField
          value={search}
          placeholder="بحث بالاسم أو الكود أو الهاتف..."
          onChange={(e) => {
            setPage(1)
            setSearch(e.target.value)
          }}
        />

        {canListRoles && roleOptions.length > 0 && (
          <Select
            value={roleFilter}
            onValueChange={(value) => {
              setPage(1)
              setRoleFilter(value)
            }}
          >
            <SelectTrigger className="min-w-[150px] max-[720px]:w-full max-[720px]:min-w-0" aria-label="تصفية حسب الدور">
              <SelectValue placeholder="كل الأدوار" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">كل الأدوار</SelectItem>
              {roleOptions.map((r) => (
                <SelectItem key={r.id} value={r.name}>
                  {roleLabel(r.name)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {seesAllDepartments && departments.length > 1 && (
          <Select
            value={departmentFilter}
            onValueChange={(value) => {
              setPage(1)
              setDepartmentFilter(value)
            }}
          >
            <SelectTrigger className="min-w-[150px] max-[720px]:w-full max-[720px]:min-w-0" aria-label="تصفية حسب الإدارة">
              <SelectValue placeholder="كل الإدارات" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">كل الإدارات</SelectItem>
              {departments.map((d) => (
                <SelectItem key={d.id} value={String(d.id)}>
                  {d.parentName ? `${d.parentName} / ${d.name}` : d.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        <Select
          value={statusFilter}
          onValueChange={(value) => {
            setPage(1)
            setStatusFilter(value as 'all' | 'active' | 'inactive')
          }}
        >
          <SelectTrigger className="min-w-[150px] max-[720px]:w-full max-[720px]:min-w-0" aria-label="تصفية حسب الحالة">
            <SelectValue placeholder="كل الحالات" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الحالات</SelectItem>
            <SelectItem value="active">نشط</SelectItem>
            <SelectItem value="inactive">متوقف</SelectItem>
          </SelectContent>
        </Select>

        <div className="ms-auto flex flex-wrap items-center gap-2 max-[720px]:ms-0 max-[720px]:w-full [&_button]:max-[720px]:flex-1">
          <Button
            type="button"
            onClick={() => {
              setSearch('')
              setRoleFilter('all')
              setStatusFilter('all')
              setDepartmentFilter('all')
              setPage(1)
            }} variant="secondary"
            disabled={!search && roleFilter === 'all' && statusFilter === 'all' && departmentFilter === 'all'}
          >
            <RotateCcw />
            إعادة تعيين
          </Button>
          <Button
            type="button"
            onClick={() => {
              void (async () => {
                const toastId = notify.loading('جارٍ تحديث الموظفين...')
                try {
                  await queryClient.invalidateQueries({ queryKey: queryKeys.users.all })
                  await usersQuery.refetch()
                  notify.dismiss(toastId)
                  notify.success('تم تحديث قائمة الموظفين')
                } catch (err) {
                  notify.dismiss(toastId)
                  handleApiError(err, 'تعذر تحديث الموظفين')
                }
              })()
            }} variant="secondary" className="w-10 p-0"
            disabled={usersQuery.isFetching}
            aria-label="تحديث"
            title="تحديث"
          >
            {usersQuery.isFetching ? <Loader2 className="animate-spin" /> : <RefreshCw />}
          </Button>
        </div>
      </FiltersBar>

      <AbsenceStreakPanel
        token={token}
        canReview={canReviewAttendance}
        onOpenReview={(user) => setModal({ type: 'review', user })}
      />

      <TableSection
        footer={
          <Pagination
            pagination={pagination}
            total={total}
            totalPages={totalPages}
            loading={loading}
          />
        }
      >
        <Table>
          <thead>
            <tr>
              <Th>الاسم</Th>
              <Th>كود الموظف</Th>
              <Th>الدور</Th>
              <Th>الإدارة</Th>
              <Th>الهاتف</Th>
              <Th>البريد</Th>
              <Th>الحالة</Th>
              <Th>الجهاز</Th>
              <ThActions>إجراءات</ThActions>
            </tr>
          </thead>
          <tbody>
            {loading && users.length === 0 ? (
              <TableMessage colSpan={9}>
                <Loader2 className="me-2 inline-block animate-spin align-[-3px]" />
                جارٍ تحميل الموظفين...
              </TableMessage>
            ) : users.length === 0 ? (
              <TableMessage colSpan={9}>لا يوجد موظفون مطابقون</TableMessage>
            ) : (
              users.map((user) => (
                <Tr key={user.id}>
                  <Td>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <EmployeeLink id={user.id} className="font-semibold text-foreground">
                        {user.fullName}
                      </EmployeeLink>
                      {user.offices?.length ? (
                        <span className="text-xs text-muted">{officeNamesOf(user)}</span>
                      ) : null}
                    </div>
                  </Td>
                  <Td>
                    <code className="rounded-md bg-neutral-100 px-1.5 py-0.5 font-mono text-xs text-foreground">
                      {user.employeeCode}
                    </code>
                  </Td>
                  <Td className="whitespace-nowrap">
                    <span className="flex flex-wrap gap-1">
                      {(user.roles?.length ? user.roles : [user.role]).map((r) => (
                        <span
                          key={r}
                          className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-xs font-medium text-foreground"
                        >
                          {roleLabel(r)}
                        </span>
                      ))}
                    </span>
                  </Td>
                  <Td>
                    <DepartmentsCell user={user} />
                  </Td>
                  <Td className="whitespace-nowrap">{user.phoneNumber || '—'}</Td>
                  <Td>
                    <span className="block max-w-[240px] truncate text-muted" title={user.email || undefined}>
                      {user.email || '—'}
                    </span>
                  </Td>
                  <Td>
                    <span
                      className={cn(
                        'inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold',
                        user.isActive ? 'bg-success-soft text-success' : 'bg-danger-soft text-red-700',
                      )}
                    >
                      {user.isActive ? 'نشط' : 'متوقف'}
                    </span>
                  </Td>
                  <Td>{user.deviceId ? 'مربوط' : '—'}</Td>
                  <TdActions>
                    {hasRowActions ? (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            className="h-8 w-8 p-0"
                            aria-label={`إجراءات ${user.fullName}`}
                            title="إجراءات"
                          >
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="min-w-60">
                          <DropdownMenuLabel>
                            {user.fullName} • {user.employeeCode}
                          </DropdownMenuLabel>
                          <DropdownMenuSeparator />
                          {canViewPerformance && (
                            <DropdownMenuItem onSelect={() => setPerformanceUser(user)}>تقرير الأداء</DropdownMenuItem>
                          )}
                          {canUpdate && (
                            <DropdownMenuItem onSelect={() => setModal({ type: 'update', user })}>
                              <Pencil />
                              تحديث
                            </DropdownMenuItem>
                          )}
                          {canToggleStatus && (
                            <DropdownMenuItem
                              onSelect={() => setModal({ type: 'confirm', action: 'toggle', user })}
                            >
                              <Power />
                              {user.isActive ? 'إيقاف' : 'تفعيل'}
                            </DropdownMenuItem>
                          )}
                          {canResetPassword && (
                            <DropdownMenuItem
                              onSelect={() => setModal({ type: 'reset-password', user })}
                            >
                              <KeyRound />
                              إعادة تعيين كلمة المرور
                            </DropdownMenuItem>
                          )}
                          {canResetDevice && (
                            <DropdownMenuItem
                              onSelect={() =>
                                setModal({ type: 'confirm', action: 'reset-device', user })
                              }
                            >
                              <Smartphone />
                              إعادة تعيين الجهاز
                            </DropdownMenuItem>
                          )}
                          {canReadSecurityLogs && (
                            <DropdownMenuItem
                              onSelect={() => setModal({ type: 'security-logs', user })}
                            >
                              <ShieldAlert />
                              سجلات الأمان
                            </DropdownMenuItem>
                          )}
                          {canReviewPerson(user.id) && (
                            <DropdownMenuItem onSelect={() => setModal({ type: 'review', user })}>
                              <ClipboardCheck />
                              قبول/رفض الغياب والتأخير والانصراف المبكر
                            </DropdownMenuItem>
                          )}
                          {canDelete && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                variant="danger"
                                onSelect={() => setModal({ type: 'confirm', action: 'delete', user })}
                              >
                                <Trash2 />
                                حذف
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </TdActions>
                </Tr>
              ))
            )}
          </tbody>
        </Table>
      </TableSection>

      <Dialog open={confirmDialog.open} onOpenChange={(open) => !open && closeModal()}>
        <DialogContent>
          {confirmDialog.data ? (
            <>
              <DialogHeader>
                <DialogTitle>
                  {confirmDialog.data.action === 'delete' && 'تأكيد الحذف'}
                  {confirmDialog.data.action === 'toggle' &&
                    (confirmDialog.data.user.isActive ? 'تأكيد الإيقاف' : 'تأكيد التفعيل')}
                  {confirmDialog.data.action === 'reset-device' && 'تأكيد إعادة تعيين الجهاز'}
                </DialogTitle>
                <DialogDescription>
                  {confirmDialog.data.action === 'delete' &&
                    `هل أنت متأكد من حذف ${confirmDialog.data.user.fullName}؟ لا يمكن التراجع عن هذا الإجراء.`}
                  {confirmDialog.data.action === 'toggle' &&
                    (confirmDialog.data.user.isActive
                      ? `سيتم إيقاف حساب ${confirmDialog.data.user.fullName} ولن يتمكن من تسجيل الدخول.`
                      : `سيتم تفعيل حساب ${confirmDialog.data.user.fullName}.`)}
                  {confirmDialog.data.action === 'reset-device' &&
                    `سيتم فك ربط الجهاز الحالي لـ ${confirmDialog.data.user.fullName} ليتمكن من الدخول من جهاز جديد.`}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button type="button" disabled={busy} onClick={closeModal} variant="secondary">
                  إلغاء
                </Button>
                <Button
                  type="button"
                  variant={confirmDialog.data.action === 'delete' ? 'danger' : 'primary'}
                  disabled={busy}
                  onClick={() => {
                    const data = confirmDialog.data
                    if (!data) return
                    void runConfirm(data.action, data.user)
                  }}
                >
                  {busy ? <Loader2 className="animate-spin" /> : null}
                  تأكيد
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={resetPasswordDialog.open} onOpenChange={(open) => !open && closeModal()}>
        <DialogContent>
          {resetPasswordDialog.data ? (
            <ResetPasswordDialog
              user={resetPasswordDialog.data.user}
              busy={busy}
              onClose={closeModal}
              onSubmit={(newPassword) => {
                const data = resetPasswordDialog.data
                if (!data) return
                void runResetPassword(data.user, newPassword)
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={!!performanceUser} onOpenChange={(open) => !open && setPerformanceUser(null)}>
        <DialogContent size="lg">
          {performanceUser && <PerformanceDialog token={token} user={performanceUser} />}
        </DialogContent>
      </Dialog>

      <Dialog open={securityLogsDialog.open} onOpenChange={(open) => !open && closeModal()}>
        <DialogContent size="lg">
          {securityLogsDialog.data ? (
            <SecurityLogsDialog
              token={token}
              user={securityLogsDialog.data.user}
              offices={offices}
              onClose={closeModal}
              onUnauthorized={onUnauthorized}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={modal?.type === 'import'} onOpenChange={(open) => !open && closeModal()}>
        <DialogContent size="lg">
          {modal?.type === 'import' ? (
            <EmployeeImportDialog
              token={token}
              departments={departments.map((d) => d.name)}
              offices={offices.map((o) => o.name)}
              onSaved={() => void invalidateUsers()}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <UserReviewDialog
        open={reviewDialog.open}
        onOpenChange={(open) => {
          if (!open) closeModal()
        }}
        token={token}
        user={reviewDialog.data?.user ?? null}
        onUnauthorized={onUnauthorized}
      />

      <Dialog open={restoreDialog.open} onOpenChange={(open) => !open && closeModal()}>
        <DialogContent>
          {restoreDialog.data ? (
            <RestoreUserDialog busy={busy} onClose={closeModal} onSubmit={(code) => void runRestore(code)} />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={createDialog.open} onOpenChange={(open) => !open && closeModal()}>
        <DialogContent size="md">
          {createDialog.data ? (
            <EmployeeFormDialog
              mode="create"
              offices={offices}
              departments={departments}
              roleOptions={roleOptions}
              busy={busy}
              onClose={closeModal}
              onSubmit={async (payload) => {
                setBusy(true)
                const toastId = notify.loading('جارٍ إضافة الموظف...')
                try {
                  await registerUser(token, payload)
                  notify.dismiss(toastId)
                  notify.success(
                    'تم إضافة الموظف بنجاح',
                    'يمكن للموظف تسجيل الدخول باستخدام كوده وكلمة المرور.',
                  )
                  setModal(null)
                  setPage(1)
                  await invalidateUsers()
                } catch (err) {
                  notify.dismiss(toastId)
                  handleApiError(err, 'تعذر إضافة الموظف')
                } finally {
                  setBusy(false)
                }
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={updateDialog.open} onOpenChange={(open) => !open && closeModal()}>
        <DialogContent size="md">
          {updateDialog.data ? (
            <EmployeeFormDialog
              key={`update-${updateDialog.data.user.id}-${updateDialog.data.draft ? 'draft' : 'initial'}`}
              mode="update"
              user={updateDialog.data.user}
              draft={updateDialog.data.draft}
              offices={offices}
              departments={departments}
              roleOptions={roleOptions}
              busy={busy}
              onClose={closeModal}
              canSetAdmins={canSetAdmins}
              onRequestConfirm={(update) => {
                const data = updateDialog.data
                if (!data) return
                setModal({ type: 'confirm-update', user: data.user, update })
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={confirmUpdateDialog.open}
        onOpenChange={(open) => {
          if (!open && !busy && confirmUpdateDialog.data) {
            setModal({
              type: 'update',
              user: confirmUpdateDialog.data.user,
              draft: confirmUpdateDialog.data.update,
            })
          }
        }}
      >
        <DialogContent nested>
          {confirmUpdateDialog.data ? (
            <>
              <DialogHeader>
                <DialogTitle>تأكيد حفظ التغييرات</DialogTitle>
                <DialogDescription>
                  هل تريد حفظ التعديلات على بيانات {confirmUpdateDialog.data.user.fullName}؟ سيتم
                  تطبيق التغييرات فوراً.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const data = confirmUpdateDialog.data
                    if (!data) return
                    setModal({ type: 'update', user: data.user, draft: data.update })
                  }}
                  variant="secondary"
                >
                  إلغاء
                </Button>
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const data = confirmUpdateDialog.data
                    if (!data) return
                    void runUpdateSave(data.user, data.update)
                  }}
                  variant="primary"
                >
                  {busy ? <Loader2 className="animate-spin" /> : <Pencil />}
                  تأكيد الحفظ
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </PageShell>
  )
}

type FormPayload = RegisterUserInput

function RestoreUserDialog({
  busy,
  onClose,
  onSubmit,
}: {
  busy: boolean
  onClose: () => void
  onSubmit: (employeeCode: string) => void
}) {
  const [employeeCode, setEmployeeCode] = useState('')

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    const code = employeeCode.trim()
    if (!code) {
      notify.error('يرجى إدخال كود الموظف')
      return
    }
    onSubmit(code)
  }

  return (
    <form onSubmit={handleSubmit}>
      <DialogHeader>
        <DialogTitle>استعادة موظف محذوف</DialogTitle>
        <DialogDescription>
          أدخل كود الموظف المحذوف لاستعادة حسابه. لا يمكن استعادة الحسابات غير المحذوفة.
        </DialogDescription>
      </DialogHeader>
      <DialogBody>
        <label className="flex flex-col gap-1.5 text-[13px] text-muted">
          <span>كود الموظف *</span>
          <Input
            value={employeeCode}
            onChange={(e) => setEmployeeCode(e.target.value)}
            disabled={busy}
            autoFocus
            placeholder="مثال: EMP-012"
          />
        </label>
      </DialogBody>
      <DialogFooter>
        <Button type="button" disabled={busy} onClick={onClose} variant="secondary">
          إلغاء
        </Button>
        <Button type="submit" disabled={busy || !employeeCode.trim()} variant="primary">
          {busy ? <Loader2 className="animate-spin" /> : <ArchiveRestore />}
          استعادة
        </Button>
      </DialogFooter>
    </form>
  )
}

function ResetPasswordDialog({
  user,
  busy,
  onClose,
  onSubmit,
}: {
  user: UserRecord
  busy: boolean
  onClose: () => void
  onSubmit: (newPassword: string) => void
}) {
  const [newPassword, setNewPassword] = useState('')

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    const parsed = resetPasswordSchema.safeParse({
      userId: user.id,
      newPassword,
    })
    if (!parsed.success) {
      notify.error(zodErrorMessage(parsed.error))
      return
    }
    onSubmit(parsed.data.newPassword)
  }

  return (
    <form onSubmit={handleSubmit}>
      <DialogHeader>
        <DialogTitle>إعادة تعيين كلمة المرور</DialogTitle>
        <DialogDescription>
          أدخل كلمة المرور الجديدة لـ {user.fullName}.
        </DialogDescription>
      </DialogHeader>
      <DialogBody>
        <label className="flex flex-col gap-1.5 text-[13px] text-muted">
          <span>كلمة المرور الجديدة *</span>
          <Input
            type="text"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            disabled={busy}
            autoFocus
            placeholder="4 أحرف على الأقل"
          />
        </label>
      </DialogBody>
      <DialogFooter>
        <Button type="button" disabled={busy} onClick={onClose} variant="secondary">
          إلغاء
        </Button>
        <Button type="submit" disabled={busy || !newPassword.trim()} variant="primary">
          {busy ? <Loader2 className="animate-spin" /> : <KeyRound />}
          إعادة التعيين
        </Button>
      </DialogFooter>
    </form>
  )
}

function EmployeeFormDialog({
  mode,
  user,
  draft,
  offices,
  departments,
  roleOptions,
  busy,
  onClose,
  onSubmit,
  onRequestConfirm,
  canSetAdmins = false,
}: {
  mode: 'create' | 'update'
  user?: UserRecord
  draft?: UpdatePayload
  offices: OfficeOption[]
  departments: DepartmentRecord[]
  roleOptions?: RoleOption[]
  busy: boolean
  onClose: () => void
  onSubmit?: (payload: FormPayload) => Promise<void>
  onRequestConfirm?: (update: UpdatePayload) => void
  /** May choose the departments this person runs. */
  canSetAdmins?: boolean
}) {
  const availableRoles = roleOptions ?? []
  const [fullName, setFullName] = useState(draft?.fullName ?? user?.fullName ?? '')
  const [employeeCode, setEmployeeCode] = useState(
    draft?.employeeCode ?? user?.employeeCode ?? '',
  )
  const [phoneNumber, setPhoneNumber] = useState(
    draft?.phoneNumber ?? user?.phoneNumber ?? '',
  )
  const [email, setEmail] = useState(
    (draft?.email ?? user?.email ?? '') as string,
  )
  const [password, setPassword] = useState('4444')
  const [role, setRole] = useState<string>(user?.role ?? 'EMPLOYEE')
  const currentRolePermissionCount = availableRoles.find((r) => r.name === role)?.permissionCount
  const [bio, setBio] = useState(
    (draft?.bio ?? user?.bio ?? '') as string,
  )
  const [isActive, setIsActive] = useState(draft?.isActive ?? user?.isActive ?? true)
  const [selectedOfficeIds, setSelectedOfficeIds] = useState<string[]>(() => {
    const fromDraft = draft?.officeIds
    if (fromDraft) return fromDraft.map(String)
    return officeIdsOf(user ?? {}).map(String)
  })
  const currentDepartmentIds = user?.departments?.map((d) => d.id) ?? []
  const currentAdminOf = user?.managedDepartments?.map((d) => d.id) ?? []
  const [adminOf, setAdminOfIds] = useState<number[]>(draft?.adminOf ?? currentAdminOf)
  const [hireDate, setHireDate] = useState<string>(draft?.hireDate ?? user?.hireDate ?? '')
  const [contractDate, setContractDate] = useState<string>(draft?.contractDate ?? user?.contractDate ?? '')
  const [contractMonths, setContractMonths] = useState<string>(String(draft?.contractMonths ?? user?.contractMonths ?? 12))
  const [probationStatus, setProbationStatus] = useState<string>(draft?.probationStatus ?? user?.probationStatus ?? '')
  const contractEnds = contractDate && Number(contractMonths) > 0 ? addMonths(contractDate, Number(contractMonths)) : null
  const [departmentIds, setDepartmentIds] = useState<number[]>(draft?.departmentIds ?? currentDepartmentIds)
  const [formError, setFormError] = useState<string | null>(null)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setFormError(null)

    const resolvedOfficeIds = selectedOfficeIds
      .map(Number)
      .filter((id) => Number.isFinite(id) && id > 0)

    if (mode === 'create') {
      const parsed = registerUserSchema.safeParse({
        fullName,
        employeeCode,
        phoneNumber,
        password,
        role,
        email,
        officeIds: resolvedOfficeIds,
        departmentIds,
        bio,
      })
      if (!parsed.success) {
        const msg = zodErrorMessage(parsed.error)
        setFormError(msg)
        notify.error(msg)
        return
      }
      await onSubmit?.(parsed.data)
      return
    }

    const departmentsUnchanged =
      departmentIds.length > 0 &&
      departmentIds.length === currentDepartmentIds.length &&
      departmentIds.every((id) => currentDepartmentIds.includes(id))
    const parsed = updateUserSchema.safeParse({
      fullName,
      // People added by signing in may have no real number yet; that must not block other edits.
      phoneNumber: phoneNumber === user?.phoneNumber ? undefined : phoneNumber,
      email,
      employeeCode,
      officeIds: resolvedOfficeIds,
      departmentIds: departmentsUnchanged ? undefined : departmentIds,
      isActive,
      bio,
      ...(hireDate !== (user?.hireDate ?? '') ? { hireDate: hireDate || null } : {}),
      ...(contractDate !== (user?.contractDate ?? '') ? { contractDate: contractDate || null } : {}),
      ...(contractMonths !== String(user?.contractMonths ?? 12) ? { contractMonths } : {}),
      ...(probationStatus !== (user?.probationStatus ?? '') ? { probationStatus: probationStatus || null } : {}),
    })
    const adminOfUnchanged =
      adminOf.length === currentAdminOf.length && adminOf.every((id) => currentAdminOf.includes(id))
    if (!parsed.success) {
      const msg = zodErrorMessage(parsed.error)
      setFormError(msg)
      notify.error(msg)
      return
    }
    onRequestConfirm?.({ ...parsed.data, ...(adminOfUnchanged ? {} : { adminOf }) })
  }

  return (
    <>
      <form onSubmit={(e) => void handleSubmit(e)}>
        <DialogHeader>
          <DialogTitle>{mode === 'create' ? 'إضافة موظف جديد' : 'تحديث بيانات الموظف'}</DialogTitle>
          <DialogDescription>
            {mode === 'create'
              ? 'أدخل بيانات الموظف الجديد لإنشاء حساب في النظام.'
              : `تعديل بيانات ${user?.fullName ?? ''}`}
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="grid grid-cols-2 gap-3 max-[720px]:grid-cols-1">
          {mode === 'create' && (
            <label className="flex flex-col gap-1.5 text-[13px] text-muted">
              <span>الاسم الكامل *</span>
              <Input value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </label>
          )}

          <label className="flex flex-col gap-1.5 text-[13px] text-muted">
            <span>كود الموظف *</span>
            <Input value={employeeCode} onChange={(e) => setEmployeeCode(e.target.value)} />
          </label>

          <label className="flex flex-col gap-1.5 text-[13px] text-muted">
            <span>رقم الهاتف *</span>
            <Input value={phoneNumber} onChange={(e) => setPhoneNumber(e.target.value)} />
          </label>

          <label className="flex flex-col gap-1.5 text-[13px] text-muted">
            <span>البريد الإلكتروني</span>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="اختياري"
            />
          </label>

          {mode === 'create' && (
            <>
              <label className="flex flex-col gap-1.5 text-[13px] text-muted">
                <span>كلمة المرور *</span>
                <Input
                  type="text"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              <div className="flex flex-col gap-1.5 text-[13px] text-muted">
                <span>الدور *</span>
                {availableRoles.length > 0 ? (
                  <Select value={role} onValueChange={setRole}>
                    <SelectTrigger className="w-full" aria-label="الدور">
                      <SelectValue placeholder="اختر الدور" />
                    </SelectTrigger>
                    <SelectContent>
                      {availableRoles.map((r) => (
                        <SelectItem key={r.id} value={r.name}>
                          {roleLabel(r.name)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    placeholder="اسم الدور كما هو في النظام"
                    dir="ltr"
                    className="text-start"
                  />
                )}
                {availableRoles.length === 0 && (
                  <span className="text-xs text-muted">
                    أدخل اسم دور موجود (مثال: EMPLOYEE). تواصل مع المسؤول للاطلاع على قائمة الأدوار.
                  </span>
                )}
              </div>
            </>
          )}

          {mode === 'update' && (
            <>
              <div className="flex flex-col gap-1.5 text-[13px] text-muted">
                <span>الدور</span>
                <div className="flex h-10 items-center justify-between gap-2 rounded-[10px] border border-border bg-[#fafafa] px-3 text-sm text-foreground">
                  <span className="min-w-0 truncate">
                    {roleLabel(role) === role ? role : `${roleLabel(role)} (${role})`}
                  </span>
                  {currentRolePermissionCount != null && (
                    <span className="shrink-0 text-xs text-muted">
                      {currentRolePermissionCount} صلاحية
                    </span>
                  )}
                </div>
                <span className="text-xs text-muted">
                  الدور يُحدد عند الإنشاء ولا يمكن تغييره من هنا — أعِد التعيين من صفحة الأدوار إن
                  لزم.
                </span>
              </div>
              <label className="col-span-full flex flex-col gap-1.5 text-[13px] text-muted">
                <span>الاسم الكامل *</span>
                <Input value={fullName} onChange={(e) => setFullName(e.target.value)} />
              </label>
              <label className="col-span-full flex flex-row items-center gap-2.5 text-[13px] text-muted">
                <Checkbox
                  checked={isActive}
                  onCheckedChange={(checked) => setIsActive(checked === true)}
                  id="employee-active"
                />
                <span>حساب نشط</span>
              </label>
            </>
          )}

          <div className="col-span-full flex flex-col gap-1.5 text-[13px] text-muted">
            <span>الإدارات *</span>
            <DepartmentPicker departments={departments} value={departmentIds} onChange={setDepartmentIds} disabled={busy} />
          </div>

          {mode === 'update' && (
            <div className="col-span-full grid grid-cols-2 gap-3 rounded-xl border border-border bg-[#fcfcfc] p-3 max-[720px]:grid-cols-1">
              <span className="col-span-full text-[13px] font-semibold text-foreground">التعاقد</span>
              <div className="flex flex-col gap-1.5 text-[13px] text-muted">
                <span>تاريخ بداية العمل</span>
                <DateField aria-label="تاريخ بداية العمل" value={hireDate} onChange={setHireDate} clearable />
              </div>
              <label className="flex flex-col gap-1.5 text-[13px] text-muted">
                <span>فترة الاختبار</span>
                <Select value={probationStatus || 'none'} onValueChange={(v) => setProbationStatus(v === 'none' ? '' : v)} disabled={busy}>
                  <SelectTrigger aria-label="فترة الاختبار">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">غير محدد</SelectItem>
                    <SelectItem value="in_probation">تحت الاختبار</SelectItem>
                    <SelectItem value="passed">اجتاز فترة الاختبار</SelectItem>
                    <SelectItem value="failed">لم يجتز فترة الاختبار</SelectItem>
                  </SelectContent>
                </Select>
              </label>
              <div className="flex flex-col gap-1.5 text-[13px] text-muted">
                <span>تاريخ توقيع العقد</span>
                <DateField aria-label="تاريخ توقيع العقد" value={contractDate} onChange={setContractDate} clearable />
              </div>
              <label className="flex flex-col gap-1.5 text-[13px] text-muted">
                <span>مدة العقد (بالأشهر)</span>
                <Input type="number" min={1} max={120} value={contractMonths} onChange={(e) => setContractMonths(e.target.value)} disabled={busy} />
              </label>
              <p className="col-span-full m-0 text-xs text-muted">
                {contractEnds ? `ينتهي العقد في ${contractEnds}. يصل تنبيه قبل الانتهاء بـ٣٠ يومًا ثم يوم الانتهاء.` : 'يصل تنبيه بعد ٣ أشهر من بداية العمل، وقبل انتهاء العقد.'}
              </p>
            </div>
          )}

          {mode === 'update' && canSetAdmins && (
            <div className="col-span-full flex flex-col gap-1.5 text-[13px] text-muted">
              <span>مسؤول إدارة</span>
              <p className="m-0 text-xs text-muted">
                اختر الإدارات التي يديرها هذا الموظف؛ يرى حضور وإجازات موظفيها فقط. اترك الكل فارغًا ليكون موظفًا عاديًا.
              </p>
              <SimpleDepartmentPicker departments={departments} value={adminOf} onChange={setAdminOfIds} disabled={busy} />
            </div>
          )}

          <div className="col-span-full flex flex-col gap-1.5 text-[13px] text-muted">
            <span>المكاتب</span>
            <p className="m-0 text-xs text-muted">يمكن تعيين الموظف لأكثر من مكتب في الوقت نفسه.</p>
            <ScrollArea className="max-h-[180px] rounded-[10px] border border-border bg-white">
              <div className="grid grid-cols-2 gap-1.5 p-2.5 max-[720px]:grid-cols-1">
                {offices.length === 0 ? (
                  <span className="col-span-full text-xs text-muted">لا توجد مكاتب بعد</span>
                ) : (
                  offices.map((o) => {
                    const value = String(o.id)
                    const checked = selectedOfficeIds.includes(value)
                    return (
                      <label
                        key={o.id}
                        className="flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1 text-sm text-foreground hover:bg-hover"
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(next) => {
                            setSelectedOfficeIds((prev) =>
                              next === true
                                ? prev.includes(value)
                                  ? prev
                                  : [...prev, value]
                                : prev.filter((id) => id !== value),
                            )
                          }}
                          id={`employee-office-${o.id}`}
                        />
                        <span className="truncate">{o.name}</span>
                      </label>
                    )
                  })
                )}
              </div>
            </ScrollArea>
          </div>

          <label className="col-span-full flex flex-col gap-1.5 text-[13px] text-muted">
            <span>النبذة</span>
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="اختياري"
              rows={3}
              maxLength={500}
              className="min-h-[84px] w-full resize-y rounded-[10px] border border-border bg-white px-3 py-2.5 text-sm text-foreground outline-none transition-[border-color,box-shadow] placeholder:text-neutral-500 focus:border-neutral-900 focus:shadow-[0_0_0_2px_rgba(17,17,17,0.12)] disabled:cursor-not-allowed disabled:opacity-55"
            />
          </label>

          {formError && <p className="col-span-full m-0 text-[13px] font-semibold text-red-700">{formError}</p>}
        </DialogBody>

        <DialogFooter>
          <Button type="button" disabled={busy} onClick={onClose} variant="secondary">
            إلغاء
          </Button>
          <Button type="submit" disabled={busy} variant="primary">
            {busy ? <Loader2 className="animate-spin" /> : mode === 'create' ? <UserPlus /> : <Pencil />}
            {mode === 'create' ? 'إضافة' : 'حفظ'}
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}

export default EmployeesPage
