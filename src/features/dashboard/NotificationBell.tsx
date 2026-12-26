import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { notificationReadKey, parseReadState, unreadNotificationCount } from './notification-read'
import { Bell, BellRing, Inbox, MessageSquareWarning } from 'lucide-react'
import type { EmployeeAlert } from '@/lib/api'
import { dayMonth } from '@/features/reports/report-format'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

const TEXT: Record<EmployeeAlert['kind'], (a: EmployeeAlert) => string> = {
  probation: (a) => `أكمل ${a.fullName} ٣ أشهر: راجع فترة الاختبار`,
  contract_soon: (a) => `ينتهي عقد ${a.fullName} في ${dayMonth(a.dueDate)}`,
  contract_end: (a) => `انتهى عقد ${a.fullName} في ${dayMonth(a.dueDate)}`,
}

/** Top-bar bell: open employee alerts and what waits for an answer, each linking to its page. */
const READ_EVENT = 'hr-notifications-read'
const memory = new Map<string, string>()
const subscribe = (notify: () => void) => {
  window.addEventListener('storage', notify)
  window.addEventListener(READ_EVENT, notify)
  return () => { window.removeEventListener('storage', notify); window.removeEventListener(READ_EVENT, notify) }
}

export function NotificationBell({ userId, alerts, waiting, waitingIds = [], complaints }: { userId: number; alerts?: EmployeeAlert[]; waiting?: number; waitingIds?: string[]; complaints?: number }) {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  const key = notificationReadKey(userId)
  const snapshot = useCallback(() => {
    try { return localStorage.getItem(key) ?? memory.get(key) ?? '' } catch { return memory.get(key) ?? '' }
  }, [key])
  const raw = useSyncExternalStore(subscribe, snapshot, () => '')
  const read = parseReadState(raw)
  const alertIds = (alerts ?? []).map(alert => alert.id)
  const total = unreadNotificationCount(read, waitingIds, alertIds, complaints)
  const hasNotifications = Boolean(alerts?.length || waiting || complaints)
  const markRead = useCallback((group: 'waiting' | 'alerts' | 'complaints', value: string[] | number[] | number) => {
    const next = JSON.stringify({ ...parseReadState(snapshot()), [group]: value })
    memory.set(key, next)
    try { localStorage.setItem(key, next) } catch { /* Keep the state in memory when storage is unavailable. */ }
    window.dispatchEvent(new Event(READ_EVENT))
  }, [key, snapshot])
  const waitingVersion = JSON.stringify(waitingIds)
  const alertVersion = JSON.stringify(alertIds)
  useEffect(() => {
    const seen = parseReadState(raw)
    const currentWaiting: string[] = JSON.parse(waitingVersion)
    const currentAlerts: number[] = JSON.parse(alertVersion)
    if (pathname === '/unanswered' && currentWaiting.some(id => !seen.waiting.includes(id))) markRead('waiting', currentWaiting)
    if (pathname === '/alerts' && currentAlerts.some(id => !seen.alerts.includes(id))) markRead('alerts', currentAlerts)
    if (pathname === '/complaints' && complaints && complaints > seen.complaints) markRead('complaints', complaints)
  }, [pathname, raw, waitingVersion, alertVersion, complaints, markRead])
  if (alerts === undefined && waiting === undefined && complaints === undefined) return null
  const close = () => setOpen(false)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="relative ms-auto flex h-9 w-9 items-center justify-center rounded-[10px] text-foreground hover:bg-hover"
          aria-label={total ? `الإشعارات: ${total}` : 'الإشعارات'}
        >
          <Bell className="h-5 w-5" />
          {total ? (
            <span className="absolute -top-0.5 -end-0.5 min-w-[18px] rounded-full bg-danger px-1 text-center text-[11px] font-bold leading-[18px] text-white">
              {total > 9 ? '9+' : total}
            </span>
          ) : null}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[340px] p-0">
        <div className="border-b border-border px-4 py-3 text-sm font-bold">الإشعارات</div>
        <div className="max-h-[360px] overflow-y-auto py-1">
          {!hasNotifications ? <p className="m-0 px-4 py-6 text-center text-sm text-muted">لا توجد إشعارات</p> : null}
          {complaints ? (
            <Link to="/complaints" onClick={() => { markRead('complaints', complaints); close() }} className="flex items-start gap-2.5 px-4 py-2.5 text-sm text-foreground no-underline hover:bg-hover">
              <MessageSquareWarning className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
              <span>{complaints} تظلم بانتظار ردك</span>
            </Link>
          ) : null}
          {waiting ? (
            <Link to="/unanswered" onClick={() => { markRead('waiting', waitingIds); close() }} className="flex items-start gap-2.5 px-4 py-2.5 text-sm text-foreground no-underline hover:bg-hover">
              <Inbox className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              <span>{waiting} بانتظار ردك من تأخير وغياب وإجازات</span>
            </Link>
          ) : null}
          {(alerts ?? []).slice(0, 8).map((a) => (
            <Link key={a.id} to="/alerts" onClick={() => { markRead('alerts', alertIds); close() }} className="flex items-start gap-2.5 px-4 py-2.5 text-sm text-foreground no-underline hover:bg-hover">
              <BellRing className={`mt-0.5 h-4 w-4 shrink-0 ${a.kind === 'contract_end' ? 'text-danger' : a.kind === 'contract_soon' ? 'text-warning' : 'text-info'}`} />
              <span>{TEXT[a.kind](a)}</span>
            </Link>
          ))}
        </div>
        {(alerts?.length ?? 0) > 8 ? (
          <Link to="/alerts" onClick={close} className="block border-t border-border px-4 py-2.5 text-center text-sm font-semibold text-foreground no-underline hover:bg-hover">
            كل التنبيهات ({alerts!.length})
          </Link>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}
