/** Shared links, opened without signing in. */
import { useEffect, type ReactNode } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Download, Eye, FileText, Loader2 } from 'lucide-react'
import { useParams } from 'react-router-dom'
import logo from '@/assets/logo.webp'
import { Button } from '@/components/ui/button'
import { Pagination } from '@/components/ui/pagination'
import { PostCard } from '@/features/posts/PostCard'
import { ApiError } from '@/lib/errors'
import { notify } from '@/lib/toast'
import { usePagination } from '@/lib/use-pagination'
import { downloadPublicPolicyFile, readPublicPolicy, readPublicPosts, titleOf } from './api'
import { openFile, saveFile, VIEWABLE_FILE } from './files'
import { PolicyPaper } from './PolicyPaper'

const retry = (failures: number, error: Error) => failures < 2 && !(error instanceof ApiError && (error.status ?? 500) < 500)

function PublicPage({ title, query, children }: {
  title?: string
  query: { isPending: boolean; isError: boolean; refetch: () => unknown }
  children: ReactNode
}) {
  useEffect(() => {
    if (title) document.title = title
    // Whoever has the link may read it, but search engines should not list it.
    const robots = document.createElement('meta')
    robots.name = 'robots'
    robots.content = 'noindex, nofollow'
    document.head.append(robots)
    return () => robots.remove()
  }, [title])
  return (
    <main dir="rtl" className="min-h-svh bg-background px-4 py-8">
      <div className="mx-auto mb-6 flex max-w-[860px] items-center gap-3">
        <img src={logo} alt="" className="h-9 w-9 object-contain" />
        <span className="text-[15px] font-bold text-foreground">اللواء للخدمات القانونية</span>
      </div>
      {query.isPending ? (
        <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted" aria-label="جارٍ التحميل" />
      ) : query.isError ? (
        <div className="mx-auto flex max-w-[520px] flex-col items-center gap-4 rounded-2xl border border-border bg-white p-8 text-center">
          <h1 className="m-0 text-lg font-bold text-foreground">هذا الرابط غير متاح</h1>
          <p className="m-0 text-sm text-muted">ربما أوقفه صاحبه أو لم يُنسخ كاملًا. اطلب رابطًا جديدًا ممن أرسله لك.</p>
          <Button onClick={() => void query.refetch()}>إعادة المحاولة</Button>
        </div>
      ) : children}
    </main>
  )
}

export function PublicPolicyPage() {
  const { link = '' } = useParams()
  const query = useQuery({ queryKey: ['public-policy', link], queryFn: () => readPublicPolicy(link), retry })
  const policy = query.data
  const load = (id: string) => downloadPublicPolicyFile(link, id)
  const withFile = (action: typeof openFile) => void action(() => load(policy!.fileId!), policy!.fileName!).catch((error: unknown) => notify.error(error, 'تعذر فتح الملف'))
  return (
    <PublicPage title={policy && titleOf(policy)} query={query}>
      {policy?.kind === 'written' && <PolicyPaper policy={policy} load={load} />}
      {policy?.kind === 'file' && (
        <div className="mx-auto flex max-w-[520px] flex-col items-center gap-5 rounded-2xl border border-border bg-white p-8 text-center">
          <span className="grid h-16 w-16 place-items-center rounded-2xl bg-hover"><FileText aria-hidden className="h-8 w-8 text-foreground" /></span>
          <h1 dir="auto" className="m-0 text-xl font-bold text-foreground [overflow-wrap:anywhere]">{titleOf(policy)}</h1>
          <div className="flex flex-wrap justify-center gap-2">
            {VIEWABLE_FILE.test(policy.fileName ?? '') && <Button variant="primary" onClick={() => withFile(openFile)}><Eye />عرض</Button>}
            <Button onClick={() => withFile(saveFile)}><Download />تنزيل</Button>
          </div>
        </div>
      )}
    </PublicPage>
  )
}

export function PublicPostsPage() {
  const { link = '' } = useParams()
  const pagination = usePagination()
  const { page } = pagination
  const query = useQuery({ queryKey: ['public-posts', link, page], queryFn: () => readPublicPosts(link, page), placeholderData: keepPreviousData, retry })
  const { items = [], total = 0, totalPages = 1 } = query.data ?? {}
  return (
    <PublicPage title="القرارات والتصريحات" query={query}>
      <div className="mx-auto flex max-w-[860px] flex-col gap-4">
        {items.length === 0 && <p className="text-center text-sm text-muted">لا توجد قرارات بعد</p>}
        {items.map((post) => <PostCard key={post.id} post={post} />)}
        {totalPages > 1 && <Pagination pagination={{ ...pagination, limit: 20 }} total={total} totalPages={totalPages} loading={query.isFetching} />}
      </div>
    </PublicPage>
  )
}
