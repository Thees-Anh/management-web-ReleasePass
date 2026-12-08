import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { developerApi } from '@/api/endpoints/developer'
import { canCreateRequest } from '@/auth/permissions'
import { EmptyState, EpochTime, QueryView, ReadPage, ReadTable, StatusBadge } from '@/components/ReadUI'
import { CreateRequest } from '@/features/developer/CreateRequest'
import { requestLabels, type Me } from '@/types/phase-one'
import { actionLabels } from './request-labels'
import { useProjectMembers } from './useProjectMembers'

const pageSize = 25

export function RequestsPage({ projectId, projectName = projectId, user }: { projectId: string; projectName?: string; user?: Me }) {
  const [search] = useSearchParams()
  const artifactId = search.get('artifact') ?? undefined
  const [status, setStatus] = useState('')
  const [term, setTerm] = useState('')
  const [q, setQuery] = useState('')
  const [offset, setOffset] = useState(0)
  const name = useProjectMembers(projectId)
  const requests = useQuery({
    queryKey: ['release-requests', projectId, 'page', status, q, offset],
    queryFn: ({ signal }) => developerApi.requests(projectId, status, q, offset, pageSize, signal),
  })

  return <ReadPage title="Yêu cầu phát hành" subtitle={projectName}>
    {user && canCreateRequest(user, projectId) &&
      <CreateRequest key={artifactId ?? projectId} projectId={projectId} projectName={projectName} user={user} artifactId={artifactId} />}
    <section className="panel space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="block space-y-1 text-sm font-medium">Trạng thái
          <select className="read-select" value={status} onChange={(event) => { setStatus(event.target.value); setOffset(0) }}>
            <option value="">Tất cả</option>
            {Object.entries(requestLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
          event.preventDefault()
          setQuery(term.trim())
          setOffset(0)
        }}>
          <label className="block space-y-1 text-sm font-medium">Phiên bản hoặc package
            <input type="search" className="read-select" value={term} onChange={(event) => {
              setTerm(event.target.value)
              if (!event.target.value) { setQuery(''); setOffset(0) }
            }} />
          </label>
          <button type="submit" className="read-button">Tìm</button>
        </form>
      </div>
      <QueryView query={requests}>{({ items, total }) => <>
        {items.length === 0 ? <EmptyState>Không có yêu cầu khớp bộ lọc.</EmptyState> :
          <ReadTable label="Danh sách yêu cầu" headings={['Yêu cầu', 'Hành động', 'Trạng thái', 'Người tạo', 'Người duyệt', 'Cập nhật']}>
            {items.map((item) => <tr key={item.id}>
              <td><Link className="read-link" to={'/requests/' + item.id}>{item.reason || item.release_id}</Link></td>
              <td>{actionLabels[item.action]}</td>
              <td><StatusBadge status={item.status} /></td>
              <td className="break-all">{name(item.requester_id)}</td>
              <td className="break-all">{item.approver_ids?.map(name).join(', ') ?? name(item.approver_id)}</td>
              <td className="whitespace-nowrap"><EpochTime seconds={item.updated_at} /></td>
            </tr>)}
          </ReadTable>}
        {(total > pageSize || offset > 0) && <nav aria-label="Trang yêu cầu" className="flex flex-wrap items-center gap-2">
          <button type="button" className="read-button" disabled={offset === 0} onClick={() => setOffset(offset - pageSize)}>Trang trước</button>
          <span>Trang {offset / pageSize + 1} / {Math.max(1, Math.ceil(total / pageSize))}</span>
          <button type="button" className="read-button" disabled={offset + pageSize >= total} onClick={() => setOffset(offset + pageSize)}>Trang sau</button>
        </nav>}
      </>}</QueryView>
    </section>
  </ReadPage>
}
