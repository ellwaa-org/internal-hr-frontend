import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'

// 100 is the most the list endpoints accept from the dashboard.
export const ROWS_PER_PAGE_OPTIONS = [10, 20, 50, 100]
const DEFAULT_ROWS_PER_PAGE = 10
const STORAGE_KEY = 'hr_rows_per_page'

function parsePage(value: string | null): number {
  const n = Number(value)
  return Number.isInteger(n) && n > 0 ? n : 1
}

function parseLimit(value: string | null): number | null {
  const n = Number(value)
  return ROWS_PER_PAGE_OPTIONS.includes(n) ? n : null
}

/**
 * Page and rows per page of a list, kept in the URL (`page`, `limit`).
 * The last chosen number of rows is remembered and used by every table.
 */
export function usePagination() {
  const [searchParams, setSearchParams] = useSearchParams()
  const page = parsePage(searchParams.get('page'))
  const limit =
    parseLimit(searchParams.get('limit')) ??
    parseLimit(localStorage.getItem(STORAGE_KEY)) ??
    DEFAULT_ROWS_PER_PAGE

  const setPage = useCallback(
    (next: number) => {
      setSearchParams((prev) => {
        if (next === parsePage(prev.get('page'))) return prev
        const params = new URLSearchParams(prev)
        if (next <= 1) params.delete('page')
        else params.set('page', String(next))
        return params
      })
    },
    [setSearchParams],
  )

  /** Changing the number of rows starts again from the first page. */
  const setLimit = useCallback(
    (next: number) => {
      localStorage.setItem(STORAGE_KEY, String(next))
      setSearchParams((prev) => {
        const params = new URLSearchParams(prev)
        params.set('limit', String(next))
        params.delete('page')
        return params
      })
    },
    [setSearchParams],
  )

  return { page, limit, setPage, setLimit }
}
