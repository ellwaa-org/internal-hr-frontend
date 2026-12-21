import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { AudienceField } from '@/features/policies/AudienceField'
import { getPostListLink, postKeys, publicPostsUrl, savePost, type PolicyText, type Post } from '@/features/policies/api'
import { EMPTY_TEXT, hasText, textFromPlain } from '@/features/policies/editor-extensions'
import { PolicyEditor } from '@/features/policies/PolicyEditor'
import { PublicCheckbox, PublicLinkField } from '@/features/policies/PublicLink'
import { notify } from '@/lib/toast'

/** Write a new post, or edit one. */
export function PostDialog({ token, open, post, onClose, onError }: {
  token: string
  open: boolean
  post?: Post
  onClose: () => void
  onError: (error: unknown, fallback: string) => void
}) {
  const queryClient = useQueryClient()
  const [title, setTitle] = useState(post?.title ?? '')
  const [content, setContent] = useState<PolicyText>(() => post ? post.content ?? textFromPlain(post.body) : EMPTY_TEXT)
  const [everyone, setEveryone] = useState(post?.forEveryone ?? true)
  const [departmentIds, setDepartmentIds] = useState(post?.departments.map(({ id }) => id) ?? [])
  const [isPublic, setIsPublic] = useState(Boolean(post?.publicToken))
  const [changed, setChanged] = useState(false)
  const [saving, setSaving] = useState(false)
  const [shared, setShared] = useState<Post>()
  const listLink = useQuery({ queryKey: postKeys.link(), queryFn: () => getPostListLink(token), enabled: open })
  // A stray click or Escape must not throw away what was written; Cancel and the X still close.
  const keepOpen = (event: Event) => {
    if ((changed && !shared) || saving) event.preventDefault()
  }
  const ready = hasText(content) && (everyone || departmentIds.length > 0)

  const save = async () => {
    if (!ready || saving) return
    setSaving(true)
    try {
      const saved = await savePost(token, { title: title.trim() || null, content, departmentIds: everyone ? [] : departmentIds, isPublic }, post?.id)
      notify.success(post ? 'تم تحديث المنشور' : 'تم النشر')
      void queryClient.invalidateQueries({ queryKey: postKeys.all })
      if (saved.publicToken && saved.publicToken !== post?.publicToken) setShared(saved)
      else onClose()
    } catch (error) {
      onError(error, 'تعذر حفظ المنشور')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !saving && onClose()}>
      <DialogContent size="lg" onInteractOutside={keepOpen} onEscapeKeyDown={keepOpen}>
        <DialogHeader>
          <DialogTitle>{shared ? 'الرابط العام جاهز' : post ? 'تعديل المنشور' : 'منشور جديد'}</DialogTitle>
          <DialogDescription>{shared ? 'أي شخص معه الرابط يقرأ هذا المنشور دون تسجيل دخول.' : 'يظهر باسمك وبتاريخ اليوم.'}</DialogDescription>
        </DialogHeader>
        {shared?.publicToken ? (
          <>
            <PublicLinkField url={publicPostsUrl(shared.publicToken)} title={shared.title ?? undefined} />
            <DialogFooter><Button variant="primary" onClick={onClose}>تم</Button></DialogFooter>
          </>
        ) : (
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault()
              void save()
            }}
          >
            <Input aria-label="العنوان (اختياري)" placeholder="العنوان (اختياري)" value={title} maxLength={200} disabled={saving} dir={title ? 'auto' : 'rtl'}
              className="h-12 text-base font-semibold" onChange={(event) => { setChanged(true); setTitle(event.target.value) }} />
            <PolicyEditor token={token} label="نص المنشور" value={content} pictures={false} compact disabled={saving} onChange={(next) => { setChanged(true); setContent(next) }} />
            <AudienceField token={token} everyone={everyone} departmentIds={departmentIds} saved={post?.departments} disabled={saving}
              onChange={(all, ids) => { setChanged(true); setEveryone(all); setDepartmentIds(ids) }} />
            <PublicCheckbox checked={isPublic} wasPublic={Boolean(post?.publicToken)} disabled={saving} onChange={(next) => { setChanged(true); setIsPublic(next) }} />
            {isPublic && post?.publicToken && <PublicLinkField url={publicPostsUrl(post.publicToken)} title={post.title ?? undefined} />}
            {everyone && listLink.data?.publicToken && (
              <p className="m-0 rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-900">القائمة العامة مفعّلة، لذلك سيظهر هذا المنشور لأي شخص معه رابطها.</p>
            )}
            <DialogFooter>
              <Button disabled={saving} onClick={onClose}>إلغاء</Button>
              <Button type="submit" variant="primary" disabled={!ready || saving}>
                {saving && <Loader2 className="animate-spin" />}
                {post ? 'حفظ' : 'نشر'}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
