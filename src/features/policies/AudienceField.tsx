import { useQuery } from '@tanstack/react-query'
import { Checkbox } from '@/components/ui/checkbox'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { listAudience, policyKeys, type DepartmentRef } from './api'

/** Everyone, or chosen departments. Choosing a department includes its sub-departments' staff. */
export function AudienceField({
  token,
  everyone,
  departmentIds,
  saved = [],
  onChange,
  disabled,
}: {
  token: string
  everyone: boolean
  departmentIds: number[]
  /** Departments already on the item. */
  saved?: DepartmentRef[]
  onChange: (everyone: boolean, departmentIds: number[]) => void
  disabled?: boolean
}) {
  const departments = useQuery({ queryKey: policyKeys.audience, queryFn: () => listAudience(token), enabled: !everyone })
  const all = departments.data ?? []
  const parents = all.filter(({ parentId }) => parentId === null)
  const rows = parents.flatMap((parent) => [parent, ...all.filter(({ parentId }) => parentId === parent.id)])
  const chosen = [...all, ...saved].filter(({ id }, index, list) => departmentIds.includes(id) && list.findIndex((item) => item.id === id) === index)

  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0" disabled={disabled}>
      <legend className="mb-2 p-0 text-sm font-semibold text-foreground">من يراها؟</legend>
      <div role="radiogroup" aria-label="من يراها؟" className="flex w-fit gap-1 rounded-xl bg-neutral-100 p-1 max-[720px]:w-full">
        {[true, false].map((value) => (
          <button
            key={String(value)}
            type="button"
            role="radio"
            aria-checked={everyone === value}
            className={cn('flex-1 cursor-pointer whitespace-nowrap rounded-lg px-5 py-2 text-sm font-semibold text-foreground', everyone === value && 'bg-white shadow-sm')}
            onClick={() => onChange(value, departmentIds)}
          >
            {value ? 'كل الموظفين' : 'إدارات محددة'}
          </button>
        ))}
      </div>
      {!everyone && (
        <>
          <ScrollArea className="max-h-[200px] rounded-[10px] border border-border bg-white">
            <div className="grid gap-0.5 p-2.5">
              {departments.isPending && <span className="text-sm text-muted">جارٍ تحميل الإدارات...</span>}
              {departments.isError && (
                <span className="flex items-center gap-2 text-sm text-foreground">
                  تعذر تحميل الإدارات
                  <Button size="sm" onClick={() => void departments.refetch()}>إعادة المحاولة</Button>
                </span>
              )}
              {rows.map(({ id, name, parentId }) => (
                <label key={id} className={cn('flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1.5 text-sm text-foreground hover:bg-hover', parentId !== null && 'ms-6')}>
                  <Checkbox
                    checked={departmentIds.includes(id)}
                    onCheckedChange={(checked) => onChange(false, checked === true ? [...departmentIds, id] : departmentIds.filter((item) => item !== id))}
                  />
                  <span className="truncate">{name}</span>
                </label>
              ))}
            </div>
          </ScrollArea>
          {chosen.length > 0 && <p className="m-0 text-[13px] text-muted">تظهر لموظفي: {chosen.map(({ name }) => name).join('، ')}</p>}
        </>
      )}
    </fieldset>
  )
}
