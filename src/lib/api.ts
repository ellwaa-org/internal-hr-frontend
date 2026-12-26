// Same-origin requests use the Vite development or nginx production proxy.
import { z } from 'zod'

const API_BASE = (
  (import.meta.env.VITE_API_URL as string | undefined) ??
  '/api'
).replace(/\/$/, '')

const TOKEN_KEY = 'hr_access_token'
const REFRESH_TOKEN_KEY = 'hr_refresh_token'
/** Same store src/lib/sso.ts uses — kept in sync here without an import cycle. */
const SSO_TOKENS_KEY = 'hr-sso-tokens'
const DEVICE_KEY = 'hr_device_id'

import { ApiError, isNotFoundError, translateErrorMessage } from './errors'
import { notify } from './toast'
import {

  changePasswordSchema,
  createOfficeSchema,
  exportAttendanceExcelParamsSchema,
  listAttendanceParamsSchema,
  listAttendanceUsersParamsSchema,
  listAuditLogsParamsSchema,
  createDepartmentSchema,
  departmentRecordSchema,
  listDepartmentsParamsSchema,
  unassignedPersonSchema,
  updateDepartmentSchema,
  listOfficesParamsSchema,
  listRolesParamsSchema,
  listUsersParamsSchema,
  loginSchema,
  parseOrThrow,
  registerUserSchema,
  resetPasswordSchema,
  updateOfficeSchema,
  updateUserSchema,
  updateFieldTaskSchema,
  endFieldTaskSchema,
  type AttendanceRecord,
  type AttendanceSecurityLog,
  type AttendanceTask,
  type AttendanceType,
  type AttendanceUserItem,
  type AttendanceUserStatus,
  type AuditAction,
  type AuditActorType,
  type AuditChanges,
  type AuditChangesDiff,
  type AuditLog,
  type PaginatedAuditLogs,
  type ChangePasswordInput,
  type DeviceSecurityLog,
  type CreateDepartmentInput,
  type CreateOfficeInput,
  type DayStatus,
  type DepartmentOption,
  type DepartmentRecord,
  type ExportAttendanceExcelParams,
  type JustificationStatus,
  type ListAttendanceParams,
  type ListAttendanceUsersParams,
  type ListAuditLogsParams,
  type ListDepartmentsParams,
  type ListOfficesParams,
  type ListRolesParams,
  type ListUsersParams,
  type LoginInput,
  type OfficeOption,
  type OfficeRecord,
  type PaginatedAttendance,
  type PaginatedAttendanceUsers,
  type PaginatedDepartments,
  type PaginatedOffices,
  type PaginatedRoles,
  type PaginatedUsers,
  type Profile,
  type RegisterUserInput,
  type ResetPasswordInput,
  type Role,
  type RoleOption,
  type RoleRecord,
  type SecurityLogAttempt,
  type UnassignedPerson,
  type UpdateDepartmentInput,
  type UpdateOfficeInput,
  type UpdateUserInput,
  type UpdateFieldTaskInput,
  type EndFieldTaskInput,
  type UserRecord,
} from './schemas'

export type {
  AttendanceRecord,
  AttendanceSecurityLog,
  AttendanceTask,
  AttendanceType,
  AttendanceUserItem,
  AttendanceUserStatus,
  AuditAction,
  AuditActorType,
  AuditChanges,
  AuditChangesDiff,
  AuditLog,
  PaginatedAuditLogs,
  DeviceSecurityLog,
  ChangePasswordInput,
  CreateDepartmentInput,
  CreateOfficeInput,
  DayStatus,
  DepartmentOption,
  DepartmentRecord,
  ExportAttendanceExcelParams,
  JustificationStatus,
  ListAttendanceParams,
  ListAttendanceUsersParams,
  ListAuditLogsParams,
  ListDepartmentsParams,
  ListOfficesParams,
  ListRolesParams,
  ListUsersParams,
  LoginInput,
  OfficeOption,
  OfficeRecord,
  PaginatedAttendance,
  PaginatedAttendanceUsers,
  PaginatedDepartments,
  PaginatedOffices,
  PaginatedRoles,
  PaginatedUsers,
  Profile,
  RegisterUserInput,
  ResetPasswordInput,
  Role,
  RoleOption,
  RoleRecord,
  SecurityLogAttempt,
  UnassignedPerson,
  UpdateDepartmentInput,
  UpdateOfficeInput,
  UpdateUserInput,
  UpdateFieldTaskInput,
  EndFieldTaskInput,
  UserRecord,
}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function setToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token)
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY)
  // The refresh token belongs to the same session — never leave it behind
  // when the access token is dropped (sign-out, terminal 401).
  localStorage.removeItem(REFRESH_TOKEN_KEY)
  clearSsoTokens()
}

export function getRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_TOKEN_KEY)
}

export function setRefreshToken(token: string) {
  localStorage.setItem(REFRESH_TOKEN_KEY, token)
}

export function clearRefreshToken() {
  localStorage.removeItem(REFRESH_TOKEN_KEY)
}

/* ---------- Central (AM) session refresh ---------- */

interface StoredSsoTokens {
  accessToken: string
  refreshToken: string | null
}

function readSsoTokens(): StoredSsoTokens | null {
  try {
    const raw = localStorage.getItem(SSO_TOKENS_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<StoredSsoTokens>
    if (parsed?.accessToken) {
      return { accessToken: parsed.accessToken, refreshToken: parsed.refreshToken ?? null }
    }
  } catch {
    /* malformed store — ignore */
  }
  return null
}

function updateSsoTokens(patch: { accessToken?: string; refreshToken?: string }): void {
  const existing = readSsoTokens()
  if (!existing) return // SSO flow not in use — nothing to keep in sync
  try {
    localStorage.setItem(
      SSO_TOKENS_KEY,
      JSON.stringify({
        accessToken: patch.accessToken ?? existing.accessToken,
        refreshToken: patch.refreshToken ?? existing.refreshToken,
      }),
    )
  } catch {
    /* private mode — ignore */
  }
}

function clearSsoTokens(): void {
  try {
    localStorage.removeItem(SSO_TOKENS_KEY)
  } catch {
    /* ignore */
  }
}

/** Best-known refresh token: the api-level mirror first, then the SSO store. */
function currentRefreshToken(): string | null {
  return getRefreshToken() ?? readSsoTokens()?.refreshToken ?? null
}

/** Decode a JWT payload and return its `exp` as epoch ms (null when absent/malformed). */
function jwtExpiresAtMs(token: string): number | null {
  try {
    const segment = token.split('.')[1]
    if (!segment) return null
    const base64 = segment.replace(/-/g, '+').replace(/_/g, '/')
    const payload = JSON.parse(atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4))) as {
      exp?: unknown
    }
    return typeof payload.exp === 'number' && Number.isFinite(payload.exp)
      ? payload.exp * 1000
      : null
  } catch {
    return null
  }
}

/** True when the token carries an `exp` within 30s of now (or past it). */
export function isTokenExpired(token: string, leewayMs = 30_000): boolean {
  const expiresAt = jwtExpiresAtMs(token)
  return expiresAt !== null && expiresAt <= Date.now() + leewayMs
}

/**
 * Prefer the freshest access token among the caller-provided one and the
 * storage mirrors — a silent refresh may have renewed storage while a
 * component still holds an older token.
 */
function pickFreshToken(passed?: string | null): string | null {
  let stale: string | null = null
  for (const candidate of [getToken(), readSsoTokens()?.accessToken, passed]) {
    if (!candidate) continue
    if (!isTokenExpired(candidate)) return candidate
    stale ??= candidate
  }
  return stale
}

let refreshInFlight: Promise<string | null> | null = null

async function performRefresh(): Promise<string | null> {
  const refreshToken = currentRefreshToken()
  if (!refreshToken) return null
  try {
    // Raw fetch: the refresh call itself must never trigger the request
    // helper's refresh logic (no recursion, no Authorization header).
    const res = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    })
    if (!res.ok) {
      // Definitive rejection — drop the stored refresh material so we stop
      // retrying a dead token. Network hiccups (5xx / TypeError) keep it.
      if (currentRefreshToken() !== refreshToken) return getToken()
      if (res.status === 400 || res.status === 401) {
        clearRefreshToken()
        clearSsoTokens()
        return null
      }
      throw new ApiError('تعذر تجديد الجلسة مؤقتًا. أعد المحاولة.', 503)
    }
    const body = (await res.json().catch(() => ({}))) as {
      accessToken?: string
      refreshToken?: string
      data?: { accessToken?: string; refreshToken?: string }
    }
    const accessToken = body.accessToken ?? body.data?.accessToken
    if (!accessToken) throw new ApiError('تعذر تجديد الجلسة مؤقتًا. أعد المحاولة.', 503)
    if (currentRefreshToken() !== refreshToken) return getToken()
    // The AM rotates refresh tokens — persist whichever it returned.
    const rotated = body.refreshToken ?? body.data?.refreshToken
    setToken(accessToken)
    if (rotated) setRefreshToken(rotated)
    updateSsoTokens({ accessToken, ...(rotated ? { refreshToken: rotated } : {}) })
    return accessToken
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError('تعذر تجديد الجلسة مؤقتًا. أعد المحاولة.', 503)
  }
}

/**
 * Single-flight silent session refresh via POST /auth/refresh. Concurrent
 * callers share one in-flight promise and the AM's rotated refresh token is
 * persisted before it resolves, so the token is never reused.
 */
export function refreshSession(): Promise<string | null> {
  if (!refreshInFlight) {
    const startingRefresh = currentRefreshToken()
    const renew = () => currentRefreshToken() !== startingRefresh && getToken() && !isTokenExpired(getToken()!)
      ? Promise.resolve(getToken())
      : performRefresh()
    // Refresh tokens rotate: serialize renewal across tabs sharing this session.
    const pending = typeof navigator !== 'undefined' && navigator.locks
      ? navigator.locks.request('hr-session-refresh', renew)
      : renew()
    refreshInFlight = pending.finally(() => {
      refreshInFlight = null
    })
  }
  return refreshInFlight
}

export function getDeviceId(): string {
  let id = localStorage.getItem(DEVICE_KEY)
  if (!id) {
    id = `device-${crypto.randomUUID()}`
    localStorage.setItem(DEVICE_KEY, id)
  }
  return id
}

function errorMessageFromBody(body: unknown, fallback: string, status?: number): string {
  if (!body || typeof body !== 'object') return translateErrorMessage(fallback, status)
  const record = body as { message?: unknown; error?: unknown }
  const { message, error } = record
  let raw = fallback
  if (Array.isArray(message)) raw = message.filter(Boolean).join(', ') || fallback
  else if (typeof message === 'string' && message.trim()) raw = message
  else if (typeof error === 'string' && error.trim()) raw = error
  return translateErrorMessage(raw, status)
}

let lastForbiddenToastAt = 0
const FORBIDDEN_TOAST_THROTTLE_MS = 2500

/**
 * Global 403 handling: the user is authenticated but lacks the permission —
 * show a toast and keep the session. Throttled so a burst of failing queries
 * doesn't spam toasts.
 */
function notifyForbidden(status: number, message: string) {
  if (status !== 403) return
  const now = Date.now()
  if (now - lastForbiddenToastAt < FORBIDDEN_TOAST_THROTTLE_MS) return
  lastForbiddenToastAt = now
  notify.error(new Error(message), 'لا تملك صلاحية تنفيذ هذا الإجراء.')
}

/** JSON and file requests must use the same renewal and retry path. */
async function authenticatedFetch(path: string, init: RequestInit, token?: string | null): Promise<Response> {
  const buildHeaders = (accessToken?: string | null): Record<string, string> => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(init.headers as Record<string, string>),
    }
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`
    return headers
  }

  const url = path.startsWith('http') ? path : `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`

  // Access token is expired (or about to within 30s) and a refresh token
  // exists: renew it silently before the call. Central (AM) sessions only —
  // local JWTs have no refresh token and keep the plain behavior.
  const canRefresh = path !== '/auth/login' && path !== '/auth/refresh' && !path.startsWith('/auth/sso/')
  let accessToken = canRefresh ? pickFreshToken(token) : token
  if (canRefresh && accessToken && isTokenExpired(accessToken) && currentRefreshToken()) {
    const renewed = await refreshSession()
    if (renewed) accessToken = renewed
  }

  let res = await fetch(url, { ...init, headers: buildHeaders(accessToken) })

  // 401 with a refresh token on hand: one silent refresh, one retry — never
  // a loop. Without a refresh token the 401 falls through unchanged. The
  // login endpoint is exempt: its 401 means bad credentials, not expiry.
  if (res.status === 401 && canRefresh && currentRefreshToken()) {
    const latest = pickFreshToken(token)
    const renewed = latest && latest !== accessToken && !isTokenExpired(latest) ? latest : await refreshSession()
    if (renewed) {
      res = await fetch(url, { ...init, headers: buildHeaders(renewed) })
    }
  }

  return res
}

export async function request<T>(
  path: string,
  init: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const res = await authenticatedFetch(path, init, token)

  if (!res.ok) {
    let message = translateErrorMessage(`Request failed (${res.status})`, res.status)
    try {
      message = errorMessageFromBody(await res.json(), message, res.status)
    } catch {
      // non-JSON error body, keep default message
    }
    notifyForbidden(res.status, message)
    throw new ApiError(message, res.status)
  }

  if (res.status === 204) return undefined as T
  const text = await res.text()
  if (!text) return undefined as T
  return JSON.parse(text) as T
}

export interface LeaveRequest {
  id: number
  userId: number
  /** Only on the list of everyone's requests. */
  employeeName?: string
  employeeCode?: string
  startDate: string
  endDate: string
  /** Separate days; null or missing means every day from startDate to endDate. */
  days?: string[] | null
  reason: string
  /** pending → department_approved (waits for HR) → approved; rejected at either step. */
  status: 'pending' | 'department_approved' | 'approved' | 'rejected'
  /** First step: the department admin. */
  departmentReviewedBy?: number | null
  departmentReviewerName?: string | null
  departmentNote?: string | null
  departmentReviewedAt?: string | null
  /** Final step: HR or a system admin. */
  reviewedBy?: number | null
  reviewerName?: string | null
  reviewNote?: string | null
  reviewedAt?: string | null
}

export async function listLeaveRequests(token: string, all = false): Promise<LeaveRequest[]> {
  const result = await request<{ data: LeaveRequest[] }>(all ? '/leave-requests' : '/leave-requests/me', {}, token)
  return result.data
}

export async function createLeaveRequest(token: string, data: { days: string[]; reason: string; userId?: number; employeeCode?: string }) {
  return request(data.userId || data.employeeCode ? '/leave-requests/on-behalf' : '/leave-requests', { method: 'POST', body: JSON.stringify(data) }, token)
}

export async function reviewLeaveRequest(token: string, id: number, status: 'approved' | 'rejected', note?: string) {
  return request(`/leave-requests/${id}/review`, { method: 'PATCH', body: JSON.stringify({ status, note: note?.trim() || null }) }, token)
}

export interface LoginResponse {
  accessToken?: string
  access_token?: string
  token?: string
  refreshToken?: string | null
  user?: Profile
}

export interface LoginSession {
  token: string
  refreshToken: string | null
  /** Session user as returned by the backend (role + permissions). */
  user?: Profile
}

export async function login(input: LoginInput): Promise<LoginSession> {
  const payload = parseOrThrow(loginSchema, input)
  const data = await request<LoginResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      employeeCode: payload.employeeCode,
      password: payload.password,
      deviceId: payload.deviceId,
    }),
  })
  const token = data.accessToken ?? data.access_token ?? data.token
  if (!token) throw new Error(translateErrorMessage('Login response did not include an access token'))
  return {
    token,
    refreshToken: data.refreshToken ?? null,
    user: data.user != null && typeof data.user === 'object' ? asUserRecord(data.user as Record<string, unknown>) : undefined,
  }
}

/**
 * Records a `logout` audit row server-side. JWTs are stateless — nothing is
 * revoked — so callers fire this and clear the token without awaiting.
 */
export function logout(token: string): void {
  void request('/auth/logout', { method: 'POST' }, token).catch(() => {
    // fire-and-forget: a failed audit signal must never block sign-out
  })
}

/* ---------- Unified SSO registration (Account Manager IdP) ---------- */

export interface SsoConfig {
  enabled: boolean
  issuer: string
  authorizeUrl: string
  clientId: string
  systemCode: string
}

export function getSsoConfig(): Promise<unknown> {
  return request('/auth/sso/config', { method: 'GET' })
}

export interface UnifiedRegisterInput {
  firstName: string
  lastName: string
  email: string
  phone?: string
  password: string
}

export const unifiedRegisterSchema = z.object({
  firstName: z.string().trim().min(1, 'الاسم الأول مطلوب.').max(100, 'الاسم الأول طويل جداً.'),
  lastName: z.string().trim().min(1, 'الاسم الأخير مطلوب.').max(100, 'الاسم الأخير طويل جداً.'),
  email: z
    .string()
    .trim()
    .min(1, 'البريد الإلكتروني مطلوب.')
    .email('البريد الإلكتروني غير صالح.')
    .max(255, 'البريد الإلكتروني طويل جداً.'),
  phone: z
    .string()
    .trim()
    .min(5, 'رقم الهاتف غير صالح.')
    .max(50, 'رقم الهاتف طويل جداً.')
    .regex(/^[0-9+()\-\s]+$/, 'رقم الهاتف يحتوي على رموز غير صالحة.')
    .optional(),
  password: z
    .string()
    .min(8, 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.')
    .max(128, 'كلمة المرور طويلة جداً.')
    .regex(/[A-Za-z]/, 'كلمة المرور يجب أن تحتوي على حرف.')
    .regex(/[0-9]/, 'كلمة المرور يجب أن تحتوي على رقم.'),
})

export function unifiedRegisterApi(input: UnifiedRegisterInput): Promise<unknown> {
  return request('/auth/sso/register', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export interface SsoCallbackResult {
  data: {
    user: {
      id: number
      employeeCode: string
      role: string
      /** ALL central (AM) roles assigned for HR; `role` is primary. */
      roles?: string[] | null
      fullName: string
      permissions?: string[]
      canAccessDashboard?: boolean
    }
    accessToken: string
    refreshToken?: string
    expiresIn: number
  }
}

export function ssoCallback(code: string, redirectUri: string): Promise<unknown> {
  return request('/auth/sso/callback', {
    method: 'POST',
    body: JSON.stringify({ code, redirectUri }),
  })
}

export function ssoRefresh(refreshToken: string): Promise<unknown> {
  return request('/auth/sso/refresh', {
    method: 'POST',
    body: JSON.stringify({ refreshToken }),
  })
}

export function ssoLogout(refreshToken: string): Promise<unknown> {
  return request('/auth/sso/logout', {
    method: 'POST',
    body: JSON.stringify({ refreshToken }),
  })
}

export async function getProfile(token: string): Promise<Profile> {
  const raw = await request<Record<string, unknown>>('/auth/profile', {}, token)
  const user = asUserRecord(raw)
  return {
    id: user.id,
    fullName: user.fullName,
    phoneNumber: user.phoneNumber,
    email: user.email,
    role: user.role,
    permissions: user.permissions,
    canAccessDashboard:
      typeof raw.canAccessDashboard === 'boolean'
        ? raw.canAccessDashboard
        : user.permissions.includes('dashboard.access'),
    employeeCode: user.employeeCode,
    deviceId: user.deviceId,
    isActive: user.isActive,
    bio: user.bio ?? null,
    departmentId: user.departmentId ?? null,
    managedDepartments: user.managedDepartments,
    officeId: user.officeId ?? null,
    officeIds: user.officeIds,
    offices: user.offices,
  }
}

export function changePassword(
  token: string,
  input: ChangePasswordInput,
): Promise<unknown> {
  const payload = parseOrThrow(changePasswordSchema, input)
  return request(
    '/auth/change-password',
    {
      method: 'POST',
      body: JSON.stringify({
        currentPassword: payload.currentPassword,
        newPassword: payload.newPassword,
      }),
    },
    token,
  )
}

export function toQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue
    search.set(key, String(value))
  }
  const qs = search.toString()
  return qs ? `?${qs}` : ''
}

function asNestedOption(
  raw: unknown,
): { id: number; name: string } | null {
  if (!raw || typeof raw !== 'object') return null
  const d = raw as Record<string, unknown>
  if (d.id === undefined || d.id === null) return null
  return {
    id: Number(d.id),
    name: String(d.name ?? ''),
  }
}

function asOptionList(raw: unknown): { id: number; name: string }[] {
  return Array.isArray(raw) ? raw.map(asNestedOption).filter((item) => item !== null) : []
}

/** Permissions are returned by auth endpoints as string[]; unknown shapes → []. */
function asPermissionList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return raw.filter((item): item is string => typeof item === 'string' && item.length > 0)
}

function asUserRecord(raw: Record<string, unknown>): UserRecord {
  const department = asNestedOption(raw.department)
  const nestedOffices = Array.isArray(raw.offices)
    ? (raw.offices as unknown[])
        .map((item) => asNestedOption(item))
        .filter((item): item is { id: number; name: string } => item != null)
    : []
  const officeIdsFromRaw = Array.isArray(raw.officeIds)
    ? (raw.officeIds as unknown[])
        .map((value) => Number(value))
        .filter((value) => Number.isFinite(value))
    : []
  const office = nestedOffices[0] ?? asNestedOption(raw.office)
  const officeIds =
    officeIdsFromRaw.length > 0
      ? officeIdsFromRaw
      : nestedOffices.length > 0
        ? nestedOffices.map((item) => item.id)
        : office
          ? [office.id]
          : []
  const offices =
    nestedOffices.length > 0
      ? nestedOffices
      : office
        ? [office]
        : undefined

  return {
    id: Number(raw.id),
    fullName: String(raw.fullName ?? raw.name ?? raw.userName ?? ''),
    phoneNumber: String(raw.phoneNumber ?? ''),
    email: (raw.email as string | null) ?? null,
    role: typeof raw.role === 'string' && raw.role.trim() ? raw.role : 'EMPLOYEE',
    roles: Array.isArray(raw.roles)
      ? (raw.roles as unknown[]).filter((r): r is string => typeof r === 'string' && r.length > 0)
      : undefined,
    permissions: asPermissionList(raw.permissions),
    employeeCode: String(raw.employeeCode ?? raw.code ?? ''),
    deviceId: (raw.deviceId as string | null) ?? null,
    isActive: Boolean(raw.isActive ?? true),
    hireDate: typeof raw.hireDate === 'string' ? raw.hireDate : null,
    contractDate: typeof raw.contractDate === 'string' ? raw.contractDate : null,
    contractMonths: typeof raw.contractMonths === 'number' ? raw.contractMonths : 12,
    probationStatus: ['in_probation', 'passed', 'failed'].includes(raw.probationStatus as string)
      ? (raw.probationStatus as 'in_probation' | 'passed' | 'failed')
      : null,
    bio: raw.bio == null || raw.bio === '' ? null : String(raw.bio),
    departmentId:
      raw.departmentId === null || raw.departmentId === undefined
        ? department?.id ?? null
        : Number(raw.departmentId),
    department,
    departments: asOptionList(raw.departments),
    managedDepartments: asOptionList(raw.managedDepartments),
    officeId:
      raw.officeId === null || raw.officeId === undefined
        ? office?.id ?? officeIds[0] ?? null
        : Number(raw.officeId),
    office,
    officeIds: officeIds.length > 0 ? officeIds : undefined,
    offices,
    createdAt: raw.createdAt as string | undefined,
    updatedAt: raw.updatedAt as string | undefined,
    consecutiveAbsenceDays:
      raw.consecutiveAbsenceDays === null || raw.consecutiveAbsenceDays === undefined
        ? undefined
        : Number(raw.consecutiveAbsenceDays),
    absentSevenConsecutiveDays: Boolean(raw.absentSevenConsecutiveDays),
    consecutiveAbsence:
      raw.consecutiveAbsence && typeof raw.consecutiveAbsence === 'object'
        ? {
            startDate: String((raw.consecutiveAbsence as Record<string, unknown>).startDate ?? ''),
            endDate: String((raw.consecutiveAbsence as Record<string, unknown>).endDate ?? ''),
            days: Number((raw.consecutiveAbsence as Record<string, unknown>).days ?? 0),
          }
        : null,
    absentDaysThisMonth: Array.isArray(raw.absentDaysThisMonth)
      ? (raw.absentDaysThisMonth as unknown[]).filter((d): d is string => typeof d === 'string')
      : undefined,
    absenceReviewStatus:
      raw.absenceReviewStatus === 'pending' ||
      raw.absenceReviewStatus === 'approved' ||
      raw.absenceReviewStatus === 'rejected'
        ? raw.absenceReviewStatus
        : null,
    absentDayReviews: buildAbsentDayReviews(raw.absentDayReviews),
  }
}

function buildAbsentDayReviews(value: unknown): UserRecord['absentDayReviews'] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const result: NonNullable<UserRecord['absentDayReviews']> = {}
  for (const [date, entry] of Object.entries(value as Record<string, unknown>)) {
    if (!entry || typeof entry !== 'object') continue
    const e = entry as { status?: unknown; note?: unknown; reviewedAt?: unknown }
    if (e.status !== 'pending' && e.status !== 'approved' && e.status !== 'rejected') continue
    result[date] = {
      status: e.status,
      note: e.note == null ? null : String(e.note),
      reviewedAt: e.reviewedAt == null ? null : String(e.reviewedAt),
    }
  }
  return result
}

type OfficeIdentity = {
  officeId?: number | null
  officeIds?: number[]
  offices?: { id: number; name?: string }[] | null
  office?: { id?: number; name?: string } | null
}

export function officeIdsOf(user: OfficeIdentity): number[] {
  if (user.officeIds && user.officeIds.length > 0) {
    return [...new Set(user.officeIds)]
  }
  if (user.offices && user.offices.length > 0) {
    return [...new Set(user.offices.map((item) => item.id))]
  }
  if (user.office?.id != null) return [user.office.id]
  if (user.officeId != null) return [user.officeId]
  return []
}

export function officeNamesOf(
  user: OfficeIdentity,
  officesById?: Map<number, { name: string }>,
): string {
  if (user.offices && user.offices.length > 0) {
    return user.offices
      .map((item) => item.name)
      .filter(Boolean)
      .join(' · ')
  }
  const ids = officeIdsOf(user)
  if (officesById && ids.length > 0) {
    return ids
      .map((id) => officesById.get(id)?.name)
      .filter(Boolean)
      .join(' · ')
  }
  return user.office?.name ?? ''
}

function normalizePaginated<T>(
  body: unknown,
  page: number,
  limit: number,
  listKeys: string[],
  mapItem: (item: Record<string, unknown>) => T,
): { data: T[]; page: number; limit: number; total: number; totalPages: number } {
  if (Array.isArray(body)) {
    const data = body.map((item) => mapItem(item as Record<string, unknown>))
    return {
      data,
      page: 1,
      limit: data.length || limit,
      total: data.length,
      totalPages: 1,
    }
  }

  if (!body || typeof body !== 'object') {
    return { data: [], page, limit, total: 0, totalPages: 0 }
  }

  const record = body as Record<string, unknown>
  let listSource: unknown[] = []
  for (const key of listKeys) {
    if (Array.isArray(record[key])) {
      listSource = record[key] as unknown[]
      break
    }
  }

  const meta =
    record.meta && typeof record.meta === 'object'
      ? (record.meta as Record<string, unknown>)
      : record.pagination && typeof record.pagination === 'object'
        ? (record.pagination as Record<string, unknown>)
        : record

  const data = listSource.map((item) => mapItem(item as Record<string, unknown>))
  const total = Number(meta.total ?? meta.totalCount ?? meta.count ?? data.length)
  const resolvedPage = Number(meta.page ?? meta.currentPage ?? page)
  const resolvedLimit = Number(meta.limit ?? meta.perPage ?? meta.pageSize ?? limit)
  const totalPages = Number(
    meta.totalPages ?? meta.pageCount ?? Math.max(1, Math.ceil(total / (resolvedLimit || 1))),
  )

  return {
    data,
    page: resolvedPage,
    limit: resolvedLimit,
    total,
    totalPages: Number.isFinite(totalPages) ? totalPages : 1,
  }
}

function asDepartmentRecord(raw: Record<string, unknown>): DepartmentRecord {
  return departmentRecordSchema.parse(raw)
}

function asOfficeRecord(raw: Record<string, unknown>): OfficeRecord {
  const users = Array.isArray(raw.users)
    ? (raw.users as Record<string, unknown>[]).map(asUserRecord)
    : undefined
  const ssids = Array.isArray(raw.allowedSsids)
    ? (raw.allowedSsids as unknown[]).map(String)
    : undefined

  return {
    id: Number(raw.id),
    name: String(raw.name ?? ''),
    latitude:
      raw.latitude === null || raw.latitude === undefined ? null : Number(raw.latitude),
    longitude:
      raw.longitude === null || raw.longitude === undefined ? null : Number(raw.longitude),
    radiusMeters: Number(raw.radiusMeters ?? 0),
    graceMinutes: raw.graceMinutes !== undefined ? Number(raw.graceMinutes) : undefined,
    shiftStartTime: (raw.shiftStartTime as string | null) ?? null,
    shiftEndTime: (raw.shiftEndTime as string | null) ?? null,
    requireWifiCheck:
      raw.requireWifiCheck !== undefined ? Boolean(raw.requireWifiCheck) : undefined,
    allowedSsids: ssids,
    payrollCycleStartDay:
      raw.payrollCycleStartDay !== undefined ? Number(raw.payrollCycleStartDay) : undefined,
    users,
    usersCount:
      raw.usersCount !== undefined
        ? Number(raw.usersCount)
        : users
          ? users.length
          : undefined,
    createdAt: raw.createdAt as string | undefined,
    updatedAt: raw.updatedAt as string | undefined,
  }
}

function pickString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value
  }
  return null
}

function pickNumber(...values: unknown[]): number | null {
  for (const value of values) {
    if (value === null || value === undefined || value === '') continue
    const n = Number(value)
    if (Number.isFinite(n)) return n
  }
  return null
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null
}

function asAttendanceTask(
  raw: Record<string, unknown>,
  fallbackUser?: AttendanceRecord['user'],
  fallbackUserId?: number,
  fallbackDate?: string,
): AttendanceTask {
  const userRaw = asRecord(raw.user)
  const nestedUser = userRaw
  const nestedFullName = nestedUser
    ? pickString(nestedUser.fullName, nestedUser.name, nestedUser.userName)
    : null
  const nestedCode = nestedUser
    ? pickString(nestedUser.employeeCode, nestedUser.code)
    : null

  const office = asNestedOption(raw.office)

  return {
    id: String(raw.id ?? raw.taskId ?? ''),
    taskName: pickString(raw.taskName, raw.name) ?? undefined,
    notes: pickString(raw.notes),
    lat: pickNumber(raw.startLat, raw.lat, raw.latitude, raw.checkInLat),
    lng: pickNumber(raw.startLng, raw.lng, raw.longitude, raw.checkInLng),
    endLat: pickNumber(raw.endLat, raw.checkOutLat),
    endLng: pickNumber(raw.endLng, raw.checkOutLng),
    addressName: pickString(raw.addressName, raw.address, raw.locationName),
    mapLink: pickString(raw.mapLink, raw.mapUrl, raw.googleMapsLink),
    officeId: pickNumber(raw.officeId) ?? office?.id ?? null,
    office,
    startedAt: pickString(
      raw.startTime,
      raw.startedAt,
      raw.startAt,
      raw.checkInTime,
      raw.checkInAt,
    ),
    endedAt: pickString(
      raw.endTime,
      raw.endedAt,
      raw.endAt,
      raw.checkOutTime,
      raw.checkOutAt,
    ),
    workDurationMinutes: pickNumber(raw.workDurationMinutes, raw.durationMinutes),
    userId:
      raw.userId !== undefined && raw.userId !== null
        ? Number(raw.userId)
        : nestedUser?.id !== undefined
          ? Number(nestedUser.id)
          : fallbackUserId,
    attendanceId:
      raw.attendanceId === null || raw.attendanceId === undefined
        ? null
        : String(raw.attendanceId),
    date: pickString(raw.date, fallbackDate) ?? undefined,
    user: nestedUser
      ? {
          id: nestedUser.id !== undefined ? Number(nestedUser.id) : undefined,
          fullName: nestedFullName ?? fallbackUser?.fullName,
          employeeCode: nestedCode ?? fallbackUser?.employeeCode,
        }
      : fallbackUser
        ? {
            id: fallbackUser.id,
            fullName: fallbackUser.fullName,
            employeeCode: fallbackUser.employeeCode,
          }
        : undefined,
  }
}

function asAttendanceRecord(raw: Record<string, unknown>): AttendanceRecord {
  const attendance = asRecord(raw.attendance) ?? raw
  const task = asRecord(raw.task)
  const firstListedTask = Array.isArray(raw.tasks)
    ? asRecord(raw.tasks[0])
    : Array.isArray(raw.attendanceTasks)
      ? asRecord(raw.attendanceTasks[0])
      : null
  const userRaw =
    asRecord(raw.user) ??
    asRecord(attendance.user) ??
    asRecord(task?.user) ??
    asRecord(firstListedTask?.user)
  const user = userRaw
    ? {
        id: pickNumber(userRaw.id) ?? undefined,
        fullName:
          pickString(userRaw.fullName, userRaw.name, userRaw.userName) ?? undefined,
        employeeCode: pickString(userRaw.employeeCode, userRaw.code) ?? undefined,
        role: userRaw.role as UserRecord['role'] | undefined,
        phoneNumber: pickString(userRaw.phoneNumber) ?? undefined,
        email: (userRaw.email as string | null | undefined) ?? undefined,
        deviceId: (userRaw.deviceId as string | null | undefined) ?? undefined,
        isActive:
          userRaw.isActive === undefined ? undefined : Boolean(userRaw.isActive),
        departmentId: pickNumber(userRaw.departmentId),
        officeId: pickNumber(userRaw.officeId),
      }
    : undefined
  const officeRaw = asRecord(raw.office) ?? asRecord(attendance.office) ?? asRecord(task?.office)

  const userId =
    pickNumber(
      attendance.userId,
      task?.userId,
      raw.userId,
      firstListedTask?.userId,
      user?.id,
    ) ?? undefined
  const officeId = pickNumber(attendance.officeId, task?.officeId, raw.officeId)
  const date =
    pickString(attendance.date, task?.date, raw.date) ?? undefined

  const checkInAt = pickString(
    attendance.checkInTime,
    attendance.checkInAt,
    task?.startTime,
    raw.checkInTime,
    raw.checkInAt,
  )
  const checkOutAt = pickString(
    attendance.checkOutTime,
    attendance.checkOutAt,
    task?.endTime,
    raw.checkOutTime,
    raw.checkOutAt,
  )

  const lateReasonValue = raw.lateReason ?? attendance.lateReason
  const earlyLeaveReasonValue = raw.earlyLeaveReason ?? attendance.earlyLeaveReason
  const lateReason =
    lateReasonValue === null || lateReasonValue === undefined
      ? null
      : String(lateReasonValue)
  const earlyLeaveReason =
    earlyLeaveReasonValue === null || earlyLeaveReasonValue === undefined
      ? null
      : String(earlyLeaveReasonValue)

  const lateJustificationStatus = (pickString(
    raw.lateJustificationStatus,
    attendance.lateJustificationStatus,
  ) ??
    (raw.lateJustificationStatus === null || attendance.lateJustificationStatus === null
      ? null
      : undefined)) as AttendanceRecord['lateJustificationStatus']

  const earlyLeaveJustificationStatus = (pickString(
    raw.earlyLeaveJustificationStatus,
    attendance.earlyLeaveJustificationStatus,
  ) ??
    (raw.earlyLeaveJustificationStatus === null ||
    attendance.earlyLeaveJustificationStatus === null
      ? null
      : undefined)) as AttendanceRecord['earlyLeaveJustificationStatus']

  const taskName = pickString(task?.taskName, attendance.taskName, raw.taskName) ?? undefined
  const addressName = pickString(
    task?.addressName,
    attendance.addressName,
    raw.addressName,
  )
  const mapLink = pickString(task?.mapLink, attendance.mapLink, raw.mapLink)
  const startedAt = pickString(task?.startTime, attendance.startTime, checkInAt)
  const endedAt = pickString(task?.endTime, attendance.endTime, checkOutAt)
  const workDurationMinutes = pickNumber(
    task?.workDurationMinutes,
    attendance.workDurationMinutes,
    raw.workDurationMinutes,
  )
  const lat = pickNumber(
    task?.startLat,
    attendance.checkInLat,
    attendance.lat,
    raw.lat,
  )
  const lng = pickNumber(
    task?.startLng,
    attendance.checkInLng,
    attendance.lng,
    raw.lng,
  )

  const nestedTasks = Array.isArray(raw.tasks)
    ? (raw.tasks as Record<string, unknown>[]).map((item) =>
        asAttendanceTask(item, user, userId, date),
      )
    : Array.isArray(raw.attendanceTasks)
      ? (raw.attendanceTasks as Record<string, unknown>[]).map((item) =>
          asAttendanceTask(item, user, userId, date),
        )
      : undefined

  const type =
    (pickString(raw.type, attendance.type, task ? 'task' : undefined) as
      | AttendanceType
      | undefined) ?? undefined

  const id = String(
    (type === 'task' ? task?.id : undefined) ??
      attendance.id ??
      task?.id ??
      raw.id ??
      '',
  )

  const builtTask =
    task
      ? asAttendanceTask(task, user, userId, date)
      : type === 'task' || taskName || addressName || mapLink
        ? asAttendanceTask(
            {
              id,
              taskName,
              addressName,
              mapLink,
              startTime: startedAt,
              endTime: endedAt,
              workDurationMinutes,
              startLat: lat,
              startLng: lng,
              userId,
              date,
              attendanceId: attendance.attendanceId ?? null,
            },
            user,
            userId,
            date,
          )
        : undefined

  return {
    id,
    userId,
    officeId,
    date,
    dayStatus: (raw.dayStatus ?? attendance.dayStatus) as AttendanceRecord['dayStatus'],
    type,
    checkInAt,
    checkOutAt,
    isLate:
      raw.isLate !== undefined
        ? Boolean(raw.isLate)
        : attendance.isLate !== undefined
          ? Boolean(attendance.isLate)
          : pickString(attendance.checkInStatus) === 'late'
            ? true
            : undefined,
    isEarlyLeave:
      raw.isEarlyLeave !== undefined
        ? Boolean(raw.isEarlyLeave)
        : attendance.isEarlyLeave !== undefined
          ? Boolean(attendance.isEarlyLeave)
          : pickString(attendance.checkOutStatus) === 'early'
            ? true
            : undefined,
    lateReason,
    earlyLeaveReason,
    lateJustificationStatus: lateJustificationStatus ?? null,
    earlyLeaveJustificationStatus: earlyLeaveJustificationStatus ?? null,
    notes: pickString(raw.notes, attendance.notes, task?.notes),
    taskName,
    lat,
    lng,
    addressName,
    mapLink,
    startedAt,
    endedAt,
    workDurationMinutes,
    tasks: nestedTasks ?? (builtTask ? [builtTask] : undefined),
    user,
    office: asNestedOption(officeRaw),
  }
}

export async function listUsers(
  token: string,
  params: ListUsersParams = {},
): Promise<PaginatedUsers> {
  const validated = parseOrThrow(listUsersParamsSchema, params)
  const page = validated.page ?? 1
  const limit = validated.limit ?? 10
  const qs = toQuery({
    page,
    limit,
    role: validated.role,
    departmentId: validated.departmentId,
    officeId: validated.officeId,
    isActive: validated.isActive,
    search: validated.search,
    absentStreak: validated.absentStreak,
  })
  const body = await request<unknown>(`/auth/users${qs}`, {}, token)
  return normalizePaginated(body, page, limit, ['data', 'users', 'items', 'results'], asUserRecord)
}

export function registerUser(token: string, input: RegisterUserInput): Promise<UserRecord | unknown> {
  const payload = parseOrThrow(registerUserSchema, input)
  return request(
    '/auth/register',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token,
  )
}

export function updateUser(
  token: string,
  id: number,
  input: UpdateUserInput,
): Promise<UserRecord | unknown> {
  const payload = parseOrThrow(updateUserSchema, input)
  return request(
    `/auth/users/${id}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    token,
  )
}

/**
 * Self-service profile update — PATCH /auth/profile.
 * Only fullName / phoneNumber / email / bio are accepted; the employee code
 * is immutable from the client and must not be sent.
 */
export function updateOwnProfile(
  token: string,
  input: { fullName: string; phoneNumber: string; email: string | null; bio: string | null },
): Promise<unknown> {
  return request(
    '/auth/profile',
    {
      method: 'PATCH',
      body: JSON.stringify(input),
    },
    token,
  )
}

export function setUserStatus(
  token: string,
  id: number,
  isActive: boolean,
): Promise<UserRecord | unknown> {
  return request(
    `/auth/users/${id}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    },
    token,
  )
}

export function deleteUser(token: string, id: number): Promise<unknown> {
  return request(`/auth/users/${id}`, { method: 'DELETE' }, token)
}

export function restoreUser(token: string, employeeCode: string): Promise<unknown> {
  return request(
    `/auth/users/${encodeURIComponent(employeeCode)}/restore`,
    { method: 'POST' },
    token,
  )
}

export function resetUserPassword(
  token: string,
  input: ResetPasswordInput,
): Promise<unknown> {
  const payload = parseOrThrow(resetPasswordSchema, input)
  return request(
    '/auth/reset-password',
    {
      method: 'POST',
      body: JSON.stringify({
        userId: payload.userId,
        newPassword: payload.newPassword,
      }),
    },
    token,
  )
}

export function resetUserDevice(token: string, userId: number): Promise<unknown> {
  return request(
    '/auth/reset-device',
    {
      method: 'POST',
      body: JSON.stringify({ userId }),
    },
    token,
  )
}

/* ---------- Roles (permission-based RBAC) ---------- */

function asRoleRecord(raw: Record<string, unknown>): RoleRecord {
  return {
    id: Number(raw.id),
    name: String(raw.name ?? ''),
    description: raw.description == null || raw.description === '' ? null : String(raw.description),
    permissions: asPermissionList(raw.permissions),
    isSystem: Boolean(raw.isSystem ?? false),
    userCount: Number(raw.userCount ?? 0),
    createdAt: (raw.createdAt as string | null | undefined) ?? undefined,
    updatedAt: (raw.updatedAt as string | null | undefined) ?? undefined,
  }
}

/** Full permission catalog for the role editor. Requires auth, no specific permission. */
export async function listPermissionCatalog(token: string): Promise<string[]> {
  const body = await request<{ permissions?: unknown }>('/roles/permissions', {}, token)
  return asPermissionList(body?.permissions)
}

export async function listRoles(
  token: string,
  params: ListRolesParams = {},
): Promise<PaginatedRoles> {
  const validated = parseOrThrow(listRolesParamsSchema, params)
  const page = validated.page ?? 1
  const limit = validated.limit ?? 10
  const qs = toQuery({
    page,
    limit,
    search: validated.search,
  })
  const body = await request<unknown>(`/roles${qs}`, {}, token)
  return normalizePaginated(
    body,
    page,
    limit,
    ['data', 'roles', 'items', 'results'],
    asRoleRecord,
  )
}

/**
 * Roles managed in the central Account Manager for the HR system — the Roles
 * page is a read-only view of these. Local fallback happens server-side.
 */
export async function listCentralRoles(
  token: string,
  params: ListRolesParams = {},
): Promise<PaginatedRoles> {
  const validated = parseOrThrow(listRolesParamsSchema, params)
  const page = validated.page ?? 1
  const limit = validated.limit ?? 10
  const qs = toQuery({
    page,
    limit,
    search: validated.search,
  })
  const body = await request<unknown>(`/roles/central${qs}`, {}, token)
  return normalizePaginated(
    body,
    page,
    limit,
    ['data', 'roles', 'items', 'results'],
    asRoleRecord,
  )
}

/** Flat options list for selects — fetches a large page. Requires role.readAll. */
export async function listRoleOptions(
  token: string,
  params: { page?: number; limit?: number; search?: string } = {},
): Promise<RoleOption[]> {
  const result = await listRoles(token, {
    page: params.page ?? 1,
    limit: params.limit ?? 100,
    search: params.search,
  })
  return result.data.map((item) => ({
    id: item.id,
    name: item.name,
    permissionCount: item.permissions.length,
  }))
}

export async function listDepartments(
  token: string,
  params: ListDepartmentsParams = {},
): Promise<PaginatedDepartments> {
  const validated = parseOrThrow(listDepartmentsParamsSchema, params)
  const page = validated.page ?? 1
  const limit = validated.limit ?? 10
  const qs = toQuery({
    page,
    limit,
    search: validated.search,
    withoutAdmin: validated.withoutAdmin || undefined,
  })
  const body = await request<unknown>(`/department${qs}`, {}, token)
  return normalizePaginated(
    body,
    page,
    limit,
    ['data', 'departments', 'items', 'results'],
    asDepartmentRecord,
  )
}

export function createDepartment(token: string, input: CreateDepartmentInput): Promise<unknown> {
  const payload = parseOrThrow(createDepartmentSchema, input)
  return request('/department', { method: 'POST', body: JSON.stringify(payload) }, token)
}

export function updateDepartment(token: string, id: number, input: UpdateDepartmentInput): Promise<unknown> {
  const payload = parseOrThrow(updateDepartmentSchema, input)
  return request(`/department/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }, token)
}

export function deleteDepartment(token: string, id: number): Promise<unknown> {
  return request(`/department/${id}`, { method: 'DELETE' }, token)
}

/** Active people without a department. `complete` is false when only HR's own list could be read. */
export async function listUnassignedPeople(token: string): Promise<{ data: UnassignedPerson[]; complete: boolean }> {
  const body = await request<{ data: unknown[]; complete: boolean }>('/department/unassigned', {}, token)
  return { data: body.data.map((row) => unassignedPersonSchema.parse(row)), complete: body.complete }
}

/** The departments one person is the admin of (empty: none). Refused (409) if a department would be left without an admin. */
export function setAdminOf(token: string, userId: number, departmentIds: number[]): Promise<unknown> {
  return request('/department/admin-of', { method: 'PUT', body: JSON.stringify({ userId, departmentIds }) }, token)
}

export function setPersonDepartments(token: string, person: UnassignedPerson, departmentIds: number[]): Promise<unknown> {
  const who = person.userId !== null ? { userId: person.userId } : { centralUserId: person.centralUserId }
  return request('/department/membership', { method: 'PUT', body: JSON.stringify({ ...who, departmentIds }) }, token)
}

/** Everyone in the company, for pickers (the API gives at most 100 at a time). */
export async function listAllUsers(token: string): Promise<UserRecord[]> {
  const first = await listUsers(token, { page: 1, limit: 100, isActive: true })
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, first.totalPages - 1) }, (_, index) =>
      listUsers(token, { page: index + 2, limit: 100, isActive: true }),
    ),
  )
  return [first, ...rest].flatMap((page) => page.data)
}

/** Every department, each one followed by its sub-departments. */
export async function listAllDepartments(token: string): Promise<DepartmentRecord[]> {
  const first = await listDepartments(token, { page: 1, limit: 100 })
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, first.totalPages - 1) }, (_, index) =>
      listDepartments(token, { page: index + 2, limit: 100 }),
    ),
  )
  return [first, ...rest].flatMap((page) => page.data)
}

/** Flat options list for selects (fetches a large page). */
export async function listDepartmentOptions(
  token: string,
  params: { page?: number; limit?: number; search?: string } = {},
): Promise<DepartmentOption[]> {
  const result = await listDepartments(token, {
    page: params.page ?? 1,
    limit: params.limit ?? 100,
    search: params.search,
  })
  return result.data.map((item) => ({ id: item.id, name: item.name }))
}


export async function listOffices(
  token: string,
  params: ListOfficesParams = {},
): Promise<PaginatedOffices> {
  const validated = parseOrThrow(listOfficesParamsSchema, params)
  const page = validated.page ?? 1
  const limit = validated.limit ?? 10
  const qs = toQuery({
    page,
    limit,
    search: validated.search,
    requireWifiCheck: validated.requireWifiCheck,
    sortBy: validated.sortBy,
    sortOrder: validated.sortOrder,
  })
  const body = await request<unknown>(`/office${qs}`, {}, token)
  return normalizePaginated(body, page, limit, ['data', 'offices', 'items', 'results'], asOfficeRecord)
}

export async function listOfficeOptions(
  token: string,
  params: { page?: number; limit?: number; search?: string } = {},
): Promise<OfficeOption[]> {
  const result = await listOffices(token, {
    page: params.page ?? 1,
    limit: params.limit ?? 100,
    search: params.search,
  })
  return result.data.map((item) => ({ id: item.id, name: item.name }))
}

export function createOffice(
  token: string,
  input: CreateOfficeInput,
): Promise<OfficeRecord | unknown> {
  const payload = parseOrThrow(createOfficeSchema, input)
  return request(
    '/office/create',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token,
  )
}

export function updateOffice(
  token: string,
  id: number,
  input: UpdateOfficeInput,
): Promise<OfficeRecord | unknown> {
  const payload = parseOrThrow(updateOfficeSchema, input)
  return request(
    `/office/${id}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    token,
  )
}

export function deleteOffice(token: string, id: number): Promise<unknown> {
  return request(`/office/${id}`, { method: 'DELETE' }, token)
}

export function assignUserToOffice(
  token: string,
  officeId: number,
  userId: number,
): Promise<unknown> {
  return request(
    `/office/${officeId}/assign`,
    {
      method: 'POST',
      body: JSON.stringify({ userId }),
    },
    token,
  )
}

export function unassignUserFromOffice(
  token: string,
  userId: number,
  officeId: number,
): Promise<unknown> {
  return request(
    '/office/unassign',
    {
      method: 'POST',
      body: JSON.stringify({ userId, officeId }),
    },
    token,
  )
}

export async function listOfficeUsers(
  token: string,
  officeId: number,
  params: {
    page?: number
    limit?: number
    search?: string
    role?: Role
    departmentId?: number
    isActive?: boolean
  } = {},
): Promise<PaginatedUsers> {
  const page = params.page ?? 1
  const limit = params.limit ?? 50
  const qs = toQuery({
    page,
    limit,
    search: params.search,
    role: params.role,
    departmentId: params.departmentId,
    isActive: params.isActive,
  })
  const body = await request<unknown>(`/office/${officeId}/users${qs}`, {}, token)
  return normalizePaginated(body, page, limit, ['data', 'users', 'items', 'results'], asUserRecord)
}

export async function listAttendance(
  token: string,
  params: ListAttendanceParams = {},
): Promise<PaginatedAttendance> {
  const validated = parseOrThrow(listAttendanceParamsSchema, params)
  const page = validated.page ?? 1
  const limit = validated.limit ?? 20
  const qs = toQuery({
    userId: validated.userId,
    officeId: validated.officeId,
    from: validated.from,
    to: validated.to,
    dayStatus: validated.dayStatus,
    type: validated.type,
    page,
    limit,
  })
  const body = await request<unknown>(`/attendance${qs}`, {}, token)
  return normalizePaginated(
    body,
    page,
    limit,
    ['data', 'attendance', 'items', 'results', 'records', 'tasks'],
    asAttendanceRecord,
  )
}

function asAttendanceUserItem(raw: Record<string, unknown>): AttendanceUserItem {
  const userRaw = asRecord(raw.user) ?? raw
  const user = asUserRecord({
    phoneNumber: '',
    email: null,
    deviceId: null,
    isActive: true,
    role: 'EMPLOYEE',
    ...userRaw,
  })

  const attendanceSource = Array.isArray(raw.attendance)
    ? (raw.attendance as Record<string, unknown>[])
    : Array.isArray(raw.records)
      ? (raw.records as Record<string, unknown>[])
      : []

  return {
    user: {
      id: user.id,
      fullName: user.fullName,
      employeeCode: user.employeeCode,
      role: user.role,
      departmentId: user.departmentId,
      officeId: user.officeId,
      officeIds: user.officeIds,
      offices: user.offices,
      isActive: user.isActive,
      phoneNumber: user.phoneNumber,
      email: user.email,
      deviceId: user.deviceId,
      department: user.department,
      office: user.office,
    },
    from: pickString(raw.from) ?? undefined,
    to: pickString(raw.to) ?? undefined,
    absentFrom: pickString(raw.absentFrom) ?? undefined,
    absentTo: pickString(raw.absentTo) ?? undefined,
    absentDays: Array.isArray(raw.absentDays)
      ? (raw.absentDays as unknown[]).map(String)
      : undefined,
    absentCount:
      raw.absentCount !== undefined
        ? Number(raw.absentCount)
        : Array.isArray(raw.absentDays)
          ? raw.absentDays.length
          : undefined,
    isAbsent: raw.isAbsent !== undefined ? Boolean(raw.isAbsent) : undefined,
    attendance: attendanceSource.map((item) => {
      const record = asAttendanceRecord(item)
      return {
        ...record,
        userId: record.userId ?? user.id,
        user: record.user ?? {
          id: user.id,
          fullName: user.fullName,
          employeeCode: user.employeeCode,
        },
        officeId: record.officeId ?? user.officeId ?? null,
      }
    }),
  }
}

export async function listAttendanceUsers(
  token: string,
  params: ListAttendanceUsersParams = {},
): Promise<PaginatedAttendanceUsers> {
  const validated = parseOrThrow(listAttendanceUsersParamsSchema, params)
  const page = validated.page ?? 1
  const limit = validated.limit ?? 20
  const qs = toQuery({
    from: validated.from,
    to: validated.to,
    currentCycle: validated.currentCycle,
    type: validated.type,
    status: validated.status,
    officeId: validated.officeId,
    departmentId: validated.departmentId,
    absentFrom: validated.absentFrom,
    absentTo: validated.absentTo,
    hasAbsent: validated.hasAbsent,
    page,
    limit,
  })
  const path = validated.today ? `/attendance/users/today${qs}` : `/attendance/users${qs}`
  const body = await request<unknown>(path, {}, token)
  return normalizePaginated(
    body,
    page,
    limit,
    ['data', 'users', 'items', 'results'],
    asAttendanceUserItem,
  )
}

export async function getAttendance(
  token: string,
  id: string,
): Promise<AttendanceRecord> {
  const body = await request<unknown>(`/attendance/${id}`, {}, token)
  const raw =
    body && typeof body === 'object' && 'data' in (body as object)
      ? ((body as { data: unknown }).data as Record<string, unknown>)
      : (body as Record<string, unknown>)
  return asAttendanceRecord(raw)
}

export async function getUserAttendance(
  token: string,
  userId: number,
  params: Omit<ListAttendanceParams, 'userId' | 'officeId'> = {},
): Promise<PaginatedAttendance> {
  const validated = parseOrThrow(listAttendanceParamsSchema, { ...params, userId })
  const page = validated.page ?? 1
  const limit = validated.limit ?? 31
  const qs = toQuery({
    from: validated.from,
    to: validated.to,
    type: validated.type,
    page,
    limit,
  })
  const body = await request<unknown>(`/attendance/user/${userId}${qs}`, {}, token)
  return normalizePaginated(
    body,
    page,
    limit,
    ['data', 'attendance', 'items', 'results', 'records', 'history', 'tasks'],
    asAttendanceRecord,
  )
}

async function fetchBinary(path: string, token: string): Promise<Response> {
  const res = await authenticatedFetch(path, {}, token)

  if (!res.ok) {
    let message = translateErrorMessage(`Request failed (${res.status})`, res.status)
    try {
      message = errorMessageFromBody(await res.json(), message, res.status)
    } catch {
      // non-JSON error body
    }
    notifyForbidden(res.status, message)
    throw new ApiError(message, res.status)
  }
  return res
}

export const fetchBlob = async (path: string, token: string): Promise<Blob> => (await fetchBinary(path, token)).blob()

async function downloadBinary(
  path: string,
  token: string,
  fallbackFilename: string,
): Promise<void> {
  const res = await fetchBinary(path, token)
  const blob = await res.blob()
  const disposition = res.headers.get('content-disposition')
  const matched = disposition?.match(/filename\*?=(?:UTF-8''|")?([^";]+)/i)
  const filename = matched?.[1]
    ? decodeURIComponent(matched[1].replace(/"/g, ''))
    : fallbackFilename

  const objectUrl = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = objectUrl
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(objectUrl)
}

export async function exportTaskAttendanceExcel(
  token: string,
  params: ExportAttendanceExcelParams,
): Promise<void> {
  const validated = parseOrThrow(exportAttendanceExcelParamsSchema, params)
  const qs = toQuery({ from: validated.from, to: validated.to })
  await downloadBinary(
    `/attendance/task/excel${qs}`,
    token,
    `task-attendance-${validated.from}_${validated.to}.xlsx`,
  )
}

export async function exportOfficeAttendanceExcel(
  token: string,
  params: ExportAttendanceExcelParams,
): Promise<void> {
  const validated = parseOrThrow(exportAttendanceExcelParamsSchema, params)
  const qs = toQuery({ from: validated.from, to: validated.to })
  await downloadBinary(
    `/attendance/office/excel${qs}`,
    token,
    `office-attendance-${validated.from}_${validated.to}.xlsx`,
  )
}

export function updateFieldTask(
  token: string,
  id: string,
  input: UpdateFieldTaskInput,
): Promise<unknown> {
  const payload = parseOrThrow(updateFieldTaskSchema, input)
  return request(
    `/attendance/task/${id}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    token,
  )
}

export function endFieldTask(
  token: string,
  id: string,
  input: EndFieldTaskInput = {},
): Promise<unknown> {
  const payload = parseOrThrow(endFieldTaskSchema, input)
  return request(
    `/attendance/task/${id}/end`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token,
  )
}

export function reviewLateJustification(
  token: string,
  id: string,
  status: 'approved' | 'rejected',
): Promise<unknown> {
  return request(
    `/attendance/${id}/late-justification`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    },
    token,
  )
}

export function reviewEarlyLeaveJustification(
  token: string,
  id: string,
  status: 'approved' | 'rejected',
): Promise<unknown> {
  return request(
    `/attendance/${id}/early-leave-justification`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    },
    token,
  )
}

/** Accept/refuse a user's 7-consecutive-absent-days streak for this month. */
export function reviewAbsenceStreak(
  token: string,
  userId: number,
  status: 'approved' | 'rejected',
  note?: string,
): Promise<unknown> {
  return request(
    `/auth/users/${userId}/absence-review`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status, ...(note ? { note } : {}) }),
    },
    token,
  )
}

/**
 * Accept/refuse individual absent days. Omit `dates` to decide ALL the
 * user's absent work days of the current month in one call.
 */
export function reviewAbsenceDays(
  token: string,
  userId: number,
  status: 'approved' | 'rejected',
  options: { dates?: string[]; note?: string } = {},
): Promise<unknown> {
  const payload: Record<string, unknown> = { status }
  if (options.dates?.length) payload.dates = options.dates
  if (options.note) payload.note = options.note
  return request(
    `/auth/users/${userId}/absence-days/review`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    token,
  )
}

type SecurityLogFallback = {
  id: number
  fullName: string
  employeeCode: string
  deviceId?: string | null
}

function asRecordList(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
  }
  const record = asRecord(value)
  if (!record) return []
  for (const key of ['data', 'items', 'results', 'logs', 'users']) {
    if (Array.isArray(record[key])) return asRecordList(record[key])
    const nested = asRecord(record[key])
    if (
      nested &&
      (nested.attempts != null ||
        nested.userId != null ||
        nested.fullName != null ||
        nested['binding-device'] != null)
    ) {
      return asRecordList(nested)
    }
  }
  return [record]
}

function pickSecurityLogRecord(
  body: unknown,
  userId: number,
): Record<string, unknown> | null {
  const list = asRecordList(body)
  return (
    list.find((item) => pickNumber(item.userId, asRecord(item.user)?.id) === userId) ??
    list[0] ??
    null
  )
}

function asSecurityLogAttempt(raw: Record<string, unknown>): SecurityLogAttempt {
  return {
    device: pickString(raw.device, raw.deviceId, raw.attemptedDevice, raw['attempted-device']),
    time: pickString(raw.time, raw.createdAt, raw.attemptedAt, raw.occurredAt) ?? undefined,
    ip: pickString(raw.ip, raw.ipAddress, raw.clientIp),
    reason: pickString(raw.reason, raw.message, raw.details),
    action: pickString(raw.action, raw.attendanceAction),
    type: pickString(raw.type, raw.violationType, raw['violation-type']),
    officeId: pickNumber(raw.officeId, raw.office_id, asRecord(raw.office)?.id),
    lat: pickNumber(raw.lat, raw.latitude),
    lng: pickNumber(raw.lng, raw.longitude),
    ssid: pickString(raw.ssid, raw.wifiSsid, raw.wifi_ssid),
  }
}

function asAttempts(raw: Record<string, unknown>): SecurityLogAttempt[] {
  const source = raw.attempts ?? raw.logs ?? raw.items ?? raw.violations
  const list = Array.isArray(source) ? source : []
  return list
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map(asSecurityLogAttempt)
    .sort((a, b) => {
      const aTime = a.time ? new Date(a.time).getTime() : 0
      const bTime = b.time ? new Date(b.time).getTime() : 0
      return bTime - aTime
    })
}

function asSecurityLog(
  raw: Record<string, unknown> | null,
  fallback: SecurityLogFallback,
): DeviceSecurityLog {
  const userRaw = raw ? asRecord(raw.user) : null
  return {
    userId: pickNumber(raw?.userId, userRaw?.id) ?? fallback.id,
    fullName:
      pickString(raw?.fullName, raw?.name, userRaw?.fullName, userRaw?.name) ?? fallback.fullName,
    employeeCode:
      pickString(raw?.employeeCode, raw?.code, userRaw?.employeeCode, userRaw?.code) ??
      fallback.employeeCode,
    bindingDevice:
      pickString(
        raw?.['binding-device'],
        raw?.bindingDevice,
        raw?.boundDevice,
        raw?.deviceId,
        userRaw?.deviceId,
      ) ??
      fallback.deviceId ??
      null,
    attempts: raw ? asAttempts(raw) : [],
  }
}

async function fetchUserSecurityLog(
  token: string,
  path: string,
  fallback: SecurityLogFallback,
): Promise<DeviceSecurityLog> {
  try {
    const body = await request<unknown>(path, {}, token)
    return asSecurityLog(pickSecurityLogRecord(body, fallback.id), fallback)
  } catch (err) {
    if (isNotFoundError(err)) return asSecurityLog(null, fallback)
    throw err
  }
}

export function getUserDeviceSecurityLogs(
  token: string,
  user: SecurityLogFallback,
): Promise<DeviceSecurityLog> {
  return fetchUserSecurityLog(token, `/security-logs/devices/${user.id}`, user)
}

export function getUserAttendanceSecurityLogs(
  token: string,
  user: SecurityLogFallback,
): Promise<AttendanceSecurityLog> {
  return fetchUserSecurityLog(token, `/security-logs/attendance/${user.id}`, user)
}

/* ---------- Audit logs ---------- */

function asSnapshot(raw: unknown): Record<string, unknown> | null {
  return raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : null
}

/** Defensive per-entry mapping — one malformed row must not empty the page. */
/** Points stay on the server only, so the change log leaves them out at every level. */
function withoutPoints(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutPoints)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !/points|rewards/i.test(key))
      .map(([key, item]) => [key, withoutPoints(item)]),
  )
}

function asAuditLog(raw: Record<string, unknown>): AuditLog {
  const actor = asRecord(raw.actor)
  const target = asRecord(raw.target)
  const actorType = pickString(actor?.type)
  return {
    id: String(raw.id ?? ''),
    actor: actor
      ? {
          id: pickNumber(actor.id),
          type: actorType === 'client' || actorType === 'system' ? actorType : 'user',
          name: pickString(actor.name) ?? 'غير معروف',
          role: pickString(actor.role),
        }
      : null,
    target: target
      ? {
          id: target.id == null ? null : String(target.id),
          type: pickString(target.type),
          label: pickString(target.label),
          subtitle: pickString(target.subtitle),
        }
      : null,
    // Unknown future action values pass through and render with a neutral badge.
    action: String(raw.action ?? ''),
    module: String(raw.module ?? ''),
    changes: withoutPoints(asSnapshot(raw.changes)) as AuditChanges,
    ipAddress: pickString(raw.ipAddress, raw.ip),
    userAgent: pickString(raw.userAgent),
    createdAt: pickString(raw.createdAt) ?? '',
  }
}

/**
 * GET /audit-logs — envelope `{ data: { items, meta } }` with
 * `meta: { page, limit, totalItems, totalPages, hasNext, hasPrev }`.
 */
export async function listAuditLogs(
  token: string,
  params: ListAuditLogsParams = {},
): Promise<PaginatedAuditLogs> {
  const validated = parseOrThrow(listAuditLogsParamsSchema, params)
  const page = validated.page ?? 1
  const limit = validated.limit ?? 20
  const qs = toQuery(validated)
  const body = await request<unknown>(`/audit-logs${qs}`, {}, token)
  const record = asRecord(body)
  const data = asRecord(record?.data) ?? record
  const meta = asRecord(data?.meta)
  const listSource = Array.isArray(data?.items)
    ? (data.items as unknown[])
    : Array.isArray(record)
      ? record
      : []
  const items = listSource
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map(asAuditLog)
  const total = pickNumber(meta?.totalItems, meta?.total) ?? items.length
  const resolvedLimit = pickNumber(meta?.limit) ?? limit
  const totalPages =
    pickNumber(meta?.totalPages) ?? Math.max(1, Math.ceil(total / (resolvedLimit || 1)))
  return {
    data: items,
    page: pickNumber(meta?.page) ?? page,
    limit: resolvedLimit,
    total,
    totalPages,
    hasNext: meta?.hasNext === true || (pickNumber(meta?.page) ?? page) < totalPages,
    hasPrev: meta?.hasPrev === true || (pickNumber(meta?.page) ?? page) > 1,
  }
}


export interface EmployeePerformanceResult {
  kpiResultId: string
  contractVersion: number
  periodFrom: string
  periodTo: string
  kind: string
  score: number | null
  policyName: string | null
  policyVersion: number | null
  componentScores: Record<string, number>
  evidenceRefs: Array<{ ticketId: string; ticketNumber?: string; component?: string; met?: boolean }>
  dispute: { status: string; resolution?: string } | null
  receivedAt: string
  updatedAt: string
}

export function getEmployeePerformance(token: string, userId: number) {
  return request<{ success: boolean; identityLinked: boolean; data: EmployeePerformanceResult[] }>(
    `/employee-performance/${userId}`, {}, token,
  )
}

/* ---------- System settings ---------- */

export interface SystemSettings {
  /** Day of month the monthly report closes on (1–31). */
  monthCloseDay: number
  /** Weekly days off as JS weekday numbers (0 = Sunday … 5 = Friday, 6 = Saturday). */
  weekendDays: number[]
  /** Complaints about a payroll month can be sent until this many days after it closes. */
  complaintDays: number
}

export async function getSystemSettings(token: string): Promise<SystemSettings> {
  const body = await request<{ data: SystemSettings }>('/settings', {}, token)
  return body.data
}

export async function updateSystemSettings(
  token: string,
  input: Partial<SystemSettings>,
): Promise<SystemSettings> {
  const body = await request<{ data: SystemSettings }>(
    '/settings',
    { method: 'PUT', body: JSON.stringify(input) },
    token,
  )
  return body.data
}

/* ---------- Monthly report ---------- */

export type ReportDayStatus = 'present' | 'absent' | 'leave' | 'weekend' | 'upcoming' | 'not_employed'

export interface ReportTask {
  name: string
  address: string | null
  start: string
  end: string | null
  minutes: number
}

export interface ReportDay {
  date: string
  weekday: number
  status: ReportDayStatus
  isWeekend: boolean
  officeName: string | null
  checkIn: string | null
  checkOut: string | null
  secondCheckIn: string | null
  secondCheckOut: string | null
  stillCheckedIn: boolean
  officeMinutes: number
  taskMinutes: number
  workMinutes: number
  overtimeMinutes: number
  isLate: boolean
  lateMinutes: number
  lateReason: string | null
  lateStatus: string | null
  isEarlyLeave: boolean
  earlyMinutes: number
  earlyReason: string | null
  earlyStatus: string | null
  isOffline: boolean
  tasks: ReportTask[]
  absenceReview: 'approved' | 'rejected' | 'pending' | null
  absenceNote: string | null
  leaveReason: string | null
}

export interface ReportSummary {
  workingDays: number
  elapsedWorkingDays: number
  remainingWorkingDays: number
  presentDays: number
  weekendWorkDays: number
  absentDays: number
  absentExcused: number
  absentUnexcused: number
  absentPending: number
  leaveDays: number
  lateCount: number
  lateMinutes: number
  lateExcused: number
  earlyCount: number
  earlyMinutes: number
  totalWorkMinutes: number
  avgWorkMinutes: number
  overtimeMinutes: number
  taskCount: number
  taskMinutes: number
  offlineCount: number
  commitmentRate: number
  punctualityRate: number
}

export interface MonthlyReport {
  employee: {
    id: number
    fullName: string
    employeeCode: string
    role: string
    isActive: boolean
    departmentName: string | null
    offices: string[]
    hiredOn: string
  }
  period: { month: string; from: string; to: string; closeDay: number; today: string; isCurrent: boolean }
  summary: ReportSummary
  days: ReportDay[]
}

export async function getMonthlyReport(
  token: string,
  params: { userId: number; month?: string },
): Promise<MonthlyReport> {
  const qs = toQuery({ userId: params.userId, month: params.month })
  const body = await request<{ data: MonthlyReport }>(`/reports/monthly${qs}`, {}, token)
  return body.data
}

export async function exportMonthlyReportExcel(
  token: string,
  params: { userId: number; month: string },
): Promise<void> {
  const qs = toQuery({ userId: params.userId, month: params.month })
  await downloadBinary(`/reports/monthly/excel${qs}`, token, `monthly-report-${params.month}.xlsx`)
}

export type UnansweredPerson = {
  userId: number
  fullName: string
  employeeCode: string
  late: string[]
  early: string[]
  absent: string[]
  leave: { id: number; startDate: string; endDate: string; days: string[] | null }[]
}

export type Unanswered = {
  period: { month: string; from: string; to: string; closed: boolean }
  total: number
  departments: { id: number; name: string; admins: { id: number; fullName: string }[]; total: number; people: UnansweredPerson[] }[]
  /** Department admins' own items, which only HR answers. */
  forHr: UnansweredPerson[]
}

/** What still waits for a department admin's answer in a payroll month (their own departments, or all for HR). */
export async function getUnanswered(token: string, month?: string): Promise<Unanswered> {
  const body = await request<{ data: Unanswered }>(`/reports/unanswered${toQuery({ month })}`, {}, token)
  return body.data
}

export type EmployeeAlert = {
  id: number
  kind: 'probation' | 'contract_soon' | 'contract_end'
  dueDate: string
  createdAt: string
  closedAt: string | null
  closeNote: string | null
  closedByName: string | null
  userId: number
  fullName: string
  employeeCode: string
  hireDate: string | null
  contractDate: string | null
  contractMonths: number
  probationStatus: 'in_probation' | 'passed' | 'failed' | null
}

/** 3-month and contract alerts: HR sees all, a department admin their own staff. */
export async function getAlerts(token: string, state: 'open' | 'closed' = 'open'): Promise<EmployeeAlert[]> {
  const body = await request<{ data: EmployeeAlert[] }>(`/alerts${toQuery({ state })}`, {}, token)
  return body.data
}

export function closeAlert(
  token: string,
  id: number,
  input: { note?: string; probationStatus?: 'passed' | 'failed'; contractDate?: string; contractMonths?: number },
): Promise<unknown> {
  return request(`/alerts/${id}/close`, { method: 'PATCH', body: JSON.stringify(input) }, token)
}

export type ImportSheetRow = {
  row: number
  employeeCode?: string
  fullName?: string
  phoneNumber?: string
  departments?: string
  offices?: string
  hireDate?: string
  contractDate?: string
  contractMonths?: string
}

export type ImportResult = {
  rows: {
    row: number
    employeeCode: string
    fullName: string
    action: 'create' | 'update' | 'unchanged' | 'error'
    errors: string[]
    changes: Record<string, { from: unknown; to: unknown }>
    saved?: boolean
  }[]
  summary: { create: number; update: number; unchanged: number; error: number; saved: number }
}

/** Check (apply=false) or save (apply=true) employee rows read from HR's sheet. */
export async function importEmployees(token: string, rows: ImportSheetRow[], apply: boolean): Promise<ImportResult> {
  const body = await request<{ data: ImportResult }>('/employees-import', { method: 'POST', body: JSON.stringify({ rows, apply }) }, token)
  return body.data
}

export type ComplaintKind = 'absence' | 'late' | 'salary' | 'other'
export type ComplaintStatus = 'pending_department' | 'pending_hr' | 'accepted' | 'partially_accepted' | 'rejected'

export type Complaint = {
  id: number
  ref: string
  userId: number
  fullName: string
  employeeCode: string
  month: string
  kind: ComplaintKind
  dates: string[] | null
  amount: number | null
  reason: string
  hasAttachment: boolean
  attachmentName: string | null
  status: ComplaintStatus
  departmentConfirmed: boolean | null
  departmentNote: string | null
  departmentReviewerName: string | null
  departmentReviewedAt: string | null
  reviewNote: string | null
  reviewerName: string | null
  reviewedAt: string | null
  acceptedDates: string[] | null
  correctedAmount: number | null
  createdAt: string
  overdue: boolean
}

/** Complaints to review: HR sees all, a department admin their staff's attendance complaints. */
export async function listComplaints(
  token: string,
  filters: { month?: string; status?: string; kind?: string } = {},
): Promise<Complaint[]> {
  const body = await request<{ data: Complaint[] }>(`/complaints${toQuery(filters)}`, {}, token)
  return body.data
}

export async function complaintsWaitingCount(token: string): Promise<number> {
  const body = await request<{ data: { count: number } }>('/complaints/waiting-count', {}, token)
  return body.data.count
}

export async function reviewComplaint(
  token: string,
  id: number,
  input: { decision: 'confirm' | 'deny' | 'accept' | 'partial' | 'reject'; note?: string; acceptedDates?: string[]; correctedAmount?: number },
): Promise<Complaint> {
  const body = await request<{ data: Complaint }>(`/complaints/${id}/review`, { method: 'PATCH', body: JSON.stringify(input) }, token)
  return body.data
}

/** Opens a complaint's attachment in a new tab. */
export async function openComplaintAttachment(token: string, id: number): Promise<void> {
  const res = await fetchBinary(`/complaints/${id}/attachment`, token)
  const url = URL.createObjectURL(await res.blob())
  window.open(url, '_blank', 'noopener')
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/* ---------- Payslips (مفردات المرتب) ---------- */

export type PayslipItems = Record<string, number | string | null>
export type PayslipField = { key: string; label: string; group: 'earning' | 'deduction' | 'total' | 'count' | 'info' | 'note' }
export type PayslipSheetRow = { row: number; employeeCode?: string; name?: string } & Record<string, string | number | null | undefined>
export type PayslipUploadRow = {
  row: number
  employeeCode: string
  name: string
  userId: number | null
  fullName: string | null
  net: number | null
  problems: string[]
  items: PayslipItems
}
export type PayslipUpload = {
  month: string
  rows: PayslipUploadRow[]
  summary: { rows: number; ready: number; problems: number; replacing: number; saved: number }
}
export type PayslipMonth = { month: string; count: number; totalPaid: number; uploadedAt: string }
export type Payslip = {
  id: number
  userId: number
  month: string
  items: PayslipItems
  fullName: string
  employeeCode: string
  uploadedAt: string
}

export async function getPayslipFields(token: string): Promise<PayslipField[]> {
  return (await request<{ data: PayslipField[] }>('/payslips/fields', {}, token)).data
}

export async function uploadPayslips(token: string, month: string, rows: PayslipSheetRow[], apply: boolean): Promise<PayslipUpload> {
  const body = await request<{ data: PayslipUpload }>(
    '/payslips/upload',
    { method: 'POST', body: JSON.stringify({ month, rows, apply }) },
    token,
  )
  return body.data
}

export async function getPayslipMonths(token: string): Promise<PayslipMonth[]> {
  return (await request<{ data: PayslipMonth[] }>('/payslips/months', {}, token)).data
}

export async function getPayslips(token: string, month: string): Promise<Payslip[]> {
  return (await request<{ data: Payslip[] }>(`/payslips${toQuery({ month })}`, {}, token)).data
}

export async function deletePayslipMonth(token: string, month: string): Promise<number> {
  return (await request<{ data: { removed: number } }>(`/payslips/${month}`, { method: 'DELETE' }, token)).data.removed
}
