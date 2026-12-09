import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '@/api/client'
import { cardsApi } from '@/api/endpoints/cards'
import { handoffApi, type SigningChallenge } from '@/api/endpoints/handoff'
import { projectsApi } from '@/api/endpoints/phase-one'
import { readApi } from '@/api/endpoints/phase-two'
import { extendedApi } from '@/api/endpoints/phase-six'
import { createJsonMutationIntent } from '@/api/idempotency'
import { canPrepare, canSign } from '@/auth/permissions'
import { useSession } from '@/auth/session-context'
import { CopyField, EpochTime, QueryView, ReadPage, StatusBadge } from '@/components/ReadUI'
import { MutationFeedback } from '@/features/developer/MutationFeedback'
import { useIdempotentMutation } from '@/features/developer/useIdempotentMutation'
import { GroupProgress } from '@/features/extended/GroupProgress'
import { refreshOnFreeze, useReleaseControl } from '@/features/extended/release-queries'
import { actionLabels } from '@/features/read/request-labels'
import { useProjectMembers } from '@/features/read/useProjectMembers'
import type { ApprovalGroup, Comparison } from '@/types/extended'
import type { components } from '@/types/generated/api'
import type { Device, Me, ReleaseRequest } from '@/types/phase-one'
import type { ApprovalRecord } from '@/types/phase-two'
import { ApprovalActions } from './ApprovalActions'
import { ApprovalBridge } from './ApprovalBridge'
import { approvalPolling, refreshApprovals } from './approval-queries'
import { SigningComparison } from './SigningComparison'
import { apkVersion } from './signing-labels'

export function SigningPage({ request, user, projectName }: { request: ReleaseRequest; user: Me; projectName: string }) {
  const comparison = useQuery({
    queryKey: ['comparison', request.id, request.revision, request.artifact_id, request.device_id],
    queryFn: ({ signal }) => extendedApi.comparison(request.id, signal),
    ...approvalPolling,
  })
  const approvals = useQuery({
    queryKey: ['request-approvals', request.id], queryFn: ({ signal }) => readApi.approvals(request.id, signal),
    ...approvalPolling,
  })
  const groupId = request.approval_group_id
  const group = useQuery({
    queryKey: ['approval-group', request.id], queryFn: ({ signal }) => extendedApi.group(request.id, signal),
    enabled: !!groupId, ...approvalPolling,
  })
  const devices = useQuery({
    queryKey: ['devices', request.environment_id], queryFn: ({ signal }) => projectsApi.devices(request.environment_id, signal),
    ...approvalPolling,
  })
  const name = useProjectMembers(request.project_id)
  const device = devices.isSuccess ? devices.data.find(({ id }) => id === request.device_id) : undefined
  const ownApproval = approvals.isSuccess ? approvals.data.find((item) =>
    item.approver_id === user.id && item.revision === request.revision) : undefined
  const currentGroup = group.isSuccess && group.data.id === groupId && group.data.revision === request.revision ? group.data : undefined
  const groupQuery = { data: currentGroup, error: group.error }
  const roundInvalid = currentGroup?.status === 'INVALIDATED'
  return <ReadPage title="Xem và ký duyệt" subtitle={projectName}>
    <Link className="read-link" to={`/requests/${request.id}`}>Về chi tiết yêu cầu</Link>
    <section className="panel space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge status={request.status} />
        <span className="break-all">{actionLabels[request.action]} · {device?.name ?? request.device_id}</span>
        <span className="break-all text-sm text-muted-foreground">Người gửi · {name(request.requester_id)}</span>
      </div>
      <p className="break-words">{request.reason}</p>
    </section>
    <div className="grid items-start gap-4 lg:grid-cols-12">
      <section className="panel min-w-0 space-y-4 lg:col-span-8" aria-label="Xem và so sánh APK">
        <h2 className="section-title">1. Xem và so sánh</h2>
        <QueryView query={comparison}>{(data) => <SigningComparison comparison={data} />}</QueryView>
      </section>
      <div className="min-w-0 space-y-4 lg:col-span-4">
        <QueryView query={approvals}>{() =>
          <ReviewSession key={reviewIdentity(request, comparison.data)}
            request={request} user={user} comparison={comparison.isSuccess ? comparison.data : undefined}
            device={device} approval={ownApproval} groupQuery={groupQuery} readingResult={approvals.isFetching || group.isFetching} ownerNameFor={(id) => {
              const label = name(id)
              return label === id ? undefined : label
            }} onRefreshComparison={() => void comparison.refetch()} />
        }</QueryView>
        <ApprovalActions key={request.revision} request={request} user={user} approvals={approvals.isSuccess ? approvals.data : []}
          showSign={false} roundInvalid={roundInvalid} />
      </div>
    </div>
  </ReadPage>
}

function reviewIdentity(request: ReleaseRequest, comparison?: Comparison) {
  return JSON.stringify([request.id, request.revision, request.artifact_id, request.device_id, request.environment_id,
    request.action, request.target_deployment_id, request.approval_group_id, request.policy_version,
    comparison?.comparison_version, comparison?.proposed.sha256, comparison?.baseline?.id, comparison?.baseline?.sha256, comparison?.base_deployment_id])
}

function ReviewSession({ request, user, comparison, device, approval, groupQuery, readingResult, ownerNameFor, onRefreshComparison }: {
  request: ReleaseRequest; user: Me; comparison?: Comparison; device?: Device; approval?: ApprovalRecord
  groupQuery: { data?: ApprovalGroup; error: Error | null }; readingResult: boolean; ownerNameFor: (id: string) => string | undefined
  onRefreshComparison: () => void
}) {
  const { maintenance } = useSession()
  const client = useQueryClient()
  const lockId = useId()
  const [acknowledged, acknowledge] = useState(false)
  const [challenge, setChallenge] = useState<SigningChallenge>()
  const [frameOpen, openFrame] = useState(false)
  const [reconciling, setReconciling] = useState(false)
  const [notice, setNotice] = useState('')
  const control = useReleaseControl(request.project_id)
  const grouped = !!(request.approval_group_id || request.approver_ids?.length)
  const group = groupQuery.data
  const canReview = canSign(user, request) && !approval && group?.status !== 'INVALIDATED'
  const cards = useQuery({
    queryKey: ['signing-cards', user.id], queryFn: ({ signal }) => cardsApi.list(signal), enabled: canReview,
  })
  const card = cards.isSuccess ? cards.data.find((item) => item.owner_id === user.id && item.status === 'ACTIVE') : undefined

  function reset(message: string) {
    acknowledge(false)
    setChallenge(undefined)
    openFrame(false)
    setReconciling(false)
    setNotice(message)
  }

  const create = useIdempotentMutation<SigningChallenge>((result) => {
    if (result.expires_at * 1000 <= Date.now()) {
      reset('Phiên ký đã hết hạn. Hãy xem lại APK.')
      return
    }
    const descriptor = result.descriptor
    if (!descriptor || !comparison || descriptor.challenge_id !== result.id || descriptor.request_id !== request.id
      || descriptor.revision !== request.revision || descriptor.action !== request.action
      || descriptor.artifact_id !== request.artifact_id || descriptor.device_id !== request.device_id
      || descriptor.environment_id !== request.environment_id || descriptor.project_id !== request.project_id
      || descriptor.artifact_sha256 !== comparison.proposed.sha256 || descriptor.comparison_version !== comparison.comparison_version
      || descriptor.version_code !== comparison.proposed.version_code || descriptor.package_name !== comparison.proposed.package_name
      || descriptor.certificate_sha256 !== comparison.proposed.certificate_sha256
      || descriptor.base_deployment_id !== comparison.base_deployment_id || descriptor.approver_user_id !== user.id
      || descriptor.card_id !== card?.id || (descriptor.approval_group_id ?? null) !== (request.approval_group_id ?? null)) {
      reset('Bản cần ký không khớp với APK đã xem. Hãy tải lại và kiểm tra APK.')
      onRefreshComparison()
      void refreshApprovals(client, request)
      return
    }
    setChallenge(result)
  }, (error) => {
    refreshOnFreeze(error, client, request.project_id)
    if (error instanceof ApiError && ['VERSION_CONFLICT', 'COMPARISON_STALE', 'APPROVAL_GROUP_INVALID'].includes(error.code)) {
      reset('Nội dung ký đã thay đổi. Hãy xem lại APK.')
      onRefreshComparison()
      void refreshApprovals(client, request)
    }
  })

  const verified = approval && (!challenge || approval.descriptor_hash === challenge.descriptor_hash)
    && (!grouped || group?.members.some((member) => member.approval_id === approval.id)) ? approval : undefined
  const expiresAt = verified ? undefined : challenge?.expires_at
  useEffect(() => {
    if (!expiresAt) return
    const expireIfNeeded = () => {
      if (Date.now() >= expiresAt * 1000) reset('Phiên ký đã hết hạn. Hãy xem lại APK.')
    }
    const timer = window.setTimeout(expireIfNeeded, Math.max(0, expiresAt * 1000 - Date.now()))
    document.addEventListener('visibilitychange', expireIfNeeded)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', expireIfNeeded)
    }
  }, [expiresAt])

  const blocked = maintenance ? 'Hệ thống đang bảo trì.' : control.error || !control.data
    ? 'Chưa xác định được trạng thái khóa phát hành.' : control.data.frozen ? 'Dự án đang khóa phát hành.'
      : !canReview ? 'Vòng duyệt hiện tại không mở cho chữ ký mới.'
        : grouped && !group ? 'Chưa tải được vòng duyệt.'
          : !comparison || comparison.proposed.id !== request.artifact_id ? 'Đang chờ bản so sánh APK hiện hành.'
            : !device ? 'Chưa xác định được thiết bị đích.'
              : !acknowledged ? 'Hãy xác nhận đã kiểm tra APK.'
                : !card ? 'Cần thẻ đang hoạt động của bạn.' : ''
  const lockReason = blocked || (create.pending ? 'Đang lấy bản cần ký.' : !challenge ? 'Chưa có bản cần ký.' : '')
  const resultPending = reconciling || !!approval

  return <>
    {!verified && <section className="panel space-y-3" aria-label="Phiên ký">
      <label className="flex min-h-11 items-center gap-2 font-medium">
        <input type="checkbox" checked={acknowledged} disabled={!canReview || !comparison || comparison.proposed.id !== request.artifact_id || !!challenge || create.pending}
          onChange={(event) => acknowledge(event.target.checked)} />
        Tôi đã kiểm tra APK
      </label>
      {notice && <p role="status" className="text-warning">{notice}</p>}

      <div className="space-y-2 border-t border-border pt-3">
        <h2 className="section-title">2. Bản cần ký</h2>
        {challenge?.descriptor ? <>
          <dl className="space-y-1 break-words text-sm">
            <div><dt className="font-semibold">Thao tác</dt><dd>{actionLabels[request.action]}</dd></div>
            <div><dt className="font-semibold">Phiên bản</dt><dd>{comparison ? apkVersion(comparison.proposed) : `#${challenge.descriptor.version_code}`}</dd></div>
            <div><dt className="font-semibold">Thiết bị</dt><dd>{device?.name} · {device?.serial}</dd></div>
            <div><dt className="font-semibold">Yêu cầu · Revision {challenge.revision}</dt>
              <dd className="break-all"><code>{request.id}</code><CopyField value={request.id} label="mã yêu cầu" /></dd></div>
            <div><dt className="font-semibold">Hiệu lực đến</dt><dd><EpochTime seconds={challenge.expires_at} /></dd></div>
          </dl>
        </> : <button type="button" className="read-button" disabled={!!blocked || create.pending || create.canRetry}
          onClick={() => {
            if (blocked || !comparison || !card) return
            setNotice('')
            const input: components['schemas']['ChallengeInput'] = {
              revision: request.revision, card_id: card.id, comparison_version: comparison.comparison_version, comparison_ack: true,
            }
            create.run(createJsonMutationIntent(input), (intent) => handoffApi.signingChallenge(request.id, grouped, intent))
          }}>{create.pending ? 'Đang lấy bản cần ký…' : 'Lấy bản cần ký'}</button>}
        <MutationFeedback {...create} disabled={!!blocked} />
        {create.error instanceof ApiError && create.error.code === 'QUOTA_INSUFFICIENT' && <Link to="/my-quota" className="read-link">Xem hạn mức ký</Link>}
        {control.error && <QueryView query={control}>{() => null}</QueryView>}
        {cards.error && <QueryView query={cards}>{() => null}</QueryView>}
      </div>

      <div className="space-y-2 border-t border-border pt-3">
        <h2 className="section-title">3. Thẻ &amp; PIN</h2>
        {(!frameOpen || lockReason) && <button type="button" className="read-button" disabled={!!lockReason || resultPending}
          aria-describedby={lockReason ? lockId : undefined} onClick={() => {
            if (challenge && challenge.expires_at * 1000 > Date.now()) openFrame(true)
            else reset('Phiên ký đã hết hạn. Hãy xem lại APK.')
          }}>Xác nhận nội dung và mở thẻ</button>}
        {lockReason && <p id={lockId} className="text-sm text-muted-foreground">{lockReason}</p>}
        {challenge && frameOpen && !lockReason && !resultPending && <ApprovalBridge challenge={challenge} ownerName={user.username} ownerNameFor={ownerNameFor}
          onReconcile={() => {
            setReconciling(true)
            void refreshApprovals(client, request)
          }} onStale={(code) => {
            reset(code === 'CHALLENGE_EXPIRED' ? 'Phiên ký đã hết hạn. Hãy xem lại APK.' : 'Nội dung ký đã thay đổi. Hãy xem lại APK.')
            onRefreshComparison()
            void refreshApprovals(client, request)
          }} />}
        {challenge && !resultPending && <button type="button" className="read-link block"
          onClick={() => reset('Hãy kiểm tra lại APK trước khi lấy bản cần ký mới.')}>Quay lại kiểm tra APK</button>}
      </div>
    </section>}
    <section className="panel space-y-3" aria-label="Kết quả ký">
      <h2 className="section-title">4. Kết quả</h2>
      {verified ? <SigningResult request={request} user={user} approval={verified} group={group} device={device}
        blocked={!!maintenance || control.data?.frozen !== false || !!control.error} />
        : resultPending ? <>
          <p role="status">{readingResult ? 'Đang đối chiếu lượt duyệt với máy chủ.' : 'Chưa xác định kết quả ký. Hãy đọc lại lượt duyệt.'}</p>
          <button className="read-button" type="button" disabled={readingResult}
            onClick={() => void refreshApprovals(client, request)}>Đọc lại kết quả</button>
        </> : <p className="text-sm text-muted-foreground">Chờ lượt duyệt được máy chủ xác minh.</p>}
      {grouped && <GroupProgress request={request} query={groupQuery} headingLevel={3} />}
    </section>
  </>
}

function SigningResult({ request, user, approval, group, device, blocked }: {
  request: ReleaseRequest; user: Me; approval: ApprovalRecord; group?: ApprovalGroup; device?: Device; blocked: boolean
}) {
  const effective = canPrepare(user, request, group ? { status: 'ISSUED', effective: group.effective } : approval)
    && request.status === 'APPROVED'
  const verification = useQuery({
    queryKey: ['verification', request.id, request.revision, approval.id], enabled: effective && !blocked,
    queryFn: ({ signal }) => extendedApi.verification(request.id, signal), ...approvalPolling,
  })
  const deployments = useQuery({
    queryKey: ['device-deployments', request.device_id], enabled: effective && !blocked,
    queryFn: ({ signal }) => projectsApi.deployments(request.device_id, signal), ...approvalPolling,
  })
  const available = deployments.isSuccess && !deployments.data.jobs.some((job) => ['STARTED', 'UNKNOWN'].includes(job.status))
  const ready = effective && !blocked && !!device?.runner_id && available && verification.isSuccess && verification.data.can_deploy
  const search = new URLSearchParams({ project: request.project_id, environment: request.environment_id, device: request.device_id, approval: group?.id ?? approval.id })
  return <>
    <p role="status" className="font-semibold text-success">Đã ký</p>
    {!group && <p>Đã ký 1/1 · <StatusBadge status={approval.status} /></p>}
    {verification.error && <QueryView query={verification}>{() => null}</QueryView>}
    {deployments.error && <QueryView query={deployments}>{() => null}</QueryView>}
    {ready && <Link to={`/deployments?${search}`} className="read-button bg-primary text-primary-foreground">Chuẩn bị triển khai</Link>}
  </>
}
