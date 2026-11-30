import { canUploadArtifact } from '@/auth/permissions'
import { UploadForm } from '@/features/developer/UploadForm'
import type { Me } from '@/types/phase-one'
import { useQuery } from '@tanstack/react-query'
import { readApi } from '@/api/endpoints/extended/phase-two'
import { DownloadButton } from '@/components/DownloadButton'
import { EmptyState, HashText, QueryView, ReadPage, ReadTable } from '@/components/ReadUI'
import { formatBytes } from '@/lib/format'

export function ArtifactsPage({ projectId, user }: { projectId: string; user?: Me }) {
  const artifacts = useQuery({
    queryKey: ['artifacts', projectId],
    queryFn: ({ signal }) => readApi.artifacts(projectId, signal),
  })
  return <ReadPage title="Kho APK">
    {user && canUploadArtifact(user, projectId) && <UploadForm projectId={projectId} />}
    <section className="panel">
      <QueryView query={artifacts}>{(items) => items.length === 0 ? (
        <EmptyState>Dự án chưa có APK.</EmptyState>
      ) : (
        <ReadTable label="Danh sách APK" headings={['Package', 'Phiên bản', 'Dung lượng', 'SHA-256 APK', 'SHA-256 chứng chỉ', 'Tải xuống']}>
          {items.map((item) => <tr key={item.id}>
            <td className="font-medium">{item.package_name}</td>
            <td><div>{item.version_name}</div><div className="font-mono text-muted-foreground">{item.version_code}</div></td>
            <td className="whitespace-nowrap">{formatBytes(item.size)}</td>
            <td><HashText hash={item.sha256} label="SHA-256 APK" /></td>
            <td><HashText hash={item.certificate_sha256} label="SHA-256 chứng chỉ" /></td>
            <td><DownloadButton fetchFile={() => readApi.downloadArtifact(item.id)} filename={`${item.id}.apk`} label="Tải APK" /></td>
          </tr>)}
        </ReadTable>
      )}</QueryView>
    </section>
  </ReadPage>
}
