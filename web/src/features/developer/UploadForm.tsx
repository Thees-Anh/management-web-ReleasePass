import { Link } from 'react-router-dom'
import { CopyId } from '@/components/ui/CopyId'
import { formatBytes } from '@/lib/format'
import { ApiError } from '@/api/client'
import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { readApi } from '@/api/endpoints/phase-two'
import { developerApi } from '@/api/endpoints/developer'
import { createMutationIntent } from '@/api/idempotency'
import { useSession } from '@/auth/session-context'
import type { Artifact } from '@/types/phase-two'
import { MutationFeedback } from './MutationFeedback'
import { useIdempotentMutation } from './useIdempotentMutation'
import { apkFileError } from './validation'

export function UploadForm({ projectId, onDuplicate }: { projectId: string; onDuplicate: () => void }) {
  const client = useQueryClient()
  const { maintenance } = useSession()
  const [file, setFile] = useState<File>()
  const [progress, setProgress] = useState<number>()
  const [validation, setValidation] = useState('')
  const [uploaded, setUploaded] = useState<Artifact>()
  const knownIds = useRef<Set<string>>()
  const [duplicateId, setDuplicateId] = useState<string>()
  const mutation = useIdempotentMutation<Artifact>((item) => {
    if (knownIds.current?.has(item.id)) setDuplicateId(item.id)
    else setUploaded(item)
    void client.invalidateQueries({ queryKey: ['artifacts', projectId] })
  }, (error) => {
    if (!(error instanceof ApiError) || !['APK_DUPLICATE', 'ARTIFACT_DUPLICATE'].includes(error.code)) return
    const details = error.details
    if (details && typeof details === 'object' && 'artifact_id' in details && typeof details.artifact_id === 'string') {
      setDuplicateId(details.artifact_id)
    }
  })
  const locked = mutation.pending || !!maintenance

  return <form className="panel space-y-4" onSubmit={(event) => {
    event.preventDefault()
    const error = apkFileError(file)
    setValidation(error)
    if (error || !file || locked) return
    setUploaded(undefined)
    setDuplicateId(undefined)
    knownIds.current = undefined
    mutation.run(createMutationIntent(file, 'application/octet-stream'), async (intent) => {
      setProgress(undefined)
      if (!knownIds.current) {
        const existing = await readApi.artifacts(projectId, new AbortController().signal)
        knownIds.current = new Set(existing.map((item) => item.id))
      }
      return developerApi.upload(projectId, intent, setProgress)
    })
  }}>
    <h2 className="section-title">Tải APK lên</h2>
    <div>
      <label htmlFor="apk-file" className="block text-sm font-medium">Tệp APK</label>
      <input id="apk-file" type="file" accept=".apk,application/vnd.android.package-archive" disabled={locked}
        aria-invalid={!!validation} aria-describedby={validation ? 'apk-error' : 'apk-limit'}
        className="mt-2 block w-full max-w-lg rounded-lg border border-border p-2 text-sm"
        onChange={(event) => { setFile(event.target.files?.[0]); setUploaded(undefined); setDuplicateId(undefined); setValidation('') }} />
      <p id="apk-limit" className="mt-1 text-sm text-muted-foreground">Tối đa 100 MiB.</p>
      {file && <p className="break-all text-sm">{file.name} · {formatBytes(file.size)}</p>}
      {validation && <p id="apk-error" className="mt-1 text-sm text-destructive">{validation}</p>}
    </div>
    {mutation.pending && (progress === undefined ? <p role="status">Đang tải…</p> : <div>
      <label htmlFor="apk-progress" className="block text-sm">Tiến trình tải lên · {progress}%</label>
      <progress id="apk-progress" className="mt-2 w-full max-w-lg accent-primary" value={progress} max={100} />
    </div>)}
    <MutationFeedback {...mutation} disabled={!!maintenance} />
    {mutation.error instanceof ApiError && mutation.error.code === 'VALIDATION_ERROR' && mutation.error.message === 'Invalid single-signer APK.' &&
      <p className="text-sm text-destructive">APK không hợp lệ. Kiểm tra chữ ký và dùng lại APK nguyên vẹn từ bản build.</p>}
    {duplicateId && <p role="status">APK đã có trong kho. <Link className="read-link" to={`?artifact=${duplicateId}&archived=1`} onClick={onDuplicate}>Xem APK hiện có</Link></p>}
    {uploaded && <section className="space-y-2">
      <p role="status" className="text-sm font-medium text-success">Đã nhận {uploaded.package_name} · {uploaded.version_name}.</p>
      <details><summary>Hash và chứng chỉ</summary>
        <CopyId value={uploaded.sha256} label="SHA-256 APK" />
        <CopyId value={uploaded.certificate_sha256} label="SHA-256 chứng chỉ" />
      </details>
      <Link className="read-button bg-primary text-primary-foreground" to={`/projects/${projectId}/requests?artifact=${uploaded.id}`}>Tạo yêu cầu từ APK này</Link>
    </section>}
    <button type="submit" className="read-button" disabled={locked}>{mutation.pending ? 'Đang tải lên…' : 'Tải lên'}</button>
  </form>
}
