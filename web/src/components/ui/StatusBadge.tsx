import { AlertCircle, CheckCircle2, Clock, Info } from 'lucide-react'
import { jobLabels, requestLabels } from '@/types/phase-one'

const labels = {
  ...requestLabels, ...jobLabels,
  ISSUED: 'Đã cấp', CARD_ISSUED: 'Đã cấp thẻ', CONSUMED: 'Đã sử dụng', REVOKED: 'Đã thu hồi',
  EXPIRED: 'Hết hạn', INVALIDATED: 'Mất hiệu lực', ACTIVE: 'Đang hoạt động', VALID: 'Còn hạn', EXPIRING: 'Sắp hết hạn',
  CONNECTED: 'Đã kết nối thẻ', PIN_VERIFIED: 'Đã xác thực PIN', IN_READER: 'Đang trong đầu đọc',
  SIGNATURE_VALID: 'Chữ ký hợp lệ', DEPLOYABLE: 'Đủ điều kiện triển khai',
  GRANT_PENDING: 'Khoản cấp chờ nhận', GRANT_ACCEPTED: 'Đã nhận hạn mức',
  UNKNOWN: 'Chưa xác định kết quả',
} as const

type Status = keyof typeof labels
const tones = {
  success: { icon: CheckCircle2, classes: 'bg-success-soft text-success' },
  info: { icon: Info, classes: 'bg-info-soft text-info' },
  warning: { icon: Clock, classes: 'bg-warning-soft text-warning' },
  danger: { icon: AlertCircle, classes: 'bg-danger-soft text-danger' },
  neutral: { icon: Info, classes: 'bg-surface-subtle text-text-secondary' },
}
const statusTones: Partial<Record<Status, keyof typeof tones>> = {
  APPROVED: 'success', SUCCEEDED: 'success', ISSUED: 'success', CARD_ISSUED: 'success', ACTIVE: 'success', VALID: 'success',
  PIN_VERIFIED: 'success', SIGNATURE_VALID: 'success', DEPLOYABLE: 'success', GRANT_ACCEPTED: 'success',
  PENDING_APPROVAL: 'info', PARTIALLY_APPROVED: 'info', PREPARED: 'info', STARTED: 'info',
  CONNECTED: 'info', IN_READER: 'info', GRANT_PENDING: 'info', EXPIRING: 'warning', UNKNOWN: 'warning',
  REJECTED: 'danger', FAILED: 'danger', REVOKED: 'danger', EXPIRED: 'danger', INVALIDATED: 'danger',
}

export function StatusBadge({ status }: { status: Status }) {
  const { icon: Icon, classes } = tones[statusTones[status] ?? 'neutral']
  return <span className={`inline-flex max-w-full items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold ${classes}`}>
    <Icon size={16} className="shrink-0" aria-hidden="true" />{labels[status]}
  </span>
}
