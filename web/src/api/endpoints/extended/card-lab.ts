import { apiJson, apiRequest } from '@/api/client'
import type { Profile, ProfileFields, ProfilePhoto } from '../cards'

// ASSUMPTION: Enrollment profile staging and Oracle metadata are dev fixtures until a real contract exists.
export type InitialProfile = ProfileFields & { employee_code: string; photo: ProfilePhoto | null }
export type LabCardProfile = { profile: Profile; oracle_name: string }
export type LabEnrollmentResult = { profile_saved: boolean; photo_status: 'saved' | 'failed' | 'omitted'; oracle_name: string }

const id = encodeURIComponent
export const cardLabApi = {
  images: (signal: AbortSignal) => apiJson<Record<string, string>>('/mock-bridge/images', { signal }),
  profile: (card: string, signal: AbortSignal) =>
    apiJson<LabCardProfile>(`/mock-bridge/cards/${id(card)}/profile`, { signal, cache: 'no-store' }),
  stage: (operation: string, json: InitialProfile) =>
    apiRequest(`/mock-bridge/enrollments/${id(operation)}/profile`, { method: 'PUT', json }),
  result: (operation: string, signal: AbortSignal) =>
    apiJson<LabEnrollmentResult>(`/mock-bridge/enrollments/${id(operation)}/result`, { signal }),
  authorizeConsent: (change: string) =>
    apiRequest(`/mock-bridge/profile-changes/${id(change)}/authorize`, { method: 'POST' }),
}
