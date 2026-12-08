import { refreshOnFreeze, useReleaseControl } from '@/features/extended/release-queries'
import { useIsFetching, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { ApiError } from '@/api/client'
import { developerApi, type RequestAction } from '@/api/endpoints/developer'
import { createJsonMutationIntent } from '@/api/idempotency'
import { canEditDraft, canResubmit, canSubmit, canWithdraw } from '@/auth/permissions'
import { useSession } from '@/auth/session-context'
import { ErrorBanner } from '@/components/ErrorBanner'
import type { Me, ReleaseRequest } from '@/types/phase-one'
import { MutationFeedback } from './MutationFeedback'
import { RequestEditor } from './RequestEditor'
import { useIdempotentMutation } from './useIdempotentMutation'

export function RequestActions({ request, user, projectName, hasEffectiveApproval, roundInvalid }: {
  request: ReleaseRequest; user: Me; projectName: string; hasEffectiveApproval?: boolean; roundInvalid?: boolean
}) {
  const { maintenance } = useSession()
  const client = useQueryClient()
  const frozen = useReleaseControl(request.project_id).data?.frozen === true
  const [editing, setEditing] = useState(false)
  const [conflict, setConflict] = useState<ApiError>()
  const dialog = useRef<HTMLDialogElement>(null)
  const queryKey = ['release-request', request.id]
  const refreshing = useIsFetching({ queryKey }) > 0

  useEffect(() => {
    if (conflict && !dialog.current?.open) dialog.current?.showModal()
  }, [conflict])

  function refresh() {
    void client.invalidateQueries({ queryKey: ['release-requests', request.project_id] })
    void client.invalidateQueries({ queryKey: ['project-history', request.project_id] })
    void client.invalidateQueries({ queryKey: ['request-approvals', request.id] })
  }

  function saved(result: ReleaseRequest) {
    client.setQueryData(queryKey, result)
    setEditing(false)
    refresh()
  }

  function reconcile(error: ApiError) {
    setConflict(error)
    setEditing(false)
    void client.invalidateQueries({ queryKey })
    refresh()
  }

  const mutation = useIdempotentMutation(saved, (error) => {
    refreshOnFreeze(error, client, request.project_id)
    if (error instanceof ApiError && error.code === 'VERSION_CONFLICT') reconcile(error)
  })
  const editable = canEditDraft(user, request)
  const buttons: { action: RequestAction; label: string; visible: boolean }[] = [
    { action: 'submit', label: 'Gửi duyệt', visible: canSubmit(user, request) },
    { action: 'withdraw', label: 'Rút yêu cầu', visible: canWithdraw(user, request) },
    { action: 'resubmit', label: 'Gửi lại', visible: hasEffectiveApproval === false && canResubmit(user, { ...request, approval_round_invalidated: request.approval_round_invalidated || roundInvalid === true }, false) },
  ]

  return <>
    {(editable || buttons.some((item) => item.visible) || !!mutation.error) && (
      <section className="panel space-y-3" aria-label="Thao tác yêu cầu">
        <div className="flex flex-wrap gap-2">
          {editable && !editing && <button type="button" className="read-button" disabled={!!maintenance || mutation.pending || refreshing} onClick={() => setEditing(true)}>Sửa bản nháp</button>}
          {buttons.filter((item) => item.visible).map(({ action, label }) =>
            <button type="button" key={action} className="read-button" disabled={editing || !!maintenance || mutation.pending || refreshing || (action !== 'withdraw' && frozen)}
              onClick={() => mutation.run(createJsonMutationIntent({ revision: request.revision }),
                (intent) => developerApi.action(request.id, action, intent))}>{label}</button>)}
        </div>
        {mutation.pending && <p role="status" className="text-sm">Đang gửi yêu cầu…</p>}
        {!(mutation.error instanceof ApiError && mutation.error.code === 'VERSION_CONFLICT') &&
          <MutationFeedback {...mutation} disabled={!!maintenance || editing || frozen} />}
      </section>
    )}
    {editing && editable && <RequestEditor key={request.revision} projectId={request.project_id} projectName={projectName} user={user}
      initial={request} action={(intent) => developerApi.update(request.id, intent)} onSuccess={saved}
      onConflict={reconcile} onCancel={() => setEditing(false)} />}
    <dialog ref={dialog} onCancel={(event) => { if (refreshing) event.preventDefault() }} onClose={() => setConflict(undefined)} aria-labelledby="version-conflict-heading"
      className="m-auto w-[min(28rem,calc(100%-2rem))] space-y-4 rounded-xl border border-border bg-white p-6 backdrop:bg-slate-950/50">
      <h2 id="version-conflict-heading" className="text-lg font-semibold">Dữ liệu đã thay đổi</h2>
      <p>Yêu cầu đang được tải lại. Kiểm tra bản mới trước khi thao tác tiếp.</p>
      {conflict && <ErrorBanner error={conflict} />}
      <form method="dialog"><button className="read-button" disabled={refreshing}>Đóng</button></form>
    </dialog>
  </>
}
