import { useState, type ButtonHTMLAttributes } from 'react'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Loader2,
  Pilcrow,
  PilcrowLeft,
  Quote,
  Redo2,
  Strikethrough,
  Table as TableIcon,
  Type,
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
        'inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-foreground outline-none hover:bg-hover focus-visible:outline-2 focus-visible:outline-neutral-900 disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:h-4 [&_svg]:w-4',
        active && 'bg-neutral-200',
      )}
      {...props}
    />
  )
}

const Divider = () => <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-border" />

const BLOCKS = [
  { value: 'paragraph', label: 'نص عادي', icon: <Type /> },
  { value: 'h1', label: 'عنوان كبير', icon: <Heading1 /> },
  { value: 'h2', label: 'عنوان', icon: <Heading2 /> },
  { value: 'h3', label: 'عنوان فرعي', icon: <Heading3 /> },
] as const

function currentBlock(editor: Editor) {
  for (const level of [1, 2, 3] as const) if (editor.isActive('heading', { level })) return `h${level}`
  return 'paragraph'
}

function TableTools({ editor }: { editor: Editor }) {
  const run = () => editor.chain().focus()
  const tools: [string, () => boolean][] = [
    ['صف أعلى', () => run().addRowBefore().run()],
    ['صف أسفل', () => run().addRowAfter().run()],
    ['عمود قبل', () => run().addColumnBefore().run()],
    ['عمود بعد', () => run().addColumnAfter().run()],
    ['حذف الصف', () => run().deleteRow().run()],
    ['حذف العمود', () => run().deleteColumn().run()],
  ]
  return (
    <div role="toolbar" aria-label="الجدول" className="flex flex-wrap items-center gap-1 border-b border-border bg-hover/60 px-2 py-1.5">
      <span className="px-1 text-xs font-semibold text-muted">الجدول:</span>
      {tools.map(([label, action]) => (
        <Button key={label} size="sm" variant="ghost" onMouseDown={(event) => event.preventDefault()} onClick={action}>{label}</Button>
      ))}
      <Button size="sm" variant="ghost" className="text-red-700" onMouseDown={(event) => event.preventDefault()} onClick={() => run().deleteTable().run()}>حذف الجدول</Button>
    </div>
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
  placeholder = 'اكتب هنا… العربية والإنجليزية في نفس النص، وكل سطر يأخذ اتجاهه تلقائيًا.',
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
  placeholder?: string
}) {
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

  const setBlock = (block: string) => {
    if (block === 'paragraph') run().setParagraph().run()
    else run().setHeading({ level: Number(block.slice(1)) as 1 | 2 | 3 }).run()
  }

  return (
    <div className="rounded-xl border border-border bg-white focus-within:border-neutral-900">
      <div className="sticky top-0 z-10 rounded-t-xl bg-white">
        <div role="toolbar" aria-label="التنسيق" className="flex flex-wrap items-center gap-0.5 rounded-t-xl border-b border-border px-2 py-1.5">
          <Tool label="تراجع" disabled={!editor.can().undo()} onClick={() => run().undo().run()}><Undo2 /></Tool>
          <Tool label="إعادة" disabled={!editor.can().redo()} onClick={() => run().redo().run()}><Redo2 /></Tool>
          <Divider />
          <div role="group" aria-label="حجم النص" className="flex items-center gap-0.5">
            {BLOCKS.map((block) => (
              <Tool key={block.value} label={block.label} disabled={disabled} active={currentBlock(editor) === block.value} onClick={() => setBlock(block.value)}>
                {block.icon}
              </Tool>
            ))}
          </div>
          <Divider />
          <Tool label="عريض (Ctrl+B)" active={editor.isActive('bold')} onClick={() => run().toggleBold().run()}><Bold /></Tool>
          <Tool label="مائل (Ctrl+I)" active={editor.isActive('italic')} onClick={() => run().toggleItalic().run()}><Italic /></Tool>
          <Tool label="تسطير (Ctrl+U)" active={editor.isActive('underline')} onClick={() => run().toggleUnderline().run()}><Underline /></Tool>
          <Tool label="يتوسطه خط" active={editor.isActive('strike')} onClick={() => run().toggleStrike().run()}><Strikethrough /></Tool>
          <Divider />
          <Tool label="قائمة نقطية" active={editor.isActive('bulletList')} onClick={() => run().toggleBulletList().run()}><List /></Tool>
          <Tool label="قائمة رقمية" active={editor.isActive('orderedList')} onClick={() => run().toggleOrderedList().run()}><ListOrdered /></Tool>
          <Tool label="اقتباس" active={editor.isActive('blockquote')} onClick={() => run().toggleBlockquote().run()}><Quote /></Tool>
          <Divider />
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
          <Divider />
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
          {pictures && (
            <label
              title="صورة"
              className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-foreground hover:bg-hover has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-neutral-900 [&_svg]:h-4 [&_svg]:w-4"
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
            </label>
          )}
          <Tool label="جدول" active={editor.isActive('table')} onClick={() => run().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><TableIcon /></Tool>
        </div>
        {editor.isActive('table') && <TableTools editor={editor} />}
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
      </div>
      <div className="relative">
        {editor.isEmpty && (
          <p aria-hidden className={cn('pointer-events-none absolute inset-x-0 top-0 m-0 text-muted', compact ? 'px-4 py-3.5' : 'px-6 py-5')} style={{ lineHeight: 1.8 }}>
            {placeholder}
          </p>
        )}
        <EditorContent editor={editor} dir="rtl" className={cn('policy-rich is-editing', compact && 'is-compact')} />
      </div>
    </div>
  )
}
