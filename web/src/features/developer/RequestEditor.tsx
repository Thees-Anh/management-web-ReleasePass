import { extendedApi } from '@/api/endpoints/extended/phase-six'
import { useApprovalPolicy } from '@/features/extended/release-queries'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { useId } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { ApiError } from '@/api/client'
import { projectsApi } from '@/api/endpoints/extended/phase-one'
import { readApi } from '@/api/endpoints/extended/phase-two'
import { createJsonMutationIntent, type MutationIntent } from '@/api/idempotency'
import { useSession } from '@/auth/session-context'
import { ReadError } from '@/components/ReadUI'
import { features } from '@/config/features'
import type { Me, ReleaseRequest } from '@/types/phase-one'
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
  rollbackTargetId?: string
  rollbackEnvironment?: string
  action: (intent: MutationIntent) => Promise<ReleaseRequest>
  onSuccess: (result: ReleaseRequest) => void
  onConflict?: (error: ApiError) => void
  onCancel: () => void
}

export function RequestEditor({ projectId, projectName, user, initial, rollbackTargetId, rollbackEnvironment, action, onSuccess, onConflict, onCancel }: Props) {
  const id = useId()
  const rollback = rollbackTargetId !== undefined
  const fixedTarget = rollback || initial?.action === 'ROLLBACK'
  const { maintenance } = useSession()
  const { register, watch, setValue, setError, handleSubmit, formState: { errors } } = useForm<Fields>({
    resolver: zodResolver(schema.superRefine((values, context) => {
      if (values.approver_id === user.id) context.addIssue({
        code: 'custom', path: ['approver_id'], message: 'Chọn người duyệt khác người tạo.',
      })
      if (!fixedTarget) for (const field of ['artifact_id', 'environment_id', 'device_id'] as const) {
        if (!values[field]) context.addIssue({ code: 'custom', path: [field], message: 'Chọn một mục.' })
      }
    })),
    defaultValues: {
      artifact_id: initial?.artifact_id ?? '', environment_id: initial?.environment_id ?? '',
      device_id: initial?.device_id ?? '', approver_id: initial?.approver_ids?.[0] ?? initial?.approver_id ?? '', approver_id_2: initial?.approver_ids?.[1] ?? '', reason: initial?.reason ?? '',
    },
  })
  const environment = watch('environment_id')
  const policy = useApprovalPolicy(projectId)
  const required = features.dualApproval
    ? policy.data?.environments.find((entry) => entry.environment_id === (rollbackEnvironment ?? environment))?.required_approvals ?? 1
    : 1
  const artifacts = useQuery({
    queryKey: ['artifacts', projectId], queryFn: ({ signal }) => readApi.artifacts(projectId, signal), enabled: !fixedTarget,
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
    if (error.code === 'VERSION_CONFLICT') onConflict?.(error)
    if (error.status === 422) for (const issue of error.fieldErrors) {
      const field = fields.find((value) => value === issue.field)
      if (field) setError(field, { message: issue.message }, { shouldFocus: true })
    }
  })
  const approvers = members.data?.filter((member) => member.id !== user.id && member.roles.includes('APPROVER')) ?? []
  const loadError = artifacts.error ?? environments.error ?? devices.error ?? members.error ?? policy.error
  const loading = (!fixedTarget && (artifacts.isPending || environments.isPending || (!!environment && devices.isPending)))
    || (features.members && members.isPending) || (features.dualApproval && policy.isPending)
  const disabled = mutation.pending || !!maintenance

  function errorProps(field: keyof Fields) {
    return { id: id + field, 'aria-invalid': !!errors[field], 'aria-describedby': errors[field] ? id + field + '-error' : undefined }
  }
  function fieldError(field: keyof Fields) {
    return errors[field] && <p className="text-sm text-destructive" id={id + field + '-error'}>{errors[field]?.message}</p>
  }

  return <form className="panel space-y-5" aria-labelledby={id + 'heading'} noValidate onSubmit={(event) => void handleSubmit((values) => {
    if (disabled || loading || loadError) return
    const { approver_id, approver_id_2, reason, ...target } = values
    if (required === 2 && (!approverSchema.safeParse(approver_id_2).success || approver_id_2 === approver_id || approver_id_2 === user.id)) {
      setError('approver_id_2', { message: 'Chọn người duyệt thứ hai khác người thứ nhất và người tạo.' }, { shouldFocus: true })
      return
    }
    const approver = required === 2 ? { approver_ids: [approver_id, approver_id_2] } : { approver_id }
    const body = rollback ? { target_deployment_id: rollbackTargetId, ...approver, reason }
      : { ...target, ...approver, reason, project_id: projectId, ...(initial ? { revision: initial.revision } : {}) }
    const send = required === 2
      ? initial ? (intent: MutationIntent) => extendedApi.update(initial.id, intent)
        : rollback ? extendedApi.rollback : extendedApi.create
      : action
    mutation.run(createJsonMutationIntent(body), send)
  })(event)}>
    <h2 id={id + 'heading'} className="section-title">{rollback ? 'Tạo yêu cầu rollback' : initial ? 'Sửa bản nháp' : 'Tạo yêu cầu phát hành'}</h2>
    <p className="text-sm text-muted-foreground">Dự án · {projectName}</p>
    {fixedTarget && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">Rollback APK không rollback cơ sở dữ liệu.</p>}
    {loadError && <ReadError error={loadError} />}
    <fieldset disabled={disabled} className="grid gap-4 sm:grid-cols-2">
      {!fixedTarget && <>
        <label className="space-y-1 text-sm font-medium" htmlFor={id + 'artifact_id'}>
          <span>Bản APK</span>
          <select className="read-select" value={watch('artifact_id')} {...errorProps('artifact_id')} {...register('artifact_id')}>
            <option value="">Chọn bản APK</option>
            {artifacts.data?.map((item) => <option key={item.id} value={item.id}>{item.package_name} · {item.version_name}</option>)}
          </select>
          {fieldError('artifact_id')}
        </label>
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
            {devices.data?.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.serial}</option>)}
          </select>
          {fieldError('device_id')}
        </label>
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
      <label className="space-y-1 text-sm font-medium sm:col-span-2" htmlFor={id + 'reason'}>
        <span>Lý do</span>
        <textarea rows={3} className="w-full rounded-lg border border-slate-300 px-3 py-2"
          {...errorProps('reason')} {...register('reason')} />
        {fieldError('reason')}
      </label>
    </fieldset>
    <MutationFeedback {...mutation} disabled={!!maintenance} />
    <div className="flex flex-wrap gap-2">
      <button type="submit" className="read-button" disabled={disabled || loading || !!loadError}>
        {mutation.pending ? 'Đang lưu…' : initial ? 'Lưu bản nháp' : 'Tạo bản nháp'}
      </button>
      <button type="button" className="read-button" onClick={onCancel} disabled={mutation.pending}>Hủy</button>
    </div>
  </form>
}
