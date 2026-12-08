import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { projectsApi } from '@/api/endpoints/phase-one'
import { canSign } from '@/auth/permissions'
import { EmptyState, EpochTime, LoadingSkeleton, ReadError, ReadPage, ReadTable, StatusBadge } from '@/components/ReadUI'
import type { Me, Project } from '@/types/phase-one'

export function InboxPage({ user, project }: { user: Me; project: Project }) {
  const requests = useQuery({
    queryKey: ['release-requests', project.id],
    queryFn: ({ signal }) => projectsApi.requests(project.id, signal),
  })
  const rows = (requests.error ? [] : requests.data ?? [])
    .filter((item) => canSign(user, item) && !item.signed_approver_ids?.includes(user.id))
    .sort((a, b) => b.updated_at - a.updated_at)

  return <ReadPage title="Hàng chờ duyệt">
    <section className="panel space-y-3">
      {requests.error && <ReadError error={requests.error} />}
      {requests.isPending && <LoadingSkeleton />}
      {rows.length > 0 && <ReadTable label="Yêu cầu được giao" headings={['Yêu cầu', 'Dự án', 'Trạng thái', 'Cập nhật']}>
        {rows.map((item) => <tr key={item.id}>
          <td><Link to={`/requests/${item.id}`} className="read-link">{item.reason || item.id}</Link></td>
          <td>{project.name}</td><td><StatusBadge status={item.status} /></td><td><EpochTime seconds={item.updated_at} /></td>
        </tr>)}
      </ReadTable>}
      {rows.length === 0 && requests.isSuccess && <EmptyState>Chưa có yêu cầu chờ bạn duyệt.</EmptyState>}
    </section>
  </ReadPage>
}
