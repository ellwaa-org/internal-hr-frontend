import { ScrollArea } from '@/components/ui/scroll-area'
import type { DepartmentRecord } from '@/lib/api'
import { Checkbox } from '@/components/ui/checkbox'

/** Choose one or more departments. A sub-department always brings its parent with it. */
/** Pick departments one by one, without adding parents or sub-departments (for "admin of"). */
export function SimpleDepartmentPicker({
  departments,
  value,
  onChange,
  disabled,
}: {
  departments: DepartmentRecord[]
  value: number[]
  onChange: (ids: number[]) => void
  disabled?: boolean
}) {
  return (
    <ScrollArea className="max-h-[180px] rounded-[10px] border border-border bg-white">
      <div className="grid gap-0.5 p-2.5">
        {departments.map((department) => (
          <label
            key={department.id}
            className={`flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1 text-sm text-foreground hover:bg-hover ${department.parentId ? 'ms-6' : ''}`}
          >
            <Checkbox
              checked={value.includes(department.id)}
              onCheckedChange={(checked) =>
                onChange(checked === true ? [...value, department.id] : value.filter((id) => id !== department.id))
              }
              disabled={disabled}
            />
            <span className="truncate">{department.name}</span>
            {department.admins.length > 0 && (
              <span className="ms-auto truncate text-xs text-muted">{department.admins.map((a) => a.fullName).join('، ')}</span>
            )}
          </label>
        ))}
      </div>
    </ScrollArea>
  )
}

export function DepartmentPicker({
  departments,
  value,
  onChange,
  disabled,
}: {
  departments: DepartmentRecord[]
  value: number[]
  onChange: (ids: number[]) => void
  disabled?: boolean
}) {
  const toggle = (department: DepartmentRecord, checked: boolean) => {
    const related = checked
      ? [department.id, department.parentId]
      : [department.id, ...departments.filter((d) => d.parentId === department.id).map((d) => d.id)]
    const rest = value.filter((id) => !related.includes(id))
    onChange(checked ? [...rest, ...related.filter((id) => id !== null)] : rest)
  }

  return (
    <ScrollArea className="max-h-[180px] rounded-[10px] border border-border bg-white">
      <div className="grid gap-0.5 p-2.5">
        {departments.length === 0 ? (
          <span className="text-xs text-muted">لا توجد إدارات بعد. أضِف إدارة من صفحة الإدارات أولاً.</span>
        ) : (
          departments.map((department) => (
            <label
              key={department.id}
              className={`flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1 text-sm text-foreground hover:bg-hover ${department.parentId ? 'ms-6' : ''}`}
            >
              <Checkbox
                checked={value.includes(department.id)}
                onCheckedChange={(checked) => toggle(department, checked === true)}
                disabled={disabled}
              />
              <span className="truncate">{department.name}</span>
            </label>
          ))
        )}
      </div>
    </ScrollArea>
  )
}
