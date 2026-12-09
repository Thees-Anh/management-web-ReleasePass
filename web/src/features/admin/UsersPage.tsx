import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { adminApi } from '@/api/endpoints/admin'
import { projectsApi } from '@/api/endpoints/phase-one'
import { canManageAccountState, canManageProjects } from '@/auth/permissions'
import { useSession } from '@/auth/session-context'
import { QueryView, ReadPage } from '@/components/ReadUI'
import { Button } from '@/components/ui/Button'
import { DataTable } from '@/components/ui/DataTable'
import { Drawer } from '@/components/ui/Drawer'
import { InlineFeedback } from '@/components/ui/InlineFeedback'
import type { User } from '@/types/admin'
import type { Me } from '@/types/phase-one'
import { AdminForm } from './AdminForm'
import { AssignMembership, RemoveMembership } from './MembershipForm'

const pageSize = 20

export function UsersPage({ user }: { user: Me }) {
  const { userId } = useParams()
  return userId ? <UserProfile key={userId} id={userId} actor={user} /> : <UserDirectory />
}

function UserDirectory() {
  const [search, setSearch] = useSearchParams()
  const [created, setCreated] = useState<User>()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState('')
  const [page, setPage] = useState(0)
  const client = useQueryClient()
  const params = new URLSearchParams({ limit: String(pageSize + 1), offset: String(page * pageSize) })
  if (query.trim()) params.set('query', query.trim())
  if (active) params.set('active', active)
  const users = useQuery({ queryKey: ['admin-users', params.toString()], queryFn: ({ signal }) => adminApi.users(signal, params) })
  const close = () => { setSearch({}); setCreated(undefined) }
  return <ReadPage title="Người dùng">
    <Button onClick={() => setSearch({ new: '1' })}>Tạo tài khoản</Button>
    <Drawer open={search.has('new')} onClose={close} title="Tạo tài khoản" wide>
      {created ? <div className="space-y-3">
        <InlineFeedback state="success">Đã tạo tài khoản {created.username}.</InlineFeedback>
        <Link className="read-button" to={`/admin/users/${created.id}?assign=1`}>Gán vào dự án</Link>
      </div> : <AdminForm title="Tạo tài khoản" submitLabel="Tạo tài khoản" fields={[
        { name: 'username', label: 'Tên đăng nhập', maxLength: 128 },
        { name: 'password', label: 'Mật khẩu', type: 'password', maxLength: 1024 },
      ]} action={(form) => adminApi.createUser(String(form.get('username')).trim(), String(form.get('password')))}
        onSaved={(item) => { setCreated(item); void client.invalidateQueries({ queryKey: ['admin-users'] }) }} />}
    </Drawer>
    <section className="panel space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label>Tìm theo tên tài khoản<input className="read-select" value={query} onChange={(e) => { setQuery(e.target.value); setPage(0) }} /></label>
        <label>Trạng thái<select className="read-select" value={active} onChange={(e) => { setActive(e.target.value); setPage(0) }}>
          <option value="">Tất cả</option><option value="true">Đang hoạt động</option><option value="false">Đã vô hiệu hóa</option>
        </select></label>
      </div>
      <QueryView query={users}>{(items) => <>
        <DataTable label="Danh sách tài khoản" rows={items.slice(0, pageSize)} rowKey={(item) => item.id}
          emptyMessage="Không có tài khoản phù hợp." columns={[
            { id: 'username', label: 'Tài khoản', render: (item) => item.username },
            { id: 'system', label: 'Quyền hệ thống', render: (item) => item.is_admin ? 'Admin' : 'Người dùng' },
            { id: 'status', label: 'Trạng thái', render: (item) => item.active ? 'Đang hoạt động' : 'Đã vô hiệu hóa' },
            { id: 'detail', label: 'Dự án và quyền', render: (item) => <Link className="read-link" to={`/admin/users/${item.id}`}>Xem chi tiết {item.username}</Link> },
          ]} pagination={false} />
        <nav aria-label="Phân trang người dùng" className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" disabled={!page} onClick={() => setPage(page - 1)}>Trang trước</Button>
          <span>Trang {page + 1}</span>
          <Button variant="secondary" disabled={items.length <= pageSize} onClick={() => setPage(page + 1)}>Trang sau</Button>
        </nav>
      </>}</QueryView>
    </section>
    <p className="text-sm text-muted-foreground">Đặt lại mật khẩu và cấp quyền Admin chưa hỗ trợ.</p>
  </ReadPage>
}

function UserProfile({ id, actor }: { id: string; actor: Me }) {
  const client = useQueryClient()
  const [search, setSearch] = useSearchParams()
  const [membershipResult, setMembershipResult] = useState('')
  const detail = useQuery({ queryKey: ['admin-user', id], queryFn: ({ signal }) => adminApi.user(id, signal) })
  const projects = useQuery({ queryKey: ['projects'], queryFn: ({ signal }) => projectsApi.list(signal) })
  const refresh = () => {
    for (const key of [['admin-users'], ['admin-user', id], ['project-members'], ['me'], ['admin-audit']]) {
      void client.invalidateQueries({ queryKey: key })
    }
  }
  return <ReadPage title={detail.data?.username ?? 'Chi tiết tài khoản'}>
    <Link className="read-link" to="/admin/users">Về danh sách người dùng</Link>
    <QueryView query={detail}>{(item) => <section className="panel space-y-4">
      <p>{item.active ? 'Đang hoạt động' : 'Đã vô hiệu hóa'} · {item.is_admin ? 'Admin' : 'Người dùng'}</p>
      <p>{item.has_active_card ? 'Có thẻ đang hoạt động' : 'Chưa có thẻ đang hoạt động'}</p>
      {canManageAccountState(actor, id, !item.active) && <AccountState item={item} refresh={refresh} />}
      <h2 className="section-title">Dự án và vai trò</h2>
      {membershipResult && <InlineFeedback state="success">{membershipResult}</InlineFeedback>}
      <DataTable label="Vai trò theo dự án" rows={item.memberships} rowKey={(row) => row.project_id + row.role} columns={[
        { id: 'project', label: 'Dự án', render: (row) => row.project_name },
        { id: 'role', label: 'Vai trò', render: (row) => row.role },
        { id: 'actions', label: 'Thao tác', render: (row) => canManageProjects(actor) && <RemoveMembership
          projectId={row.project_id} projectName={row.project_name} role={row.role}
          account={{ value: id, label: item.username }} onSaved={() => {
            setMembershipResult(`Đã gỡ ${row.role} tại ${row.project_name}.`)
            refresh()
          }} /> },
      ]} emptyMessage="Chưa có vai trò dự án." />
      {item.active && canManageProjects(actor) && (search.has('assign')
        ? <QueryView query={projects}>{(items) => <AssignMembership account={{ value: id, label: item.username }}
          projects={items.map((p) => ({ value: p.id, label: p.name }))} onSaved={(projectId, _, role) => {
            setMembershipResult(`Đã gán ${role} tại ${items.find((p) => p.id === projectId)?.name}.`)
            refresh()
          }} />}</QueryView>
        : <Button onClick={() => setSearch({ assign: '1' })}>Gán vào dự án</Button>)}
    </section>}</QueryView>
  </ReadPage>
}

function AccountState({ item, refresh }: { item: User; refresh: () => void }) {
  const { maintenance } = useSession()
  return <fieldset disabled={!!maintenance}>
    <AdminForm title="Trạng thái tài khoản" fields={[]} submitLabel={item.active ? 'Vô hiệu hóa' : 'Kích hoạt'}
      confirm={() => `${item.active ? 'Vô hiệu hóa' : 'Kích hoạt'} tài khoản ${item.username}?`}
      action={() => adminApi.userState(item.id, !item.active)} onSaved={refresh} />
  </fieldset>
}
