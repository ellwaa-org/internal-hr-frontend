import { useCallback } from 'react'
import { isForbiddenError, isUnauthorizedError } from '@/lib/errors'
import { notify } from '@/lib/toast'

export function useApiError(onUnauthorized: () => void) {
  return useCallback(
    (error: unknown, fallback: string) => {
      // 403 is already announced by the API layer and the session stays alive.
      if (isForbiddenError(error)) return
      notify.error(error, fallback)
      if (isUnauthorizedError(error)) onUnauthorized()
    },
    [onUnauthorized],
  )
}
