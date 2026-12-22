import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BellRing, Loader2 } from 'lucide-react'
import { closeAlert, getAlerts, type EmployeeAlert } from '@/lib/api'
import { isUnauthorizedError } from '@/lib/errors'
import { useDepartmentScope } from '@/lib/department-scope'
import { hasPermission } from '@/lib/permissions'
import { addMonths } from '@/lib/datetime'
import { notify } from '@/lib/toast'
import { dayMonth } from '@/features/reports/report-format'
import { PageHeader, PageShell } from '@/components/ui/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DateField } from '@/components/ui/date-field'
import { EmployeeLink } from '@/components/ui/employee-link'
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Table, TableMessage, TableSection, Td, Th, Tr } from '@/components/ui/table'

const KIND: Record<EmployeeAlert['kind'], { label: string; className: string }> = {
  probation: { label: 'أكمل ٣ أشهر', className: 'bg-info-soft text-info' },
  contract_soon: { label: 'العقد ينتهي قريبًا', className: 'bg-warning-soft text-warning' },
  contract_end: { label: 'انتهى العقد', className: 'bg-danger-soft text-danger' },
}

function message(a: EmployeeAlert): string {
  if (a.kind === 'probation') return `أكمل ${a.fullName} ٣ أشهر في ${dayMonth(a.dueDate)}: راجع فترة الاختبار.`
  if (a.kind === 'contract_soon') return `ينتهي عقد ${a.fullName} في ${dayMonth(a.dueDate)}.`
  return `انتهى عقد ${a.fullName} في ${dayMonth(a.dueDate)}.`
}

function CloseDialog({ alert, token, onDone }: { alert: EmployeeAlert; token: string; onDone: () => void }) {
  const contract = alert.kind !== 'probation'
  const [result, setResult] = useState<'passed' | 'failed' | ''>('')
  const [renew, setRenew] = useState(true)
  const [contractDate, setContractDate] = useState(alert.dueDate)
  const [months, setMonths] = useState(String(alert.contractMonths || 12))
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setBusy(true)
    try {
      await closeAlert(token, alert.id, {
        note: note.trim() || undefined,
        ...(!contract && result ? { probationStatus: result } : {}),
        ...(contract && renew ? { contractDate, contractMonths: Number(months) } : {}),
      })
      notify.success('تم إغلاق التنبيه')
      onDone()
    } catch (err) {
      notify.error('تعذر إغلاق التنبيه', err instanceof Error ? err.message : undefined)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{contract ? 'تجديد العقد أو إغلاق التنبيه' : 'نتيجة فترة الاختبار'}</DialogTitle>
        <DialogDescription>{message(alert)}</DialogDescription>
      </DialogHeader>
      <DialogBody className="flex flex-col gap-3">
        {contract ? (
          <>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={renew} onChange={(e) => setRenew(e.target.checked)} />
              تم تجديد العقد
            </label>
            {renew && (
              <div className="grid grid-cols-2 gap-3 max-[720px]:grid-cols-1">
                <div className="flex flex-col gap-1.5 text-[13px] text-muted">
                  <span>تاريخ العقد الجديد</span>
                  <DateField aria-label="تاريخ العقد الجديد" value={contractDate} onChange={setContractDate} />
                </div>
                <label className="flex flex-col gap-1.5 text-[13px] text-muted">
                  <span>المدة (بالأشهر)</span>
                  <Input type="number" min={1} max={120} value={months} onChange={(e) => setMonths(e.target.value)} />
                </label>
                {contractDate && Number(months) > 0 && (
                  <p className="col-span-full m-0 text-xs text-muted">ينتهي العقد الجديد في {addMonths(contractDate, Number(months))}.</p>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['passed', 'اجتاز فترة الاختبار'],
                ['failed', 'لم يجتز فترة الاختبار'],
              ] as const
            ).map(([value, label]) => (
              <Button key={value} type="button" variant={result === value ? 'primary' : 'secondary'} onClick={() => setResult(value)}>
                {label}
              </Button>
            ))}
          </div>
        )}
        <label className="flex flex-col gap-1.5 text-[13px] text-muted">
          <span>ملاحظة (اختياري)</span>
          <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
        </label>
      </DialogBody>
      <DialogFooter>
        <Button type="button" variant="primary" disabled={busy || (!contract && !result) || (contract && renew && !contractDate)} onClick={() => void submit()}>
          {busy ? <Loader2 className="animate-spin" /> : null}
          إغلاق التنبيه
        </Button>
      </DialogFooter>
    </>
  )
}

export default function AlertsPage({
  token,
  permissions,
  onUnauthorized,
}: {
  token: string
  permissions: string[]
  onUnauthorized: () => void
}) {
  const [state, setState] = useState<'open' | 'closed'>('open')
  const [closing, setClosing] = useState<EmployeeAlert | null>(null)
  const queryClient = useQueryClient()
  const scope = useDepartmentScope('user.readAll')
  const canClose = hasPermission(permissions, 'user.update')
  const query = useQuery({ queryKey: ['alerts', state], queryFn: () => getAlerts(token, state) })
  if (query.error && isUnauthorizedError(query.error)) onUnauthorized()
  const rows = query.data ?? []

  return (
    <PageShell>
      <PageHeader
        title="التنبيهات"
        scope={scope}
        subtitle="تنبيه بعد ٣ أشهر من بداية العمل، وقبل انتهاء العقد بـ٣٠ يومًا ثم يوم الانتهاء. تُفتح كل صباح من تواريخ الموظفين."
        action={
          <div className="flex gap-1 rounded-[10px] border border-border bg-white p-1">
            {(
              [
                ['open', 'مفتوحة'],
                ['closed', 'مغلقة'],
              ] as const
            ).map(([value, label]) => (
              <Button key={value} type="button" size="sm" variant={state === value ? 'primary' : 'ghost'} onClick={() => setState(value)}>
                {label}
              </Button>
            ))}
          </div>
        }
      />
      <TableSection>
        <Table compact className="min-w-[760px]">
          <thead>
            <tr>
              <Th>التاريخ</Th>
              <Th>التنبيه</Th>
              <Th>الموظف</Th>
              <Th>بداية العمل · العقد</Th>
              {state === 'closed' ? <Th>الإغلاق</Th> : <Th className="w-[1%]" />}
            </tr>
          </thead>
          <tbody>
            {query.isLoading ? (
              <TableMessage colSpan={5}>
                <Loader2 className="mx-auto h-5 w-5 animate-spin" aria-label="جارٍ التحميل" />
              </TableMessage>
            ) : rows.length === 0 ? (
              <TableMessage colSpan={5}>{state === 'open' ? 'لا توجد تنبيهات مفتوحة' : 'لا توجد تنبيهات مغلقة بعد'}</TableMessage>
            ) : (
              rows.map((a) => (
                <Tr key={a.id}>
                  <Td className="whitespace-nowrap font-semibold">{dayMonth(a.dueDate)}</Td>
                  <Td>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${KIND[a.kind].className}`}>{KIND[a.kind].label}</span>
                  </Td>
                  <Td>
                    <EmployeeLink id={a.userId} className="font-semibold text-foreground">
                      {a.fullName}
                    </EmployeeLink>
                    <div className="text-xs text-muted">{a.employeeCode}</div>
                  </Td>
                  <Td className="text-xs text-muted">
                    {a.hireDate ? `بدأ ${a.hireDate}` : '—'}
                    {a.contractDate ? ` · عقد ${a.contractDate} (${a.contractMonths} شهرًا)` : ''}
                  </Td>
                  {state === 'closed' ? (
                    <Td className="text-xs text-muted">
                      {a.closedByName ?? '—'}
                      {a.closeNote ? `: ${a.closeNote}` : ''}
                    </Td>
                  ) : (
                    <Td>
                      {canClose ? (
                        <Button type="button" size="sm" variant="secondary" onClick={() => setClosing(a)}>
                          <BellRing />
                          {a.kind === 'probation' ? 'تسجيل النتيجة' : 'تجديد أو إغلاق'}
                        </Button>
                      ) : null}
                    </Td>
                  )}
                </Tr>
              ))
            )}
          </tbody>
        </Table>
      </TableSection>

      <Dialog open={closing !== null} onOpenChange={(open) => !open && setClosing(null)}>
        <DialogContent size="md">
          {closing ? (
            <CloseDialog
              key={closing.id}
              alert={closing}
              token={token}
              onDone={() => {
                setClosing(null)
                void queryClient.invalidateQueries({ queryKey: ['alerts'] })
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </PageShell>
  )
}
