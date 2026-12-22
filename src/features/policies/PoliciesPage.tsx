import { useSeesAllDepartments } from '@/lib/department-scope'
import { useDeferredValue, useEffect, useState, type ReactNode } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Eye, EyeOff, FilePenLine, FileText, History, Image as ImageIcon, Link2, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { ListExport } from '@/components/ui/export-menu'
import { FiltersBar, PageHeader, PageShell, SearchField } from '@/components/ui/page'
import { Pagination } from '@/components/ui/pagination'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { formatDate } from '@/lib/datetime'
import { loadAllPages } from '@/lib/export/document'
import { hasPermission } from '@/lib/permissions'
import { notify } from '@/lib/toast'
import { useDialogState } from '@/lib/use-dialog-state'
import { usePagination } from '@/lib/use-pagination'
import {
  audienceText,
  deletePolicy,
  downloadPolicyFile,
  listPolicies,
  policyKeys,
  publicPolicyUrl,
  setPolicyPublic,
  setPolicyStatus,
  titleOf,
  type PolicySummary,
} from './api'
import { ConfirmDialog } from './ConfirmDialog'
import { IMAGE_FILE, openFile, saveFile } from './files'
import { PublicLinkDialog } from './PublicLink'
import { useApiError } from './use-api-error'
import { VersionsDialog } from './VersionsDialog'

const ANY = 'any'
const KINDS: Record<string, string> = { written: 'مكتوبة', file: 'ملف مرفوع' }
const STATUSES: Record<string, string> = { published: 'منشورة', hidden: 'مخفية' }

export function FilterSelect({ label, value, options, onChange }: {
  label: string
  value: string
  options: [value: string, label: string][]
  onChange: (value: string) => void
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className="min-w-[170px] max-[720px]:w-full"><SelectValue /></SelectTrigger>
      <SelectContent>
        {options.map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}
      </SelectContent>
    </Select>
  )
}

/** What a list shows instead of its cards while loading, after a failure, or when it is empty. */
export function ListState({ icon, loading, failed, empty, onRetry, cards }: {
  icon: ReactNode
  loading: boolean
  failed: boolean
  empty: string
  onRetry: () => void
  cards: string
}) {
  if (loading) {
    return (
      <div role="status" aria-label="جارٍ التحميل" className={cards}>
        {[1, 2, 3, 4, 5].map((key) => <div key={key} className="h-44 animate-pulse rounded-2xl border border-border bg-white" />)}
      </div>
    )
  }
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-white px-4 py-14 text-center text-sm text-foreground [&>svg]:h-7 [&>svg]:w-7 [&>svg]:text-muted">
      {icon}
      {failed ? <>تعذر التحميل<Button onClick={onRetry}>إعادة المحاولة</Button></> : empty}
    </div>
  )
}

const CARDS = 'grid grid-cols-5 gap-3 max-[1280px]:grid-cols-3 max-[960px]:grid-cols-2 max-[560px]:grid-cols-1'

type Modal = { type: 'link' | 'versions' | 'delete'; policy: PolicySummary }

export default function PoliciesPage({ token, permissions, onUnauthorized }: {
  token: string
  permissions: string[]
  onUnauthorized: () => void
}) {
  const seesAllDepartments = useSeesAllDepartments()
  const navigate = useNavigate()
  const location = useLocation()
  const queryClient = useQueryClient()
  const handleApiError = useApiError(onUnauthorized)
  const canManage = hasPermission(permissions, 'policy.manage')
  const pagination = usePagination()
  const [, setSearchParams] = useSearchParams()
  const { page, limit } = pagination
  const [search, setSearch] = useState('')
  const [department, setDepartment] = useState(ANY)
  const [kind, setKind] = useState(ANY)
  const [status, setStatus] = useState(ANY)
  const [busy, setBusy] = useState(false)
  // A policy that was just made public arrives here with its link open.
  const [modal, setModal] = useState<Modal | null>(() => {
    const shared = (location.state as { shared?: PolicySummary } | null)?.shared
    return shared ? { type: 'link', policy: shared } : null
  })
  useEffect(() => {
    if (location.state) navigate(location.pathname + location.search, { replace: true, state: null })
  }, [location, navigate])

  const deferredSearch = useDeferredValue(search.trim())
  const filters = {
    search: deferredSearch || undefined,
    department: department === ANY ? undefined : department,
    kind: kind === ANY ? undefined : kind,
    status: status === ANY ? undefined : status,
  }
  const params = { page, limit, ...filters }
  const query = useQuery({
    queryKey: policyKeys.list(params),
    queryFn: () => listPolicies(token, params),
    placeholderData: keepPreviousData,
    staleTime: 0,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  })
  useEffect(() => {
    if (query.error) handleApiError(query.error, 'تعذر تحميل السياسات')
  }, [query.error, handleApiError])

  const items = query.data?.items ?? []
  const departments = query.data?.departments ?? []
  const filtered = Object.values(filters).some(Boolean)
  const linkDialog = useDialogState(modal?.type === 'link' ? modal : null)
  const versionsDialog = useDialogState(modal?.type === 'versions' ? modal : null)
  const deleteDialog = useDialogState(modal?.type === 'delete' ? modal : null)

  /** Filters start again from the first page. */
  const filter = (set: (value: string) => void) => (value: string) => {
    set(value)
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous)
      next.delete('page')
      return next
    }, { replace: true })
  }
  const run = async (action: () => Promise<unknown>, success: string, failure: string) => {
    setBusy(true)
    try {
      await action()
      notify.success(success)
      await queryClient.invalidateQueries({ queryKey: policyKeys.all })
      return true
    } catch (error) {
      handleApiError(error, failure)
      return false
    } finally {
      setBusy(false)
    }
  }
  const withFile = (policy: PolicySummary, action: typeof openFile) =>
    action(() => downloadPolicyFile(token, policy.fileId!), policy.fileName!).catch((error: unknown) => handleApiError(error, 'تعذر فتح الملف'))
  const open = (policy: PolicySummary) => {
    if (policy.kind === 'file') void withFile(policy, openFile)
    else navigate(`/policies/${policy.id}`)
  }

  return (
    <PageShell>
      <PageHeader
        title="السياسات"
        subtitle="كل سياسات الشركة. اضغط على أي سياسة لقراءتها."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <ListExport
              title="قائمة السياسات"
              filters={[
                ['البحث', deferredSearch],
                ['لمن', department === 'all' ? 'كل الموظفين' : departments.find(({ id }) => String(id) === department)?.name],
                ['النوع', KINDS[kind]],
                ['الحالة', STATUSES[status]],
              ]}
              columns={[
                { header: 'السياسة', value: titleOf, width: 34 },
                { header: 'لمن', value: audienceText, width: 24 },
                { header: 'النوع', value: (policy: PolicySummary) => KINDS[policy.kind], width: 12 },
                ...(canManage ? [{ header: 'الحالة', value: (policy: PolicySummary) => STATUSES[policy.status], width: 10 }] : []),
                { header: 'آخر تحديث', value: (policy: PolicySummary) => formatDate(policy.updatedAt), width: 18 },
              ]}
              load={() =>
                loadAllPages(async (paging) => {
                  const result = await listPolicies(token, { ...filters, ...paging })
                  return { data: result.items, totalPages: result.totalPages }
                })
              }
              onError={handleApiError}
            />
            {canManage && (
              <Button asChild variant="primary" fullOnMobile>
                <Link to="/policies/new" className="no-underline"><Plus />سياسة جديدة</Link>
              </Button>
            )}
          </div>
        }
      />
      <FiltersBar>
        <SearchField value={search} maxLength={200} placeholder="بحث باسم السياسة..." onChange={(event) => filter(setSearch)(event.target.value)} />
        {seesAllDepartments && (
          <FilterSelect label="الإدارة" value={department} onChange={filter(setDepartment)}
            options={[[ANY, 'كل الإدارات'], ['all', 'لكل الموظفين'], ...departments.map(({ id, name }): [string, string] => [String(id), name])]} />
        )}
        <FilterSelect label="النوع" value={kind} onChange={filter(setKind)} options={[[ANY, 'كل الأنواع'], ...Object.entries(KINDS)]} />
        {canManage && <FilterSelect label="الحالة" value={status} onChange={filter(setStatus)} options={[[ANY, 'كل الحالات'], ...Object.entries(STATUSES)]} />}
      </FiltersBar>

      {items.length === 0 ? (
        <ListState icon={<FileText aria-hidden />} cards={CARDS} loading={query.isPending} failed={query.isError} onRetry={() => void query.refetch()}
          empty={filtered ? 'لا توجد سياسات بهذه الاختيارات' : 'لا توجد سياسات بعد'} />
      ) : (
        <>
          <ul className={`m-0 list-none p-0 ${CARDS}`}>
            {items.map((policy) => (
              <li key={policy.id} className="relative min-w-0 rounded-2xl border border-border bg-white transition-colors hover:border-neutral-500">
                <button type="button" onClick={() => open(policy)}
                  className="flex h-full w-full min-w-0 cursor-pointer flex-col gap-4 rounded-2xl p-5 text-start outline-none focus-visible:outline-2 focus-visible:outline-neutral-900">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-hover text-foreground [&_svg]:h-5 [&_svg]:w-5">
                    {policy.kind === 'written' ? <FilePenLine aria-hidden /> : IMAGE_FILE.test(policy.fileName ?? '') ? <ImageIcon aria-hidden /> : <FileText aria-hidden />}
                  </span>
                  <span className="flex w-full min-w-0 flex-1 flex-col">
                    <bdi className="text-right text-[15px] font-semibold leading-snug text-foreground [overflow-wrap:anywhere]">{titleOf(policy)}</bdi>
                    {policy.status === 'hidden' && (
                      <span className="mt-1.5 w-fit rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">مخفية</span>
                    )}
                    <span className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-muted">{audienceText(policy)}</span>
                    <span className="mt-auto block pt-4 text-xs leading-relaxed text-muted">
                      {policy.authorName && <span className="block truncate">{policy.authorName}</span>}
                      <time dateTime={policy.updatedAt}>{formatDate(policy.updatedAt)}</time>
                    </span>
                  </span>
                </button>
                {(canManage || policy.kind === 'file') && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" className="absolute end-2.5 top-5" aria-label={`إجراءات ${titleOf(policy)}`}><MoreHorizontal /></Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="min-w-[190px]">
                      {canManage && <DropdownMenuItem onSelect={() => navigate(`/policies/${policy.id}/edit`)}><Pencil />تعديل</DropdownMenuItem>}
                      {policy.kind === 'file' && <DropdownMenuItem onSelect={() => void withFile(policy, saveFile)}><Download />تنزيل</DropdownMenuItem>}
                      {canManage && (
                        <>
                          {policy.status === 'published' && <DropdownMenuItem onSelect={() => setModal({ type: 'link', policy })}><Link2 />الرابط العام</DropdownMenuItem>}
                          <DropdownMenuItem onSelect={() => setModal({ type: 'versions', policy })}><History />الإصدارات</DropdownMenuItem>
                          <DropdownMenuItem
                            disabled={busy}
                            onSelect={() => {
                              const hide = policy.status === 'published'
                              void run(() => setPolicyStatus(token, policy.id, hide ? 'hidden' : 'published'), hide ? 'لم تعد السياسة ظاهرة للموظفين' : 'السياسة ظاهرة للموظفين الآن', 'تعذر تغيير ظهور السياسة')
                            }}
                          >
                            {policy.status === 'published' ? <><EyeOff />إخفاء عن الموظفين</> : <><Eye />إظهار للموظفين</>}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem variant="danger" onSelect={() => setModal({ type: 'delete', policy })}><Trash2 />حذف</DropdownMenuItem>
                        </>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </li>
            ))}
          </ul>
          <Pagination pagination={pagination} total={query.data?.total ?? 0} totalPages={query.data?.totalPages ?? 1} loading={query.isFetching} />
        </>
      )}

      {linkDialog.data && (
        <PublicLinkDialog
          open={linkDialog.open}
          onClose={() => setModal(null)}
          title="الرابط العام للسياسة"
          description={`أي شخص معه الرابط يقرأ «${titleOf(linkDialog.data.policy)}» دون تسجيل دخول.`}
          url={linkDialog.data.policy.publicToken && publicPolicyUrl(linkDialog.data.policy.publicToken)}
          busy={busy}
          onToggle={(isPublic) => {
            const { policy } = linkDialog.data!
            void run(
              async () => {
                const { publicToken } = await setPolicyPublic(token, policy.id, isPublic)
                setModal({ type: 'link', policy: { ...policy, publicToken } })
              },
              isPublic ? 'الرابط العام جاهز' : 'توقف الرابط العام',
              'تعذر تغيير الرابط العام',
            )
          }}
        />
      )}
      {versionsDialog.data && (
        <VersionsDialog token={token} policy={versionsDialog.data.policy} open={versionsDialog.open} onClose={() => setModal(null)} onError={handleApiError} />
      )}
      <ConfirmDialog
        open={deleteDialog.open}
        title="حذف السياسة؟"
        description={`ستُحذف «${deleteDialog.data ? titleOf(deleteDialog.data.policy) : ''}» بكل إصداراتها نهائيًا، ولن يعمل رابطها العام.`}
        confirm="حذف"
        busy={busy}
        onClose={() => setModal(null)}
        onConfirm={() =>
          void run(() => deletePolicy(token, deleteDialog.data!.policy.id), 'تم حذف السياسة', 'تعذر حذف السياسة').then((deleted) => deleted && setModal(null))
        }
      />
    </PageShell>
  )
}
