import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { adminApi } from '@/api/endpoints/admin'
import { readApi } from '@/api/endpoints/phase-two'
import { canManageCards, canManageProjects, canManageUsers } from '@/auth/permissions'
import { QueryView } from '@/components/ReadUI'
import { PageHeader } from '@/components/ui/PageHeader'
import { useWorkSummary } from './work-summary'
import type { Workspace } from '@/components/WorkspaceLayout'

export function AdminDashboard({ user, project }: Workspace) {
  const cardAccess = canManageCards(user)
  const cards = useQuery({ queryKey: ['active-card-owners'], queryFn: ({ signal }) => adminApi.activeCards(signal), enabled: cardAccess })
  const id = project?.id ?? ''
  const members = useQuery({ queryKey: ['project-members', id], queryFn: ({ signal }) => readApi.members(id, signal), enabled: !!id && cardAccess })
  const summary = useWorkSummary(id)
  return <div className="space-y-5">
    <PageHeader title="Tổng quan" />
    <div className="flex flex-wrap gap-3">
      {canManageUsers(user) && <Link className="read-button" to="/admin/users?new=1">Tạo tài khoản</Link>}
      {canManageProjects(user) && <Link className="read-button" to="/admin/projects">Xem dự án</Link>}
      {cardAccess && <Link className="read-button" to="/admin/cards/new">Cấp thẻ</Link>}
    </div>
    <section className="space-y-4" aria-labelledby="admin-work">
      <h2 id="admin-work" className="section-title">Việc cần xử lý</h2>
      {project && <p className="text-muted-foreground">Dự án đang chọn · {project.name}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {id && <QueryView query={summary}>{({ deployments }) => <>
          <Metric to={`/deployments?project=${id}&status=UNKNOWN`} label="Triển khai chưa rõ kết quả" value={deployments.unknown} />
          <Metric to={`/deployments?project=${id}&status=STARTED`} label="Triển khai đang chạy" value={deployments.started} />
        </>}</QueryView>}
        {cardAccess && <QueryView query={cards}>{(active) => <>
          <Metric to="/admin/cards" label="Thẻ có cảnh báo khóa ký hoặc PIN · toàn hệ thống"
            value={active.filter((item) => item.key_status !== 'VALID' || item.pin_status !== 'VALID').length} />
          {id && <QueryView query={members}>{(accounts) => {
            const owners = new Set(active.map((item) => item.owner_id))
            const missing = accounts.filter((item) => item.roles.includes('APPROVER') && !owners.has(item.id))
            return <Metric to="/admin/cards" label="Approver chưa có thẻ hoạt động · dự án đang chọn"
              value={missing.length} names={missing.map((item) => item.display_name || item.username)} />
          }}</QueryView>}
        </>}</QueryView>}
      </div>
    </section>
  </div>
}

function Metric({ to, label, value, names }: { to: string; label: string; value: number; names?: string[] }) {
  return <article className="panel space-y-2">
    <Link className="read-link" to={to}>{label}</Link>
    <p className="text-3xl font-bold tabular-nums">{value}</p>
    {!!names?.length && <ul className="list-inside list-disc break-words text-sm">
      {names.map((name, index) => <li key={index}>{name}</li>)}
    </ul>}
  </article>
}
