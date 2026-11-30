import { useQueries } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { projectsApi } from '@/api/endpoints/extended/phase-one'
import { canSign } from '@/auth/permissions'
import { EmptyState, EpochTime, LoadingSkeleton, ReadError, ReadPage, ReadTable, StatusBadge } from '@/components/ReadUI'
import type { Me } from '@/types/phase-one'

export function InboxPage({ user }: { user: Me }) {
  const projects = user.memberships.filter((membership) => membership.role === 'APPROVER')
  const results = useQueries({ queries: projects.map((project) => ({
    queryKey: ['release-requests', project.project_id],
    queryFn: ({ signal }: { signal: AbortSignal }) => projectsApi.requests(project.project_id, signal),
  })) })
  const rows = results.flatMap((result, index) => (result.error ? [] : result.data ?? [])
    .filter((item) => ['PENDING_APPROVAL', 'PARTIALLY_APPROVED'].includes(item.status) && canSign(user, item)
      && !item.signed_approver_ids?.includes(user.id))
    .map((item) => ({ item, project: projects[index].project_name })))
    .sort((a, b) => b.item.updated_at - a.item.updated_at)

  return <ReadPage title="Hàng chờ duyệt">
    <section className="panel space-y-3">
      {results.map((result, index) => result.error && <ReadError key={projects[index].project_id} error={result.error} />)}
      {results.some((result) => result.isPending) && <LoadingSkeleton />}
      {rows.length > 0 && <ReadTable label="Yêu cầu được giao" headings={['Yêu cầu', 'Dự án', 'Trạng thái', 'Cập nhật']}>
        {rows.map(({ item, project }) => <tr key={item.id}>
          <td><Link to={`/requests/${item.id}`} className="read-link">{item.reason || item.id}</Link></td>
          <td>{project}</td><td><StatusBadge status={item.status} /></td><td><EpochTime seconds={item.updated_at} /></td>
        </tr>)}
      </ReadTable>}
      {rows.length === 0 && results.every((result) => result.isSuccess) && <EmptyState>Chưa có yêu cầu chờ bạn duyệt.</EmptyState>}
    </section>
  </ReadPage>
}
