import { apiJson } from '@/api/client'
import { mutationOptions, type MutationIntent } from '@/api/idempotency'
import { uploadTransport } from '@/api/upload-transport'
import type { ReleaseRequest } from '@/types/phase-one'
import type { Artifact } from '@/types/phase-two'

// ASSUMPTION: web/docs/API_ASSUMPTIONS.md, mutations đánh dấu K ở mục 4.
export type RequestAction = 'submit' | 'withdraw' | 'resubmit'

export const developerApi = {
  upload: (projectId: string, intent: MutationIntent, onProgress: (percent: number) => void) =>
    apiJson<Artifact>(`/artifacts?${new URLSearchParams({ project_id: projectId })}`, {
      method: 'POST', ...mutationOptions(intent), transport: uploadTransport(onProgress),
    }),
  create: (intent: MutationIntent) =>
    apiJson<ReleaseRequest>('/release-requests', { method: 'POST', ...mutationOptions(intent) }),
  update: (id: string, intent: MutationIntent) =>
    apiJson<ReleaseRequest>(`/release-requests/${encodeURIComponent(id)}`, { method: 'PUT', ...mutationOptions(intent) }),
  action: (id: string, action: RequestAction, intent: MutationIntent) =>
    apiJson<ReleaseRequest>(`/release-requests/${encodeURIComponent(id)}/${action}`, { method: 'POST', ...mutationOptions(intent) }),
  rollback: (intent: MutationIntent) =>
    apiJson<ReleaseRequest>('/rollback-requests', { method: 'POST', ...mutationOptions(intent) }),
}
