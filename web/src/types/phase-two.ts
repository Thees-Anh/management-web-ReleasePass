import type { Approval, Job, ReleaseRequest, Role } from './phase-one'

// ASSUMPTION: web/docs/API_ASSUMPTIONS.md, kiểu dữ liệu cơ sở.
export type Artifact = {
  id: string; project_id: string; sha256: string; size: number; package_name: string
  version_name: string; version_code: string; certificate_sha256: string; permissions: string[]
  min_sdk: number | null; target_sdk: number | null; uploaded_by: string; created_at: number
}
export type Member = { id: string; username: string; display_name: string | null; roles: Role[] }
export type ApprovalRecord = Approval & {
  id: string; request_id: string; revision: number; approver_id: string; card_id: string
  key_version: number; descriptor_hash: string; sign_counter: string; signature_hex: string
  issued_at: number; expires_at: number; revoked_reason: string | null; revoked_by: string | null
  effective_reasons: string[]
}
export type Revocation = {
  id: string; approval_id: string; actor_id: string; reason: string; created_at: number
}
export type History = { requests: ReleaseRequest[]; approvals: ApprovalRecord[]; deployments: Job[]; revocations: Revocation[] }
export type Receipt = {
  id: string; card_id: string; key_version: number; descriptor_hash: string
  sign_counter: string; signature_hex: string; archived_at: number
}
export type OffsetPage<T> = { items: T[]; offset: number; limit: number; total: number }
