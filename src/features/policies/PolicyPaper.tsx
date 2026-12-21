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
function printPaper(title: string) {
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
  window.setTimeout(() => window.print(), 100)
}

/** A written policy, read like a page of paper. Older ones may have an Arabic and an English text. */
export function PolicyPaper({
  policy,
  load,
  meta = [],
  titleOnPage,
}: {
  policy: { title: string; titleAr: string | null; content: PolicyText | null; contentAr: PolicyText | null; effectiveDate?: string | null }
  load: LoadPicture
  meta?: string[]
  /** The page header already shows the title, so the paper shows it only when printed. */
  titleOnPage?: boolean
}) {
  const bilingual = Boolean(policy.content && policy.contentAr)
  const [language, setLanguage] = useState<'ar' | 'en'>('ar')
  const english = bilingual && language === 'en'
  const content = english ? policy.content : policy.contentAr ?? policy.content
  const title = english ? policy.title : policy.titleAr || policy.title
  const details = [policy.effectiveDate ? `تاريخ السريان: ${formatDate(policy.effectiveDate)}` : '', ...meta].filter(Boolean)
  return (
    <div className="mx-auto flex w-full max-w-[860px] flex-col gap-3">
      <div className="flex flex-wrap items-center justify-end gap-2">
        {bilingual && (
          <div role="group" aria-label="لغة السياسة" className="me-auto flex gap-1 rounded-xl border border-border bg-white p-1">
            {(['ar', 'en'] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={language === value}
                className={cn('cursor-pointer rounded-lg px-4 py-1.5 text-sm font-semibold', language === value ? 'bg-neutral-900 text-white' : 'text-foreground hover:bg-hover')}
                onClick={() => setLanguage(value)}
              >
                {value === 'ar' ? 'العربية' : 'English'}
              </button>
            ))}
          </div>
        )}
        <Button onClick={() => printPaper(title)}>
          <Printer />
          طباعة أو حفظ PDF
        </Button>
      </div>
      <article data-policy-paper dir={english ? 'ltr' : 'rtl'} className="rounded-2xl border border-border bg-white px-12 py-11 max-[720px]:px-5 max-[720px]:py-7 print:border-0 print:p-0">
        <header className="mb-7 border-b border-border pb-6">
          <h1 dir="auto" className={cn('m-0 text-[28px] font-bold leading-snug text-foreground [overflow-wrap:anywhere] max-[720px]:text-2xl', titleOnPage && !english && 'hidden print:block')}>{title}</h1>
          {details.length > 0 && (
            <ul dir="rtl" className={cn('m-0 flex list-none flex-wrap gap-x-5 gap-y-1.5 p-0 text-[13px] text-muted', titleOnPage && !english ? 'print:mt-3' : 'mt-3')}>
              {details.map((detail) => <li key={detail}>{detail}</li>)}
            </ul>
          )}
        </header>
        {content && <PolicyContent key={language} content={content} load={load} dir={english ? 'ltr' : 'rtl'} />}
      </article>
    </div>
  )
}
