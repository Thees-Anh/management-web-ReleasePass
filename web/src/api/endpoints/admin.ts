import { apiJson, apiRequest } from '@/api/client'
import { mutationOptions, type MutationIntent } from '@/api/idempotency'
import type { ApkPolicy, AuditEvent, CardKey, Runner, RunnerToken, User, UserDetail, GrantListPage, WorkSummary } from '@/types/admin'
import type { Card, Device, Environment, Project, Role } from '@/types/phase-one'
import type { Member } from '@/types/phase-two'

import type { components } from '@/types/generated/api'

const segment = encodeURIComponent
function write<T>(path: string, json: unknown, method = 'POST') {
  return apiJson<T>(path, { method, json })
}
function create<T>(path: string, intent: MutationIntent) {
  return apiJson<T>(path, { method: 'POST', ...mutationOptions(intent) })
}

export const adminApi = {
  users: (signal: AbortSignal, query = new URLSearchParams()) => apiJson<User[]>(`/users?${query}`, { signal }),
  user: (id: string, signal: AbortSignal) => apiJson<UserDetail>(`/users/${segment(id)}`, { signal }),
  grants: (query: URLSearchParams, signal: AbortSignal) => apiJson<GrantListPage>(`/quota-grants?${query}`, { signal }),
  workSummary: (id: string, signal: AbortSignal) => apiJson<WorkSummary>(`/projects/${segment(id)}/work-summary`, { signal }),
  createUser: (username: string, password: string) => write<User>('/users', { username, password }),
  userState: (id: string, active: boolean) => write<User>(`/users/${segment(id)}/state`, { active }),
  createProject: (name: string) => write<Project>('/projects', { name }),
  assign: (id: string, user_id: string, role: Role) => write<Member>(`/projects/${segment(id)}/members`, { user_id, role }),
  remove: (id: string, userId: string, role: Role) => apiRequest(`/projects/${segment(id)}/members/${segment(userId)}/${role}`, { method: 'DELETE' }),
  policy: (id: string, signal: AbortSignal) => apiJson<ApkPolicy>(`/projects/${segment(id)}/apk-policy`, { signal }),
  savePolicy: (id: string, json: Omit<ApkPolicy, 'version'> & { expected_version?: number }) =>
    write<ApkPolicy>(`/projects/${segment(id)}/apk-policy`, json, 'PUT'),
  createEnvironment: (id: string, intent: MutationIntent) => create<Environment>(`/projects/${segment(id)}/environments`, intent),
  createDevice: (id: string, intent: MutationIntent) => create<Device>(`/environments/${segment(id)}/devices`, intent),
  runners: (signal: AbortSignal) => apiJson<Runner[]>('/runners', { signal }),
  createRunner: (intent: MutationIntent) => apiJson<RunnerToken>('/runners', {
    method: 'POST', ...mutationOptions(intent), cache: 'no-store',
  }),
  bindRunner: (id: string, runner_id: string) => write<Device>(`/devices/${segment(id)}/runner`, { runner_id }),
  activeCards: (signal: AbortSignal) => apiJson<components['schemas']['CardRegistryItem'][]>('/cards?status=ACTIVE', { signal }),
  card: (id: string, signal: AbortSignal) => apiJson<Card>(`/cards/${segment(id)}`, { signal }),
  keys: (id: string, signal: AbortSignal) => apiJson<CardKey[]>(`/cards/${segment(id)}/keys`, { signal }),
  revokeCard: (id: string, reason: string) => write<Card>(`/cards/${segment(id)}/revoke`, { reason }),
  cardPolicy: (id: string, kind: 'rotation' | 'pin', days: number) =>
    write<Card>(`/cards/${segment(id)}/${kind}-policy`, kind === 'rotation' ? { key_validity_days: days } : { pin_validity_days: days }),
  audit: (limit: number, signal: AbortSignal) => apiJson<AuditEvent[]>(`/audit-events?limit=${limit}`, { signal }),
}
