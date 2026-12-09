import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { accounts } from '@/mocks/seed'
import { ControlPage } from './ControlPage'
import { ComparisonPage, VerificationPage } from './EvidencePages'
import { MyQuotaPage } from './QuotaPages'
import { QuotaGrantsPage } from '@/features/admin/QuotaGrantsPage'

vi.mock('@/config/features', () => ({
  isMockMode: false,
  verificationLab: false,
  features: { quota: false, quotaGrants: false, apkCompare: false,
    verification: false, dualApproval: false, releaseFreeze: false },
}))

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('does not fetch extended data when the feature flags are off', () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  render(<>
    <MyQuotaPage user={accounts[0]} /><QuotaGrantsPage />
    <ComparisonPage requestId="request" /><VerificationPage requestId="request" /><ControlPage projectId="project" />
  </>)
  expect(screen.getAllByText('Chức năng cần backend hỗ trợ.')).toHaveLength(5)
  expect(fetch).not.toHaveBeenCalled()
})
