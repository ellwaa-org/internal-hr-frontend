import { useSeesAllDepartments } from '@/lib/department-scope'
import { useDeferredValue, useEffect, useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link2, Megaphone, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { ListExport } from '@/components/ui/export-menu'
import { FiltersBar, PageHeader, PageShell, SearchField } from '@/components/ui/page'
import { Pagination } from '@/components/ui/pagination'
import { audienceText, deletePost, getPostListLink, listPosts, postKeys, publicPostsUrl, setPostListLink, type Post } from '@/features/policies/api'
import { ConfirmDialog } from '@/features/policies/ConfirmDialog'
import { FilterSelect, ListState } from '@/features/policies/PoliciesPage'
import { PublicLinkDialog } from '@/features/policies/PublicLink'
import { useApiError } from '@/features/policies/use-api-error'
import { formatDate } from '@/lib/datetime'
import { loadAllPages } from '@/lib/export/document'
import { hasPermission } from '@/lib/permissions'
import { notify } from '@/lib/toast'
import { usePagination } from '@/lib/use-pagination'
import { PostCard } from './PostCard'
import { PostDialog } from './PostDialog'

const ANY = 'any'
const CARDS = 'grid grid-cols-2 items-start gap-4 max-[960px]:grid-cols-1'

export default function PostsPage({ token, permissions, onUnauthorized }: {
  token: string
  permissions: string[]
  onUnauthorized: () => void
}) {
  const seesAllDepartments = useSeesAllDepartments()
  const queryClient = useQueryClient()
  const handleApiError = useApiError(onUnauthorized)
  const canPublish = hasPermission(permissions, 'post.publish')
  const canManage = hasPermission(permissions, 'post.manage')
  const pagination = usePagination()
  const { page, limit } = pagination
  const [, setSearchParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const [department, setDepartment] = useState(ANY)
  // A new key gives every opening a fresh form.
  const [writing, setWriting] = useState<{ open: boolean; post?: Post; key: number }>({ open: false, key: 0 })
  const write = (post?: Post) => setWriting(({ key }) => ({ open: true, post, key: key + 1 }))
  const [deleting, setDeleting] = useState<Post | null>(null)
  const [sharing, setSharing] = useState(false)

  const deferredSearch = useDeferredValue(search.trim())
  const filters = { search: deferredSearch || undefined, department: department === ANY ? undefined : department }
  const params = { page, limit, ...filters }
  const query = useQuery({
    queryKey: postKeys.list(params),
    queryFn: () => listPosts(token, params),
    placeholderData: keepPreviousData,
    staleTime: 0,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  })
  useEffect(() => {
    if (query.error) handleApiError(query.error, 'تعذر تحميل القرارات')
  }, [query.error, handleApiError])
  const link = useQuery({ queryKey: postKeys.link(), queryFn: () => getPostListLink(token), enabled: sharing })
  const toggleLink = useMutation({
    mutationFn: (isPublic: boolean) => setPostListLink(token, isPublic),
    onSuccess: (data) => {
      queryClient.setQueryData(postKeys.link(), data)
      notify.success(data.publicToken ? 'الرابط العام جاهز' : 'توقف الرابط العام')
    },
    onError: (error) => handleApiError(error, 'تعذر تغيير الرابط العام'),
  })
  const remove = useMutation({
    mutationFn: (post: Post) => deletePost(token, post.id),
    onSuccess: async () => {
      notify.success('تم حذف المنشور')
      setDeleting(null)
      await queryClient.invalidateQueries({ queryKey: postKeys.all })
    },
    onError: (error) => handleApiError(error, 'تعذر حذف المنشور'),
  })

  const items = query.data?.items ?? []
  const departments = query.data?.departments ?? []
  /** Filters start again from the first page. */
  const filter = (set: (value: string) => void) => (value: string) => {
    set(value)
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous)
      next.delete('page')
      return next
    }, { replace: true })
  }

  return (
    <PageShell>
      <PageHeader
        title="القرارات والتصريحات"
        subtitle="آخر ما أعلنته الإدارة، ومن كتبه ومتى."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <ListExport
              title="القرارات والتصريحات"
              filters={[
                ['البحث', deferredSearch],
                ['لمن', department === 'all' ? 'كل الموظفين' : departments.find(({ id }) => String(id) === department)?.name],
              ]}
              columns={[
                { header: 'التاريخ', value: (post: Post) => formatDate(post.editedAt ?? post.createdAt), width: 16 },
                { header: 'العنوان', value: (post) => post.title, width: 20 },
                { header: 'النص', value: (post) => post.body, width: 50 },
                { header: 'الكاتب', value: (post) => post.authorName, width: 18 },
                { header: 'لمن', value: audienceText, width: 18 },
              ]}
              load={() =>
                loadAllPages(async (paging) => {
                  const result = await listPosts(token, { ...filters, ...paging })
                  return { data: result.items, totalPages: result.totalPages }
                })
              }
              onError={handleApiError}
            />
            {canManage && <Button fullOnMobile onClick={() => setSharing(true)}><Link2 />الرابط العام</Button>}
            {canPublish && <Button variant="primary" fullOnMobile onClick={() => write()}><Plus />منشور جديد</Button>}
          </div>
        }
      />
      <FiltersBar>
        <SearchField value={search} maxLength={200} placeholder="بحث في القرارات أو باسم الكاتب..." onChange={(event) => filter(setSearch)(event.target.value)} />
        {seesAllDepartments && (
          <FilterSelect label="الإدارة" value={department} onChange={filter(setDepartment)}
            options={[[ANY, 'كل الإدارات'], ['all', 'لكل الموظفين'], ...departments.map(({ id, name }): [string, string] => [String(id), name])]} />
        )}
      </FiltersBar>
      {items.length === 0 ? (
        <ListState icon={<Megaphone aria-hidden />} cards={CARDS} loading={query.isPending} failed={query.isError} onRetry={() => void query.refetch()}
          empty={deferredSearch || department !== ANY ? 'لا توجد نتائج بهذه الاختيارات' : 'لا توجد قرارات بعد'} />
      ) : (
        <>
          <div className={CARDS}>
            {items.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                audience={audienceText(post)}
                menu={(post.canEdit || post.canDelete) && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild><Button variant="ghost" className="-me-2 shrink-0" aria-label="إجراءات المنشور"><MoreHorizontal /></Button></DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {post.canEdit && <DropdownMenuItem onSelect={() => write(post)}><Pencil />تعديل</DropdownMenuItem>}
                      {post.canDelete && <DropdownMenuItem variant="danger" onSelect={() => setDeleting(post)}><Trash2 />حذف</DropdownMenuItem>}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              />
            ))}
          </div>
          <Pagination pagination={pagination} total={query.data?.total ?? 0} totalPages={query.data?.totalPages ?? 1} loading={query.isFetching} />
        </>
      )}
      {canPublish && (
        <PostDialog key={writing.key} token={token} open={writing.open} post={writing.post} onError={handleApiError} onClose={() => setWriting((current) => ({ ...current, open: false }))} />
      )}
      <PublicLinkDialog open={sharing} onClose={() => setSharing(false)} title="الرابط العام للقرارات"
        description="يعرض القرارات الموجهة لكل الموظفين فقط، لأي شخص معه الرابط دون تسجيل دخول."
        url={link.data?.publicToken ? publicPostsUrl(link.data.publicToken) : null} loading={link.isPending} busy={toggleLink.isPending} onToggle={toggleLink.mutate} />
      <ConfirmDialog open={deleting !== null} title="حذف المنشور؟" description="سيختفي عند الجميع ولا يمكن استرجاعه." confirm="حذف" busy={remove.isPending}
        onClose={() => setDeleting(null)} onConfirm={() => deleting && remove.mutate(deleting)} />
    </PageShell>
  )
}
