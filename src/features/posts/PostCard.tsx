import { useMemo, useState, type ReactNode } from 'react'
import { generateHTML } from '@tiptap/core'
import { formatDate } from '@/lib/datetime'
import { cn } from '@/lib/utils'
import type { PublicPost } from '@/features/policies/api'
import { policyExtensions } from '@/features/policies/editor-extensions'
import '@/features/policies/policy-rich.css'

const extensions = policyExtensions(() => Promise.reject(new Error('Posts have no pictures')))

/** One post: who wrote it, when, and what it says. */
export function PostCard({ post, audience, menu }: { post: PublicPost; audience?: string; menu?: ReactNode }) {
  const [expanded, setExpanded] = useState(false)
  // Built from the allowed formatting only, so nothing else in the text can reach the page.
  const html = useMemo(() => post.content && generateHTML(post.content, extensions), [post.content])
  const isLong = post.body.length > 700 || post.body.split('\n').length > 10
  // One date: when it was posted, or last updated since.
  const date = post.editedAt ?? post.createdAt
  const initials = post.authorName.split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join(' ')
  return (
    <article className="min-w-0 rounded-2xl border border-border bg-white p-5 max-[720px]:p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-hover text-xs font-bold text-foreground">{initials}</span>
          <div className="min-w-0">
            <p className="m-0 truncate text-sm font-semibold text-foreground"><bdi>{post.authorName}</bdi></p>
            <p className="m-0 text-[13px] leading-relaxed text-muted">
              <time dateTime={date}>{formatDate(date)}</time>
              {audience && <> · <bdi>{audience}</bdi></>}
            </p>
          </div>
        </div>
        {menu}
      </div>
      <div className="mt-4 text-foreground">
        {post.title && <h2 dir="auto" className="m-0 mb-1.5 text-lg font-bold leading-snug [overflow-wrap:anywhere]">{post.title}</h2>}
        {html ? (
          <div dir="rtl" className={cn('policy-rich text-[15px]', isLong && !expanded && 'max-h-44 overflow-hidden')} dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <p dir="auto" className={cn('m-0 whitespace-pre-line text-[15px] leading-relaxed [overflow-wrap:anywhere]', isLong && !expanded && 'line-clamp-6')}>{post.body}</p>
        )}
        {isLong && (
          <button type="button" aria-expanded={expanded} className="mt-2 cursor-pointer text-sm font-semibold text-foreground underline underline-offset-4" onClick={() => setExpanded(!expanded)}>
            {expanded ? 'عرض أقل' : 'عرض المزيد'}
          </button>
        )}
      </div>
    </article>
  )
}
