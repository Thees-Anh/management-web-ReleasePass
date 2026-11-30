import { useState } from 'react'
import { ApiError } from '@/api/client'
import { extendedApi } from '@/api/endpoints/extended/phase-six'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiRequest } from '@/api/client'
import { useSession } from '@/auth/session-context'
import { ErrorBanner } from '@/components/ErrorBanner'
import type { HandoffKind } from '@/features/handoff/HandoffPanel'

const labels = { grant: 'Mô phỏng app nhận hạn mức', sign: 'Mô phỏng app ký duyệt', revoke: 'Mô phỏng app hủy duyệt', run: 'Mô phỏng app triển khai' }

export default function HandoffSimulator({ kind, id, requiresComparison = false }: { kind: HandoffKind; id: string; requiresComparison?: boolean }) {
  const { maintenance } = useSession()
  const client = useQueryClient()
  const [ack, acknowledge] = useState('')
  const comparison = useQuery({ queryKey: ['comparison', id], enabled: requiresComparison,
    queryFn: ({ signal }) => extendedApi.comparison(id, signal) })
  const current = comparison.data?.comparison_version
  const mutation = useMutation({
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'PROJECT_FROZEN') {
        void client.invalidateQueries({ queryKey: ['release-control'] })
      }
      if (error instanceof ApiError && error.code === 'COMPARISON_STALE') {
        acknowledge('')
        void client.invalidateQueries({ queryKey: ['comparison', id] })
      }
    },
    mutationFn: () => apiRequest(`/mock/handoff/${kind}/${encodeURIComponent(id)}`, { method: 'POST', json: requiresComparison ? { comparison_version: ack, comparison_ack: true } : undefined }),
  })
  return <div className="space-y-2 border-t border-emerald-200 pt-3">
    {requiresComparison && <label className="flex min-h-11 items-center gap-2">
      <input type="checkbox" checked={!!current && ack === current} disabled={!current} onChange={(event) =>
        acknowledge(event.target.checked ? current ?? '' : '')} />
      Tôi đã xem bản so sánh APK
    </label>}
    {comparison.error && <ErrorBanner error={comparison.error} />}
    <button type="button" className="read-button" disabled={mutation.isPending || mutation.isSuccess || !!maintenance || (requiresComparison && (!current || ack !== current))}
      onClick={() => mutation.mutate()}>{labels[kind]}</button>
    {mutation.isSuccess && <p role="status" className="text-sm">Đã gửi mô phỏng. Đang chờ API cập nhật.</p>}
    {mutation.error && <ErrorBanner error={mutation.error} />}
  </div>
}
