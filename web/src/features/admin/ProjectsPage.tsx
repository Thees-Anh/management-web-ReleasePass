import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { adminApi } from '@/api/endpoints/admin'
import { readApi } from '@/api/endpoints/phase-two'
import { canManageProjects } from '@/auth/permissions'
import { useSession } from '@/auth/session-context'
import { ErrorBanner } from '@/components/ErrorBanner'
import { EmptyState, QueryView, ReadPage, ReadTable } from '@/components/ReadUI'
import { features } from '@/config/features'
import type { Me, Project, Role } from '@/types/phase-one'
import type { Member } from '@/types/phase-two'
import { AdminForm } from './AdminForm'
import { useAdminAction } from './useAdminAction'

const roleOptions = [{ value: 'DEVELOPER', label: 'Developer' }, { value: 'APPROVER', label: 'Approver' }]

export function ProjectsPage({ user, project }: { user: Me; project?: Project }) {
  const client = useQueryClient()
  function refresh() {
    void client.invalidateQueries({ queryKey: ['projects'] })
    void client.invalidateQueries({ queryKey: ['me'] })
    void client.invalidateQueries({ queryKey: ['admin-audit'] })
  }
  return <ReadPage title="Dự án và phân quyền" subtitle={project?.name}>
    {canManageProjects(user) && <AdminForm title="Tạo dự án" submitLabel="Tạo dự án"
      fields={[{ name: 'name', label: 'Tên dự án' }]} action={(form) => adminApi.createProject(String(form.get('name')).trim())}
      onSaved={refresh} />}
    {project && features.releaseFreeze && canManageProjects(user) && <Link className="read-button" to={`/admin/projects/${project.id}/release-control`}>
      Chính sách duyệt và khóa dự án
    </Link>}
    {project && canManageProjects(user) && <ProjectRoles key={project.id} project={project} />}
  </ReadPage>
}

function ProjectRoles({ project }: { project: Project }) {
  const client = useQueryClient()
  const members = useQuery({ queryKey: ['project-members', project.id],
    queryFn: ({ signal }) => readApi.members(project.id, signal), enabled: features.members })
  const users = useQuery({ queryKey: ['admin-users'], queryFn: ({ signal }) => adminApi.users(signal) })
  function refresh() {
    void client.invalidateQueries({ queryKey: ['project-members', project.id] })
    void client.invalidateQueries({ queryKey: ['me'] })
    void client.invalidateQueries({ queryKey: ['admin-audit'] })
  }

  return <section className="panel space-y-4">
    <h2 className="section-title">Vai trò dự án</h2>
    <QueryView query={users}>{(items) => {
      const fields = [
        { name: 'user_id', label: 'Tài khoản', options: items.map((item) => ({ value: item.id, label: item.username })) },
        { name: 'role', label: 'Vai trò', options: roleOptions },
      ]
      const removable = features.members ? items.filter((item) => !item.active) : items
      return <>
        <AdminForm title={`Gán vai trò · ${project.name}`} submitLabel="Gán vai trò" fields={fields} onSaved={refresh}
          action={(form) => adminApi.assign(project.id, String(form.get('user_id')), String(form.get('role')) as Role)} />
        {removable.length > 0 && <AdminForm title={`Gỡ vai trò · ${project.name}`} submitLabel="Gỡ vai trò" fields={[
          { ...fields[0], options: removable.map((item) => ({ value: item.id, label: item.username })) }, fields[1],
        ]} onSaved={refresh}
          action={(form) => adminApi.remove(project.id, String(form.get('user_id')), String(form.get('role')) as Role)} />}
      </>
    }}</QueryView>
    {features.members ? <QueryView query={members}>{(items) => items.length === 0 ? <EmptyState>Dự án chưa có thành viên đang hoạt động.</EmptyState> : (
      <ReadTable label="Danh sách thành viên" headings={['Tài khoản', 'Vai trò', 'Thao tác']}>
        {items.flatMap((member) => member.roles.map((role) => <MembershipRow key={member.id + role}
          member={member} role={role} projectId={project.id} refresh={refresh} />))}
      </ReadTable>
    )}</QueryView> : <p className="text-sm text-muted-foreground">Danh sách thành viên cần backend hỗ trợ.</p>}
  </section>
}

function MembershipRow({ member, role, projectId, refresh }: { member: Member; role: Role; projectId: string; refresh: () => void }) {
  const mutation = useAdminAction()
  const { maintenance } = useSession()
  return <tr><td>{member.username}</td><td>{role}</td><td>
    <button type="button" className="read-button" aria-label={`Gỡ ${role} của ${member.username}`} disabled={mutation.pending || !!maintenance}
      onClick={() => void mutation.run(() => adminApi.remove(projectId, member.id, role), refresh)}>Gỡ vai trò</button>
    {mutation.error ? <ErrorBanner error={mutation.error} /> : null}
  </td></tr>
}
