/** Policies (السياسات) and posts (القرارات) endpoints. */
import { fetchBlob, request, toQuery } from '@/lib/api'
import { ApiError } from '@/lib/errors'

export interface DepartmentRef {
  id: number
  name: string
}
export interface AudienceDepartment extends DepartmentRef {
  parentId: number | null
}
/** Who can see a policy or a post. */
interface Audience {
  forEveryone: boolean
  departments: DepartmentRef[]
}
/** What the text editor saves. */
export type PolicyText = Record<string, unknown>

export interface PolicySummary extends Audience {
  id: string
  kind: 'written' | 'file'
  status: 'published' | 'hidden'
  publicToken: string | null
  updatedAt: string
  version: number
  title: string
  titleAr: string | null
  effectiveDate: string | null
  authorName: string
  fileId: string | null
  fileName: string | null
}
export interface Policy extends PolicySummary {
  content: PolicyText | null
  contentAr: PolicyText | null
}
export interface PolicyVersion {
  id: string
  version: number
  title: string
  titleAr: string | null
  fileId: string | null
  fileName: string | null
  content: PolicyText | null
  contentAr: PolicyText | null
  changeNote: string | null
  authorName: string
  createdAt: string
  isCurrent: boolean
}
export interface PolicyInput {
  kind: 'written' | 'file'
  title: string
  titleAr?: string | null
  content?: PolicyText
  contentAr?: PolicyText | null
  fileId?: string
  departmentIds: number[]
  changeNote?: string | null
  isPublic?: boolean
}
export interface Post extends Audience {
  id: string
  title: string | null
  /** The words alone. */
  body: string
  /** null on older posts, which are plain text. */
  content: PolicyText | null
  authorName: string
  publicToken: string | null
  createdAt: string
  editedAt: string | null
  canEdit: boolean
  canDelete: boolean
}
export interface PostInput {
  title: string | null
  content: PolicyText
  departmentIds: number[]
  isPublic: boolean
}
export interface PublicPolicy {
  kind: 'written' | 'file'
  title: string
  titleAr: string | null
  content: PolicyText | null
  contentAr: PolicyText | null
  fileId: string | null
  fileName: string | null
  effectiveDate: string | null
}
export type PublicPost = Pick<Post, 'id' | 'title' | 'body' | 'content' | 'authorName' | 'createdAt' | 'editedAt'>

export interface ListPage<T> {
  items: T[]
  /** Departments that have at least one item, for the filter. */
  departments: DepartmentRef[]
  total: number
  totalPages: number
}
export interface ListParams {
  page: number
  limit: number
  search?: string
  /** A department id, or `all` for company-wide items. */
  department?: string
  kind?: string
  status?: string
}

export const policyKeys = {
  all: ['policies'] as const,
  list: (params: ListParams) => [...policyKeys.all, 'list', params] as const,
  detail: (id: string) => [...policyKeys.all, 'detail', id] as const,
  versions: (id: string) => [...policyKeys.all, 'versions', id] as const,
  audience: ['policy-audience'] as const,
}
export const postKeys = {
  all: ['posts'] as const,
  list: (params: ListParams) => [...postKeys.all, 'list', params] as const,
  link: () => [...postKeys.all, 'public-link'] as const,
}

async function call<T>(token: string, path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await request<{ data: T } | undefined>(
    path,
    { method, body: body === undefined ? undefined : JSON.stringify(body) },
    token,
  )
  return response?.data as T
}

export const listPolicies = (token: string, params: ListParams) =>
  call<ListPage<PolicySummary>>(token, `/policies${toQuery({ ...params })}`)
export const getPolicy = (token: string, id: string) => call<Policy>(token, `/policies/${id}`)
export const createPolicy = (token: string, input: PolicyInput) => call<Policy>(token, '/policies', 'POST', input)
export const updatePolicy = (token: string, id: string, input: PolicyInput, baseVersion: number) =>
  call<Policy>(token, `/policies/${id}`, 'PUT', { ...input, baseVersion })
export const setPolicyStatus = (token: string, id: string, status: PolicySummary['status']) =>
  call<Policy>(token, `/policies/${id}/status`, 'PATCH', { status })
export const setPolicyPublic = (token: string, id: string, isPublic: boolean) =>
  call<{ publicToken: string | null }>(token, `/policies/${id}/public`, 'PUT', { isPublic })
export const deletePolicy = (token: string, id: string) => call<void>(token, `/policies/${id}`, 'DELETE')
export const listPolicyVersions = (token: string, id: string) => call<PolicyVersion[]>(token, `/policies/${id}/versions`)
export const showPolicyVersion = (token: string, id: string, versionId: string) =>
  call<Policy>(token, `/policies/${id}/versions/${versionId}/current`, 'PUT')
export const listAudience = (token: string) => call<AudienceDepartment[]>(token, '/policies/audience')

export async function uploadPolicyFile(token: string, file: File): Promise<{ id: string; name: string }> {
  const { data } = await request<{ data: { id: string; name: string } }>(
    `/policies/files${toQuery({ name: file.name })}`,
    { method: 'POST', body: file, headers: { 'Content-Type': 'application/octet-stream' } },
    token,
  )
  return data
}
export const downloadPolicyFile = (token: string, id: string) => fetchBlob(`/policies/files/${id}`, token)

export const listPosts = (token: string, params: ListParams) =>
  call<ListPage<Post>>(token, `/posts${toQuery({ ...params })}`)
export const savePost = (token: string, input: PostInput, id?: string) =>
  call<Post>(token, id ? `/posts/${id}` : '/posts', id ? 'PUT' : 'POST', input)
export const deletePost = (token: string, id: string) => call<void>(token, `/posts/${id}`, 'DELETE')
export const getPostListLink = (token: string) => call<{ publicToken: string | null }>(token, '/posts/public-link')
export const setPostListLink = (token: string, isPublic: boolean) =>
  call<{ publicToken: string | null }>(token, '/posts/public-link', 'PUT', { isPublic })

/** Shared links are opened by people without an account, so no session is sent. */
async function fetchPublic(path: string): Promise<Response> {
  const base = ((import.meta.env.VITE_API_URL as string | undefined) ?? '/api').replace(/\/$/, '')
  const response = await fetch(`${base}/public${path}`, { credentials: 'omit' })
  if (!response.ok) throw new ApiError(`Request failed (${response.status})`, response.status)
  return response
}
export const readPublicPolicy = async (link: string) =>
  ((await (await fetchPublic(`/policies/${link}`)).json()) as { data: PublicPolicy }).data
export const downloadPublicPolicyFile = async (link: string, id: string) =>
  (await fetchPublic(`/policies/${link}/files/${id}`)).blob()
export const readPublicPosts = async (link: string, page: number) =>
  ((await (await fetchPublic(`/posts/${link}?page=${page}`)).json()) as { data: ListPage<PublicPost> }).data

export const publicPolicyUrl = (link: string) => `${window.location.origin}/p/policies/${link}`
export const publicPostsUrl = (link: string) => `${window.location.origin}/p/posts/${link}`

export const audienceText = ({ forEveryone, departments }: Audience) =>
  forEveryone ? 'كل الموظفين' : departments.map(({ name }) => name).join('، ') || 'إدارة محذوفة'
export const titleOf = ({ title, titleAr }: { title: string; titleAr: string | null }) => titleAr || title
