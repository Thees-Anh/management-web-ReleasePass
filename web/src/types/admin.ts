import type { components } from './generated/api'

type Schemas = components['schemas']

export type User = Schemas['UserView']
export type ApkPolicy = Schemas['PolicyView']
export type Runner = Schemas['RunnerView']
export type RunnerToken = Schemas['RunnerTokenView']
export type CardKey = Schemas['CardKeyView']
export type AuditEvent = Schemas['AuditView']
