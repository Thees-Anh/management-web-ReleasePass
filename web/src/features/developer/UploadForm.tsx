import { ApiError } from '@/api/client'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { developerApi } from '@/api/endpoints/extended/developer'
import { createMutationIntent } from '@/api/idempotency'
import { useSession } from '@/auth/session-context'
import type { Artifact } from '@/types/phase-two'
import { MutationFeedback } from './MutationFeedback'
import { useIdempotentMutation } from './useIdempotentMutation'
import { apkFileError } from './validation'

export function UploadForm({ projectId }: { projectId: string }) {
  const client = useQueryClient()
  const { maintenance } = useSession()
  const [file, setFile] = useState<File>()
  const [progress, setProgress] = useState(0)
  const [validation, setValidation] = useState('')
  const [uploaded, setUploaded] = useState<Artifact>()
  const mutation = useIdempotentMutation<Artifact>((item) => {
    setUploaded(item)
    void client.invalidateQueries({ queryKey: ['artifacts', projectId] })
  })
  const locked = mutation.pending || !!maintenance

  return <form className="panel space-y-4" onSubmit={(event) => {
    event.preventDefault()
    const error = apkFileError(file)
    setValidation(error)
    if (error || !file || locked) return
    setUploaded(undefined)
    mutation.run(createMutationIntent(file, 'application/octet-stream'), (intent) => {
      setProgress(0)
      return developerApi.upload(projectId, intent, setProgress)
    })
  }}>
    <h2 className="section-title">Tải APK lên</h2>
    <div>
      <label htmlFor="apk-file" className="block text-sm font-medium">Tệp APK</label>
      <input id="apk-file" type="file" accept=".apk,application/vnd.android.package-archive" disabled={locked}
        aria-invalid={!!validation} aria-describedby={validation ? 'apk-error' : 'apk-limit'}
        className="mt-2 block w-full max-w-lg rounded-lg border border-border p-2 text-sm"
        onChange={(event) => { setFile(event.target.files?.[0]); setUploaded(undefined); setValidation('') }} />
      <p id="apk-limit" className="mt-1 text-sm text-muted-foreground">Tối đa 100 MiB.</p>
      {validation && <p id="apk-error" className="mt-1 text-sm text-destructive">{validation}</p>}
    </div>
    {mutation.pending && <div>
      <label htmlFor="apk-progress" className="block text-sm">Tiến trình tải lên · {progress}%</label>
      <progress id="apk-progress" className="mt-2 w-full max-w-lg accent-primary" value={progress} max={100} />
    </div>}
    <MutationFeedback {...mutation} disabled={!!maintenance} />
    {mutation.error instanceof ApiError && mutation.error.code === 'APK_POLICY_MISMATCH' &&
      <p className="text-sm text-destructive">{mutation.error.message}</p>}
    {uploaded && <p role="status" className="text-sm font-medium text-primary">Đã nhận {uploaded.package_name} · {uploaded.version_name}.</p>}
    <button type="submit" className="read-button" disabled={locked}>{mutation.pending ? 'Đang tải lên…' : 'Tải lên'}</button>
  </form>
}
