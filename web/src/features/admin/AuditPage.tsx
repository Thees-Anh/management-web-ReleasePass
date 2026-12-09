import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { projectsApi } from '@/api/endpoints/phase-one'
import { adminApi } from '@/api/endpoints/admin'
import { canReadAudit } from '@/auth/permissions'
import { CopyField, EmptyState, EpochTime, QueryView, ReadPage, ReadTable } from '@/components/ReadUI'
import type { Me } from '@/types/phase-one'

const textFilters = [
  ['actor', 'Người thực hiện'], ['action', 'Hành động'], ['entity', 'Đối tượng'], ['correlation', 'Mã tra cứu'],
] as const
const dateFilters = [['from', 'Từ ngày'], ['to', 'Đến ngày']] as const
const secondsPerDay = 86400

function vietnamMidnight(date: string) {
  return Date.parse(date + 'T00:00:00+07:00') / 1000
}

export function AuditPage({ user }: { user: Me }) {
  const [limit, setLimit] = useState(100)
  const [filters, setFilters] = useState({ actor: '', action: '', project: '', entity: '', correlation: '', from: '', to: '' })
  const audit = useQuery({ queryKey: ['admin-audit', limit], queryFn: ({ signal }) => adminApi.audit(limit, signal), enabled: canReadAudit(user) })
  const projects = useQuery({ queryKey: ['projects'], queryFn: ({ signal }) => projectsApi.list(signal) })
  const from = filters.from ? vietnamMidnight(filters.from) : -Infinity
  const to = filters.to ? vietnamMidnight(filters.to) + secondsPerDay : Infinity
  const includes = (value: string, query: string) => value.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
  return <ReadPage title="Audit">
    <section className="panel space-y-4">
      <label className="block max-w-xs space-y-1 text-sm font-medium">
        <span>Số sự kiện tải về</span>
        <select className="read-select" value={limit} onChange={(event) => setLimit(Number(event.target.value))}>
          {[1, 25, 50, 100, 250, 500].map((value) => <option value={value} key={value}>{value}</option>)}
        </select>
      </label>
      <p className="text-sm text-muted-foreground">Bộ lọc áp dụng cho tối đa {limit} sự kiện gần nhất đã tải.</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <label className="space-y-1 text-sm font-medium"><span>Dự án audit</span>
          <select className="read-select" value={filters.project} onChange={(event) => setFilters({ ...filters, project: event.target.value })}>
            <option value="">Tất cả</option>
            {projects.data?.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
          </select>
        </label>
        {textFilters.map(([key, label]) => <label key={key} className="space-y-1 text-sm font-medium">
          <span>{label}</span><input className="read-select" value={filters[key]} onChange={(event) => setFilters({ ...filters, [key]: event.target.value })} />
        </label>)}
        {dateFilters.map(([key, label]) => <label key={key} className="space-y-1 text-sm font-medium">
          <span>{label}</span><input className="read-select" type="date" value={filters[key]} onChange={(event) => setFilters({ ...filters, [key]: event.target.value })} />
        </label>)}
      </div>
      {from >= to && <p role="alert" className="text-sm text-destructive">Ngày kết thúc phải từ ngày bắt đầu trở đi.</p>}
      <QueryView query={audit}>{(items) => {
        const rows = [...items].sort((a, b) => b.created_at - a.created_at).filter((item) => item.created_at >= from && item.created_at < to
          && (!filters.project || item.project_id === filters.project) && includes(item.action, filters.action)
          && includes(item.actor, filters.actor) && includes(item.entity_type + ' ' + item.entity_id, filters.entity)
          && includes(item.correlation_id, filters.correlation))
        if (rows.length === 0) return <EmptyState>Không có sự kiện phù hợp.</EmptyState>
        return <ReadTable label="Sự kiện audit" headings={['Thời điểm', 'Người thực hiện', 'Hành động', 'Đối tượng', 'Dự án', 'Mã tra cứu', 'Chi tiết']}>
          {rows.map((item) => <tr key={item.id}>
            <td className="whitespace-nowrap"><EpochTime seconds={item.created_at} /></td><td>{item.actor}</td>
            <td><code>{item.action}</code></td><td>{item.entity_type}<br /><code>{item.entity_id}</code></td>
            <td>{projects.data?.find(({ id }) => id === item.project_id)?.name ?? item.project_id ?? '—'}</td>
            <td><code>{item.correlation_id}</code><CopyField value={item.correlation_id} label="mã tra cứu" /></td>
            <td><details><summary className="min-h-11 cursor-pointer whitespace-nowrap py-3">Xem dữ liệu</summary>
              <pre className="max-w-72 whitespace-pre-wrap break-all text-sm">{JSON.stringify(item.payload, null, 2)}</pre>
            </details></td>
          </tr>)}
        </ReadTable>
      }}</QueryView>
    </section>
    <section className="panel space-y-2">
      <h2 className="section-title">Chẩn đoán</h2>
      <p className="text-sm text-muted-foreground">Theo dõi APDU và trạng thái sao lưu chưa hỗ trợ trên web.</p>
    </section>
  </ReadPage>
}
