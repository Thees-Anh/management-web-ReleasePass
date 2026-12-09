import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { handoffApi } from '@/api/endpoints/handoff'
import { DeploymentActions } from '@/features/handoff/DeploymentActions'
import { pollAllowed } from '@/features/handoff/polling'
import { projectsApi } from '@/api/endpoints/phase-one'
import { CopyField, EmptyState, EpochTime, HashText, QueryView, ReadPage, ReadTable, StatusBadge } from '@/components/ReadUI'
import type { Device, Environment, Me, Project } from '@/types/phase-one'

type DeploymentSelection = { initialEnvironment?: string; initialDevice?: string; initialApproval?: string; initialStatus?: string }

export function DeploymentsPage({ project, user, ...selection }: { project: Project | undefined; user?: Me } & DeploymentSelection) {
  return <ReadPage title="Triển khai" subtitle={project?.name}>
    {project ? <>
      <DeploymentList key={`list:${project.id}`} projectId={project.id} user={user} initialStatus={selection.initialStatus} />
      <DeploymentScope key={`scope:${project.id}`} projectId={project.id} user={user} {...selection} />
    </>
      : <section className="panel"><EmptyState>Chọn dự án để xem lượt triển khai.</EmptyState></section>}
  </ReadPage>
}

function DeploymentList({ projectId, user, initialStatus = '' }: { projectId: string; user?: Me; initialStatus?: string }) {
  const [status, setStatus] = useState(initialStatus)
  const [mine, setMine] = useState(false)
  const [offset, setOffset] = useState(0)
  const query = useQuery({ queryKey: ['deployments', projectId, mine, offset, status],
    queryFn: ({ signal }) => handoffApi.deployments(projectId, mine, offset, signal, status),
    refetchInterval: ({ state }) => pollAllowed(state.error) ? 10000 : false,
    refetchIntervalInBackground: false })
  return <section className="panel space-y-3">
    <label className="block max-w-sm">Trạng thái triển khai
      <select className="read-select" value={status} onChange={(event) => { setStatus(event.target.value); setOffset(0) }}>
        <option value="">Tất cả</option>
        <option value="STARTED">Đang chạy</option>
        <option value="UNKNOWN">Chưa rõ kết quả</option>
        <option value="SUCCEEDED">Thành công</option>
      </select>
    </label>
    <label className="flex items-center gap-2"><input type="checkbox" checked={mine}
      onChange={(event) => { setMine(event.target.checked); setOffset(0) }} /> Do tôi chuẩn bị</label>
    <QueryView query={query}>{(items) => <>
      {items.length ? <ReadTable label="Danh sách triển khai" headings={['Bản APK', 'Thiết bị', 'Người chuẩn bị', 'Trạng thái']}>
        {items.map((job) => <tr key={job.id}>
          <td><Link className="read-link" to={`/deployments/${job.id}?project=${projectId}`}>
            {job.artifact.package_name} · {job.artifact.version_name}
          </Link></td>
          <td>{job.device_name}</td>
          <td>{job.prepared_by === user?.id ? 'Tôi' : job.prepared_by_username}</td>
          <td><StatusBadge status={job.status} /></td>
        </tr>)}
      </ReadTable> : <EmptyState>Chưa có lượt triển khai trong danh sách này.</EmptyState>}
      <div className="flex gap-2">
        <button type="button" className="read-button" disabled={!offset} onClick={() => setOffset(offset - 25)}>Trang trước</button>
        <button type="button" className="read-button" disabled={items.length < 25} onClick={() => setOffset(offset + 25)}>Trang sau</button>
      </div>
    </>}</QueryView>
  </section>
}

function DeploymentScope({ projectId, user, ...selection }: { projectId: string; user?: Me } & DeploymentSelection) {
  const environments = useQuery({
    queryKey: ['environments', projectId],
    queryFn: ({ signal }) => projectsApi.environments(projectId, signal),
  })
  return <section className="panel space-y-5">
    <QueryView query={environments}>{(items) => items.length === 0 ? <EmptyState>Dự án chưa có môi trường.</EmptyState>
      : <EnvironmentPicker items={items} projectId={projectId} user={user} {...selection} />}</QueryView>
  </section>
}

function EnvironmentPicker({ items, projectId, user, initialEnvironment, initialDevice, initialApproval }: {
  items: Environment[]; projectId: string; user?: Me
} & DeploymentSelection) {
  const [selected, select] = useState(initialEnvironment)
  const environment = items.find((item) => item.id === selected) ?? items[0]
  const devices = useQuery({
    queryKey: ['devices', environment.id],
    queryFn: ({ signal }) => projectsApi.devices(environment.id, signal),
  })
  return <>
    <label className="block max-w-sm space-y-1.5 text-sm font-medium">
      <span>Môi trường</span>
      <select className="read-select" value={environment.id} onChange={(event) => select(event.target.value)}>
        {items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>
    <QueryView query={devices}>{(items) => items.length === 0 ? <EmptyState>Môi trường chưa có thiết bị.</EmptyState>
      : <DevicePicker key={environment.id} items={items} projectId={projectId} user={user}
        initialDevice={environment.id === initialEnvironment ? initialDevice : undefined} initialApproval={initialApproval} />}</QueryView>
  </>
}

function DevicePicker({ items, projectId, user, initialDevice, initialApproval }: {
  items: Device[]; projectId: string; user?: Me
} & DeploymentSelection) {
  const [selected, select] = useState(initialDevice)
  const device = items.find((item) => item.id === selected) ?? items[0]
  const deployments = useQuery({
    queryKey: ['device-deployments', device.id],
    queryFn: ({ signal }) => projectsApi.deployments(device.id, signal),
    refetchInterval: ({ state }) => pollAllowed(state.error) ? 10000 : false,
    refetchOnWindowFocus: ({ state }) => pollAllowed(state.error),
    refetchOnReconnect: ({ state }) => pollAllowed(state.error),
    refetchIntervalInBackground: false,
  })
  return <>
    <label className="block max-w-sm space-y-1.5 text-sm font-medium">
      <span>Thiết bị</span>
      <select className="read-select" value={device.id} onChange={(event) => select(event.target.value)}>
        {items.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.serial}</option>)}
      </select>
    </label>
    <QueryView query={deployments}>{({ jobs, current_deployment_id: current }) => <>
      {user && <DeploymentActions key={device.id} user={user} projectId={projectId} device={device} jobs={jobs}
        initialApproval={device.id === initialDevice ? initialApproval : undefined} />}
      <div className="rounded-lg bg-muted px-4 py-3">
        <p className="text-sm text-muted-foreground">Mã triển khai hiện hành</p>
        <p className="break-all font-mono text-sm">{current ?? '—'}{current && <CopyField value={current} label="mã triển khai hiện hành" />}</p>
      </div>
      {jobs.length === 0 ? <EmptyState>Thiết bị chưa có lượt triển khai.</EmptyState> : (
        <ReadTable label="Lượt triển khai" headings={['Mã triển khai', 'Yêu cầu', 'Trạng thái', 'Chuẩn bị lúc', 'SHA-256 đã cài']}>
          {jobs.map((job) => <tr key={job.id}>
            <td className="font-mono">{job.id}</td>
            <td><Link className="read-link whitespace-nowrap" to={`/requests/${job.request_id}`}>Xem yêu cầu</Link></td>
            <td><StatusBadge status={job.status} /></td><td><EpochTime seconds={job.prepared_at} /></td>
            <td><HashText hash={job.status === 'SUCCEEDED' ? job.installed_sha256 : null} label="SHA-256 đã cài" /></td>
          </tr>)}
        </ReadTable>
      )}
    </>}</QueryView>
  </>
}
