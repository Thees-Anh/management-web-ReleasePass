import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { handoffApi } from '@/api/endpoints/handoff'
import { extendedApi } from '@/api/endpoints/phase-six'
import { readApi } from '@/api/endpoints/phase-two'
import { canPrepare, canSign } from '@/auth/permissions'
import { ErrorBanner } from '@/components/ErrorBanner'
import { StatusBadge } from '@/components/ReadUI'
import type { Workspace } from '@/components/WorkspaceLayout'

const number = new Intl.NumberFormat('vi-VN')

export function ApproverDashboard({ user, project }: Workspace) {
  const id = project?.id ?? ''
  const inbox = useQuery({ queryKey: ['release-requests', id, 'inbox', user.id], enabled: !!id,
    queryFn: ({ signal }) => handoffApi.inbox(id, signal) })
  const cards = useQuery({ queryKey: ['cards'], queryFn: ({ signal }) => readApi.cards(signal) })
  const quota = useQuery({ queryKey: ['my-quota'], queryFn: ({ signal }) => extendedApi.quota(signal) })
  const history = useQuery({ queryKey: ['project-history', id], enabled: !!id,
    queryFn: ({ signal }) => readApi.history(id, signal) })
  const card = cards.data?.find((item) => item.owner_id === user.id && item.status === 'ACTIVE')
    ?? cards.data?.find((item) => item.owner_id === user.id)
  const assigned = inbox.data?.filter((item) => canSign(user, item) && item.approval_group?.status !== 'INVALIDATED'
    && !item.signed_approver_ids?.includes(user.id)
    && !item.approval_group?.members.some((member) => member.approver_id === user.id && member.approval_id))
  const ready = history.data?.requests.filter((item) => item.status === 'APPROVED' && (
    item.approval_group?.effective
      ? canPrepare(user, item, { status: 'ISSUED', effective: true })
      : !item.approver_ids && history.data.approvals.some((approval) =>
        item.id === approval.request_id && item.revision === approval.revision && canPrepare(user, item, approval))
  ))

  return <div className="space-y-4">
    <h1 className="text-page font-bold">Tổng quan</h1>
    <p className="text-muted-foreground">{project?.name}</p>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <section className="panel space-y-3">
        <h2 className="section-title">Hàng chờ được giao</h2>
        {inbox.error ? <ErrorBanner error={inbox.error} /> : <p>{assigned?.length ?? '—'} yêu cầu trong dự án</p>}
        <Link className="read-link" to="/approvals/inbox">Xem yêu cầu cần duyệt</Link>
      </section>
      <section className="panel space-y-3">
        <h2 className="section-title">Thẻ hiện tại</h2>
        {cards.error ? <ErrorBanner error={cards.error} /> : card ? <StatusBadge status={card.status} />
          : <p>{cards.isSuccess ? 'Chưa có thẻ' : 'Đang tải thẻ…'}</p>}
        <div><Link className="read-link" to="/my-card">Thẻ của tôi</Link></div>
      </section>
      <section className="panel space-y-3">
        <h2 className="section-title">Lượt ký còn lại</h2>
        {quota.error ? <ErrorBanner error={quota.error} /> : <p>{quota.data ? number.format(BigInt(quota.data.balance)) : '—'}</p>}
        {quota.data?.sync_status === 'PENDING_RECONCILIATION' && <p>Chờ đối soát</p>}
        <Link className="read-link" to="/my-quota">Xem hạn mức ký</Link>
      </section>
      <section className="panel space-y-3">
        <h2 className="section-title">Đã duyệt chờ triển khai</h2>
        {history.error ? <ErrorBanner error={history.error} /> : <p>{ready?.length ?? '—'} yêu cầu trong lịch sử dự án</p>}
        <Link className="read-link" to="/deployments">Xem triển khai</Link>
      </section>
    </div>
  </div>
}

