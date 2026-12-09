import { useState } from 'react'
import { adminApi } from '@/api/endpoints/admin'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { ErrorBanner } from '@/components/ErrorBanner'
import { useSession } from '@/auth/session-context'
import type { Role } from '@/types/phase-one'
import { AdminForm } from './AdminForm'
import { useAdminAction } from './useAdminAction'

const roles = [{ value: 'DEVELOPER', label: 'Developer' }, { value: 'APPROVER', label: 'Approver' }]
type Option = { value: string; label: string }

export function AssignMembership({ projects, users, project, account, onSaved }: {
  projects?: Option[]; users?: Option[]; project?: Option; account?: Option
  onSaved: (id: string, userId: string, role: Role) => void
}) {
  const target = (data: FormData) => ({
    project: project ?? projects?.find((item) => item.value === data.get('project_id')),
    account: account ?? users?.find((item) => item.value === data.get('user_id')),
    role: String(data.get('role')) as Role,
  })
  return <AdminForm title="Gán vai trò" submitLabel="Gán vai trò" fields={[
    ...(projects ? [{ name: 'project_id', label: 'Dự án đích', options: projects }] : []),
    ...(users ? [{ name: 'user_id', label: 'Tài khoản', options: users }] : []),
    { name: 'role', label: 'Vai trò', options: roles, help: 'Developer gửi yêu cầu. Approver duyệt và triển khai.' },
  ]} confirm={(data) => {
    const { project, account, role } = target(data)
    return `Gán ${roles.find(({ value }) => value === role)?.label} cho ${account?.label} tại ${project?.label}?`
  }} action={async (data) => {
    const { project, account, role } = target(data)
    if (!project || !account) throw new Error('Chọn tài khoản và dự án.')
    await adminApi.assign(project.value, account.value, role)
    onSaved(project.value, account.value, role)
  }} />
}

export function RemoveMembership({ projectId, projectName, account, role, onSaved }: {
  projectId: string; projectName: string; account: Option; role: Role; onSaved: () => void
}) {
  const [open, setOpen] = useState(false)
  const mutation = useAdminAction()
  const { maintenance } = useSession()
  const close = () => { if (!mutation.pending) setOpen(false) }
  return <>
    <Button variant="secondary" aria-label={`Gỡ ${role} của ${account.label}`} disabled={!!maintenance} onClick={() => setOpen(true)}>
      Gỡ vai trò
    </Button>
    <Modal open={open} onClose={close} title="Gỡ vai trò"
      description={`Gỡ ${roles.find(({ value }) => value === role)?.label} của ${account.label} tại ${projectName}?`}>
      <div className="flex gap-2">
        <Button variant="secondary" data-initial-focus disabled={mutation.pending} onClick={close}>Hủy</Button>
        <Button variant="danger" loading={mutation.pending} disabled={!!maintenance}
          onClick={() => void mutation.run(() => adminApi.remove(projectId, account.value, role), () => {
            setOpen(false)
            onSaved()
          })}>Xác nhận gỡ</Button>
      </div>
      {mutation.error ? <ErrorBanner error={mutation.error} /> : null}
    </Modal>
  </>
}
