import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { formatDate } from '@/lib/datetime'
import { notify } from '@/lib/toast'
import { downloadPolicyFile, listPolicyVersions, policyKeys, showPolicyVersion, titleOf, type PolicySummary, type PolicyVersion } from './api'
import { openFile } from './files'
import { PolicyPaper } from './PolicyPaper'

/** Every saved version of a policy. Employees see only the one marked as shown. */
export function VersionsDialog({ token, policy, open, onClose, onError }: {
  token: string
  policy: PolicySummary
  open: boolean
  onClose: () => void
  onError: (error: unknown, fallback: string) => void
}) {
  const queryClient = useQueryClient()
  const [reading, setReading] = useState<PolicyVersion | null>(null)
  const versions = useQuery({ queryKey: policyKeys.versions(policy.id), queryFn: () => listPolicyVersions(token, policy.id), enabled: open, staleTime: 0 })
  const show = useMutation({
    mutationFn: (version: PolicyVersion) => showPolicyVersion(token, policy.id, version.id),
    onSuccess: async () => {
      notify.success('يظهر هذا الإصدار للموظفين الآن')
      await queryClient.invalidateQueries({ queryKey: policyKeys.all })
    },
    onError: (error) => onError(error, 'تعذر تغيير الإصدار الظاهر'),
  })
  const load = (id: string) => downloadPolicyFile(token, id)
  const read = (version: PolicyVersion) => {
    if (!version.fileId) setReading(version)
    else openFile(() => load(version.fileId!), version.fileName!).catch((error: unknown) => onError(error, 'تعذر فتح الملف'))
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) return
        setReading(null)
        onClose()
      }}
    >
      <DialogContent size={reading ? 'xl' : 'md'}>
        <DialogHeader>
          <DialogTitle>{reading ? `الإصدار ${reading.version}` : 'إصدارات السياسة'}</DialogTitle>
          <DialogDescription>{titleOf(policy)}</DialogDescription>
        </DialogHeader>
        {reading ? (
          <div className="flex flex-col gap-3">
            <Button className="w-fit" onClick={() => setReading(null)}><ArrowRight />كل الإصدارات</Button>
            <PolicyPaper policy={reading} load={load} />
          </div>
        ) : versions.isPending ? (
          <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted" aria-label="جارٍ التحميل" />
        ) : versions.isError ? (
          <div className="flex items-center gap-3 text-sm">تعذر تحميل الإصدارات<Button size="sm" onClick={() => void versions.refetch()}>إعادة المحاولة</Button></div>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
            {versions.data.map((version) => (
              <li key={version.id} className="flex flex-col gap-2.5 rounded-xl border border-border p-3.5">
                <div className="flex flex-wrap items-center gap-2 text-sm text-foreground">
                  <strong>الإصدار {version.version}</strong>
                  {version.isCurrent && <span className="rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-semibold text-success">الظاهر للموظفين</span>}
                  <span className="w-full text-[13px] text-muted">{[version.authorName, formatDate(version.createdAt)].filter(Boolean).join(' · ')}</span>
                  {version.changeNote && <span className="w-full whitespace-pre-line [overflow-wrap:anywhere]">{version.changeNote}</span>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => read(version)}>قراءة</Button>
                  {!version.isCurrent && <Button size="sm" disabled={show.isPending} onClick={() => show.mutate(version)}>إظهاره للموظفين</Button>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  )
}
