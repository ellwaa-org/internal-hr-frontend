import { useQuery } from '@tanstack/react-query'
import { getSystemSettings, type SystemSettings } from '@/lib/api'
import { queryKeys } from '@/lib/query-client'

export const DEFAULT_SYSTEM_SETTINGS: SystemSettings = { monthCloseDay: 28, weekendDays: [5], complaintDays: 7 }

/** Company-wide settings, falling back to the defaults while loading or on error. */
export function useSystemSettings(token: string | null | undefined): SystemSettings {
  const query = useQuery({
    queryKey: queryKeys.settings.all,
    enabled: Boolean(token),
    queryFn: () => getSystemSettings(token!),
  })
  return query.data ?? DEFAULT_SYSTEM_SETTINGS
}

/** Weekly days off as JS weekday numbers (0 = Sunday … 5 = Friday). Default: Friday. */
export function useWeekendDays(token: string | null | undefined): number[] {
  return useSystemSettings(token).weekendDays
}

export function isWeekendDay(date: Date, weekendDays: number[]): boolean {
  return weekendDays.includes(date.getDay())
}
