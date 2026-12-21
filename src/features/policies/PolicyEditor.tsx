import { useState, type ButtonHTMLAttributes } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Heading2,
  Image as ImageIcon,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Loader2,
  MoreHorizontal,
  Pilcrow,
  PilcrowLeft,
  Redo2,
  Table as TableIcon,
  Underline,
  Undo2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { notify } from '@/lib/toast'
import { cn } from '@/lib/utils'
import { downloadPolicyFile, uploadPolicyFile, type PolicyText } from './api'
import { pictureSrc, policyExtensions, withoutOutsidePictures } from './editor-extensions'
import { IMAGE_FILE, pickFile } from './files'
import './policy-rich.css'

function Tool({ active, label, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean; label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={label}
      // Keeps the selection in the text while a tool is clicked.
      onMouseDown={(event) => event.preventDefault()}
      className={cn(
        'inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-foreground outline-none hover:bg-hover focus-visible:outline-2 focus-visible:outline-neutral-900 disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:h-4 [&_svg]:w-4',
        active && 'bg-neutral-200',
      )}
      {...props}
    />
  )
}

export function PolicyEditor({
  token,
  label,
  value,
  onChange,
  disabled,
  pictures = true,
  compact,
}: {
  token: string
  label: string
  /** Where the text starts; the editor owns it from then on. */
  value: PolicyText
  onChange: (value: PolicyText) => void
  disabled?: boolean
  pictures?: boolean
  /** A shorter writing area, for dialogs. */
  compact?: boolean
}) {
  const [showMore, setShowMore] = useState(false)
  const [link, setLink] = useState<string | null>(null)
  const [linkProblem, setLinkProblem] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [extensions] = useState(() => policyExtensions((id) => downloadPolicyFile(token, id)))
  const editor = useEditor({
    extensions,
    content: value,
    editable: !disabled,
    shouldRerenderOnTransaction: true,
    editorProps: { attributes: { 'aria-label': label }, transformPastedHTML: withoutOutsidePictures },
    onUpdate: ({ editor: current }) => onChange(current.getJSON() as PolicyText),
  })
  const run = () => editor.chain().focus()

  const addPicture = async (files: FileList) => {
    const picked = await pickFile(files)
    if ('problem' in picked || !IMAGE_FILE.test(picked.file.name)) {
      notify.error('problem' in picked ? picked.problem : 'اختر صورة بصيغة JPG أو PNG أو WebP.')
      return
    }
    setUploading(true)
    try {
      const { id } = await uploadPolicyFile(token, picked.file)
      run().setImage({ src: pictureSrc(id) }).run()
    } catch (error) {
      notify.error(error, 'تعذّر رفع الصورة')
    } finally {
      setUploading(false)
    }
  }

  const applyLink = () => {
    const href = link?.trim() ?? ''
    if (!/^https:\/\/\S+$/i.test(href)) {
      setLinkProblem(true)
      return
    }
    if (editor.state.selection.empty && !editor.isActive('link')) {
      run().insertContent({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] }).run()
    } else run().extendMarkRange('link').setLink({ href }).run()
    setLink(null)
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-white focus-within:border-neutral-900">
      <div role="toolbar" aria-label="التنسيق" className="flex flex-wrap items-center gap-0.5 border-b border-border px-2 py-1.5">
        <Tool label="عنوان" active={editor.isActive('heading', { level: 2 })} onClick={() => run().toggleHeading({ level: 2 }).run()}><Heading2 /></Tool>
        <Tool label="خط عريض" active={editor.isActive('bold')} onClick={() => run().toggleBold().run()}><Bold /></Tool>
        <Tool label="قائمة نقطية" active={editor.isActive('bulletList')} onClick={() => run().toggleBulletList().run()}><List /></Tool>
        <Tool label="قائمة رقمية" active={editor.isActive('orderedList')} onClick={() => run().toggleOrderedList().run()}><ListOrdered /></Tool>
        <Tool
          label="رابط"
          active={link !== null || editor.isActive('link')}
          onClick={() => {
            setLinkProblem(false)
            setLink(link === null ? String(editor.getAttributes('link').href ?? '') : null)
          }}
        >
          <LinkIcon />
        </Tool>
        {pictures && <label
          title="صورة"
          className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-foreground hover:bg-hover has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-neutral-900 [&_svg]:h-4 [&_svg]:w-4"
        >
          {uploading ? <Loader2 className="animate-spin" /> : <ImageIcon aria-hidden />}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            aria-label="إضافة صورة"
            className="sr-only"
            disabled={uploading || disabled}
            onChange={(event) => {
              if (event.target.files?.length) void addPicture(event.target.files)
              event.target.value = ''
            }}
          />
        </label>}
        <Tool label="أدوات أخرى" active={showMore} aria-expanded={showMore} onClick={() => setShowMore(!showMore)}><MoreHorizontal /></Tool>
        {showMore && (
          <>
            <Tool label="خط مائل" active={editor.isActive('italic')} onClick={() => run().toggleItalic().run()}><Italic /></Tool>
            <Tool label="تسطير" active={editor.isActive('underline')} onClick={() => run().toggleUnderline().run()}><Underline /></Tool>
            <Tool label="محاذاة لليمين" active={editor.isActive({ textAlign: 'right' })} onClick={() => run().setTextAlign('right').run()}><AlignRight /></Tool>
            <Tool label="توسيط" active={editor.isActive({ textAlign: 'center' })} onClick={() => run().setTextAlign('center').run()}><AlignCenter /></Tool>
            <Tool label="محاذاة لليسار" active={editor.isActive({ textAlign: 'left' })} onClick={() => run().setTextAlign('left').run()}><AlignLeft /></Tool>
            {(['rtl', 'ltr'] as const).map((dir) => (
              <Tool
                key={dir}
                label={dir === 'rtl' ? 'من اليمين لليسار' : 'من اليسار لليمين'}
                active={editor.isActive({ dir })}
                onClick={() => run().updateAttributes('paragraph', { dir }).updateAttributes('heading', { dir }).run()}
              >
                {dir === 'rtl' ? <PilcrowLeft /> : <Pilcrow />}
              </Tool>
            ))}
            <Tool label="جدول" onClick={() => run().insertTable({ rows: 2, cols: 2, withHeaderRow: true }).run()}><TableIcon /></Tool>
            {editor.isActive('table') && (
              <>
                <Button size="sm" onClick={() => run().addRowAfter().run()}>إضافة صف</Button>
                <Button size="sm" onClick={() => run().addColumnAfter().run()}>إضافة عمود</Button>
                <Button size="sm" onClick={() => run().deleteTable().run()}>حذف الجدول</Button>
              </>
            )}
            <Tool label="تراجع" disabled={!editor.can().undo()} onClick={() => run().undo().run()}><Undo2 /></Tool>
            <Tool label="إعادة" disabled={!editor.can().redo()} onClick={() => run().redo().run()}><Redo2 /></Tool>
          </>
        )}
      </div>
      {link !== null && (
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-hover px-3 py-2.5">
          <Input
            type="url"
            dir="ltr"
            autoFocus
            aria-label="الرابط"
            placeholder="https://"
            className="min-w-0 flex-1"
            value={link}
            onChange={(event) => setLink(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return
              // Enter here adds the link; it must not submit the policy.
              event.preventDefault()
              applyLink()
            }}
          />
          <Button onClick={applyLink}>إضافة الرابط</Button>
          {editor.isActive('link') && (
            <Button
              onClick={() => {
                run().extendMarkRange('link').unsetLink().run()
                setLink(null)
              }}
            >
              إزالة الرابط
            </Button>
          )}
          {linkProblem && <p role="alert" className="m-0 w-full text-sm text-red-700">يجب أن يبدأ الرابط بـ https://</p>}
        </div>
      )}
      <EditorContent editor={editor} dir="rtl" className={cn('policy-rich is-editing', compact && 'is-compact')} />
    </div>
  )
}
