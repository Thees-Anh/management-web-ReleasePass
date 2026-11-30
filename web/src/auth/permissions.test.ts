import { describe, expect, it } from 'vitest'
import { accounts, projects, requests } from '@/mocks/seed'
import * as access from './permissions'

const [admin, dev, approver, otherApprover, operator, auditor, multi, adminApprover] = accounts
const [project, other] = projects
const draft = requests[1]
const pending = requests[0]

describe('project permissions', () => {
  it.each(accounts.map((account) => [account.username, account] as const))('%s can read and export P1', (_, user) => {
    expect(access.canReadProject(user, project.id)).toBe(true)
    expect(access.canExportHistory(user, project.id)).toBe(true)
    expect(access.canReadProject(user, other.id)).toBe(user.is_admin || user === multi)
    expect(access.canUploadArtifact(user, project.id)).toBe(user === dev || user === multi)
    expect(access.canCreateRequest(user, project.id)).toBe(user === dev || user === multi)
    expect(access.canCreateRollback(user, project.id)).toBe(user === dev || user === multi)
    expect(access.canPrepare(user, project.id, { status: 'ISSUED', effective: true })).toBe(user === operator)
    expect(access.canReadAudit(user)).toBe(user.is_admin)
    expect(access.canManageUsers(user)).toBe(user.is_admin)
    expect(access.canManageProjects(user)).toBe(user.is_admin)
    expect(access.canManageEnvironment(user)).toBe(user.is_admin)
    expect(access.canManageCards(user)).toBe(user.is_admin)
    expect(access.canReadCard(user, approver.id)).toBe(user.is_admin || user === approver)
  })

  it('scopes roles independently by project and blocks inactive accounts', () => {
    expect(access.hasProjectRole(multi, project.id, 'APPROVER')).toBe(false)
    expect(access.hasProjectRole(multi, other.id, 'APPROVER')).toBe(true)
    expect(access.canUploadArtifact(multi, other.id)).toBe(false)
    expect(access.canReadProject({ ...admin, active: false }, project.id)).toBe(false)
    expect(access.canManageUsers({ ...admin, active: false })).toBe(false)
    expect(access.hasAnyProjectRole({ ...adminApprover, active: false }, 'APPROVER')).toBe(false)
    expect(access.canReadCard(auditor, approver.id)).toBe(false)
  })

  it('checks ownership, role and request states for developer actions', () => {
    for (const check of [access.canEditDraft, access.canSubmit]) {
      expect(check(dev, draft)).toBe(true)
      expect(check(dev, pending)).toBe(false)
      expect(check(multi, draft)).toBe(false)
      expect(check(admin, { ...draft, requester_id: admin.id })).toBe(false)
    }
    expect(access.canWithdraw(dev, draft)).toBe(true)
    expect(access.canWithdraw(dev, pending)).toBe(true)
    expect(access.canWithdraw(dev, { ...pending, status: 'APPROVED' })).toBe(false)
    expect(access.canWithdraw(multi, pending)).toBe(false)
    expect(access.canResubmit(dev, { ...pending, status: 'APPROVED' }, false)).toBe(true)
    expect(access.canResubmit(dev, { ...pending, status: 'APPROVED' }, true)).toBe(false)
    expect(access.canResubmit(dev, pending, false)).toBe(false)
  })

  it('requires the assigned approver and forbids self-approval', () => {
    for (const check of [access.canReject, access.canSign]) {
      expect(check(approver, pending)).toBe(true)
      expect(check(otherApprover, pending)).toBe(false)
      expect(check(admin, { ...pending, approver_id: admin.id })).toBe(false)
      expect(check(adminApprover, { ...pending, approver_id: adminApprover.id })).toBe(true)
      expect(check(approver, { ...pending, requester_id: approver.id })).toBe(false)
      expect(check(approver, { ...pending, status: 'APPROVED' })).toBe(false)
    }
  })

  it('applies eligibility and job state at prepare, handoff and administration', () => {
    expect(access.canPrepare(operator, project.id, { status: 'ISSUED', effective: false })).toBe(false)
    expect(access.canPrepare(operator, project.id, { status: 'CONSUMED', effective: false })).toBe(false)
    expect(access.canRunDeployment(operator, project.id, { prepared_by: operator.id, status: 'PREPARED' })).toBe(true)
    expect(access.canRunDeployment(operator, project.id, { prepared_by: dev.id, status: 'PREPARED' })).toBe(false)
    expect(access.canRunDeployment(operator, project.id, { prepared_by: operator.id, status: 'UNKNOWN' })).toBe(true)
    expect(access.canRunDeployment(operator, project.id, { prepared_by: operator.id, status: 'SUCCEEDED' })).toBe(false)
    expect(access.canEmergencyRevoke(admin, { status: 'ISSUED' })).toBe(true)
    expect(access.canEmergencyRevoke(admin, { status: 'CONSUMED' })).toBe(false)
    expect(access.canEmergencyRevoke(operator, { status: 'ISSUED' })).toBe(false)
    expect(access.canMarkUnknown(admin, { status: 'STARTED' })).toBe(true)
    expect(access.canMarkUnknown(admin, { status: 'UNKNOWN' })).toBe(true)
    expect(access.canMarkUnknown(admin, { status: 'SUCCEEDED' })).toBe(false)
    expect(access.canMarkUnknown(operator, { status: 'STARTED' })).toBe(false)
    expect(access.canManageAccountState(admin, admin.id, false)).toBe(false)
    expect(access.canManageAccountState(admin, dev.id, false)).toBe(true)
  })
})
