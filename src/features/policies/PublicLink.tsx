import { Copy, ExternalLink, Loader2, Share2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { notify } from '@/lib/toast'

export function PublicLinkField({ url, title }: { url: string; title?: string }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      notify.success('تم نسخ الرابط')
    } catch {
      notify.info('حدد الرابط وانسخه يدويًا')
    }
  }
  return (
    <div className="flex min-w-0 flex-col gap-2.5">
      <Input readOnly dir="ltr" value={url} aria-label="الرابط العام" onFocus={(event) => event.target.select()} />
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void copy()}><Copy />نسخ الرابط</Button>
        {typeof navigator.share === 'function' && (
          <Button onClick={() => void navigator.share({ title, url }).catch(() => undefined)}><Share2 />إرسال</Button>
        )}
        <Button asChild><a href={url} target="_blank" rel="noreferrer" className="no-underline"><ExternalLink />فتح</a></Button>
      </div>
    </div>
  )
}

/** The "public" choice inside the create and edit forms. */
export function PublicCheckbox({ checked, wasPublic, onChange, disabled }: {
  checked: boolean
  wasPublic: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
}) {
  return (
    <label className="flex w-fit cursor-pointer items-start gap-2.5">
      <Checkbox className="mt-0.5" checked={checked} disabled={disabled} onCheckedChange={(next) => onChange(next === true)} />
      <span>
        <span className="block text-sm font-semibold text-foreground">إتاحة برابط عام</span>
        <span className="mt-1 block text-[13px] leading-snug text-muted">
          {wasPublic && !checked ? 'سيتوقف الرابط الحالي عن العمل بعد الحفظ.' : 'أي شخص معه الرابط يقرؤها دون تسجيل دخول.'}
        </span>
      </span>
    </label>
  )
}

/** Turns a public link on or off, and hands it out while it is on. */
export function PublicLinkDialog({ open, onClose, title, description, url, loading, busy, onToggle }: {
  open: boolean
  onClose: () => void
  title: string
  description: string
  url: string | null
  loading?: boolean
  busy: boolean
  onToggle: (isPublic: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogBody>
          {loading ? (
            <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted" aria-label="جارٍ التحميل" />
          ) : url ? (
            <>
              <PublicLinkField url={url} />
              <Button className="w-fit" disabled={busy} onClick={() => onToggle(false)}>إيقاف الرابط</Button>
            </>
          ) : (
            <Button variant="primary" className="w-fit" disabled={busy} onClick={() => onToggle(true)}>
              {busy && <Loader2 className="animate-spin" />}
              إنشاء رابط عام
            </Button>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  )
}
