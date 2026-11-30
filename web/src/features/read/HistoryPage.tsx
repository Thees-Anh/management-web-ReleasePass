import { canCreateRollback } from '@/auth/permissions'
import { RollbackPicker } from '@/features/developer/RollbackPicker'
import type { Me } from '@/types/phase-one'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { readApi } from '@/api/endpoints/extended/phase-two'
import { DownloadButton } from '@/components/DownloadButton'
import { EmptyState, EpochTime, HashText, QueryView, ReadPage, ReadTable, StatusBadge } from '@/components/ReadUI'
import type { History } from '@/types/phase-two'
import { actionLabels } from './request-labels'
import { useProjectMembers } from './useProjectMembers'

export function HistoryPage({ projectId, projectName = projectId, user }: { projectId: string; projectName?: string; user?: Me }) {
  const history = useQuery({
    queryKey: ['project-history', projectId],
    queryFn: ({ signal }) => readApi.history(projectId, signal),
  })
  return <ReadPage title="Lịch sử và rollback">
    <QueryView query={history}>{(items) => <>
      {user && canCreateRollback(user, projectId) && <RollbackPicker projectId={projectId} projectName={projectName} user={user} jobs={items.deployments} requests={items.requests} />}
      <HistoryContent key={projectId} projectId={projectId} history={items} />
    </>}</QueryView>
  </ReadPage>
}

function HistoryContent({ projectId, history }: { projectId: string; history: History }) {
  const name = useProjectMembers(projectId)
  const { requests, approvals, deployments, revocations } = history
  return <>
    <div className="flex justify-end">
      <DownloadButton fetchFile={() => readApi.downloadHistory(projectId)} filename={`releasepass-${projectId}.csv`} label="Tải CSV" />
    </div>
    <section className="panel space-y-3"><h2 className="section-title">Yêu cầu</h2>
      {requests.length === 0 ? <EmptyState>Chưa có yêu cầu trong lịch sử.</EmptyState> : (
        <ReadTable label="Lịch sử yêu cầu" headings={['Yêu cầu', 'Hành động', 'Trạng thái', 'Cập nhật']}>
          {requests.map((item) => <tr key={item.id}>
            <td><Link className="read-link" to={`/requests/${item.id}`}>{item.reason || item.id}</Link></td>
            <td>{actionLabels[item.action]}</td>
            <td><StatusBadge status={item.status} /></td><td><EpochTime seconds={item.updated_at} /></td>
          </tr>)}
        </ReadTable>
      )}
    </section>
    <section className="panel space-y-3"><h2 className="section-title">Lượt duyệt</h2>
      {approvals.length === 0 ? <EmptyState>Chưa có lượt duyệt trong lịch sử.</EmptyState> : (
        <ReadTable label="Lịch sử lượt duyệt" headings={['Người duyệt', 'Yêu cầu', 'Trạng thái', 'Thời điểm cấp']}>
          {approvals.map((item) => <tr key={item.id}>
            <td className="break-all">{name(item.approver_id)}</td>
            <td><Link className="read-link" to={`/requests/${item.request_id}`}>Xem yêu cầu</Link></td>
            <td><StatusBadge status={item.status} /></td><td><EpochTime seconds={item.issued_at} /></td>
          </tr>)}
        </ReadTable>
      )}
    </section>
    <section className="panel space-y-3"><h2 className="section-title">Triển khai</h2>
      {deployments.length === 0 ? <EmptyState>Chưa có lượt triển khai trong lịch sử.</EmptyState> : (
        <ReadTable label="Lịch sử triển khai" headings={['Mã triển khai', 'Trạng thái', 'SHA-256 đã cài', 'Kết thúc']}>
          {deployments.map((item) => <tr key={item.id}>
            <td className="font-mono">{item.id}</td><td><StatusBadge status={item.status} /></td>
            <td><HashText hash={item.status === 'SUCCEEDED' ? item.installed_sha256 : null} label="SHA-256 đã cài" /></td>
            <td><EpochTime seconds={item.finished_at} /></td>
          </tr>)}
        </ReadTable>
      )}
    </section>
    <section className="panel space-y-3"><h2 className="section-title">Thu hồi</h2>
      {revocations.length === 0 ? <EmptyState>Chưa có lượt thu hồi.</EmptyState> : (
        <ReadTable label="Lịch sử thu hồi" headings={['Mã lượt duyệt', 'Người thu hồi', 'Lý do', 'Thời điểm']}>
          {revocations.map((item) => <tr key={item.id}>
            <td className="font-mono">{item.approval_id}</td><td className="break-all">{name(item.actor_id)}</td>
            <td>{item.reason}</td><td><EpochTime seconds={item.created_at} /></td>
          </tr>)}
        </ReadTable>
      )}
    </section>
  </>
}
