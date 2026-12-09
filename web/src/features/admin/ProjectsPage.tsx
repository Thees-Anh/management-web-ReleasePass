import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { adminApi } from '@/api/endpoints/admin'
import { projectsApi } from '@/api/endpoints/phase-one'
import { readApi } from '@/api/endpoints/phase-two'
import { canManageEnvironment, hasSystemCapability } from '@/auth/permissions'
import { QueryView, ReadPage } from '@/components/ReadUI'
import { DataTable } from '@/components/ui/DataTable'
import { InlineFeedback } from '@/components/ui/InlineFeedback'
import { Tabs } from '@/components/ui/Tabs'
import { ControlPage } from '@/features/extended/ControlPage'
import type { Me, Project, Role } from '@/types/phase-one'
import { AdminForm } from './AdminForm'
import { ApkPolicyEditor, ProjectEnvironment } from './EnvironmentsPage'
import { AssignMembership, RemoveMembership } from './MembershipForm'

export function ProjectsPage({ user }: { user: Me }) {
  const { id } = useParams()
  const client = useQueryClient()
  const projects = useQuery({ queryKey: ['projects'], queryFn: ({ signal }) => projectsApi.list(signal) })
  if (id) return <QueryView query={projects}>{(items) => {
    const project = items.find((item) => item.id === id)
    return project ? <ProjectDetail key={id} project={project} user={user} /> : <ReadPage title="Không tìm thấy dự án">
      <Link className="read-link" to="/admin/projects">Về danh sách dự án</Link>
    </ReadPage>
  }}</QueryView>
  return <ReadPage title="Dự án và phân quyền">
    <AdminForm title="Tạo dự án" submitLabel="Tạo dự án" fields={[{ name: 'name', label: 'Tên dự án' }]}
      action={(form) => adminApi.createProject(String(form.get('name')).trim())} onSaved={() => {
        for (const key of ['projects', 'me', 'admin-audit']) void client.invalidateQueries({ queryKey: [key] })
      }} />
    <QueryView query={projects}>{(items) => <DataTable label="Danh sách dự án" rows={items} rowKey={(item) => item.id}
      columns={[{ id: 'project', label: 'Dự án', compare: (a, b) => a.name.localeCompare(b.name), render: (item) => (
        <Link className="read-link" to={`/admin/projects/${item.id}`}>{item.name}</Link>
      ) }]} />}</QueryView>
  </ReadPage>
}

function ProjectDetail({ project, user }: { project: Project; user: Me }) {
  const [search, setSearch] = useSearchParams()
  const items = [
    { id: 'overview', label: 'Tổng quan', content: <p className="panel">{project.name}</p> },
    { id: 'members', label: 'Thành viên', content: <ProjectRoles project={project} /> },
    { id: 'apk', label: 'Chính sách APK', content: <ApkPolicyEditor project={project} /> },
    { id: 'release', label: 'Phát hành', content: hasSystemCapability(user, 'admin.release_control')
      ? <ControlPage projectId={project.id} /> : <p>Không có quyền quản trị phát hành.</p> },
    { id: 'devices', label: 'Thiết bị', content: canManageEnvironment(user)
      ? <ProjectEnvironment project={project} /> : <p>Không có quyền quản trị thiết bị.</p> },
  ]
  const active = items.find((item) => item.id === search.get('tab'))?.id ?? 'overview'
  return <ReadPage title={project.name}>
    <Link className="read-link" to="/admin/projects">Về danh sách dự án</Link>
    <Tabs label="Cấu hình dự án" value={active} onChange={(tab) => setSearch({ tab })}
      items={items.map((item) => ({ ...item, content: item.id === active ? item.content : null }))} />
  </ReadPage>
}

function ProjectRoles({ project }: { project: Project }) {
  const client = useQueryClient()
  const [updated, setUpdated] = useState<{ id: string; role: Role }>()
  const [removed, setRemoved] = useState('')
  const members = useQuery({ queryKey: ['project-members', project.id], queryFn: ({ signal }) => readApi.members(project.id, signal) })
  const users = useQuery({ queryKey: ['admin-users', 'active'], queryFn: ({ signal }) => adminApi.users(signal, new URLSearchParams({ active: 'true' })) })
  const refresh = () => {
    for (const key of [['project-members', project.id], ['admin-user'], ['me'], ['admin-audit']]) {
      void client.invalidateQueries({ queryKey: key })
    }
  }
  return <section className="panel space-y-4">
    <QueryView query={users}>{(items) => <AssignMembership project={{ value: project.id, label: project.name }}
      users={items.map((item) => ({ value: item.id, label: item.username }))} onSaved={(_, id, role) => {
        setUpdated({ id, role }); setRemoved(''); refresh()
      }} />}</QueryView>
    {removed && <InlineFeedback state="success">{removed}</InlineFeedback>}
    <QueryView query={members}>{(items) => <DataTable label="Danh sách thành viên" rows={items.flatMap((member) =>
      member.roles.map((role) => ({ member, role })))} rowKey={({ member, role }) => member.id + role}
      emptyMessage="Dự án chưa có thành viên đang hoạt động." columns={[
        { id: 'account', label: 'Tài khoản', render: ({ member }) => member.display_name || member.username },
        { id: 'role', label: 'Vai trò', render: ({ role }) => role },
        { id: 'actions', label: 'Thao tác', render: ({ member, role }) => <>
          <RemoveMembership projectId={project.id} projectName={project.name} role={role}
            account={{ value: member.id, label: member.username }} onSaved={() => {
              setUpdated(undefined); setRemoved(`Đã gỡ ${role} của ${member.username} tại ${project.name}.`); refresh()
            }} />
          {updated?.id === member.id && updated.role === role && <InlineFeedback state="success">Đã gán {role}.</InlineFeedback>}
        </> },
      ]} />}</QueryView>
  </section>
}
