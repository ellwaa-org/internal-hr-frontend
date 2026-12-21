import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Camera, FileCheck2, FilePenLine, Loader2, Upload } from 'lucide-react'
import { useBlocker, useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PageHeader, PageShell } from '@/components/ui/page'
import { notify } from '@/lib/toast'
import { cn } from '@/lib/utils'
import { createPolicy, policyKeys, updatePolicy, uploadPolicyFile, type Policy } from './api'
import { AudienceField } from './AudienceField'
import { ConfirmDialog } from './ConfirmDialog'
import { EMPTY_TEXT, hasText } from './editor-extensions'
import { FILE_ACCEPT, pickFile } from './files'
import { PolicyEditor } from './PolicyEditor'
import { PublicCheckbox } from './PublicLink'

const label = 'text-sm font-semibold text-foreground'

/** Write a policy or upload it as a file, choose who sees it, publish. */
export function PolicyForm({ token, policy, onError }: {
  token: string
  policy?: Policy
  onError: (error: unknown, fallback: string) => void
}) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  // One title and one text. Older policies already written in both languages keep both, so nothing is lost.
  const bilingual = Boolean(policy?.titleAr || policy?.contentAr)
  const [kind, setKind] = useState(policy?.kind ?? 'written')
  const [title, setTitle] = useState(policy?.title ?? '')
  const [titleAr, setTitleAr] = useState(policy?.titleAr ?? '')
  const [content, setContent] = useState(policy?.content ?? EMPTY_TEXT)
  const [contentAr, setContentAr] = useState(policy?.contentAr ?? EMPTY_TEXT)
  const [everyone, setEveryone] = useState(policy?.forEveryone ?? true)
  const [departmentIds, setDepartmentIds] = useState(policy?.departments.map(({ id }) => id) ?? [])
  const [isPublic, setIsPublic] = useState(Boolean(policy?.publicToken))
  const [changeNote, setChangeNote] = useState('')
  const [file, setFile] = useState<File>()
  const [fileProblem, setFileProblem] = useState('')
  const [preview, setPreview] = useState<string>()
  const [dragging, setDragging] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [attempted, setAttempted] = useState(false)
  const [saving, setSaving] = useState(false)
  const saved = useRef(false)
  const latestPick = useRef(0)
  const chooseInput = useRef<HTMLInputElement>(null)
  const cameraInput = useRef<HTMLInputElement>(null)
  const [hasCamera] = useState(() => window.matchMedia('(pointer: coarse)').matches)

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty) event.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  const blocker = useBlocker(({ currentLocation, nextLocation }) => currentLocation.pathname !== nextLocation.pathname && !saved.current && (dirty || saving))

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview)
  }, [preview])

  const change = <T,>(set: (value: T) => void) => (value: T) => {
    setDirty(true)
    set(value)
  }
  const choose = async (files: FileList | null) => {
    if (!files?.length) return
    setDirty(true)
    const attempt = ++latestPick.current
    const picked = await pickFile(files)
    // Another file was chosen while this one was being prepared.
    if (attempt !== latestPick.current) return
    setFileProblem('problem' in picked ? picked.problem : '')
    setFile('file' in picked ? picked.file : undefined)
    setPreview('file' in picked && picked.file.type.startsWith('image/') ? URL.createObjectURL(picked.file) : undefined)
  }

  const missing = [
    !title.trim() && !(bilingual && titleAr.trim()) && 'عنوان السياسة',
    kind === 'written' && !hasText(content) && !(bilingual && hasText(contentAr)) && 'نص السياسة',
    kind === 'file' && !file && !policy?.fileId && 'الملف',
    !everyone && departmentIds.length === 0 && 'إدارة واحدة على الأقل',
  ].filter(Boolean)

  const save = async () => {
    setAttempted(true)
    if (missing.length || saving) return
    setSaving(true)
    try {
      const shared = {
        title: title.trim() || titleAr.trim(),
        departmentIds: everyone ? [] : departmentIds,
        changeNote: changeNote.trim() || null,
        isPublic,
      }
      // The main text may be empty only while an Arabic one takes its place.
      const arabicOnly = bilingual && !hasText(content)
      const input = kind === 'file'
        ? { ...shared, kind, fileId: file ? (await uploadPolicyFile(token, file)).id : undefined }
        : {
            ...shared,
            kind,
            titleAr: titleAr.trim() || null,
            content: arabicOnly ? contentAr : content,
            contentAr: bilingual && !arabicOnly && hasText(contentAr) ? contentAr : null,
          }
      const result = policy ? await updatePolicy(token, policy.id, input, policy.version) : await createPolicy(token, input)
      saved.current = true
      notify.success(policy ? 'تم حفظ السياسة' : 'تم نشر السياسة')
      void queryClient.invalidateQueries({ queryKey: policyKeys.all })
      navigate('/policies', { state: result.publicToken && result.publicToken !== policy?.publicToken ? { shared: result } : null })
    } catch (error) {
      onError(error, 'تعذر حفظ السياسة')
    } finally {
      setSaving(false)
    }
  }

  return (
    <PageShell>
      <PageHeader title={policy ? 'تعديل السياسة' : 'سياسة جديدة'} subtitle="اكتب السياسة أو ارفع ملفًا، ثم اختر من يراها." />
      <form
        noValidate
        className="flex min-w-0 flex-col gap-6 rounded-2xl border border-border bg-white p-6 max-[720px]:p-4"
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        {!policy && (
          <div role="tablist" aria-label="طريقة إنشاء السياسة" className="flex w-fit gap-1 rounded-xl bg-neutral-100 p-1 max-[720px]:w-full">
            {(['written', 'file'] as const).map((value) => (
              <button key={value} type="button" role="tab" aria-selected={kind === value} disabled={saving} onClick={() => setKind(value)}
                className={cn('flex flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg px-5 py-2 text-sm font-semibold text-foreground [&_svg]:h-4 [&_svg]:w-4', kind === value && 'bg-white shadow-sm')}>
                {value === 'written' ? <><FilePenLine aria-hidden />كتابة السياسة</> : <><Upload aria-hidden />رفع ملف</>}
              </button>
            ))}
          </div>
        )}
        {bilingual && (
          <label className="flex flex-col gap-2"><span className={label}>العنوان بالعربية</span>
            <Input value={titleAr} maxLength={255} disabled={saving} dir="auto" className="h-12 text-base" onChange={(event) => change(setTitleAr)(event.target.value)} />
          </label>
        )}
        <label className="flex flex-col gap-2"><span className={label}>{bilingual ? 'العنوان بالإنجليزية' : 'عنوان السياسة'}</span>
          <Input value={title} maxLength={255} disabled={saving} dir={title ? 'auto' : 'rtl'} placeholder="مثال: لائحة الحضور والانصراف" className="h-12 text-base" onChange={(event) => change(setTitle)(event.target.value)} />
        </label>
        {kind === 'written' ? (
          <>
            {bilingual && (
              <div className="flex min-w-0 flex-col gap-2"><span className={label}>النص بالعربية</span>
                <PolicyEditor token={token} label="النص بالعربية" value={contentAr} onChange={change(setContentAr)} disabled={saving} />
              </div>
            )}
            <div className="flex min-w-0 flex-col gap-2"><span className={label}>{bilingual ? 'النص بالإنجليزية' : 'نص السياسة'}</span>
              <PolicyEditor token={token} label={bilingual ? 'النص بالإنجليزية' : 'نص السياسة'} value={content} onChange={change(setContent)} disabled={saving} />
            </div>
          </>
        ) : (
          <div className="flex flex-col gap-2">
            <span className={label}>الملف</span>
            <input ref={chooseInput} type="file" accept={FILE_ACCEPT} aria-label="الملف" className="hidden"
              onChange={(event) => { void choose(event.target.files).then(() => { if (chooseInput.current) chooseInput.current.value = '' }) }} />
            <button type="button" disabled={saving} onClick={() => chooseInput.current?.click()}
              onDragOver={(event) => { event.preventDefault(); setDragging(true) }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => { event.preventDefault(); setDragging(false); void choose(event.dataTransfer.files) }}
              className={cn('grid min-h-[150px] w-full cursor-pointer justify-items-center gap-2 rounded-[14px] border border-dashed border-neutral-400 bg-hover px-4 py-6 text-center text-foreground outline-none hover:border-neutral-900 focus-visible:outline-2 focus-visible:outline-neutral-900', dragging && 'border-neutral-900 bg-neutral-200')}>
              {preview ? <img src={preview} alt="" className="pointer-events-none max-h-64 max-w-full rounded-lg object-contain" /> : (
                <span className="pointer-events-none grid h-11 w-11 place-items-center rounded-xl border border-border bg-white [&_svg]:h-5 [&_svg]:w-5">{file || policy?.fileId ? <FileCheck2 aria-hidden /> : <Upload aria-hidden />}</span>
              )}
              <bdi className="pointer-events-none text-sm font-semibold [overflow-wrap:anywhere]">{file?.name ?? policy?.fileName ?? 'اسحب الملف هنا أو اضغط لاختياره'}</bdi>
              <span className="pointer-events-none text-[13px] text-muted">{file || policy?.fileId ? 'تغيير الملف' : 'صورة أو PDF أو Word أو Excel أو Markdown · حتى 5 م.ب.'}</span>
            </button>
            {/* Phones and tablets only: opens the camera directly. */}
            {hasCamera && (
              <>
                <input ref={cameraInput} type="file" accept="image/*" capture="environment" aria-label="تصوير بالكاميرا" className="hidden"
                  onChange={(event) => { void choose(event.target.files).then(() => { if (cameraInput.current) cameraInput.current.value = '' }) }} />
                <Button className="h-11 w-full" disabled={saving} onClick={() => cameraInput.current?.click()}><Camera />تصوير بالكاميرا</Button>
              </>
            )}
            {fileProblem && <p role="alert" className="m-0 text-sm text-red-700">{fileProblem}</p>}
          </div>
        )}
        <AudienceField token={token} everyone={everyone} departmentIds={departmentIds} saved={policy?.departments} disabled={saving}
          onChange={(all, ids) => { setDirty(true); setEveryone(all); setDepartmentIds(ids) }} />
        <PublicCheckbox checked={isPublic} wasPublic={Boolean(policy?.publicToken)} disabled={saving} onChange={change(setIsPublic)} />
        {policy && (
          <label className="flex flex-col gap-2"><span className={label}>ما الذي تغيّر؟ <span className="font-normal text-muted">(اختياري)</span></span>
            <Input value={changeNote} maxLength={1000} disabled={saving} dir={changeNote ? 'auto' : 'rtl'} placeholder="يظهر في سجل الإصدارات" onChange={(event) => change(setChangeNote)(event.target.value)} />
          </label>
        )}
        {attempted && missing.length > 0 && <p role="alert" className="m-0 text-sm text-red-700">أكمل: {missing.join('، ')}</p>}
        <footer className="flex items-center justify-end gap-2 border-t border-border pt-5">
          <Button disabled={saving} onClick={() => navigate('/policies')}>إلغاء</Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving && <Loader2 className="animate-spin" />}
            {policy ? 'حفظ التعديلات' : 'نشر السياسة'}
          </Button>
        </footer>
      </form>
      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title={saving ? 'جارٍ حفظ السياسة' : 'هل تريد مغادرة الصفحة؟'}
        description={saving ? 'انتظر حتى يكتمل الحفظ.' : 'ستفقد التغييرات غير المحفوظة.'}
        confirm="مغادرة الصفحة"
        cancel="البقاء في الصفحة"
        busy={saving}
        onClose={() => blocker.reset?.()}
        onConfirm={() => blocker.proceed?.()}
      />
    </PageShell>
  )
}
