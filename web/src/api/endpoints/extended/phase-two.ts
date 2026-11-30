import { apiJson, apiRequest } from '@/api/client'
import type { Card } from '@/types/phase-one'
import type { ApprovalRecord, Artifact, History, Member, OffsetPage, Receipt } from '@/types/phase-two'

// ASSUMPTION: web/docs/API_ASSUMPTIONS.md, danh mục mục 4, 8 và 13.
const segment = encodeURIComponent

export const readApi = {
  artifacts: (projectId: string, signal: AbortSignal) =>
    apiJson<Artifact[]>(`/artifacts?${new URLSearchParams({ project_id: projectId })}`, { signal }),
  artifact: (id: string, signal: AbortSignal) => apiJson<Artifact>(`/artifacts/${segment(id)}`, { signal }),
  downloadArtifact: (id: string) => apiRequest(`/artifacts/${segment(id)}/download`),
  members: (projectId: string, signal: AbortSignal) =>
    apiJson<Member[]>(`/projects/${segment(projectId)}/members`, { signal }),
  approvals: (requestId: string, signal: AbortSignal) =>
    apiJson<ApprovalRecord[]>(`/release-requests/${segment(requestId)}/approvals`, { signal }),
  history: (projectId: string, signal: AbortSignal) =>
    apiJson<History>(`/projects/${segment(projectId)}/history`, { signal }),
  downloadHistory: (projectId: string) => apiRequest(`/projects/${segment(projectId)}/history.csv`),
  cards: (signal: AbortSignal) => apiJson<Card[]>('/cards', { signal }),
  receipts: (offset: number, limit: number, signal: AbortSignal) =>
    apiJson<OffsetPage<Receipt>>(`/me/receipt-archives?${new URLSearchParams({
      offset: String(offset), limit: String(limit),
    })}`, { signal }),
}
