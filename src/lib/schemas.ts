import { z } from 'zod'

/**
 * Role names are free-form strings now (backed by the `roles` table).
 * The backend validates the name exists on register/update.
 */
export const roleSchema = z
  .string()
  .trim()
  .min(1, 'الدور مطلوب.')
  .max(80, 'اسم الدور طويل جداً.')

const bioFieldSchema = z
  .union([z.literal(''), z.null(), z.string().trim().max(500, 'النبذة طويلة جداً.')])
  .optional()
  .transform((v) => (v === '' || v === undefined ? null : v))

export const loginSchema = z.object({
  employeeCode: z
    .string()
    .trim()
    .min(1, 'كود الموظف مطلوب.')
    .max(50, 'كود الموظف طويل جداً.'),
  password: z
    .string()
    .min(4, 'كلمة المرور يجب أن تكون 4 أحرف على الأقل.')
    .max(100, 'كلمة المرور طويلة جداً.'),
  deviceId: z.string().min(1, 'معرّف الجهاز مطلوب.'),
})

export const departmentIdsSchema = z
  .array(z.number().int().positive())
  .min(1, 'اختر إدارة واحدة على الأقل للموظف.')

export const registerUserSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'الاسم الكامل يجب أن يكون حرفين على الأقل.')
    .max(100, 'الاسم الكامل طويل جداً.'),
  employeeCode: z
    .string()
    .trim()
    .min(1, 'كود الموظف مطلوب.')
    .max(50, 'كود الموظف طويل جداً.'),
  phoneNumber: z
    .string()
    .trim()
    .min(8, 'رقم الهاتف غير صالح.')
    .max(20, 'رقم الهاتف طويل جداً.'),
  password: z
    .string()
    .min(4, 'كلمة المرور يجب أن تكون 4 أحرف على الأقل.')
    .max(100, 'كلمة المرور طويلة جداً.'),
  role: roleSchema,
  email: z
    .union([
      z.literal(''),
      z.null(),
      z.string().trim().email('البريد الإلكتروني غير صالح.'),
    ])
    .optional()
    .transform((v) => (v === '' || v === undefined ? null : v)),
  departmentIds: departmentIdsSchema,
  officeId: z.union([z.number().int().positive(), z.null()]).optional().nullable(),
  officeIds: z.array(z.number().int().positive()).optional(),
  bio: bioFieldSchema,
})

/** Unified (IdP-backed) registration — mirrors the Account Manager schema. */
export const registerUnifiedSchema = z.object({
  firstName: z
    .string()
    .trim()
    .min(1, 'الاسم الأول مطلوب.')
    .max(100, 'الاسم الأول طويل جداً.'),
  lastName: z
    .string()
    .trim()
    .min(1, 'الاسم الأخير مطلوب.')
    .max(100, 'الاسم الأخير طويل جداً.'),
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
    .min(4, 'كلمة المرور يجب أن تكون 4 أحرف على الأقل.')
    .max(128, 'كلمة المرور طويلة جداً.'),
  confirmPassword: z.string().min(1, 'تأكيد كلمة المرور مطلوب.'),
})

export const updateUserSchema = z.object({
  phoneNumber: z
    .string()
    .trim()
    .min(8, 'رقم الهاتف غير صالح.')
    .max(20, 'رقم الهاتف طويل جداً.')
    .optional(),
  email: z
    .union([
      z.literal(''),
      z.null(),
      z.string().trim().email('البريد الإلكتروني غير صالح.'),
    ])
    .optional()
    .transform((v) => (v === '' || v === undefined ? null : v)),
  employeeCode: z
    .string()
    .trim()
    .min(1, 'كود الموظف مطلوب.')
    .max(50, 'كود الموظف طويل جداً.')
    .optional(),
  departmentIds: departmentIdsSchema.optional(),
  officeId: z.union([z.number().int().positive(), z.null()]).optional().nullable(),
  officeIds: z.array(z.number().int().positive()).optional(),
  isActive: z.boolean().optional(),
  fullName: z
    .string()
    .trim()
    .min(2, 'الاسم الكامل يجب أن يكون حرفين على الأقل.')
    .max(100, 'الاسم الكامل طويل جداً.')
    .optional(),
  bio: bioFieldSchema,
  hireDate: z.string().nullable().optional(),
  contractDate: z.string().nullable().optional(),
  contractMonths: z.coerce
    .number({ error: 'مدة العقد يجب أن تكون رقمًا.' })
    .int('مدة العقد بالأشهر يجب أن تكون عددًا صحيحًا.')
    .min(1, 'مدة العقد شهر واحد على الأقل.')
    .max(120, 'مدة العقد 120 شهرًا على الأكثر.')
    .optional(),
  probationStatus: z.enum(['in_probation', 'passed', 'failed']).nullable().optional(),
})

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'كلمة المرور الحالية مطلوبة.'),
    newPassword: z
      .string()
      .min(4, 'كلمة المرور الجديدة يجب أن تكون 4 أحرف على الأقل.')
      .max(100, 'كلمة المرور الجديدة طويلة جداً.'),
    confirmPassword: z.string().min(1, 'تأكيد كلمة المرور مطلوب.'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'كلمتا المرور غير متطابقتين.',
    path: ['confirmPassword'],
  })
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: 'كلمة المرور الجديدة يجب أن تختلف عن الحالية.',
    path: ['newPassword'],
  })

export const resetPasswordSchema = z.object({
  userId: z.number().int().positive(),
  newPassword: z
    .string()
    .min(4, 'كلمة المرور الجديدة يجب أن تكون 4 أحرف على الأقل.')
    .max(100, 'كلمة المرور الجديدة طويلة جداً.'),
})

export const listUsersParamsSchema = z.object({
  page: z.number().int().positive().optional(),
  limit: z.number().int().positive().max(500).optional(),
  role: roleSchema.optional(),
  departmentId: z.number().int().positive().optional(),
  officeId: z.number().int().positive().optional(),
  isActive: z.boolean().optional(),
  search: z.string().trim().optional(),
  /** Only users with at least N consecutive absent days this month. */
  absentStreak: z.number().int().min(1).max(31).optional(),
})

/* ---------- Roles CRUD (permission-based RBAC) ---------- */

export const roleNameSchema = z
  .string()
  .trim()
  .min(2, 'اسم الدور يجب أن يكون حرفين على الأقل.')
  .max(80, 'اسم الدور طويل جداً.')
  .regex(
    /^[A-Za-z0-9 _.-]+$/,
    'اسم الدور يمكن أن يحتوي على أحرف إنجليزية وأرقام ومسافات والرموز . _ - فقط.',
  )

const roleDescriptionSchema = z
  .union([z.literal(''), z.null(), z.string().trim().max(255, 'الوصف طويل جداً.')])
  .optional()
  .transform((v) => (v === '' || v === undefined ? null : v))

export const createRoleSchema = z.object({
  name: roleNameSchema,
  description: roleDescriptionSchema,
  permissions: z.array(z.string().trim().min(1)).optional(),
})

export const updateRoleSchema = z.object({
  name: roleNameSchema.optional(),
  description: roleDescriptionSchema,
  permissions: z.array(z.string().trim().min(1)).optional(),
})

export const listRolesParamsSchema = z.object({
  page: z.number().int().positive().optional(),
  limit: z.number().int().positive().max(500).optional(),
  search: z.string().trim().optional(),
})

export const roleRecordSchema = z.object({
  id: z.number(),
  name: z.string(),
  description: z.string().nullable(),
  permissions: z.array(z.string()),
  /** ADMIN/HR/EMPLOYEE are code-owned: no rename, no delete, permissions re-synced on boot. */
  isSystem: z.boolean(),
  userCount: z.number(),
  createdAt: z.string().nullable().optional(),
  updatedAt: z.string().nullable().optional(),
})

export const paginatedRolesSchema = z.object({
  data: z.array(roleRecordSchema),
  page: z.number(),
  limit: z.number(),
  total: z.number(),
  totalPages: z.number(),
})

export const departmentOptionSchema = z.object({
  id: z.number(),
  name: z.string(),
})

export const officeOptionSchema = z.object({
  id: z.number(),
  name: z.string(),
})

export const createDepartmentSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'اسم الإدارة مطلوب.')
    .max(120, 'اسم الإدارة طويل جداً.')
    .refine((name) => !name.includes(','), 'اسم الإدارة لا يمكن أن يحتوي على فاصلة إنجليزية (,).'),
  parentId: z.number().int().positive().nullable().optional(),
  adminUserIds: z.array(z.number().int().positive(), { error: 'اختر مسؤول الإدارة.' }).min(1, 'اختر مسؤولًا واحدًا على الأقل.').max(20, 'لا يمكن اختيار أكثر من 20 مسؤولًا.'),
})

export const updateDepartmentSchema = createDepartmentSchema.omit({ parentId: true }).partial()

export const listDepartmentsParamsSchema = z.object({
  page: z.number().int().positive().optional(),
  limit: z.number().int().positive().max(500).optional(),
  search: z.string().trim().optional(),
  withoutAdmin: z.boolean().optional(),
})

const timeStringSchema = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, 'صيغة الوقت غير صالحة (HH:MM أو HH:MM:SS).')

export const createOfficeSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'اسم المكتب مطلوب.')
    .max(100, 'اسم المكتب طويل جداً.'),
  latitude: z.union([z.coerce.number(), z.null()]).optional().nullable(),
  longitude: z.union([z.coerce.number(), z.null()]).optional().nullable(),
  radiusMeters: z.coerce
    .number({ error: 'نطاق المكتب يجب أن يكون رقماً.' })
    .positive('نطاق المكتب يجب أن يكون أكبر من صفر.'),
  graceMinutes: z.coerce
    .number()
    .int()
    .min(0, 'فترة السماح لا يمكن أن تكون سالبة.')
    .optional(),
  shiftStartTime: timeStringSchema.optional(),
  shiftEndTime: timeStringSchema.optional(),
  requireWifiCheck: z.boolean().optional(),
  allowedSsids: z.array(z.string().trim().min(1)).optional(),
  payrollCycleStartDay: z.coerce
    .number()
    .int()
    .min(1, 'يوم بداية الدورة يجب أن يكون بين 1 و 28.')
    .max(28, 'يوم بداية الدورة يجب أن يكون بين 1 و 28.')
    .optional(),
})

export const updateOfficeSchema = createOfficeSchema.partial().extend({
  radiusMeters: z.coerce
    .number({ error: 'نطاق المكتب يجب أن يكون رقماً.' })
    .positive('نطاق المكتب يجب أن يكون أكبر من صفر.')
    .optional(),
})

export const listOfficesParamsSchema = z.object({
  page: z.number().int().positive().optional(),
  limit: z.number().int().positive().max(500).optional(),
  search: z.string().trim().optional(),
  requireWifiCheck: z.boolean().optional(),
  sortBy: z
    .enum(['id', 'name', 'updatedAt', 'graceMinutes'])
    .optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
})

export const dayStatusSchema = z.enum(['not_started', 'checked_in', 'completed'])
export const justificationStatusSchema = z.enum(['approved', 'rejected', 'pending'])
export const attendanceTypeSchema = z.enum(['office', 'task'])
export const attendanceUserStatusSchema = z.enum([
  'checked_in',
  'checked_out',
  'completed',
  'absent',
])

export const listAttendanceParamsSchema = z.object({
  userId: z.number().int().positive().optional(),
  officeId: z.number().int().positive().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  dayStatus: dayStatusSchema.optional(),
  type: attendanceTypeSchema.optional(),
  page: z.number().int().positive().optional(),
  limit: z.number().int().positive().max(500).optional(),
})

export const listAttendanceUsersParamsSchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  currentCycle: z.boolean().optional(),
  type: attendanceTypeSchema.optional(),
  status: attendanceUserStatusSchema.optional(),
  officeId: z.number().int().positive().optional(),
  departmentId: z.number().int().positive().optional(),
  absentFrom: z.string().optional(),
  absentTo: z.string().optional(),
  hasAbsent: z.boolean().optional(),
  page: z.number().int().positive().optional(),
  limit: z.number().int().positive().max(500).optional(),
  today: z.boolean().optional(),
})

export const exportAttendanceExcelParamsSchema = z.object({
  from: z.string().min(1, 'تاريخ البداية مطلوب.'),
  to: z.string().min(1, 'تاريخ النهاية مطلوب.'),
})

const isoDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'صيغة التاريخ غير صالحة.')

const nullableTextSchema = z
  .union([z.literal(''), z.null(), z.string().trim().max(1000, 'النص طويل جداً.')])
  .optional()
  .transform((v) => (v === undefined ? undefined : v === '' ? null : v))

export const updateFieldTaskSchema = z.object({
  taskName: z
    .string()
    .trim()
    .min(1, 'اسم المهمة مطلوب.')
    .max(200, 'اسم المهمة طويل جداً.')
    .optional(),
  notes: nullableTextSchema,
  date: isoDateSchema.optional(),
  officeId: z.union([z.number().int().positive(), z.null()]).optional().nullable(),
  startLat: z.coerce.number().optional(),
  startLng: z.coerce.number().optional(),
  endLat: z.coerce.number().optional(),
  endLng: z.coerce.number().optional(),
  startTime: z.string().optional(),
  endTime: z.string().nullable().optional(),
  addressName: nullableTextSchema,
  mapLink: z
    .union([z.literal(''), z.null(), z.string().trim().max(500, 'رابط الخريطة طويل جداً.')])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === '' ? null : v)),
})

export const endFieldTaskSchema = z.object({
  lat: z.coerce.number().optional(),
  lng: z.coerce.number().optional(),
  notes: z.string().trim().max(1000, 'الملاحظات طويلة جداً.').optional(),
  endTime: z.string().optional(),
})

export const attendanceTaskSchema = z.object({
  id: z.string(),
  taskName: z.string().optional(),
  notes: z.string().nullable().optional(),
  lat: z.number().nullable().optional(),
  lng: z.number().nullable().optional(),
  endLat: z.number().nullable().optional(),
  endLng: z.number().nullable().optional(),
  addressName: z.string().nullable().optional(),
  mapLink: z.string().nullable().optional(),
  startedAt: z.string().nullable().optional(),
  endedAt: z.string().nullable().optional(),
  workDurationMinutes: z.number().nullable().optional(),
  userId: z.number().optional(),
  officeId: z.number().nullable().optional(),
  office: officeOptionSchema.nullable().optional(),
  attendanceId: z.string().nullable().optional(),
  date: z.string().optional(),
  user: z
    .object({
      id: z.number().optional(),
      fullName: z.string().optional(),
      employeeCode: z.string().optional(),
    })
    .optional(),
})

export const userRecordSchema = z.object({
  id: z.number(),
  fullName: z.string(),
  phoneNumber: z.string(),
  email: z.string().nullable(),
  role: roleSchema,
  /** ALL central (AM) roles assigned for HR; `role` is primary. */
  roles: z.array(z.string()).optional(),
  permissions: z.array(z.string()),
  /** = permissions.includes('dashboard.access'); only auth endpoints send it. */
  canAccessDashboard: z.boolean().optional(),
  employeeCode: z.string(),
  deviceId: z.string().nullable(),
  isActive: z.boolean(),
  bio: z.string().nullable().optional(),
  hireDate: z.string().nullable().optional(),
  contractDate: z.string().nullable().optional(),
  contractMonths: z.number().optional(),
  probationStatus: z.enum(['in_probation', 'passed', 'failed']).nullable().optional(),
  departmentId: z.number().nullable().optional(),
  department: departmentOptionSchema.nullable().optional(),
  /** Every department they belong to; `department` is the main one. */
  departments: z.array(departmentOptionSchema).optional(),
  /** Departments they are the admin of; on the profile, sub-departments are included. */
  managedDepartments: z.array(departmentOptionSchema).optional(),
  officeId: z.number().nullable().optional(),
  office: officeOptionSchema.nullable().optional(),
  officeIds: z.array(z.number()).optional(),
  offices: z.array(officeOptionSchema).optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
  /** Consecutive-absence streak info (current month) — GET /auth/users. */
  consecutiveAbsenceDays: z.number().optional(),
  absentSevenConsecutiveDays: z.boolean().optional(),
  consecutiveAbsence: z
    .object({
      startDate: z.string(),
      endDate: z.string(),
      days: z.number(),
    })
    .nullable()
    .optional(),
  absentDaysThisMonth: z.array(z.string()).optional(),
  absenceReviewStatus: z.enum(['pending', 'approved', 'rejected']).nullable().optional(),
  absentDayReviews: z
    .record(
      z.string(),
      z.object({
        status: z.enum(['pending', 'approved', 'rejected']),
        note: z.string().nullable(),
        reviewedAt: z.string().nullable().optional(),
      }),
    )
    .optional(),
})

export const departmentRecordSchema = z.object({
  id: z.number(),
  name: z.string(),
  parentId: z.number().nullable(),
  parentName: z.string().nullable(),
  /** The first one is the department's manager in the account manager. */
  admins: z.array(z.object({ id: z.number(), fullName: z.string(), employeeCode: z.string(), isActive: z.boolean() })),
  usersCount: z.number(),
})

/** Someone with no department. `userId` is null until they first open HR. */
export const unassignedPersonSchema = z.object({
  userId: z.number().nullable(),
  centralUserId: z.string().nullable(),
  fullName: z.string(),
  employeeCode: z.string().nullable(),
})

export const officeRecordSchema = z.object({
  id: z.number(),
  name: z.string(),
  latitude: z.number().nullable().optional(),
  longitude: z.number().nullable().optional(),
  radiusMeters: z.number(),
  graceMinutes: z.number().optional(),
  shiftStartTime: z.string().nullable().optional(),
  shiftEndTime: z.string().nullable().optional(),
  requireWifiCheck: z.boolean().optional(),
  allowedSsids: z.array(z.string()).optional(),
  payrollCycleStartDay: z.number().optional(),
  users: z.array(userRecordSchema).optional(),
  usersCount: z.number().optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
})

export const attendanceRecordSchema = z.object({
  id: z.string(),
  userId: z.number().optional(),
  officeId: z.number().nullable().optional(),
  date: z.string().optional(),
  dayStatus: dayStatusSchema.optional(),
  type: attendanceTypeSchema.optional(),
  checkInAt: z.string().nullable().optional(),
  checkOutAt: z.string().nullable().optional(),
  isLate: z.boolean().optional(),
  isEarlyLeave: z.boolean().optional(),
  lateReason: z.string().nullable().optional(),
  earlyLeaveReason: z.string().nullable().optional(),
  lateJustificationStatus: justificationStatusSchema.nullable().optional(),
  earlyLeaveJustificationStatus: justificationStatusSchema.nullable().optional(),
  notes: z.string().nullable().optional(),
  taskName: z.string().optional(),
  lat: z.number().nullable().optional(),
  lng: z.number().nullable().optional(),
  addressName: z.string().nullable().optional(),
  mapLink: z.string().nullable().optional(),
  startedAt: z.string().nullable().optional(),
  endedAt: z.string().nullable().optional(),
  workDurationMinutes: z.number().nullable().optional(),
  tasks: z.array(attendanceTaskSchema).optional(),
  user: userRecordSchema.partial().optional(),
  office: officeOptionSchema.nullable().optional(),
})

export const paginatedUsersSchema = z.object({
  data: z.array(userRecordSchema),
  page: z.number(),
  limit: z.number(),
  total: z.number(),
  totalPages: z.number(),
})

export const paginatedDepartmentsSchema = z.object({
  data: z.array(departmentRecordSchema),
  page: z.number(),
  limit: z.number(),
  total: z.number(),
  totalPages: z.number(),
})

export const paginatedOfficesSchema = z.object({
  data: z.array(officeRecordSchema),
  page: z.number(),
  limit: z.number(),
  total: z.number(),
  totalPages: z.number(),
})

export const paginatedAttendanceSchema = z.object({
  data: z.array(attendanceRecordSchema),
  page: z.number(),
  limit: z.number(),
  total: z.number(),
  totalPages: z.number(),
})

export const attendanceUserItemSchema = z.object({
  user: userRecordSchema.partial().extend({
    id: z.number(),
    fullName: z.string(),
    employeeCode: z.string().optional(),
  }),
  from: z.string().optional(),
  to: z.string().optional(),
  absentFrom: z.string().optional(),
  absentTo: z.string().optional(),
  absentDays: z.array(z.string()).optional(),
  absentCount: z.number().optional(),
  isAbsent: z.boolean().optional(),
  attendance: z.array(attendanceRecordSchema),
})

export const paginatedAttendanceUsersSchema = z.object({
  data: z.array(attendanceUserItemSchema),
  page: z.number(),
  limit: z.number(),
  total: z.number(),
  totalPages: z.number(),
})

export const profileSchema = userRecordSchema.omit({
  department: true,
  office: true,
  createdAt: true,
  updatedAt: true,
})

export const securityLogAttemptSchema = z.object({
  device: z.string().nullable().optional(),
  time: z.string().optional(),
  ip: z.string().nullable().optional(),
  reason: z.string().nullable().optional(),
  action: z.string().nullable().optional(),
  type: z.string().nullable().optional(),
  officeId: z.number().nullable().optional(),
  lat: z.number().nullable().optional(),
  lng: z.number().nullable().optional(),
  ssid: z.string().nullable().optional(),
})

export const deviceSecurityLogSchema = z.object({
  userId: z.number(),
  fullName: z.string(),
  employeeCode: z.string(),
  bindingDevice: z.string().nullable().optional(),
  attempts: z.array(securityLogAttemptSchema),
})

export const attendanceSecurityLogSchema = deviceSecurityLogSchema

/* ---------- Audit logs (who changed what, old → new) ---------- */

export const auditActions = [
  'create',
  'update',
  'delete',
  'restore',
  'activate',
  'deactivate',
  'login',
  'logout',
  'assign',
  'unassign',
] as const
export const auditActionSchema = z.enum(auditActions)

export const auditActorTypes = ['user', 'client', 'system'] as const
export const auditActorTypeSchema = z.enum(auditActorTypes)

/** `changes` payload of an update row: per-field `{ from, to }` pairs. */
export const auditChangesDiffSchema = z.record(
  z.string(),
  z.object({ from: z.unknown(), to: z.unknown() }).loose(),
)

/**
 * Backend `changes` payload (internal keys already stripped server-side).
 * Two conventions are handled — the live one first:
 *  - live:  { before: {…}, after: {…} } snapshots (create rows carry only `after`)
 *  - spec:  { changes: { field: { from, to }, … } } diffs and { entity: {…} } snapshots
 *  - login/logout rows carry flat metadata, e.g. { role: "ADMIN" }
 *  - self-service rows also carry { self: true }
 */
export const auditChangesSchema = z
  .object({
    changes: auditChangesDiffSchema.optional(),
    entity: z.record(z.string(), z.unknown()).optional(),
    before: z.record(z.string(), z.unknown()).optional(),
    after: z.record(z.string(), z.unknown()).optional(),
    self: z.boolean().optional(),
  })
  .loose()
  .nullable()

export const auditLogSchema = z.object({
  id: z.string(),
  createdAt: z.string(),
  // Tolerant on read: unknown future action values render with a neutral badge.
  action: z.string(),
  /** Display name from the backend, e.g. "Users", "Offices". */
  module: z.string(),
  actor: z
    .object({
      id: z.number().nullable(),
      type: auditActorTypeSchema,
      name: z.string(),
      role: z.string().nullable(),
    })
    .nullable(),
  target: z
    .object({
      id: z.string().nullable(),
      type: z.string().nullable(),
      label: z.string().nullable(),
      subtitle: z.string().nullable(),
    })
    .nullable(),
  changes: auditChangesSchema,
  ipAddress: z.string().nullable(),
  userAgent: z.string().nullable(),
})

export const listAuditLogsParamsSchema = z.object({
  page: z.number().int().positive().optional(),
  limit: z.number().int().positive().max(500).optional(),
  action: auditActionSchema.optional(),
  /** Alias of entityType on the backend (e.g. "user", "food_order"). */
  module: z.string().trim().min(1).optional(),
  actorId: z.number().int().positive().optional(),
  actorType: auditActorTypeSchema.optional(),
  entityId: z.string().trim().min(1).optional(),
  startDate: z.string().trim().min(1).optional(),
  endDate: z.string().trim().min(1).optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
})

export type Role = z.infer<typeof roleSchema>
export type RoleRecord = z.infer<typeof roleRecordSchema>
export type CreateRoleInput = z.infer<typeof createRoleSchema>
export type UpdateRoleInput = z.infer<typeof updateRoleSchema>
export type ListRolesParams = z.infer<typeof listRolesParamsSchema>
export type PaginatedRoles = z.infer<typeof paginatedRolesSchema>
export type RoleOption = { id: number; name: string; permissionCount?: number }
export type LoginInput = z.infer<typeof loginSchema>
export type RegisterUserInput = z.infer<typeof registerUserSchema>
export type UpdateUserInput = z.infer<typeof updateUserSchema>
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>
export type ListUsersParams = z.infer<typeof listUsersParamsSchema>
export type UserRecord = z.infer<typeof userRecordSchema>
export type PaginatedUsers = z.infer<typeof paginatedUsersSchema>
export type Profile = z.infer<typeof profileSchema>
export type DepartmentOption = z.infer<typeof departmentOptionSchema>
export type OfficeOption = z.infer<typeof officeOptionSchema>
export type CreateDepartmentInput = z.infer<typeof createDepartmentSchema>
export type UpdateDepartmentInput = z.infer<typeof updateDepartmentSchema>
export type ListDepartmentsParams = z.infer<typeof listDepartmentsParamsSchema>
export type UnassignedPerson = z.infer<typeof unassignedPersonSchema>
export type DepartmentRecord = z.infer<typeof departmentRecordSchema>
export type PaginatedDepartments = z.infer<typeof paginatedDepartmentsSchema>
export type CreateOfficeInput = z.infer<typeof createOfficeSchema>
export type UpdateOfficeInput = z.infer<typeof updateOfficeSchema>
export type ListOfficesParams = z.infer<typeof listOfficesParamsSchema>
export type OfficeRecord = z.infer<typeof officeRecordSchema>
export type PaginatedOffices = z.infer<typeof paginatedOfficesSchema>
export type ListAttendanceParams = z.infer<typeof listAttendanceParamsSchema>
export type ListAttendanceUsersParams = z.infer<typeof listAttendanceUsersParamsSchema>
export type ExportAttendanceExcelParams = z.infer<typeof exportAttendanceExcelParamsSchema>
export type UpdateFieldTaskInput = z.infer<typeof updateFieldTaskSchema>
export type EndFieldTaskInput = z.infer<typeof endFieldTaskSchema>
export type AttendanceTask = z.infer<typeof attendanceTaskSchema>
export type AttendanceRecord = z.infer<typeof attendanceRecordSchema>
export type AttendanceUserItem = z.infer<typeof attendanceUserItemSchema>
export type PaginatedAttendance = z.infer<typeof paginatedAttendanceSchema>
export type PaginatedAttendanceUsers = z.infer<typeof paginatedAttendanceUsersSchema>
export type DayStatus = z.infer<typeof dayStatusSchema>
export type JustificationStatus = z.infer<typeof justificationStatusSchema>
export type AttendanceType = z.infer<typeof attendanceTypeSchema>
export type AttendanceUserStatus = z.infer<typeof attendanceUserStatusSchema>
export type SecurityLogAttempt = z.infer<typeof securityLogAttemptSchema>
export type DeviceSecurityLog = z.infer<typeof deviceSecurityLogSchema>
export type AttendanceSecurityLog = z.infer<typeof attendanceSecurityLogSchema>
export type AuditAction = z.infer<typeof auditActionSchema>
export type AuditActorType = z.infer<typeof auditActorTypeSchema>
export type AuditChanges = z.infer<typeof auditChangesSchema>
export type AuditChangesDiff = z.infer<typeof auditChangesDiffSchema>
export type AuditLog = z.infer<typeof auditLogSchema>
export type ListAuditLogsParams = z.infer<typeof listAuditLogsParamsSchema>
/** Flat pagination shape, same as PaginatedUsers and friends. */
export type PaginatedAuditLogs = {
  data: AuditLog[]
  page: number
  limit: number
  total: number
  totalPages: number
  hasNext: boolean
  hasPrev: boolean
}

/** Collect first Zod issue messages as Arabic-friendly list. */
export function zodErrorMessage(error: z.ZodError): string {
  return error.issues.map((issue) => issue.message).join(' • ') || 'البيانات غير صالحة.'
}

export function parseOrThrow<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data)
  if (!result.success) throw new Error(zodErrorMessage(result.error))
  return result.data
}
