import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { DeploymentActions } from '@/features/handoff/DeploymentActions'
import { pollAllowed } from '@/features/handoff/polling'
import { projectsApi } from '@/api/endpoints/extended/phase-one'
import { CopyField, EmptyState, EpochTime, HashText, QueryView, ReadPage, ReadTable, StatusBadge } from '@/components/ReadUI'
import type { Device, Environment, Me, Project } from '@/types/phase-one'

export function DeploymentsPage({ project, user }: { project: Project | undefined; user?: Me }) {
  return <ReadPage title="Triển khai" subtitle={project?.name}>
    {project ? <DeploymentScope key={project.id} projectId={project.id} user={user} />
      : <section className="panel"><EmptyState>Chọn dự án để xem lượt triển khai.</EmptyState></section>}
  </ReadPage>
}

function DeploymentScope({ projectId, user }: { projectId: string; user?: Me }) {
  const environments = useQuery({
    queryKey: ['environments', projectId],
    queryFn: ({ signal }) => projectsApi.environments(projectId, signal),
  })
  return <section className="panel space-y-5">
    <QueryView query={environments}>{(items) => items.length === 0 ? <EmptyState>Dự án chưa có môi trường.</EmptyState>
      : <EnvironmentPicker items={items} projectId={projectId} user={user} />}</QueryView>
  </section>
}

function EnvironmentPicker({ items, projectId, user }: { items: Environment[]; projectId: string; user?: Me }) {
  const [selected, select] = useState('')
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
      : <DevicePicker key={environment.id} items={items} projectId={projectId} user={user} />}</QueryView>
  </>
}

function DevicePicker({ items, projectId, user }: { items: Device[]; projectId: string; user?: Me }) {
  const [selected, select] = useState('')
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
      {user && <DeploymentActions key={device.id} user={user} projectId={projectId} device={device} jobs={jobs} />}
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
