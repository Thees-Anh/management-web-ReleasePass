// ASSUMPTION: web/docs/API_ASSUMPTIONS.md, kiểu dữ liệu cơ sở.
export type Role = 'DEVELOPER' | 'APPROVER' | 'OPERATOR' | 'AUDITOR'
export type Membership = { project_id: string; project_name: string; role: Role }
export type Me = { id: string; username: string; active: boolean; is_admin: boolean; memberships: Membership[] }
export type Project = { id: string; name: string }
export type LoginResponse = { token: string; expires_at: number }
export type Environment = { id: string; project_id: string; name: string }
export type Device = { id: string; environment_id: string; name: string; serial: string; runner_id: string | null }

export const requestLabels = {
  DRAFT: 'Bản nháp',
  PENDING_APPROVAL: 'Chờ duyệt',
  PARTIALLY_APPROVED: 'Duyệt một phần',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Từ chối',
  WITHDRAWN: 'Đã rút',
} as const
export type RequestStatus = keyof typeof requestLabels
export type ReleaseRequest = {
  id: string; release_id: string; project_id: string; artifact_id: string; environment_id: string
  device_id: string; requester_id: string; approver_id: string | null; action: 'RELEASE' | 'ROLLBACK'
  approver_ids?: string[]; approval_group_id?: string | null; approval_round_invalidated?: boolean; signed_approver_ids?: string[]
  reason: string; status: RequestStatus; revision: number; target_deployment_id: string | null
  base_deployment_id: string | null; created_at: number; updated_at: number
}
export type Approval = {
  status: 'ISSUED' | 'CONSUMED' | 'REVOKED' | 'EXPIRED' | 'INVALIDATED'
  effective: boolean
}
export const jobLabels = {
  PREPARED: 'Đã chuẩn bị', STARTED: 'Đang triển khai', SUCCEEDED: 'Thành công',
  FAILED: 'Thất bại', UNKNOWN: 'Cần đối soát', CANCELLED: 'Đã hủy',
} as const
export type Job = {
  id: string; request_id: string; approval_id: string | null; device_id: string; runner_id: string
  approval_group_id?: string | null
  prepared_by: string; status: keyof typeof jobLabels; installed_sha256: string | null
  observed_version_code: string | null; prepared_at: number; started_at: number | null
  finished_at: number | null; reason: string | null
}
export type DeviceDeployments = { current_deployment_id: string | null; jobs: Job[] }
export type Card = {
  id: string; owner_id: string; status: 'ACTIVE' | 'REVOKED'; revoked_at: number | null
  revoked_reason: string | null; revocation_synced_to_card_at: number | null
  key_version: number; fingerprint: string; key_validity_days: number; pin_validity_days: number
  key_status: 'VALID' | 'EXPIRING' | 'EXPIRED'; pin_status: 'VALID' | 'EXPIRING' | 'EXPIRED'
  key_expires_at: number; pin_expires_at: number; pin_changed_at: number | null; last_sign_counter: string
}
