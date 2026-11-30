import { apiJson } from '@/api/client'
import { mutationOptions, type MutationIntent } from '@/api/idempotency'
import type { Job, ReleaseRequest } from '@/types/phase-one'
import type { ApprovalRecord } from '@/types/phase-two'

// ASSUMPTION: web/docs/API_ASSUMPTIONS.md, mục 4.
const segment = encodeURIComponent
export const handoffApi = {
  reject: (id: string, intent: MutationIntent) =>
    apiJson<ReleaseRequest>(`/release-requests/${segment(id)}/reject`, { method: 'POST', ...mutationOptions(intent) }),
  prepare: (intent: MutationIntent) =>
    apiJson<Job>('/deployments/prepare', { method: 'POST', ...mutationOptions(intent) }),
  deployment: (id: string, signal: AbortSignal) =>
    apiJson<Job>(`/deployments/${segment(id)}`, { signal }),
  revoke: (id: string, reason: string) =>
    apiJson<ApprovalRecord>(`/approvals/${segment(id)}/emergency-revoke`, { method: 'POST', json: { reason } }),
  markUnknown: (id: string, reason: string) =>
    apiJson<Job>(`/deployments/${segment(id)}/mark-unknown`, { method: 'POST', json: { reason } }),
}
