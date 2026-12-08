import type { components } from './generated/api'

type Schemas = components['schemas']

export type User = Schemas['UserView']
export type UserDetail = Schemas['UserDetail']
export type GrantListPage = Schemas['GrantListPage']
export type WorkSummary = Schemas['ProjectWorkSummary']
export type ApkPolicy = Schemas['PolicyView']
export type Runner = Schemas['RunnerView']
export type RunnerToken = Schemas['RunnerTokenView']
export type CardKey = Schemas['CardKeyView']
export type AuditEvent = Schemas['AuditView']
