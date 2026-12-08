import { extendedApi } from '@/api/endpoints/phase-six'
import { developerApi } from '@/api/endpoints/developer'
import { refreshOnFreeze, useApprovalPolicy, useReleaseControl } from '@/features/extended/release-queries'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { ApiError } from '@/api/client'
import { projectsApi } from '@/api/endpoints/phase-one'
import { readApi } from '@/api/endpoints/phase-two'
import { createJsonMutationIntent, type MutationIntent } from '@/api/idempotency'
import { useSession } from '@/auth/session-context'
import { HashText, ReadError } from '@/components/ReadUI'
import { features } from '@/config/features'
import type { Job, Me, ReleaseRequest } from '@/types/phase-one'
import { MutationFeedback } from './MutationFeedback'
import { useIdempotentMutation } from './useIdempotentMutation'
import { approverSchema, reasonSchema } from './validation'

const fields = ['artifact_id', 'environment_id', 'device_id', 'approver_id', 'approver_id_2', 'reason'] as const
const schema = z.object({
  artifact_id: z.string(),
  environment_id: z.string(),
  device_id: z.string(),
  approver_id: approverSchema,
  approver_id_2: z.string(),
  reason: reasonSchema,
})
type Fields = z.infer<typeof schema>

type Props = {
  projectId: string
  projectName: string
  user: Me
  initial?: ReleaseRequest
  artifactId?: string
  rollbackTarget?: Job
  rollbackBaseline?: Job
  rollbackEnvironment?: string
  action: (intent: MutationIntent) => Promise<ReleaseRequest>
  onSuccess: (result: ReleaseRequest) => void
  onOpenDraft?: (id: string) => void
  onConflict?: (error: ApiError) => void
  onCancel: () => void
}

export function RequestEditor({ projectId, projectName, user, initial, artifactId, rollbackTarget, rollbackBaseline, rollbackEnvironment, action, onSuccess, onOpenDraft, onConflict, onCancel }: Props) {
  const id = useId()
  const client = useQueryClient()
  const rollback = rollbackTarget !== undefined
  const [step, setStep] = useState(0)
  const [savedDraft, setSavedDraft] = useState<ReleaseRequest>()
  const frozen = useReleaseControl(projectId).data?.frozen === true
  const fixedTarget = rollback || initial?.action === 'ROLLBACK'
  const { maintenance } = useSession()
  const { register, watch, setValue, setError, trigger, handleSubmit, formState: { errors } } = useForm<Fields>({
    resolver: zodResolver(schema.superRefine((values, context) => {
      if (values.approver_id === user.id) context.addIssue({
        code: 'custom', path: ['approver_id'], message: 'Chọn người duyệt khác người tạo.',
      })
      if (!fixedTarget) for (const field of ['artifact_id', 'environment_id', 'device_id'] as const) {
        if (!values[field]) context.addIssue({ code: 'custom', path: [field], message: 'Chọn một mục.' })
      }
    })),
    defaultValues: {
      artifact_id: initial?.artifact_id ?? artifactId ?? '', environment_id: initial?.environment_id ?? '',
      device_id: initial?.device_id ?? '', approver_id: initial?.approver_ids?.[0] ?? initial?.approver_id ?? '', approver_id_2: initial?.approver_ids?.[1] ?? '', reason: initial?.reason ?? '',
    },
  })
  const environment = watch('environment_id')
  const policy = useApprovalPolicy(projectId)
  const required = features.dualApproval
    ? policy.data?.environments.find((entry) => entry.environment_id === (rollbackEnvironment ?? environment))?.required_approvals ?? 1
    : 1
  const artifacts = useQuery({
    queryKey: ['artifacts', projectId], queryFn: ({ signal }) => readApi.activeArtifacts(projectId, signal), enabled: !fixedTarget,
  })
  const environments = useQuery({
    queryKey: ['environments', projectId], queryFn: ({ signal }) => projectsApi.environments(projectId, signal), enabled: !fixedTarget,
  })
  const devices = useQuery({
    queryKey: ['devices', environment], queryFn: ({ signal }) => projectsApi.devices(environment, signal), enabled: !fixedTarget && !!environment,
  })
  const members = useQuery({
    queryKey: ['project-members', projectId], queryFn: ({ signal }) => readApi.members(projectId, signal), enabled: features.members,
  })
  const mutation = useIdempotentMutation(onSuccess, (error) => {
    if (!(error instanceof ApiError)) return
    refreshOnFreeze(error, client, projectId)
    if (error.code === 'VERSION_CONFLICT') onConflict?.(error)
    if (error.status === 422) for (const issue of error.fieldErrors) {
      const field = fields.find((value) => value === issue.field)
      if (field) {
        setStep(field === 'artifact_id' ? 0 : field === 'reason' ? 2 : 1)
        setError(field, { message: issue.message })
      }
    }
  })
  const approvers = members.data?.filter((member) => member.id !== user.id && member.roles.includes('APPROVER')) ?? []
  const loadError = artifacts.error ?? environments.error ?? devices.error ?? members.error ?? policy.error
  const loading = (!fixedTarget && (artifacts.isPending || environments.isPending || (!!environment && devices.isPending)))
    || (features.members && members.isPending) || (features.dualApproval && policy.isPending)
  const disabled = mutation.pending || !!maintenance || !!savedDraft
  const rollbackArtifact = useQuery({
    queryKey: ['rollback-artifact', rollbackTarget?.request_id], enabled: !!rollbackTarget,
    queryFn: async ({ signal }) => {
      const request = await projectsApi.request(rollbackTarget!.request_id, signal)
      return readApi.artifact(request.artifact_id, signal)
    },
  })
  const artifact = rollback ? rollbackArtifact.data : artifacts.data?.find((item) => item.id === watch('artifact_id'))
  const availableDevices = devices.data ?? []
  const device = availableDevices.find((item) => item.id === watch('device_id'))
  const approverId = watch('approver_id')
  const secondId = watch('approver_id_2')

  async function next() {
    if (step === 0 && rollback && !artifact) return
    if (step === 0 && !fixedTarget && (!await trigger('artifact_id') || !artifact)) return
    if (step === 1) {
      if (!await trigger(fixedTarget ? ['approver_id'] : ['environment_id', 'device_id', 'approver_id'])) return
      if (!fixedTarget && !device) return
      if (required === 2 && (!approverSchema.safeParse(secondId).success || secondId === approverId || secondId === user.id)) {
        setError('approver_id_2', { message: 'Chọn người duyệt thứ hai khác người thứ nhất và người tạo.' })
        return
      }
    }
    setStep(step + 1)
  }

  function errorProps(field: keyof Fields) {
    return { id: id + field, 'aria-invalid': !!errors[field], 'aria-describedby': errors[field] ? id + field + '-error' : undefined }
  }
  function fieldError(field: keyof Fields) {
    return errors[field] && <p className="text-sm text-destructive" id={id + field + '-error'}>{errors[field]?.message}</p>
  }

  return <form className="panel space-y-5" aria-labelledby={id + 'heading'} noValidate onSubmit={(event) => void handleSubmit((values) => {
      if (disabled || loading || loadError || (!initial && step !== 2) || (!fixedTarget && (!artifact || !device))) return
      const submit = !initial && (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'submit'
      if (submit && frozen) return
      const { approver_id, approver_id_2, reason, ...target } = values
      if (required === 2 && (!approverSchema.safeParse(approver_id_2).success || approver_id_2 === approver_id || approver_id_2 === user.id)) {
        setError('approver_id_2', { message: 'Chọn người duyệt thứ hai khác người thứ nhất và người tạo.' }, { shouldFocus: true })
        return
      }
      const approver = required === 2 ? { approver_ids: [approver_id, approver_id_2] } : { approver_id }
      const body = rollback ? { target_deployment_id: rollbackTarget.id, ...approver, reason }
        : { ...target, ...approver, reason, project_id: projectId, ...(initial ? { revision: initial.revision } : {}) }
      const send = required === 2
        ? initial ? (intent: MutationIntent) => extendedApi.update(initial.id, intent)
          : rollback ? extendedApi.rollback : extendedApi.create
        : action
      let pendingSubmit: { id: string; intent: MutationIntent } | undefined
      mutation.run(createJsonMutationIntent(body), async (intent) => {
        if (!submit) return send(intent)
        if (!pendingSubmit) {
          const draft = await send(intent)
          setSavedDraft(draft)
          pendingSubmit = { id: draft.id, intent: createJsonMutationIntent({ revision: draft.revision }) }
        }
        try {
          return await developerApi.action(pendingSubmit.id, 'submit', pendingSubmit.intent)
        } catch (error) {
          if (error instanceof ApiError && error.code === 'VERSION_CONFLICT') {
            const draftId = pendingSubmit.id
            await client.fetchQuery({
              queryKey: ['release-request', draftId],
              queryFn: ({ signal }) => projectsApi.request(draftId, signal),
            }).catch(() => undefined)
          }
          throw error
        }
      })
  })(event)}>
    <h2 id={id + 'heading'} className="section-title">{rollback ? 'Tạo yêu cầu rollback' : initial ? 'Sửa bản nháp' : 'Tạo yêu cầu phát hành'}</h2>
    <p className="text-sm text-muted-foreground">Dự án · {projectName}</p>
    {!initial && <ol className="flex flex-wrap gap-3 text-sm">
      {['Chọn bản phát hành', 'Nơi triển khai & người duyệt', 'Kiểm tra & gửi'].map((label, index) =>
        <li key={label} aria-current={index === step ? 'step' : undefined} className={index === step ? 'font-semibold' : 'text-muted-foreground'}>{label}</li>)}
    </ol>}
    {fixedTarget && <strong className="block text-lg">Quay lại phiên bản trước</strong>}
    {rollbackTarget && <p className="break-all text-sm">Thiết bị {rollbackTarget.device_id} · Từ phiên bản {rollbackBaseline?.observed_version_code ?? '—'} về {rollbackTarget.observed_version_code ?? '—'}</p>}
    {fixedTarget && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">Rollback APK không rollback cơ sở dữ liệu.</p>}
    {(loadError || rollbackArtifact.error) && <ReadError error={(loadError ?? rollbackArtifact.error)!} />}
    <fieldset disabled={disabled} className="grid gap-4 sm:grid-cols-2">
      {step === 0 && rollback && artifact && <section className="space-y-2 text-sm">
        <p>{artifact.package_name} · {artifact.version_name || artifact.version_code}</p>
        <HashText hash={artifact.sha256} label="SHA-256 APK" />
      </section>}
      {(initial || step === 0) && !fixedTarget && <>
        <label className="space-y-1 text-sm font-medium" htmlFor={id + 'artifact_id'}>
          <span>Bản APK</span>
          <select className="read-select" value={watch('artifact_id')} {...errorProps('artifact_id')} {...register('artifact_id')}>
            <option value="">Chọn bản APK</option>
            {artifacts.data?.map((item) => <option key={item.id} value={item.id}>{item.package_name} · {item.version_name || item.version_code}</option>)}
          </select>
          {fieldError('artifact_id')}
        </label>
        {artifact && <div className="min-w-0 text-sm"><HashText hash={artifact.sha256} label="SHA-256 APK" /></div>}
      </>}
      {(initial || step === 1) && <>
      {!fixedTarget && <>
        <label className="space-y-1 text-sm font-medium" htmlFor={id + 'environment_id'}>
          <span>Môi trường</span>
          <select className="read-select" value={environment} {...errorProps('environment_id')} {...register('environment_id', {
            onChange: () => setValue('device_id', '', { shouldValidate: !!errors.device_id }),
          })}>
            <option value="">Chọn môi trường</option>
            {environments.data?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          {fieldError('environment_id')}
        </label>
        <label className="space-y-1 text-sm font-medium" htmlFor={id + 'device_id'}>
          <span>Thiết bị</span>
          <select className="read-select" disabled={!environment} value={watch('device_id')} {...errorProps('device_id')} {...register('device_id')}>
            <option value="">Chọn thiết bị</option>
            {availableDevices.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.serial}</option>)}
          </select>
          {fieldError('device_id')}
        </label>
        {(environments.data?.length === 0 || (environment && devices.isSuccess && availableDevices.length === 0)) &&
          <p role="status" className="sm:col-span-2">Chưa có thiết bị triển khai phù hợp. Liên hệ Admin để cấu hình đích.</p>}
      </>}
      <label className="space-y-1 text-sm font-medium" htmlFor={id + 'approver_id'}>
        <span>Người duyệt</span>
        {features.members
          ? <select className="read-select" value={watch('approver_id')} {...errorProps('approver_id')} {...register('approver_id')}>
            <option value="">Chọn người duyệt</option>
            {approvers.map((member) => <option key={member.id} value={member.id}>{member.display_name ?? member.username}</option>)}
          </select>
          : <><input className="read-select" {...errorProps('approver_id')} {...register('approver_id')} />
            <span className="block text-amber-900">Danh sách thành viên chưa được hỗ trợ. Nhập UUID của người có quyền duyệt.</span></>}
        {fieldError('approver_id')}
      </label>
      {required === 2 && <label className="space-y-1 text-sm font-medium" htmlFor={id + 'approver_id_2'}>
        <span>Người duyệt thứ hai</span>
        {features.members
          ? <select className="read-select" value={watch('approver_id_2')} {...errorProps('approver_id_2')} {...register('approver_id_2')}>
            <option value="">Chọn người duyệt thứ hai</option>
            {approvers.filter(({ id }) => id !== watch('approver_id')).map((member) =>
              <option key={member.id} value={member.id}>{member.display_name ?? member.username}</option>)}
          </select>
          : <input className="read-select" {...errorProps('approver_id_2')} {...register('approver_id_2')} />}
        {fieldError('approver_id_2')}
      </label>}
      </>}
      {(initial || step === 2) && <>
      {!initial && <dl className="space-y-2 text-sm sm:col-span-2">
        {artifact && <div><dt className="font-medium">Bản phát hành</dt><dd>{artifact.package_name} · {artifact.version_name || artifact.version_code}</dd></div>}
        {!fixedTarget && <div><dt className="font-medium">Đích triển khai</dt><dd>{environments.data?.find((item) => item.id === environment)?.name} · {device?.name}</dd></div>}
        <div><dt className="font-medium">Người duyệt</dt><dd>{(required === 2 ? [approverId, secondId] : [approverId]).map((id) => {
          const member = approvers.find((item) => item.id === id)
          return member?.display_name ?? member?.username ?? id
        }).join(', ')}</dd></div>
      </dl>}
      <label className="space-y-1 text-sm font-medium sm:col-span-2" htmlFor={id + 'reason'}>
        <span>Lý do</span>
        <textarea rows={3} className="w-full rounded-lg border border-input px-3 py-2"
          {...errorProps('reason')} {...register('reason')} />
        {fieldError('reason')}
      </label>
      </>}
    </fieldset>
    <MutationFeedback {...mutation} disabled={!!maintenance || (!!savedDraft && frozen)} />
    {savedDraft && !mutation.pending && <div className="space-y-2">
      <p role="status">Đã lưu bản nháp. Kiểm tra yêu cầu trước khi gửi lại.</p>
      <button type="button" className="read-button" onClick={() => onOpenDraft?.(savedDraft.id)}>Mở bản nháp</button>
    </div>}
    <div className="flex flex-wrap gap-2">
      {!initial && step > 0 && <button type="button" className="read-button" disabled={disabled} onClick={() => setStep(step - 1)}>Quay lại</button>}
      {!initial && step < 2 ? <button type="button" className="read-button" disabled={disabled || loading || !!loadError || (rollback && !artifact)}
        onClick={() => void next()}>Tiếp tục</button> : <>
        <button type="submit" className="read-button" disabled={disabled || loading || !!loadError}>Lưu bản nháp</button>
        {!initial && <button type="submit" value="submit" className="read-button bg-primary text-primary-foreground"
          disabled={disabled || loading || !!loadError || frozen}>Gửi duyệt</button>}
      </>}
      {mutation.pending && <p role="status">Đang xử lý…</p>}
      <button type="button" className="read-button" onClick={onCancel} disabled={mutation.pending || !!savedDraft}>Hủy</button>
    </div>
  </form>
}
