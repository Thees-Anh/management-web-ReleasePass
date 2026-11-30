import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { projectsApi } from '@/api/endpoints/extended/phase-one'
import { useSession } from '@/auth/session-context'
import { EpochTime, QueryView } from '@/components/ReadUI'
import type { Job, Me, ReleaseRequest } from '@/types/phase-one'
import { CreateRequest } from './CreateRequest'

export function RollbackPicker({ projectId, projectName, user, jobs, requests }: {
  projectId: string; projectName: string; user: Me; jobs: Job[]; requests: ReleaseRequest[]
}) {
  const [selected, select] = useState('')
  const { maintenance } = useSession()
  const successful = jobs.filter((job) => job.status === 'SUCCEEDED')
  const deviceIds = [...new Set(successful.map((job) => job.device_id))].sort()
  const current = useQuery({
    queryKey: ['rollback-current-deployments', projectId, deviceIds],
    queryFn: async ({ signal }) => Promise.all(deviceIds.map(async (id) =>
      {
        const result = await projectsApi.deployments(id, signal)
        return result.jobs.find((job) => job.id === result.current_deployment_id)
      })),
  })

  return <section className="panel space-y-3" aria-labelledby="rollback-heading">
    <h2 id="rollback-heading" className="section-title">Rollback APK</h2>
    <QueryView query={current}>{(currentJobs) => {
      const eligible = successful.filter((job) => currentJobs.some((currentJob) =>
        currentJob?.device_id === job.device_id && currentJob.id !== job.id
        && job.finished_at !== null && currentJob.finished_at !== null && job.finished_at < currentJob.finished_at))
      const job = eligible.find(({ id }) => id === selected)
      if (eligible.length === 0) return <p className="text-muted-foreground">Chưa có lượt triển khai cũ đủ điều kiện.</p>
      return <>
        <label className="block max-w-xl space-y-1.5 text-sm font-medium">
          <span>Lượt triển khai cũ</span>
          <select className="read-select" disabled={!!maintenance} value={job?.id ?? ''} onChange={(event) => select(event.target.value)}>
            <option value="">Chọn lượt triển khai</option>
            {eligible.map((item) => <option key={item.id} value={item.id}>
              Phiên bản {item.observed_version_code ?? '—'} · {item.id}
            </option>)}
          </select>
        </label>
        {job && <><p className="text-sm text-muted-foreground">Hoàn tất lúc <EpochTime seconds={job.finished_at} /></p>
          <CreateRequest key={job.id} projectId={projectId} projectName={projectName} user={user} rollbackTarget={job.id} rollbackEnvironment={requests.find((item) => item.id === job.request_id)?.environment_id} /></>}
      </>
    }}</QueryView>
  </section>
}
