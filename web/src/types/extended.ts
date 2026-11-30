import type { Artifact } from './phase-two'

// ASSUMPTION: web/docs/API_ASSUMPTIONS.md, mục 13.
export type Profile = {
  employee_code: string; display_name: string; department: string | null; job_title: string | null
  email: string | null; card_id: string; profile_version: number; synced_at: number | null
  photo_sha256: string | null; photo_content_type: 'image/jpeg' | 'image/png' | null
  card_status: 'ACTIVE' | 'REVOKED'
}
export type Quota = {
  card_id: string; balance: string; as_of: number; pending_transactions: number
  sync_status: 'SYNCED' | 'PENDING_RECONCILIATION'
}
export const grantLabels = {
  PENDING_ACCEPTANCE: 'Chờ nhận', CLAIMING: 'Đang nhận', ACCEPTED: 'Đã nhận',
  PENDING_RECONCILIATION: 'Chờ đối soát', EXPIRED: 'Hết hạn', CANCELLED: 'Đã hủy',
} as const
export type Grant = {
  id: string; card_id: string; owner_id: string; granted_by: string; amount: string; reason: string
  claim_expires_at: number; created_at: number; accepted_at: number | null; status: keyof typeof grantLabels
  version: number; operation_id: string | null
}
export type Transaction = {
  transaction_id: string; type: 'GRANT_RECEIVED' | 'APPROVAL_SPENT'; card_id: string; owner_id: string
  granted_by: string | null; project_id: string | null; request_id: string | null; revision: number | null
  decision: 'RELEASE' | 'ROLLBACK' | null; delta: string; balance_before: string; balance_after: string
  grant_id: string | null; operation_id: string; key_version: number; sign_counter: string; created_at: number
  status: 'RECONCILED' | 'PENDING_RECONCILIATION'; descriptor_hash: string; signature_hex: string
}
export type CursorPage<T> = { items: T[]; next_cursor: string | null }
export type Comparison = {
  base_deployment_id: string | null; baseline: Artifact | null; proposed: Artifact
  permissions_added: string[]; permissions_removed: string[]; policy_warnings: string[]; comparison_version: string
}
export const verificationLabels = {
  signature_valid: 'Chữ ký ECDSA', descriptor_matches_request: 'Descriptor khớp yêu cầu',
  artifact_hash_valid: 'SHA-256 của APK', quorum_met: 'Đủ số người duyệt',
  card_key_pin_valid: 'Thẻ, khóa, PIN và quyền', approval_status: 'Hiệu lực lượt duyệt',
  project_frozen: 'Khóa phát hành',
}
export type Check = { ok: boolean; reason: string | null }
export type Verification = Record<keyof typeof verificationLabels, Check> & {
  checked_at: number; can_deploy: boolean
  evidence: { descriptor: Record<string, unknown>; descriptor_hash: string; artifact_sha256: string
    key_version: number; fingerprint: string; sign_counter: string; signature_hex: string }[]
}
export type ApprovalPolicy = { project_id: string; policy_version: number; environments: { environment_id: string; required_approvals: 1 | 2 }[] }
export type ApprovalGroup = {
  id: string; request_id: string; revision: number; required_count: 1 | 2; signed_count: number; policy_hash: string
  status: 'PENDING' | 'PARTIALLY_APPROVED' | 'APPROVED' | 'CONSUMED' | 'INVALIDATED'
  members: { approver_id: string; approval_id: string | null; expires_at: number | null }[]
  effective: boolean; effective_reasons: string[]
}
export type ReleaseControl = {
  project_id: string; frozen: boolean; version: number; reason: string | null; changed_by: string | null; changed_by_username?: string; changed_at: number | null
}
