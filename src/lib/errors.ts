/** Error thrown by the API layer carrying the HTTP status code. */
export class ApiError extends Error {
  readonly status?: number

  constructor(message: string, status?: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

const STATUS_MESSAGES: Record<number, string> = {
  400: 'طلب غير صالح. تحقق من البيانات المدخلة.',
  401: 'انتهت الجلسة أو بيانات الدخول غير صحيحة.',
  403: 'لا تملك صلاحية تنفيذ هذا الإجراء.',
  404: 'العنصر المطلوب غير موجود.',
  409: 'تعارض في البيانات. قد يكون الحقل مُستخدمًا مسبقًا.',
  422: 'البيانات المرسلة غير مكتملة أو غير صالحة.',
  429: 'عدد الطلبات كبير. انتظر قليلاً ثم أعد المحاولة.',
  500: 'حدث خطأ في الخادم. حاول مرة أخرى لاحقاً.',
  502: 'الخدمة غير متاحة مؤقتاً.',
  503: 'الخدمة غير متاحة مؤقتاً.',
}

const MESSAGE_MAP: Array<[RegExp, string]> = [
  [/someone else changed this policy/i, 'عدّل شخص آخر هذه السياسة. انسخ تعديلاتك وحدّث الصفحة ثم أعد المحاولة.'],
  [/upload a valid pdf/i, 'هذا الملف غير صالح. اختر ملف PDF أو Word أو Excel أو Markdown أو صورة.'],
  [/upload the file again/i, 'انتهت مدة الملف المرفوع. ارفعه مرة أخرى.'],
  [/links must start with https/i, 'يجب أن تبدأ الروابط بـ https://'],
  [/account manager could not be reached/i, 'تعذر الاتصال بمدير الحسابات، ولم يتم حفظ أي تغيير. حاول بعد قليل.'],
  [/move this department|department.*(has|have|still).*(member|user|employee)/i, 'انقل موظفي الإدارة إلى إدارة أخرى أولاً ثم احذفها.'],
  [/department.*(already exists|already in use)/i, 'توجد إدارة أخرى بهذا الاسم.'],
  [/department admin must be/i, 'مسؤول الإدارة يجب أن يكون موظفاً حسابه نشط.'],
  [/at least one department/i, 'اختر إدارة واحدة على الأقل للموظف.'],
  [/unauthorized|401/i, 'انتهت الجلسة. يرجى تسجيل الدخول مرة أخرى.'],
  [/forbidden|403|do not have permission|permission denied|insufficient permissions?/i, 'لا تملك صلاحية تنفيذ هذا الإجراء.'],
  [/not found|404/i, 'العنصر المطلوب غير موجود.'],
  [/user not found/i, 'المستخدم غير موجود.'],
  [/unknown role/i, 'الدور المحدد غير موجود في النظام.'],
  [/current password.*(incorrect|invalid|wrong)|incorrect current password|wrong current password|old password.*(incorrect|invalid|wrong)/i, 'كلمة المرور الحالية غير صحيحة.'],
  [/password.*(same|identical|unchanged)|same password/i, 'كلمة المرور الجديدة يجب أن تختلف عن الحالية.'],
  [/passwords?.*(match|mismatch|do not match|don't match)/i, 'كلمتا المرور غير متطابقتين.'],
  [/invalid credentials|wrong password|incorrect password/i, 'كود الموظف أو كلمة المرور غير صحيحة.'],
  [/device mismatch/i, 'الجهاز غير مطابق. تواصل مع المسؤول لإعادة ربط الجهاز.'],
  [/deactivated|inactive/i, 'هذا الحساب متوقف. تواصل مع المسؤول.'],
  [/email.*already|duplicate.*email/i, 'البريد الإلكتروني مستخدم مسبقاً.'],
  [/employee.?code.*already|duplicate.*code/i, 'كود الموظف مستخدم مسبقاً.'],
  [/phone.*already|duplicate.*phone/i, 'رقم الهاتف مستخدم مسبقاً.'],
  [/nothing to update/i, 'لا توجد تغييرات للحفظ.'],
  [/task already ended/i, 'المهمة مغلقة مسبقاً.'],
  [/another task is already open|open task/i, 'هناك مهمة مفتوحة بالفعل.'],
  [/network|failed to fetch|fetch failed/i, 'تعذر الاتصال بالخادم. تحقق من الشبكة.'],
  [/request failed/i, 'تعذر إتمام الطلب. حاول مرة أخرى.'],
  [/login response did not include/i, 'لم يتم استلام رمز الدخول من الخادم.'],
]

export function translateErrorMessage(message: string, status?: number): string {
  const trimmed = message.trim()
  if (!trimmed) {
    return status ? (STATUS_MESSAGES[status] ?? 'حدث خطأ غير متوقع.') : 'حدث خطأ غير متوقع.'
  }

  const statusFromText = trimmed.match(/\((\d{3})\)\s*$/)
  const code = status ?? (statusFromText ? Number(statusFromText[1]) : undefined)

  for (const [pattern, arabic] of MESSAGE_MAP) {
    if (pattern.test(trimmed)) return arabic
  }

  if (code && STATUS_MESSAGES[code]) return STATUS_MESSAGES[code]

  // Already Arabic — keep as-is
  if (/[\u0600-\u06FF]/.test(trimmed)) return trimmed.replace(/\s*\(\d{3}\)\s*$/, '').trim()

  return 'تعذر إتمام العملية. حاول مرة أخرى.'
}

export function errorMessageFromUnknown(err: unknown, fallback = 'حدث خطأ غير متوقع.'): string {
  if (err instanceof Error) return translateErrorMessage(err.message)
  if (typeof err === 'string') return translateErrorMessage(err)
  return fallback
}

export function isUnauthorizedError(err: unknown): boolean {
  if (err instanceof ApiError) return err.status === 401
  const msg = err instanceof Error ? err.message : String(err)
  return /401|unauthorized|غير مصرح|انتهت الجلسة/i.test(msg)
}

/**
 * 403 = authenticated but lacking the permission. The user stays logged in;
 * callers must NOT treat this as a session expiry.
 */
export function isForbiddenError(err: unknown): boolean {
  if (err instanceof ApiError) return err.status === 403
  const msg = err instanceof Error ? err.message : String(err)
  return /403|forbidden|لا تملك صلاحية/i.test(msg)
}

export function isNotFoundError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err)
  return /404|not found|العنصر المطلوب غير موجود|المستخدم غير موجود/i.test(msg)
}
