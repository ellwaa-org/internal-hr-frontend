import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Loader2, Pencil } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { PageHeader, PageShell } from '@/components/ui/page'
import { hasPermission } from '@/lib/permissions'
import { audienceText, downloadPolicyFile, getPolicy, policyKeys, titleOf } from './api'
import { openFile } from './files'
import { PolicyForm } from './PolicyForm'
import { PolicyPaper } from './PolicyPaper'
import { useApiError } from './use-api-error'

/** Reads one policy, or opens its form (`editing`). */
export default function PolicyPage({ token, permissions, editing, onUnauthorized }: {
  token: string
  permissions: string[]
  editing?: boolean
  onUnauthorized: () => void
}) {
  const { id = '' } = useParams()
  const handleApiError = useApiError(onUnauthorized)
  const canManage = hasPermission(permissions, 'policy.manage')
  const { data: policy, error, isFetching, refetch } = useQuery({
    queryKey: policyKeys.detail(id),
    queryFn: () => getPolicy(token, id),
    staleTime: 0,
    // Loading again while someone writes would change the version they started from.
    refetchOnReconnect: !editing,
  })
  useEffect(() => {
    if (error) handleApiError(error, 'تعذر تحميل السياسة')
  }, [error, handleApiError])

  // The form keeps what it opened with, so it waits for the newest copy.
  if (editing && policy && (!isFetching || error)) return <PolicyForm key={policy.id} token={token} policy={policy} onError={handleApiError} />
  return (
    <PageShell>
      <PageHeader
        title={policy ? titleOf(policy) : 'السياسة'}
        subtitle={policy && `موجهة إلى: ${audienceText(policy)}${policy.status === 'hidden' ? ' · مخفية عن الموظفين' : ''}`}
        action={canManage && policy && !editing && <Button asChild><Link to={`/policies/${id}/edit`} className="no-underline"><Pencil />تعديل</Link></Button>}
      />
      {error && !policy ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-white p-10 text-center text-sm text-foreground">
          هذه السياسة غير متاحة. ربما حُذفت أو لم تعد موجهة لإدارتك.
          <Button onClick={() => void refetch()}>إعادة المحاولة</Button>
        </div>
      ) : !policy || editing ? (
        <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted" aria-label="جارٍ التحميل" />
      ) : policy.kind === 'file' ? (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-white p-10 text-center">
          <Button variant="primary" onClick={() => void openFile(() => downloadPolicyFile(token, policy.fileId!), policy.fileName!).catch((reason: unknown) => handleApiError(reason, 'تعذر فتح الملف'))}>فتح الملف</Button>
        </div>
      ) : (
        <PolicyPaper policy={policy} load={(fileId) => downloadPolicyFile(token, fileId)} titleOnPage />
      )}
    </PageShell>
  )
}
