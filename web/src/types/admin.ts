import type { Me } from './phase-one'
// ASSUMPTION: web/docs/API_ASSUMPTIONS.md, mục 4 và 8.
export type User = Pick<Me, 'id' | 'username' | 'active' | 'is_admin'>
export type ApkPolicy = { package_name: string; certificate_sha256: string; version: number }
export type Runner = { id: string; name: string; active: boolean; created_at: number; last_seen_at: number | null }
export type CardKey = { card_id: string; key_version: number; public_key_hex: string; fingerprint: string; valid_from: number; expires_at: number }
export type AuditEvent = { id: string; actor: string; action: string; entity_type: string; entity_id: string; project_id: string | null; correlation_id: string; created_at: number; payload: Record<string, unknown> }
