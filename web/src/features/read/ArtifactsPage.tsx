import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ApiError } from '@/api/client'
import { developerApi } from '@/api/endpoints/developer'
import { readApi } from '@/api/endpoints/phase-two'
import { createJsonMutationIntent } from '@/api/idempotency'
import { canArchiveArtifact, canCreateRequest, canUploadArtifact } from '@/auth/permissions'
import { useSession } from '@/auth/session-context'
import { ErrorBanner } from '@/components/ErrorBanner'
import { DownloadButton } from '@/components/DownloadButton'
import { EmptyState, EpochTime, HashText, QueryView, ReadPage, ReadTable } from '@/components/ReadUI'
import { Drawer } from '@/components/ui/Drawer'
import { MutationFeedback } from '@/features/developer/MutationFeedback'
import { UploadForm } from '@/features/developer/UploadForm'
import { useIdempotentMutation } from '@/features/developer/useIdempotentMutation'
import { ReasonDialog } from '@/features/handoff/ReasonDialog'
import { formatBytes } from '@/lib/format'
import type { components } from '@/types/generated/api'
import type { Me } from '@/types/phase-one'
import { useProjectMembers } from './useProjectMembers'

type ArchiveArtifact = components['schemas']['ArtifactArchiveView']
const pageSize = 25

export function ArtifactsPage({ projectId, user }: { projectId: string; user?: Me }) {
  const [search, setSearch] = useSearchParams()
  const [conflict, setConflict] = useState<ApiError>()
  const [upload, setUpload] = useState(false)
  const [offset, setOffset] = useState(0)
  const name = useProjectMembers(projectId)
  const archived = search.has('archived')
  const selected = search.get('artifact')
  const artifacts = useQuery({
    queryKey: ['artifacts', projectId, archived, offset],
    queryFn: ({ signal }) => readApi.projectArtifacts(projectId, archived, offset, pageSize + 1, signal),
  })
  const detail = useQuery({
    queryKey: ['artifact', selected], enabled: !!selected,
    queryFn: ({ signal }) => readApi.artifact(selected!, signal),
  })
  function openArtifact(id: string | null) {
    const next = new URLSearchParams(search)
    if (id) next.set('artifact', id)
    else next.delete('artifact')
    setSearch(next)
  }

  return <ReadPage title="Kho APK">
    <div className="flex flex-wrap items-center gap-4">
      {user && canUploadArtifact(user, projectId) && <button type="button" className="read-button" onClick={() => setUpload(true)}>Tải APK</button>}
      <label className="flex items-center gap-2"><input type="checkbox" checked={archived} onChange={(event) => {
        const next = new URLSearchParams(search)
        if (event.target.checked) next.set('archived', '1')
        else next.delete('archived')
        setOffset(0)
        setSearch(next)
      }} />Hiện bản đã lưu trữ</label>
    </div>
    {upload && <Drawer open onClose={() => setUpload(false)} title="Tải APK">
      <UploadForm projectId={projectId} onDuplicate={() => setUpload(false)} />
    </Drawer>}
    {selected && !upload && <Drawer open onClose={() => openArtifact(null)} title="Chi tiết APK">
      <QueryView query={detail}>{(item) => item.project_id === projectId ? <div className="space-y-3">
        <p className="break-all font-semibold">{item.package_name} · {item.version_name || item.version_code}</p>
        <div><p>SHA-256 APK</p><HashText hash={item.sha256} label="SHA-256 APK" /></div>
        <div><p>SHA-256 chứng chỉ</p><HashText hash={item.certificate_sha256} label="SHA-256 chứng chỉ" /></div>
        <DownloadButton fetchFile={() => readApi.downloadArtifact(item.id)} filename={item.id + '.apk'} label="Tải APK" />
        {user && canCreateRequest(user, projectId) && artifacts.data?.some((entry) => entry.id === item.id && entry.archived_at === null) &&
          <Link className="read-button" to={'/projects/' + projectId + '/requests?artifact=' + item.id}>Tạo yêu cầu từ APK này</Link>}
      </div> : <EmptyState>APK không thuộc dự án này.</EmptyState>}</QueryView>
    </Drawer>}
    {conflict && <div className="panel space-y-2">
      <ErrorBanner error={conflict} />
      <p>Kiểm tra lại trạng thái APK sau khi tải lại.</p>
      <button type="button" className="read-button" disabled={artifacts.isFetching} onClick={() => setConflict(undefined)}>Đã xem</button>
    </div>}
    <section className="panel space-y-3">
      <QueryView query={artifacts}>{(items) => <>
        {items.length === 0 ? <EmptyState>Chưa có APK trên trang này.</EmptyState> :
          <ReadTable label="Danh sách APK" headings={['Phiên bản', 'Package', 'Dung lượng', 'Người tải', 'Thời gian', 'Trạng thái', 'Thao tác']}>
            {items.slice(0, pageSize).map((item) => <tr key={item.id}>
              <td><button type="button" className="read-link" onClick={() => openArtifact(item.id)}>{item.version_name || item.version_code}</button>
                <div className="font-mono text-muted-foreground">{item.version_code}</div></td>
              <td className="break-all">{item.package_name}</td>
              <td className="whitespace-nowrap">{formatBytes(item.size)}</td>
              <td className="break-all">{name(item.uploaded_by)}</td>
              <td><EpochTime seconds={item.created_at} /></td>
              <td>{item.archived_at !== null ? 'Đã lưu trữ' : 'Đang dùng'}</td>
              <td>{user && canArchiveArtifact(user, item) && <ArchiveAction item={item} blocked={!!conflict || artifacts.isRefetching} onConflict={setConflict} />}</td>
            </tr>)}
          </ReadTable>}
        {(offset > 0 || items.length > pageSize) && <nav aria-label="Trang APK" className="flex gap-2">
          <button type="button" className="read-button" disabled={offset === 0} onClick={() => setOffset(offset - pageSize)}>Trang trước</button>
          <button type="button" className="read-button" disabled={items.length <= pageSize} onClick={() => setOffset(offset + pageSize)}>Trang sau</button>
        </nav>}
      </>}</QueryView>
    </section>
  </ReadPage>
}

function ArchiveAction({ item, blocked, onConflict }: { item: ArchiveArtifact; blocked: boolean; onConflict: (error: ApiError) => void }) {
  const [version, setVersion] = useState<number>()
  const client = useQueryClient()
  const { maintenance } = useSession()
  const archived = item.archived_at !== null
  const label = archived ? 'Khôi phục APK' : 'Lưu trữ APK'
  const refresh = () => client.invalidateQueries({ queryKey: ['artifacts', item.project_id] })
  const mutation = useIdempotentMutation<ArchiveArtifact>(() => {
    setVersion(undefined)
    void refresh()
  }, (error) => {
    if (error instanceof ApiError && error.code === 'VERSION_CONFLICT') {
      setVersion(undefined)
      onConflict(error)
      void refresh()
    }
  })

  return <>
    <button type="button" className="read-button" disabled={!!maintenance || blocked} onClick={() => setVersion(item.version)}>{label}</button>
    {version !== undefined && <ReasonDialog title={label} confirmLabel={label} pending={mutation.pending} disabled={!!maintenance}
      onClose={() => setVersion(undefined)} onSubmit={(reason) => mutation.run(
        createJsonMutationIntent({ reason, expected_version: version }),
        (intent) => developerApi.archive(item.id, archived, intent),
      )}>
      <p>Lưu trữ APK không xóa lịch sử phát hành hoặc bằng chứng.</p>
      <MutationFeedback {...mutation} disabled={!!maintenance} />
    </ReasonDialog>}
  </>
}
