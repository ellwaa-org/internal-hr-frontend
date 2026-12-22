import type { ComplaintKind, ComplaintStatus } from '@/lib/api'

export const KIND_LABEL: Record<ComplaintKind, string> = {
  absence: 'غياب غير صحيح',
  late: 'تأخير أو انصراف مبكر',
  salary: 'خصم زائد في المرتب',
  other: 'أخرى',
}

export const STATUS: Record<ComplaintStatus, { label: string; className: string }> = {
  pending_department: { label: 'بانتظار مسؤول الإدارة', className: 'bg-warning-soft text-warning' },
  pending_hr: { label: 'بانتظار الموارد البشرية', className: 'bg-info-soft text-info' },
  accepted: { label: 'مقبول', className: 'bg-success-soft text-success' },
  partially_accepted: { label: 'مقبول جزئيًا', className: 'bg-success-soft text-success' },
  rejected: { label: 'مرفوض', className: 'bg-danger-soft text-danger' },
}
