import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import type { Verification } from '@/types/extended'
import { VerificationResult } from './EvidencePages'

afterEach(cleanup)

it('shows a valid signature even when approval eligibility fails', () => {
  const passed = { ok: true, reason: null }
  const result: Verification = {
    checked_at: 1, can_deploy: false, evidence: [],
    signature_valid: passed, descriptor_matches_request: passed, artifact_hash_valid: passed,
    quorum_met: passed, card_key_pin_valid: passed, project_frozen: passed,
    approval_status: { ok: false, reason: 'Lượt duyệt đã được sử dụng.' },
  }
  const client = new QueryClient()
  render(<QueryClientProvider client={client}>
    <VerificationResult result={result} title="Kiểm chứng" />
  </QueryClientProvider>)

  expect(screen.getByText('Chữ ký hợp lệ', { exact: true })).toBeVisible()
  expect(screen.getByText('Chưa đủ điều kiện triển khai', { exact: true })).toBeVisible()
  expect(screen.getByText('Lượt duyệt đã được sử dụng.')).toBeVisible()
  expect(screen.getByText('Chi tiết kỹ thuật')).toBeVisible()
})
