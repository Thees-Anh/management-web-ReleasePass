import { useQuery, useQueryClient } from '@tanstack/react-query'
import { adminApi } from '@/api/endpoints/extended/admin'
import { canManageAccountState, canManageUsers } from '@/auth/permissions'
import { useSession } from '@/auth/session-context'
import { ErrorBanner } from '@/components/ErrorBanner'
import { EmptyState, QueryView, ReadPage, ReadTable } from '@/components/ReadUI'
import type { User } from '@/types/admin'
import type { Me } from '@/types/phase-one'
import { AdminForm } from './AdminForm'
import { useAdminAction } from './useAdminAction'

export function UsersPage({ user }: { user: Me }) {
  const client = useQueryClient()
  const users = useQuery({ queryKey: ['admin-users'], queryFn: ({ signal }) => adminApi.users(signal) })
  function refresh() {
    void client.invalidateQueries({ queryKey: ['admin-users'] })
    void client.invalidateQueries({ queryKey: ['project-members'] })
    void client.invalidateQueries({ queryKey: ['admin-audit'] })
  }

  return <ReadPage title="Người dùng">
    {canManageUsers(user) && <AdminForm title="Tạo tài khoản" submitLabel="Tạo tài khoản" fields={[
      { name: 'username', label: 'Tên đăng nhập' }, { name: 'password', label: 'Mật khẩu', type: 'password' },
    ]} action={(form) => adminApi.createUser(String(form.get('username')).trim(), String(form.get('password')))} onSaved={refresh} />}
    <section className="panel space-y-3">
      <h2 className="section-title">Tài khoản</h2>
      <QueryView query={users}>{(items) => items.length === 0 ? <EmptyState>Chưa có tài khoản.</EmptyState> : (
        <ReadTable label="Danh sách tài khoản" headings={['Tên đăng nhập', 'Quyền hệ thống', 'Trạng thái', 'Thao tác']}>
          {items.map((item) => <UserRow key={item.id} item={item} user={user} refresh={refresh} />)}
        </ReadTable>
      )}</QueryView>
    </section>
    <p className="text-sm text-muted-foreground">Đổi hoặc đặt lại mật khẩu và cấp quyền Admin chưa được hỗ trợ trên web.</p>
  </ReadPage>
}

function UserRow({ item, user, refresh }: { item: User; user: Me; refresh: () => void }) {
  const mutation = useAdminAction()
  const { maintenance } = useSession()
  const permitted = canManageAccountState(user, item.id, !item.active)
  return <tr>
    <td className="font-medium">{item.username}{item.id === user.id && <span className="ml-2 text-sm text-muted-foreground">Bạn</span>}</td>
    <td>{item.is_admin ? 'Admin' : 'Người dùng'}</td><td>{item.active ? 'Đang hoạt động' : 'Đã vô hiệu hóa'}</td>
    <td className="space-y-2">
      {permitted ? <button type="button" className="read-button whitespace-nowrap" disabled={!!maintenance || mutation.pending}
        onClick={() => void mutation.run(() => adminApi.userState(item.id, !item.active), refresh)}>
        {item.active ? 'Vô hiệu hóa' : 'Kích hoạt'}
      </button> : <span className="text-sm text-muted-foreground">Tài khoản hiện tại</span>}
      {mutation.error ? <ErrorBanner error={mutation.error} /> : null}
    </td>
  </tr>
}
