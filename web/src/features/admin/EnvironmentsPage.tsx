import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { ApiError } from '@/api/client'
import { adminApi } from '@/api/endpoints/extended/admin'
import { projectsApi } from '@/api/endpoints/extended/phase-one'
import { canManageEnvironment } from '@/auth/permissions'
import { CopyField, EmptyState, EpochTime, QueryView, ReadPage, ReadTable } from '@/components/ReadUI'
import { features } from '@/config/features'
import type { ApkPolicy, Runner } from '@/types/admin'
import type { Device, Me, Project } from '@/types/phase-one'
import { AdminForm, KeyedAdminForm } from './AdminForm'

export function EnvironmentsPage({ user, project }: { user: Me; project?: Project }) {
  if (!canManageEnvironment(user)) return null
  return <ReadPage title="Môi trường và runner" subtitle={project?.name}>
    {project ? <ProjectEnvironment key={project.id} project={project} /> : <EmptyState>Chọn dự án để cấu hình môi trường.</EmptyState>}
    <Runners />
  </ReadPage>
}

function ProjectEnvironment({ project }: { project: Project }) {
  const client = useQueryClient()
  const [selected, select] = useState('')
  const policy = useQuery({ queryKey: ['apk-policy', project.id], queryFn: ({ signal }) => adminApi.policy(project.id, signal) })
  const environments = useQuery({ queryKey: ['environments', project.id],
    queryFn: ({ signal }) => projectsApi.environments(project.id, signal) })
  const policyMissing = policy.error instanceof ApiError && policy.error.status === 404

  function savePolicy(form: FormData, previous?: ApkPolicy) {
    return adminApi.savePolicy(project.id, {
      package_name: String(form.get('package_name')).trim(),
      certificate_sha256: String(form.get('certificate_sha256')).trim().toLowerCase(),
      ...(previous ? { expected_version: previous.version } : {}),
    }).then((saved) => {
      client.setQueryData(['apk-policy', project.id], saved)
      void client.invalidateQueries({ queryKey: ['admin-audit'] })
    }).catch((error: unknown) => {
      if (error instanceof ApiError && error.code === 'VERSION_CONFLICT') {
        void client.invalidateQueries({ queryKey: ['apk-policy', project.id] })
      }
      throw error
    })
  }

  function policyEditor(previous?: ApkPolicy) {
    return <AdminForm key={previous?.version ?? 0} title="Chính sách APK" submitLabel="Lưu chính sách"
      fields={[
        { name: 'package_name', label: 'Package name', value: previous?.package_name },
        { name: 'certificate_sha256', label: 'SHA-256 chứng chỉ', value: previous?.certificate_sha256,
          pattern: '[0-9a-fA-F]{64}', help: 'Nhập đúng 64 ký tự hex.' },
      ]} action={(form) => savePolicy(form, previous)} />
  }

  return <section className="panel space-y-5">
    <h2 className="section-title">Cấu hình dự án</h2>
    {policyMissing ? policyEditor() : <QueryView query={policy}>{policyEditor}</QueryView>}
    <KeyedAdminForm title="Thêm môi trường" submitLabel="Thêm môi trường"
      fields={[{ name: 'name', label: 'Tên môi trường' }]}
      action={(intent) => adminApi.createEnvironment(project.id, intent)} onSaved={(item) => {
        select(item.id)
        void client.invalidateQueries({ queryKey: ['environments', project.id] })
        void client.invalidateQueries({ queryKey: ['admin-audit'] })
      }} />
    <QueryView query={environments}>{(items) => {
      if (!items.length) return <EmptyState>Dự án chưa có môi trường.</EmptyState>
      const current = items.find((item) => item.id === selected) ?? items[0]
      return <>
        <label className="block max-w-sm space-y-1.5 text-sm font-medium"><span>Môi trường quản trị</span>
          <select className="read-select" value={current.id} onChange={(event) => select(event.target.value)}>
            {items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <Devices key={current.id} environmentId={current.id} projectId={project.id} />
      </>
    }}</QueryView>
  </section>
}

function Devices({ environmentId, projectId }: { environmentId: string; projectId: string }) {
  const client = useQueryClient()
  const devices = useQuery({ queryKey: ['devices', environmentId], queryFn: ({ signal }) => projectsApi.devices(environmentId, signal) })
  const runners = useQuery({ queryKey: ['runners'], queryFn: ({ signal }) => adminApi.runners(signal), enabled: features.runnerList })
  const runnerOptions = features.runnerList && runners.data
    ? runners.data.filter((item) => item.active).map((item) => ({ value: item.id, label: item.name })) : undefined

  function refresh() {
    void client.invalidateQueries({ queryKey: ['devices', environmentId] })
    void client.invalidateQueries({ queryKey: ['dashboard-jobs', projectId] })
    void client.invalidateQueries({ queryKey: ['admin-audit'] })
  }

  return <div className="space-y-4">
    <KeyedAdminForm title="Thêm thiết bị" submitLabel="Thêm thiết bị"
      fields={[
        { name: 'name', label: 'Tên thiết bị' },
        { name: 'serial', label: 'Serial', pattern: 'emulator-[0-9]+', help: 'Ví dụ emulator-5554.' },
      ]} action={(intent) => adminApi.createDevice(environmentId, intent)} onSaved={refresh} />
    <QueryView query={devices}>{(items) => items.length === 0 ? <EmptyState>Môi trường chưa có thiết bị.</EmptyState> :
      items.map((device) => <DeviceBinding key={device.id} device={device} runnerOptions={runnerOptions} refresh={refresh} />)}
    </QueryView>
  </div>
}

function DeviceBinding({ device, runnerOptions, refresh }: {
  device: Device; runnerOptions?: { value: string; label: string }[]; refresh: () => void
}) {
  return <div className="space-y-2">
    <p className="text-sm"><strong>{device.name}</strong> · <code>{device.serial}</code></p>
    <AdminForm key={device.runner_id} title={`Gán runner cho ${device.name}`} submitLabel="Gán runner"
      fields={[{ name: 'runner_id', label: 'Runner', value: device.runner_id ?? '', options: runnerOptions,
        help: runnerOptions ? undefined : 'Nhập UUID của runner đã đăng ký.' }]}
      action={(form) => adminApi.bindRunner(device.id, String(form.get('runner_id')).trim())} onSaved={refresh} />
  </div>
}

function Runners() {
  const client = useQueryClient()
  const [credential, setCredential] = useState<{ token: string; runnerId: string }>()
  const runners = useQuery({ queryKey: ['runners'], queryFn: ({ signal }) => adminApi.runners(signal), enabled: features.runnerList })
  return <section className="panel space-y-4">
    <h2 className="section-title">Runner</h2>
    <KeyedAdminForm<Runner & { token: string }> title="Đăng ký runner" submitLabel="Đăng ký runner"
      fields={[{ name: 'name', label: 'Tên runner' }]} action={adminApi.createRunner} onSaved={(item) => {
        setCredential({ token: item.token, runnerId: item.id })
        void client.invalidateQueries({ queryKey: ['runners'] })
        void client.invalidateQueries({ queryKey: ['admin-audit'] })
      }} />
    {credential && <RunnerCredential {...credential} onClose={() => setCredential(undefined)} />}
    {features.runnerList ? <QueryView query={runners}>{(items) => items.length === 0 ? <EmptyState>Chưa có runner.</EmptyState> : (
      <ReadTable label="Danh sách runner" headings={['Tên', 'Mã runner', 'Trạng thái', 'Liên hệ gần nhất']}>
        {items.map((item) => <tr key={item.id}><td>{item.name}</td><td><code>{item.id}</code></td>
          <td>{item.active ? 'Đang hoạt động' : 'Đã vô hiệu hóa'}</td><td><EpochTime seconds={item.last_seen_at} /></td></tr>)}
      </ReadTable>
    )}</QueryView> : <p className="text-sm text-muted-foreground">Danh sách runner cần backend hỗ trợ.</p>}
  </section>
}

function RunnerCredential({ token, runnerId, onClose }: { token: string; runnerId: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal() }, [])
  return <dialog ref={dialog} onClose={onClose} aria-labelledby="runner-token-heading"
    className="m-auto w-[min(33rem,calc(100%-2rem))] space-y-4 rounded-xl border border-border bg-white p-6 backdrop:bg-slate-950/50">
    <h3 id="runner-token-heading" className="text-xl font-semibold">Token runner</h3>
    <p className="text-sm text-amber-950">Token chỉ hiển thị lần này. Sao chép sang cấu hình an toàn trên máy runner trước khi đóng.</p>
    <p className="text-sm">Mã runner <code className="break-all">{runnerId}</code><CopyField value={runnerId} label="mã runner" /></p>
    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted p-3">
      <code className="break-all">{token}</code><CopyField value={token} label="token runner" />
    </div>
    <form method="dialog"><button type="submit" className="read-button">Đóng</button></form>
  </dialog>
}
