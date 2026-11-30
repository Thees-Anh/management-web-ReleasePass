import { canCreateRequest } from '@/auth/permissions'
import { CreateRequest } from '@/features/developer/CreateRequest'
import type { Me } from '@/types/phase-one'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { projectsApi } from '@/api/endpoints/extended/phase-one'
import { EmptyState, EpochTime, QueryView, ReadPage, ReadTable, StatusBadge } from '@/components/ReadUI'
import { requestLabels, type ReleaseRequest } from '@/types/phase-one'
import { useProjectMembers } from './useProjectMembers'

import { actionLabels } from './request-labels'

const filterFields = [
  ['requester_id', 'Người tạo'],
  ['approver_id', 'Người duyệt'],
  ['status', 'Trạng thái'],
  ['action', 'Hành động'],
] as const

type FilterField = typeof filterFields[number][0]

export function RequestsPage({ projectId, projectName = projectId, user }: { projectId: string; projectName?: string; user?: Me }) {
  const requests = useQuery({
    queryKey: ['release-requests', projectId],
    queryFn: ({ signal }) => projectsApi.requests(projectId, signal),
  })
  return <ReadPage title="Yêu cầu phát hành">
    {user && canCreateRequest(user, projectId) && <CreateRequest projectId={projectId} projectName={projectName} user={user} />}
    <section className="panel">
      <QueryView query={requests}>{(items) => items.length === 0 ? <EmptyState>Dự án chưa có yêu cầu.</EmptyState>
        : <RequestList key={projectId} projectId={projectId} requests={items} />}</QueryView>
    </section>
  </ReadPage>
}

function RequestList({ requests, projectId }: { requests: ReleaseRequest[]; projectId: string }) {
  const [filters, setFilters] = useState<Partial<Record<FilterField, string>>>({})
  const name = useProjectMembers(projectId)
  const options = {
    requester_id: [...new Set(requests.map((item) => item.requester_id))].map((id) => [id, name(id)]),
    approver_id: [...new Set(requests.flatMap((item) => item.approver_ids ?? [item.approver_id]))]
      .map((id) => [id ?? 'unassigned', id === null ? 'Chưa chỉ định' : name(id)]),
    status: Object.entries(requestLabels),
    action: Object.entries(actionLabels),
  }
  const results = requests.filter((item) => filterFields.every(([field]) =>
    !filters[field] || (field === 'approver_id' && item.approver_ids
      ? item.approver_ids.includes(filters[field]) : filters[field] === (item[field] ?? 'unassigned'))))

  return <div className="space-y-5">
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {filterFields.map(([field, label]) => <label key={field} className="block space-y-1.5 text-sm font-medium">
        <span>{label}</span>
        <select className="read-select" value={filters[field] ?? ''} onChange={(event) =>
          setFilters({ ...filters, [field]: event.target.value })}>
          <option value="">Tất cả</option>
          {options[field].map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </select>
      </label>)}
    </div>
    {results.length === 0 ? <EmptyState>Không có yêu cầu khớp bộ lọc.</EmptyState> : (
      <ReadTable label="Danh sách yêu cầu" headings={['Yêu cầu', 'Hành động', 'Trạng thái', 'Người tạo', 'Người duyệt', 'Cập nhật']}>
        {results.map((item) => <tr key={item.id}>
          <td><Link className="read-link" to={`/requests/${item.id}`}>{item.reason || item.release_id}</Link></td>
          <td>{actionLabels[item.action]}</td>
          <td><StatusBadge status={item.status} /></td>
          <td className="break-all">{name(item.requester_id)}</td>
          <td className="break-all">{item.approver_ids?.map(name).join(", ") ?? name(item.approver_id)}</td>
          <td className="whitespace-nowrap"><EpochTime seconds={item.updated_at} /></td>
        </tr>)}
      </ReadTable>
    )}
  </div>
}
