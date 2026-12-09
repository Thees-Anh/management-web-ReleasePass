import type { components } from '@/types/generated/api'
import { apiJson, apiRequest } from '@/api/client'
import { mutationOptions, type MutationIntent } from '@/api/idempotency'
import type { ApprovalGroup, ApprovalPolicy, Comparison, Grant, GrantPage, Profile, Quota, ReleaseControl, TransactionPage, Verification } from '@/types/extended'
import type { Job, ReleaseRequest } from '@/types/phase-one'

const id = encodeURIComponent
function get<T>(path: string, signal: AbortSignal) { return apiJson<T>(path, { signal }) }
function write<T>(path: string, intent: MutationIntent, method = 'POST') {
  return apiJson<T>(path, { method, ...mutationOptions(intent) })
}

export const extendedApi = {
  profile: (signal: AbortSignal) => get<Profile>('/me/profile', signal),
  photo: async (signal: AbortSignal) => (await apiRequest('/me/profile/photo', { signal, cache: 'no-store' })).blob(),
  quota: (signal: AbortSignal) => get<Quota>('/me/quota', signal),
  myGrants: (signal: AbortSignal) => get<components['schemas']['GrantListItem'][]>('/me/quota-grants', signal),
  grants: (card: string, query: URLSearchParams, signal: AbortSignal) => get<GrantPage>(`/cards/${id(card)}/quota-grants?${query}`, signal),
  transactions: (query: URLSearchParams, signal: AbortSignal) => get<TransactionPage>(`/me/quota-transactions?${query}`, signal),
  createGrant: (card: string, intent: MutationIntent) => write<Grant>(`/cards/${id(card)}/quota-grants`, intent),
  cancelGrant: (grant: string, intent: MutationIntent) => write<Grant>(`/quota-grants/${id(grant)}/cancel`, intent),
  comparison: (request: string, signal: AbortSignal) => get<Comparison>(`/release-requests/${id(request)}/comparison`, signal),
  verification: (request: string, signal: AbortSignal) => get<Verification>(`/release-requests/${id(request)}/verification`, signal),
  testVerification: (request: string, intent: MutationIntent) => write<Verification>(`/release-requests/${id(request)}/verification-tests`, intent),
  policy: (project: string, signal: AbortSignal) => get<ApprovalPolicy>(`/projects/${id(project)}/approval-policy`, signal),
  savePolicy: (project: string, intent: MutationIntent) => write<ApprovalPolicy>(`/projects/${id(project)}/approval-policy`, intent, 'PUT'),
  control: (project: string, signal: AbortSignal) => get<ReleaseControl>(`/projects/${id(project)}/release-control`, signal),
  freeze: (project: string, frozen: boolean, intent: MutationIntent) => write<ReleaseControl>(`/projects/${id(project)}/${frozen ? 'freeze' : 'unfreeze'}`, intent),
  group: (request: string, signal: AbortSignal) => get<ApprovalGroup>(`/release-requests/${id(request)}/approval-group`, signal),
  create: (intent: MutationIntent) => write<ReleaseRequest>('/v2/release-requests', intent),
  update: (request: string, intent: MutationIntent) => write<ReleaseRequest>(`/v2/release-requests/${id(request)}`, intent, 'PUT'),
  rollback: (intent: MutationIntent) => write<ReleaseRequest>('/v2/rollback-requests', intent),
  prepare: (intent: MutationIntent) => write<Job>('/v2/deployments/prepare', intent),
}
