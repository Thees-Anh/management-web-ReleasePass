import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { ApiError } from '@/api/client'
import { adminApi } from '@/api/endpoints/admin'
import { canManageCards } from '@/auth/permissions'
import type { Me } from '@/types/phase-one'
import { extendedApi } from '@/api/endpoints/phase-six'
import { createMutationIntent } from '@/api/idempotency'
import { useSession } from '@/auth/session-context'
import { CopyField, EmptyState, EpochTime, HashText, QueryView, ReadPage } from '@/components/ReadUI'
import { features, verificationLab } from '@/config/features'
import { MutationFeedback } from '@/features/developer/MutationFeedback'
import { useIdempotentMutation } from '@/features/developer/useIdempotentMutation'
import { apkFileError } from '@/features/developer/validation'
import { formatBytes } from '@/lib/format'
import { verificationLabels, type Verification } from '@/types/extended'
import type { Artifact } from '@/types/phase-two'
import { Unavailable } from './Unavailable'

export function ComparisonPage({ requestId }: { requestId: string }) {
  return features.apkCompare ? <ComparisonContent requestId={requestId} /> : <Unavailable title="So sánh APK" />
}

function ComparisonContent({ requestId }: { requestId: string }) {
  const query = useQuery({ queryKey: ['comparison', requestId], queryFn: ({ signal }) => extendedApi.comparison(requestId, signal) })
  return <ReadPage title="So sánh APK">
    <button type="button" className="read-button" disabled={query.isFetching} onClick={() => void query.refetch()}>Tải lại so sánh</button>
    {query.error instanceof ApiError && query.error.code === 'COMPARISON_STALE' && <p role="status">Bản so sánh đã cũ. Tải lại để xem phiên bản hiện tại.</p>}
    <QueryView query={query}>{(item) => <>
      <div className="grid gap-4 lg:grid-cols-2">
        <ArtifactSnapshot title="Bản đang cài" item={item.baseline} />
        <ArtifactSnapshot title="Bản đề nghị" item={item.proposed} />
      </div>
      <section className="panel space-y-4">
        <h2 className="section-title">Quyền Android khai báo</h2>
        <p className="text-sm text-muted-foreground">Quyền trong manifest có thể khác quyền được hệ điều hành cấp khi chạy.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <PermissionList title="Quyền thêm" values={item.permissions_added} />
          <PermissionList title="Quyền bỏ" values={item.permissions_removed} />
        </div>
        {item.policy_warnings.length > 0 && <ul className="rounded-lg bg-amber-50 p-4 text-amber-950">
          {item.policy_warnings.map((warning) => <li key={warning}>{warning}</li>)}
        </ul>}
        <div className="text-sm">Phiên bản so sánh <HashText hash={item.comparison_version} label="phiên bản so sánh" /></div>
      </section>
    </>}</QueryView>
  </ReadPage>
}

function ArtifactSnapshot({ title, item }: { title: string; item: Artifact | null }) {
  return <section className="panel min-w-0 space-y-3">
    <h2 className="section-title">{title}</h2>
    {item ? <dl className="space-y-2 text-sm">
      <div><dt>Artifact ID</dt><dd className="break-all"><code>{item.id}</code><CopyField value={item.id} label="Artifact ID" /></dd></div>
      <div><dt>Package</dt><dd className="break-all">{item.package_name}</dd></div>
      <div><dt>Phiên bản</dt><dd>{item.version_name} · <code>{item.version_code}</code></dd></div>
      <div><dt>Dung lượng</dt><dd>{formatBytes(item.size)}</dd></div>
      <div><dt>SHA-256 APK</dt><dd><HashText hash={item.sha256} label="SHA-256 APK" /></dd></div>
      <div><dt>SHA-256 chứng chỉ</dt><dd><HashText hash={item.certificate_sha256} label="SHA-256 chứng chỉ" /></dd></div>
    </dl> : <EmptyState>Chưa có bản nền.</EmptyState>}
  </section>
}

function PermissionList({ title, values }: { title: string; values: string[] }) {
  return <div><h3 className="font-semibold">{title}</h3>
    {values.length ? <ul className="space-y-1">{values.map((item) => <li className="break-all font-mono text-sm" key={item}>{item}</li>)}</ul>
      : <p className="text-sm text-muted-foreground">—</p>}
  </div>
}

type VerificationProps = { requestId: string; artifact?: Artifact; user?: Me }

export function VerificationPage({ requestId, ...context }: VerificationProps) {
  return features.verification ? <VerificationContent key={requestId} requestId={requestId} {...context} /> : <Unavailable title="Kiểm chứng" />
}

function VerificationContent({ requestId, artifact, user }: VerificationProps) {
  const query = useQuery({ queryKey: ['verification', requestId], queryFn: ({ signal }) => extendedApi.verification(requestId, signal) })
  const [sample, setSample] = useState<Verification>()
  const client = useQueryClient()
  return <ReadPage title="Kiểm chứng">
    <button type="button" className="read-button" onClick={() => {
      setSample(undefined)
      void client.invalidateQueries({ queryKey: ['verification', requestId] })
    }}>Tải lại kiểm chứng</button>
    <QueryView query={query}>{(result) => <VerificationResult result={sample ?? result} artifact={artifact} user={user} title={sample ? 'Kết quả trên bản sao thử' : 'Kết quả kiểm chứng'} />}</QueryView>
    {verificationLab && <VerificationTest requestId={requestId} onResult={setSample} />}
  </ReadPage>
}

export function VerificationResult({ result, title, artifact, user }: {
  result: Verification; title: string; artifact?: Artifact; user?: Me
}) {
  const evidence = result.evidence ?? []
  const cardIds = [...new Set(evidence.filter(({ descriptor }) => user &&
    (canManageCards(user) || descriptor.approver_user_id === user.id)).map(({ descriptor }) => descriptor.card_id))]
  const keys = useQueries({ queries: cardIds.map((id) => ({
    queryKey: ['admin-card-keys', id], queryFn: ({ signal }: { signal: AbortSignal }) => adminApi.keys(id, signal),
  })) })
  const signature = result.signature_valid.ok
  const eligible = result.can_deploy
  return <section className="panel space-y-4" aria-label={title}>
    <h2 className="section-title">{title}</h2>
    <div className="flex flex-wrap gap-2">
      <span className={signature ? 'rounded-control bg-success-soft px-3 py-1 text-success' : 'rounded-control bg-danger-soft px-3 py-1 text-danger'}>
        {signature ? 'Chữ ký hợp lệ' : 'Chữ ký chưa được xác thực'}
      </span>
      <span className={eligible ? 'rounded-control bg-success-soft px-3 py-1 text-success' : 'rounded-control bg-warning-soft px-3 py-1 text-warning'}>
        {eligible ? 'Đủ điều kiện triển khai' : 'Chưa đủ điều kiện triển khai'}
      </span>
    </div>
    <dl className="grid gap-3 sm:grid-cols-2">
      <div><dt className="font-semibold">SHA-256 APK</dt><dd><HashText hash={artifact?.sha256 ?? evidence[0]?.artifact_sha256} label="SHA-256 APK" /></dd>
        <dd className="text-sm text-muted-foreground">Dấu vân tay của tệp APK.</dd></div>
      <div><dt className="font-semibold">Chứng chỉ Android</dt><dd><HashText hash={artifact?.certificate_sha256 ?? evidence[0]?.descriptor.certificate_sha256} label="SHA-256 chứng chỉ Android" /></dd>
        <dd className="text-sm text-muted-foreground">Dấu vân tay SHA-256 của chứng chỉ ký APK.</dd></div>
    </dl>
    <p className="text-sm text-muted-foreground">Kiểm tra lúc <EpochTime seconds={result.checked_at} /></p>
    <ul className="divide-y divide-border">
      {(Object.keys(verificationLabels) as (keyof typeof verificationLabels)[]).map((key) => <li key={key} className="py-3">
        <span className="font-medium">{verificationLabels[key]}</span>
        <strong className={result[key].ok ? 'ml-2 text-success' : 'ml-2 text-destructive'}>{result[key].ok ? 'Đạt' : 'Không đạt'}</strong>
        {result[key].reason && <p className="text-sm text-muted-foreground">{result[key].reason}</p>}
      </li>)}
    </ul>
    {evidence.map((entry, index) => {
      const query = keys[cardIds.indexOf(entry.descriptor.card_id)]
      const key = query?.data?.find((item) => item.key_version === entry.key_version && item.fingerprint === entry.fingerprint)
      return <section key={entry.descriptor_hash + index} className="space-y-3 rounded-lg border border-border p-3">
        <h3 className="font-semibold">Lượt ký {index + 1}</h3>
        <div>
          <h4 className="font-semibold">Public key thẻ</h4>
          <p className="text-sm text-muted-foreground">Khóa công khai dùng để kiểm tra chữ ký phê duyệt.</p>
          <p className="text-sm">Phiên bản khóa {entry.key_version} · Dấu vân tay <HashText hash={entry.fingerprint} label="dấu vân tay khóa thẻ" /></p>
          {key ? <p className="break-all text-sm"><code>{key.public_key_hex}</code><CopyField value={key.public_key_hex} label="public key thẻ" /></p>
            : <p className="text-sm text-muted-foreground">{query?.isPending ? 'Đang tải khóa công khai…' : 'Chỉ có dấu vân tay khóa trong bằng chứng được phép xem.'}</p>}
        </div>
        <div>
          <h4 className="font-semibold">Chữ ký phê duyệt</h4>
          <p className="text-sm text-muted-foreground">Chữ ký ECDSA của thẻ trên descriptor của lượt duyệt.</p>
          <p className="text-sm">Counter <code>{entry.sign_counter}</code> · SHA-256 descriptor <HashText hash={entry.descriptor_hash} label="SHA-256 descriptor" /></p>
          <p className="break-all text-sm"><code>{entry.signature_hex}</code><CopyField value={entry.signature_hex} label="chữ ký phê duyệt" /></p>
        </div>
      </section>
    })}
    <details className="rounded-lg border border-border p-3">
      <summary className="min-h-11 cursor-pointer py-3">Chi tiết kỹ thuật</summary>
      <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-all rounded bg-muted p-3 text-sm" tabIndex={0}>{JSON.stringify(result, null, 2)}</pre>
    </details>
  </section>
}

function VerificationTest({ requestId, onResult }: { requestId: string; onResult: (result: Verification) => void }) {
  const { maintenance } = useSession()
  const [file, setFile] = useState<File>()
  const [error, setError] = useState('')
  const mutation = useIdempotentMutation(onResult)
  return <form className="panel space-y-3" onSubmit={(event) => {
    event.preventDefault()
    const message = apkFileError(file)
    setError(message)
    if (!message && file && !maintenance) mutation.run(createMutationIntent(file, 'application/octet-stream'),
      (intent) => extendedApi.testVerification(requestId, intent))
  }}>
    <h2 className="section-title">Kiểm chứng bản sao trong mock</h2>
    <label className="block space-y-1 text-sm font-medium"><span>Bản sao APK</span>
      <input className="read-select py-2" type="file" accept=".apk" onChange={(event) => setFile(event.target.files?.[0])} /></label>
    {error && <p role="alert" className="text-destructive">{error}</p>}
    <button type="submit" className="read-button" disabled={mutation.pending || !!maintenance}>Kiểm chứng bản sao</button>
    <MutationFeedback {...mutation} disabled={!!maintenance} />
  </form>
}
