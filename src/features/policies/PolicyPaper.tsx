import { DocumentBrand } from '@/components/ui/document-brand'
import { useState } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import { Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatDate } from '@/lib/datetime'
import { cn } from '@/lib/utils'
import type { PolicyText } from './api'
import { policyExtensions, type LoadPicture } from './editor-extensions'
import './policy-rich.css'

function PolicyContent({ content, load, dir }: { content: PolicyText; load: LoadPicture; dir: 'rtl' | 'ltr' }) {
  const [extensions] = useState(() => policyExtensions(load))
  const editor = useEditor({ extensions, content, editable: false }, [content])
  return <EditorContent editor={editor} dir={dir} className="policy-rich" />
}

/** Prints the paper as it is on screen; the browser's print window also saves it as PDF. */
async function printPaper(title: string) {
  const paper = document.querySelector('[data-policy-paper]')
  if (!paper) return
  const portal = document.createElement('div')
  portal.className = 'print-portal'
  portal.dir = 'rtl'
  portal.append(paper.cloneNode(true))
  document.body.append(portal)
  const previous = document.title
  // The PDF file name comes from the document title.
  document.title = title
  window.addEventListener(
    'afterprint',
    () => {
      document.title = previous
      portal.remove()
    },
    { once: true },
  )
  await Promise.all(Array.from(portal.querySelectorAll('img'), (image) => image.decode().catch(() => undefined)))
  await document.fonts.ready
  window.print()
}

/** A written policy, read like a page of paper. Arabic and English lines each read in their own direction. */
export function PolicyPaper({
  policy,
  load,
  meta = [],
  titleOnPage,
}: {
  policy: { title: string; content: PolicyText | null; effectiveDate?: string | null }
  load: LoadPicture
  meta?: string[]
  /** The page header already shows the title, so the paper shows it only when printed. */
  titleOnPage?: boolean
}) {
  const { content, title } = policy
  const details = [policy.effectiveDate ? `تاريخ السريان: ${formatDate(policy.effectiveDate)}` : '', ...meta].filter(Boolean)
  return (
    <div className="mx-auto flex w-full max-w-[860px] flex-col gap-3">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button onClick={() => void printPaper(title)}>
          <Printer />
          طباعة أو حفظ PDF
        </Button>
      </div>
      <article data-policy-paper dir="rtl" className="rounded-2xl border border-border bg-white px-12 py-11 max-[720px]:px-5 max-[720px]:py-7 print:border-0 print:p-0">
        <div className="policy-letterhead"><DocumentBrand /></div>
        <header className="mb-7 border-b border-border pb-6">
          <h1 dir="auto" className={cn('m-0 text-[28px] font-bold leading-snug text-foreground [overflow-wrap:anywhere] max-[720px]:text-2xl', titleOnPage && 'hidden print:block')}>{title}</h1>
          {details.length > 0 && (
            <ul dir="rtl" className={cn('m-0 flex list-none flex-wrap gap-x-5 gap-y-1.5 p-0 text-[13px] text-muted', titleOnPage ? 'print:mt-3' : 'mt-3')}>
              {details.map((detail) => <li key={detail}>{detail}</li>)}
            </ul>
          )}
        </header>
        {content && <PolicyContent content={content} load={load} dir="rtl" />}
      </article>
    </div>
  )
}
