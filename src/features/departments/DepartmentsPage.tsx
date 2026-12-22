import { EmployeeLink } from '@/components/ui/employee-link'
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Pencil, Plus, Trash2, UserPlus, X } from 'lucide-react'
import {
  createDepartment,
  deleteDepartment,
  listAllDepartments,
  listAllUsers,
  listDepartments,
  listUnassignedPeople,
  setPersonDepartments,
  updateDepartment,
  type DepartmentRecord,
  type UnassignedPerson,
} from '@/lib/api'
import { ScrollArea } from '@/components/ui/scroll-area'
import { isForbiddenError, isUnauthorizedError } from '@/lib/errors'
import { hasPermission } from '@/lib/permissions'
import { queryKeys, QUERY_STALE_TIME_DEFAULT } from '@/lib/query-client'
import { createDepartmentSchema, updateDepartmentSchema, zodErrorMessage } from '@/lib/schemas'
import { notify } from '@/lib/toast'
import { useDialogState } from '@/lib/use-dialog-state'
import { usePagination } from '@/lib/use-pagination'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { loadAllPages } from '@/lib/export/document'
import { ListExport } from '@/components/ui/export-menu'
import { Pagination } from '@/components/ui/pagination'
import { FiltersBar, PageHeader, PageShell, SearchField } from '@/components/ui/page'
import { SearchableSelect } from '@/components/ui/searchable-select'
import { Table, TableMessage, TableSection, Td, TdActions, Th, ThActions, Tr } from '@/components/ui/table'
import { DepartmentPicker } from '@/features/departments/DepartmentPicker'

const NO_PARENT = 'none'

type Modal =
  | { type: 'form'; department?: DepartmentRecord }
  | { type: 'delete'; department: DepartmentRecord }
  | { type: 'assign'; person: UnassignedPerson }

function DepartmentsPage({
  token,
  permissions,
  onUnauthorized,
}: {
  token: string
  permissions: string[]
  onUnauthorized: () => void
}) {
  const queryClient = useQueryClient()
  const pagination = usePagination()
  const { page, limit, setPage } = pagination
  const [search, setSearch] = useState('')
  const [withoutAdmin, setWithoutAdmin] = useState(false)
  const [modal, setModal] = useState<Modal | null>(null)
  const [busy, setBusy] = useState(false)

  const canCreate = hasPermission(permissions, 'department.create')
  const canUpdate = hasPermission(permissions, 'department.update')
  const canDelete = hasPermission(permissions, 'department.delete')
  const canAssign = hasPermission(permissions, 'department.assign')
  const canEditRows = canUpdate || canDelete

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
    () => ({ page, limit, search: search.trim(), withoutAdmin }),
    [page, limit, search, withoutAdmin],
  )
  const departmentsQuery = useQuery({
    queryKey: queryKeys.departments.list(listParams),
    staleTime: QUERY_STALE_TIME_DEFAULT,
    refetchInterval: QUERY_STALE_TIME_DEFAULT,
    queryFn: () => listDepartments(token, { ...listParams, search: listParams.search || undefined }),
  })
  const unassignedQuery = useQuery({
    queryKey: queryKeys.departments.unassigned(),
    staleTime: QUERY_STALE_TIME_DEFAULT,
    enabled: canAssign,
    queryFn: () => listUnassignedPeople(token),
  })

  const error = departmentsQuery.error ?? unassignedQuery.error
  useEffect(() => {
    if (error) handleApiError(error, 'تعذر تحميل الإدارات')
  }, [error, handleApiError])

  const departments = departmentsQuery.data?.data ?? []
  const total = departmentsQuery.data?.total ?? 0
  const totalPages = Math.max(1, departmentsQuery.data?.totalPages ?? 1)
  const unassigned = unassignedQuery.data?.data ?? []
  const columns = canEditRows ? 4 : 3
  const formDialog = useDialogState(modal?.type === 'form' ? modal : null)
  const deleteDialog = useDialogState(modal?.type === 'delete' ? modal : null)
  const assignDialog = useDialogState(modal?.type === 'assign' ? modal : null)
  const closeModal = () => {
    if (!busy) setModal(null)
  }

  const run = async (action: () => Promise<unknown>, success: string, failure: string) => {
    setBusy(true)
    try {
      await action()
      notify.success(success)
      setModal(null)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.departments.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.users.all }),
      ])
    } catch (err) {
      handleApiError(err, failure)
    } finally {
      setBusy(false)
    }
  }

  return (
    <PageShell>
      <PageHeader
        title="الإدارات"
        subtitle="لكل إدارة مسؤول يتابع موظفيها، ولكل موظف إدارة واحدة على الأقل"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <ListExport
              title="قائمة الإدارات"
              filters={[
                ['البحث', search.trim()],
                ['العرض', withoutAdmin && 'الإدارات التي بلا مسؤول فقط'],
              ]}
              columns={[
                { header: 'الإدارة', value: (dept) => dept.name, width: 26 },
                { header: 'تابعة لـ', value: (dept) => dept.parentName, width: 22 },
                { header: 'المسؤولون', value: (dept) => dept.admins.map(({ fullName }) => fullName).join('، ') || 'بلا مسؤول', width: 28 },
                { header: 'عدد الموظفين', value: (dept) => dept.usersCount, width: 12, compact: true },
              ]}
              load={() =>
                loadAllPages((params) =>
                  listDepartments(token, { search: listParams.search || undefined, withoutAdmin, ...params }),
                )
              }
              onError={handleApiError}
            />
            {canCreate && (
              <Button type="button" variant="primary" fullOnMobile onClick={() => setModal({ type: 'form' })}>
                <Plus />
                إضافة إدارة
              </Button>
            )}
          </div>
        }
      />

      {canAssign && unassigned.length > 0 && (
        <section className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4" aria-label="موظفون بلا إدارة">
          <h2 className="m-0 text-sm font-bold text-foreground">موظفون بلا إدارة ({unassigned.length})</h2>
          <p className="mb-3 mt-1 text-[13px] text-muted">اختر إدارة لكل موظف حتى يظهر لمسؤولها.</p>
          <ScrollArea className="max-h-64">
            <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0 max-[720px]:grid-cols-1">
              {unassigned.map((person) => (
                <li
                  key={person.userId ?? person.centralUserId}
                  className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2"
                >
                  <span className="flex min-w-0 items-baseline gap-2 text-sm text-foreground">
                    <span className="truncate">{person.fullName}</span>
                    {person.employeeCode && <span className="text-xs text-muted">{person.employeeCode}</span>}
                  </span>
                  <Button type="button" size="sm" variant="secondary" onClick={() => setModal({ type: 'assign', person })}>
                    <UserPlus />
                    تعيين إدارة
                  </Button>
                </li>
              ))}
            </ul>
          </ScrollArea>
        </section>
      )}
      {unassignedQuery.data?.complete === false && (
        <p className="mb-4 text-[13px] text-muted">
          تعذر الاتصال بمدير الحسابات، لذلك قد لا تظهر هنا كل الأسماء التي بلا إدارة.
        </p>
      )}

      <FiltersBar>
        <SearchField
          value={search}
          placeholder="بحث باسم الإدارة..."
          onChange={(e) => {
            setPage(1)
            setSearch(e.target.value)
          }}
        />
        <label className="flex h-10 cursor-pointer items-center gap-2 text-sm text-foreground">
          <Checkbox
            checked={withoutAdmin}
            onCheckedChange={(checked) => {
              setPage(1)
              setWithoutAdmin(checked === true)
            }}
          />
          بلا مسؤول فقط
        </label>
      </FiltersBar>

      <TableSection
        footer={
          <Pagination
            pagination={pagination}
            total={total}
            totalPages={totalPages}
            loading={departmentsQuery.isFetching}
          />
        }
      >
        <Table compact>
          <thead>
            <tr>
              <Th>الإدارة</Th>
              <Th>المسؤول</Th>
              <Th>عدد الموظفين</Th>
              {canEditRows && <ThActions>إجراءات</ThActions>}
            </tr>
          </thead>
          <tbody>
            {departmentsQuery.isLoading ? (
              <TableMessage colSpan={columns}>
                <Loader2 className="me-2 inline-block animate-spin align-[-3px]" />
                جارٍ تحميل الإدارات...
              </TableMessage>
            ) : departments.length === 0 ? (
              <TableMessage colSpan={columns}>لا توجد إدارات</TableMessage>
            ) : (
              departments.map((dept) => (
                <Tr key={dept.id}>
                  <Td>
                    <span className="font-semibold text-foreground">{dept.name}</span>
                    {dept.parentName && <span className="block text-xs text-muted">تابعة لـ {dept.parentName}</span>}
                  </Td>
                  <Td>
                    {dept.admins.length ? (
                      <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
                        {dept.admins.map((admin) => (
                          <li key={admin.id}>
                            <EmployeeLink id={admin.id} anyDepartment>
                              {admin.fullName}
                            </EmployeeLink>
                            {!admin.isActive && <span className="ms-2 text-xs text-red-700">حساب متوقف</span>}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">
                        بلا مسؤول
                      </span>
                    )}
                  </Td>
                  <Td className="tabular-nums">{dept.usersCount}</Td>
                  {canEditRows && (
                    <TdActions>
                      <div className="flex justify-end gap-1.5">
                        {canUpdate && (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            className="h-8 w-8 p-0"
                            aria-label={`تعديل ${dept.name}`}
                            title="تعديل"
                            onClick={() => setModal({ type: 'form', department: dept })}
                          >
                            <Pencil />
                          </Button>
                        )}
                        {canDelete && (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            className="h-8 w-8 p-0"
                            aria-label={`حذف ${dept.name}`}
                            title="حذف"
                            onClick={() => setModal({ type: 'delete', department: dept })}
                          >
                            <Trash2 />
                          </Button>
                        )}
                      </div>
                    </TdActions>
                  )}
                </Tr>
              ))
            )}
          </tbody>
        </Table>
      </TableSection>

      <Dialog open={formDialog.open} onOpenChange={(open) => !open && closeModal()}>
        <DialogContent>
          {formDialog.data && (
            <DepartmentForm
              token={token}
              department={formDialog.data.department}
              busy={busy}
              onClose={closeModal}
              onSave={(action) => void run(action, 'تم حفظ الإدارة', 'تعذر حفظ الإدارة')}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={assignDialog.open} onOpenChange={(open) => !open && closeModal()}>
        <DialogContent>
          {assignDialog.data && (
            <AssignForm
              token={token}
              person={assignDialog.data.person}
              busy={busy}
              onClose={closeModal}
              onSave={(person, ids) =>
                void run(
                  () => setPersonDepartments(token, person, ids),
                  `تم تعيين إدارة ${person.fullName}`,
                  'تعذر تعيين الإدارة',
                )
              }
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={deleteDialog.open} onOpenChange={(open) => !open && closeModal()}>
        <DialogContent>
          {deleteDialog.data && (
            <>
              <DialogHeader>
                <DialogTitle>حذف إدارة {deleteDialog.data.department.name}</DialogTitle>
                <DialogDescription>
                  تُحذف الإدارة وأقسامها الفرعية نهائياً. لا يمكن حذف إدارة ما زال فيها موظفون.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button type="button" variant="secondary" disabled={busy} onClick={closeModal}>
                  إلغاء
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  disabled={busy}
                  onClick={() => {
                    const { department } = deleteDialog.data!
                    void run(() => deleteDepartment(token, department.id), 'تم حذف الإدارة', 'تعذر حذف الإدارة')
                  }}
                >
                  {busy ? <Loader2 className="animate-spin" /> : <Trash2 />}
                  حذف
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </PageShell>
  )
}

function DepartmentForm({
  token,
  department,
  busy,
  onClose,
  onSave,
}: {
  token: string
  department?: DepartmentRecord
  busy: boolean
  onClose: () => void
  onSave: (action: () => Promise<unknown>) => void
}) {
  const [name, setName] = useState(department?.name ?? '')
  const [parentId, setParentId] = useState(NO_PARENT)
  const [adminIds, setAdminIds] = useState<number[]>(department?.admins.map(({ id }) => id) ?? [])
  const [formError, setFormError] = useState<string | null>(null)

  const peopleQuery = useQuery({
    queryKey: queryKeys.users.directory({ limit: 0 }),
    staleTime: QUERY_STALE_TIME_DEFAULT,
    queryFn: () => listAllUsers(token),
  })
  const departmentsQuery = useQuery({
    queryKey: queryKeys.departments.tree(),
    staleTime: QUERY_STALE_TIME_DEFAULT,
    enabled: !department,
    queryFn: () => listAllDepartments(token),
  })
  const people = (peopleQuery.data ?? []).map((user) => ({
    value: String(user.id),
    label: user.fullName,
    keywords: user.employeeCode,
  }))
  // Someone deactivated since they were chosen still shows by name.
  for (const admin of department?.admins ?? []) {
    if (!people.some((person) => person.value === String(admin.id))) {
      people.unshift({ value: String(admin.id), label: admin.fullName, keywords: admin.employeeCode })
    }
  }
  const nameOf = (id: number) => people.find((person) => person.value === String(id))?.label ?? `#${id}`

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    const adminsChanged = adminIds.join() !== (department?.admins.map(({ id }) => id).join() ?? '')
    const parsed = department
      ? updateDepartmentSchema.safeParse({ name, adminUserIds: adminsChanged ? adminIds : undefined })
      : createDepartmentSchema.safeParse({
          name,
          adminUserIds: adminIds,
          parentId: parentId === NO_PARENT ? null : Number(parentId),
        })
    if (!parsed.success) {
      setFormError(zodErrorMessage(parsed.error))
      return
    }
    setFormError(null)
    onSave(() =>
      department
        ? updateDepartment(token, department.id, parsed.data)
        : createDepartment(token, createDepartmentSchema.parse(parsed.data)),
    )
  }

  return (
    <form onSubmit={handleSubmit}>
      <DialogHeader>
        <DialogTitle>{department ? `تعديل ${department.name}` : 'إضافة إدارة'}</DialogTitle>
        <DialogDescription>يرى كل مسؤول موظفي الإدارة وحضورهم وتقاريرهم، دون تعديل أي بيانات. المسؤول الأول يصبح مديرها في نظام التذاكر.</DialogDescription>
      </DialogHeader>
      <DialogBody className="grid gap-3">
        <label className="flex flex-col gap-1.5 text-[13px] text-muted">
          <span>اسم الإدارة *</span>
          <Input value={name} onChange={(e) => setName(e.target.value)} disabled={busy} autoFocus maxLength={120} />
        </label>
        <div className="flex flex-col gap-1.5 text-[13px] text-muted">
          <span>مسؤولو الإدارة *</span>
          {adminIds.length > 0 && (
            <ul aria-label="المسؤولون المختارون" className="m-0 flex list-none flex-wrap gap-1.5 p-0">
              {adminIds.map((id) => (
                <li key={id} className="inline-flex items-center gap-1 rounded-full border border-border bg-hover py-1 ps-3 pe-1 text-[13px] text-foreground">
                  {nameOf(id)}
                  <button
                    type="button"
                    aria-label={`إزالة ${nameOf(id)}`}
                    disabled={busy}
                    onClick={() => setAdminIds(adminIds.filter((other) => other !== id))}
                    className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-neutral-200 hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <SearchableSelect
            value=""
            onValueChange={(value) => value && setAdminIds([...adminIds, Number(value)])}
            options={people.filter((person) => !adminIds.includes(Number(person.value)))}
            placeholder={peopleQuery.isLoading ? 'جارٍ تحميل الموظفين...' : adminIds.length ? 'إضافة مسؤول آخر' : 'اختر موظفاً'}
            searchPlaceholder="بحث بالاسم أو الكود..."
            disabled={busy || peopleQuery.isLoading}
            aria-label="إضافة مسؤول"
          />
          <span className="text-xs">يمكن أن يكون للإدارة أكثر من مسؤول. لا يظهر هنا من لم يفتح نظام الموارد البشرية من قبل.</span>
        </div>
        {!department && (
          <div className="flex flex-col gap-1.5 text-[13px] text-muted">
            <span>تابعة لـ</span>
            <SearchableSelect
              value={parentId}
              onValueChange={setParentId}
              options={[
                { value: NO_PARENT, label: 'إدارة رئيسية' },
                ...(departmentsQuery.data ?? [])
                  .filter((d) => d.parentId === null)
                  .map((d) => ({ value: String(d.id), label: d.name })),
              ]}
              disabled={busy}
              aria-label="تابعة لـ"
            />
          </div>
        )}
        {formError && <p role="alert" className="m-0 text-[13px] font-semibold text-red-700">{formError}</p>}
      </DialogBody>
      <DialogFooter>
        <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>
          إلغاء
        </Button>
        <Button type="submit" variant="primary" disabled={busy}>
          {busy && <Loader2 className="animate-spin" />}
          حفظ
        </Button>
      </DialogFooter>
    </form>
  )
}

function AssignForm({
  token,
  person,
  busy,
  onClose,
  onSave,
}: {
  token: string
  person: UnassignedPerson
  busy: boolean
  onClose: () => void
  onSave: (person: UnassignedPerson, departmentIds: number[]) => void
}) {
  const [ids, setIds] = useState<number[]>([])
  const departmentsQuery = useQuery({
    queryKey: queryKeys.departments.tree(),
    staleTime: QUERY_STALE_TIME_DEFAULT,
    queryFn: () => listAllDepartments(token),
  })
  return (
    <>
      <DialogHeader>
        <DialogTitle>تعيين إدارة {person.fullName}</DialogTitle>
        <DialogDescription>يمكن اختيار أكثر من إدارة.</DialogDescription>
      </DialogHeader>
      <DialogBody>
        {departmentsQuery.isLoading ? (
          <Loader2 className="animate-spin" />
        ) : (
          <DepartmentPicker departments={departmentsQuery.data ?? []} value={ids} onChange={setIds} disabled={busy} />
        )}
      </DialogBody>
      <DialogFooter>
        <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>
          إلغاء
        </Button>
        <Button type="button" variant="primary" disabled={busy || ids.length === 0} onClick={() => onSave(person, ids)}>
          {busy && <Loader2 className="animate-spin" />}
          حفظ
        </Button>
      </DialogFooter>
    </>
  )
}

export default DepartmentsPage
