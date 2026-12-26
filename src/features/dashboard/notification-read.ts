import type { Unanswered } from '@/lib/api'

export interface NotificationReadState { waiting: string[]; alerts: number[]; complaints: number }
export const emptyReadState: NotificationReadState = { waiting: [], alerts: [], complaints: 0 }

export const notificationReadKey = (userId: number) => 'hr-notifications-read:' + userId

export function parseReadState(raw: string): NotificationReadState {
  try {
    const value = JSON.parse(raw)
    return {
      waiting: Array.isArray(value.waiting) ? value.waiting.filter((id: unknown) => typeof id === 'string') : [],
      alerts: Array.isArray(value.alerts) ? value.alerts.filter((id: unknown) => typeof id === 'number') : [],
      complaints: typeof value.complaints === 'number' ? value.complaints : 0,
    }
  } catch { return emptyReadState }
}

/** Track individual pending items, so replacing an item without changing the total is still new. */
export function waitingNotificationIds(data: Unanswered | undefined): string[] {
  if (!data) return []
  const ids = new Set<string>()
  for (const person of [...data.departments.flatMap(group => group.people), ...data.forHr]) {
    for (const kind of ['late', 'early', 'absent'] as const) {
      for (const date of person[kind]) ids.add(person.userId + ':' + kind + ':' + date)
    }
    for (const leave of person.leave) ids.add('leave:' + leave.id)
  }
  return [...ids].sort()
}

export function unreadNotificationCount(read: NotificationReadState, waiting: string[], alerts: number[], complaints = 0): number {
  const seenWaiting = new Set(read.waiting)
  const seenAlerts = new Set(read.alerts)
  return (waiting.some(id => !seenWaiting.has(id)) ? 1 : 0)
    + alerts.filter(id => !seenAlerts.has(id)).length
    + (complaints > read.complaints ? 1 : 0)
}
