import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { z } from 'zod'
import { ApiError } from '@/api/client'
import { adminApi } from '@/api/endpoints/admin'
import { cardsApi, type Enrollment, type ProfileChange, type ProfilePhoto } from '@/api/endpoints/cards'
import { cardLabApi, type InitialProfile } from '@/api/endpoints/extended/card-lab'
import { projectsApi } from '@/api/endpoints/phase-one'
import { readApi } from '@/api/endpoints/phase-two'
import { createJsonMutationIntent } from '@/api/idempotency'
import { useSession } from '@/auth/session-context'
import { BridgeFrame, type BridgeEvent } from '@/bridge/BridgeFrame'
import { ErrorBanner } from '@/components/ErrorBanner'
import { CopyField, EpochTime, QueryView, ReadPage } from '@/components/ReadUI'
import { Button } from '@/components/ui/Button'
import { Field } from '@/components/ui/Field'
import { InlineFeedback } from '@/components/ui/InlineFeedback'
import { isMockMode } from '@/config/features'
import { useAdminAction } from '@/features/admin/useAdminAction'
import { useIdempotentMutation } from '@/features/developer/useIdempotentMutation'
import type { UserDetail } from '@/types/admin'
import type { Card } from '@/types/phase-one'
import { PhotoInput, ProfileInputs } from './ProfileInputs'
import { ProfileChangeTracker } from './ProfileChangeTracker'
import { fieldDefaults, profileFields } from './profile-fields'

const steps = ['Chủ thẻ', 'Thẻ giả lập', 'Hồ sơ', 'PIN & cấp thẻ', 'Kết quả']
const cardHref = (id: string, profile = false) =>
  '/admin/cards?' + new URLSearchParams({ card: id, ...(profile ? { tab: 'profile' } : {}) })

export function CardEnrollment() {
  const [step, setStep] = useState(0)
  const [selection, setSelection] = useState<{ owner: UserDetail; operation: Enrollment }>()
  const [profile, setProfile] = useState<InitialProfile>()
  const [issued, setIssued] = useState<Card>()
  return <ReadPage title="Cấp thẻ mới">
    <Link to="/admin/cards" className="read-link">Về danh sách thẻ</Link>
    <ol aria-label="Các bước cấp thẻ" className="flex flex-wrap gap-2">
      {steps.map((label, index) => <li key={label} aria-current={index === step ? 'step' : undefined}
        className={`rounded-control border px-3 py-2 ${index === step ? 'border-primary bg-primary-soft font-semibold' : 'border-border'}`}>
        {index + 1}. {label}</li>)}
    </ol>
    <section className="panel space-y-4">
      <h2 className="section-title">{steps[step]}</h2>
      {step === 0 && <OwnerStep onNext={(owner, operation) => {
        setSelection({ owner, operation }); setProfile(undefined); setStep(1)
      }} />}
      {selection && step === 1 && <ConnectStep {...selection} onNext={() => setStep(2)} onBack={() => setStep(0)} />}
      {selection && step === 2 && <EnrollmentProfile {...selection} initial={profile} onNext={(value) => {
        setProfile(value); setStep(3)
      }} onBack={() => setStep(1)} />}
      {selection && step === 3 && <IssueStep {...selection} onIssued={(card) => { setIssued(card); setStep(4) }} />}
      {selection && issued && profile && step === 4 && <EnrollmentResult {...selection} card={issued} profile={profile} />}
    </section>
  </ReadPage>
}

function OwnerStep({ onNext }: { onNext: (owner: UserDetail, operation: Enrollment) => void }) {
  const { maintenance } = useSession()
  const client = useQueryClient()
  const [selected, setSelected] = useState('')
  const create = useAdminAction()
  const owners = useQuery({
    queryKey: ['enrollable-owners'],
    queryFn: async ({ signal }) => {
      const projects = await projectsApi.list(signal)
      const members = (await Promise.all(projects.map(({ id }) => readApi.members(id, signal)))).flat()
      return Array.from(new Map(members.filter((member) => member.roles.includes('APPROVER'))
        .map((member) => [member.id, member])).values()).sort((a, b) => a.username.localeCompare(b.username))
    },
  })
  const detail = useQuery({ queryKey: ['admin-user', selected], enabled: !!selected,
    queryFn: ({ signal }) => adminApi.user(selected, signal), staleTime: 0 })
  const registry = useQuery({ queryKey: ['cards', 'registry'], enabled: !!detail.data?.has_active_card,
    queryFn: ({ signal }) => cardsApi.list(signal) })
  const existing = registry.data?.find((card) => card.owner_id === selected && card.status === 'ACTIVE')
  const owner = detail.data
  const eligible = owner?.active && !owner.has_active_card && owner.memberships.some(({ role }) => role === 'APPROVER')
  return <div className="space-y-3">
    <QueryView query={owners}>{(items) => <Field label="Tài khoản Approver">
      {(props) => <select {...props} className="read-select" value={selected} disabled={create.pending}
        onChange={(event) => setSelected(event.target.value)}>
        <option value="">Chọn chủ thẻ</option>
        {items.map((member) => <option key={member.id} value={member.id}>{member.username}</option>)}
      </select>}
    </Field>}</QueryView>
    {selected && <QueryView query={detail}>{(account) => <p>{account.has_active_card ? 'Tài khoản đã có thẻ đang hoạt động.'
      : eligible ? 'Tài khoản Approver chưa có thẻ đang hoạt động.' : 'Tài khoản hiện không đủ điều kiện cấp thẻ.'}
    {existing && <> <Link className="read-link" to={cardHref(existing.id)}>Xem chi tiết thẻ đã cấp</Link></>}</p>}</QueryView>}
    {create.error ? <ErrorBanner error={create.error} /> : null}
    <Button loading={create.pending} disabled={!eligible || detail.isFetching || !!maintenance} onClick={() => {
      if (!owner || !eligible) return
      void create.run(async () => {
        try { return await cardsApi.enroll({ user_id: owner.id, pin_validity_days: 90, key_validity_days: 365 }) }
        catch (error) { void client.invalidateQueries({ queryKey: ['admin-user', owner.id] }); throw error }
      }, (operation) => onNext(owner, operation))
    }}>Tiếp tục</Button>
  </div>
}

function ConnectStep({ owner, operation, onNext, onBack }: {
  owner: UserDetail; operation: Enrollment; onNext: () => void; onBack: () => void
}) {
  const [event, setEvent] = useState<BridgeEvent>()
  const [attempt, setAttempt] = useState(0)
  const registry = useQuery({ queryKey: ['cards', 'registry'], enabled: !!event?.owner_user_id || !!event?.card_id,
    queryFn: ({ signal }) => cardsApi.list(signal) })
  const issued = registry.data?.find((card) => card.id === event?.card_id)
  const wrongOwner = event?.error_code === 'CARD_OWNER_MISMATCH' ||
    (!!event?.owner_user_id && event.owner_user_id !== owner.id) || (issued && issued.owner_id !== owner.id)
  const locked = event?.error_code === 'CARD_LOCKED' || event?.card_state === 'locked'
  const alreadyIssued = !!issued || event?.card_state === 'issued' || !!event?.owner_user_id || !!event?.card_id
  const blank = event?.status === 'card_connected' && event.card_state === 'blank'
    && !wrongOwner && !locked && !alreadyIssued && !event.error_code
  const terminal = event && ['completed', 'unknown', 'failed', 'cancelled'].includes(event.status)
  return <div className="space-y-3">
    <p>Chọn hoặc tạo ảnh Oracle trống trong dịch vụ thẻ, đặt vào đầu đọc và đọc danh tính.</p>
    <BridgeFrame key={attempt} flow="connect" operationId={operation.id} onStatus={setEvent}
      reconcile={() => void registry.refetch()} />
    {wrongOwner || locked || alreadyIssued ? <InlineFeedback state="warning">
      {locked ? 'Thẻ đã khóa.' : wrongOwner ? 'Sai chủ thẻ.' : 'Thẻ đã cấp.'}
      {issued && <> Chủ thẻ {issued.owner_display_name || issued.owner_username}. <Link className="read-link"
        to={cardHref(issued.id)}>Xem chi tiết thẻ</Link>.</>} Chọn ảnh trống để tiếp tục.
    </InlineFeedback> : blank ? <InlineFeedback state="success">Đã đọc danh tính ảnh trống trong đầu đọc.</InlineFeedback>
      : event?.status === 'card_connected' && <InlineFeedback state="warning">Chưa xác nhận ảnh chưa cá nhân hóa.</InlineFeedback>}
    {terminal && <InlineFeedback state="warning">{event.status === 'cancelled' ? 'Đã hủy kết nối thẻ.'
      : 'Chưa xác nhận được danh tính thẻ. Hãy đọc lại ảnh trong đầu đọc.'}</InlineFeedback>}
    <div className="flex flex-wrap gap-2">
      <Button variant="secondary" onClick={onBack}>Quay lại</Button>
      {terminal && <Button variant="secondary" onClick={() => { setEvent(undefined); setAttempt(attempt + 1) }}>Đọc lại thẻ</Button>}
      <Button disabled={!blank} onClick={onNext}>Tiếp tục</Button>
    </div>
  </div>
}

const enrollmentFields = profileFields.extend({ employee_code: z.string().trim().min(1, 'Nhập mã nhân viên.').max(64) })
function EnrollmentProfile({ owner, operation, initial, onNext, onBack }: {
  owner: UserDetail; operation: Enrollment; initial?: InitialProfile
  onNext: (profile: InitialProfile) => void; onBack: () => void
}) {
  const { maintenance } = useSession()
  const schema = isMockMode ? enrollmentFields : enrollmentFields.extend({ employee_code: z.string() })
  const form = useForm<z.input<typeof enrollmentFields>, unknown, z.output<typeof enrollmentFields>>({
    resolver: zodResolver(schema), defaultValues: { ...fieldDefaults(undefined, owner.username),
      ...Object.fromEntries(Object.entries(initial ?? {}).filter(([key, value]) => key !== 'photo' && typeof value === 'string')),
      employee_code: initial?.employee_code ?? '' },
  })
  const [photo, setPhoto] = useState<ProfilePhoto | null>(initial?.photo ?? null)
  const [photoReady, setPhotoReady] = useState(true)
  const stage = useAdminAction()
  return <form className="space-y-4" noValidate onSubmit={form.handleSubmit((fields) => {
    if (!photoReady || maintenance) return
    const profile = { ...fields, photo }
    if (isMockMode) void stage.run(() => cardLabApi.stage(operation.id, profile), () => onNext(profile))
    else onNext(profile)
  })}>
    <fieldset disabled={stage.pending || !!maintenance} className="space-y-4">
      {isMockMode ? <Field label="Mã nhân viên" error={form.formState.errors.employee_code?.message}>
        {(props) => <input {...props} {...form.register('employee_code')} className="read-select" maxLength={64} />}
      </Field> : <p>Backend quản lý mã nhân viên. Sau khi cấp thẻ, chủ thẻ xác nhận thông tin định danh và ảnh qua phiên sửa hồ sơ.</p>}
      <ProfileInputs form={form} />
      <PhotoInput photo={photo} onChange={setPhoto} onReady={setPhotoReady} />
    </fieldset>
    {stage.error ? <ErrorBanner error={stage.error} /> : null}
    <div className="flex flex-wrap gap-2">
      <Button variant="secondary" disabled={stage.pending} onClick={onBack}>Quay lại</Button>
      <Button type="submit" loading={stage.pending} disabled={!photoReady || !!maintenance}>Tiếp tục</Button>
    </div>
  </form>
}

function IssueStep({ owner, operation, onIssued }: { owner: UserDetail; operation: Enrollment; onIssued: (card: Card) => void }) {
  const { maintenance } = useSession()
  const queryClient = useQueryClient()
  const [event, setEvent] = useState<BridgeEvent>()
  const [opened, setOpened] = useState(false)
  const [awaiting, setAwaiting] = useState(false)
  const check = useAdminAction()
  const terminal = event && ['completed', 'unknown', 'cancelled', 'failed'].includes(event.status)
  const invalidCard = event?.error_code === 'CARD_OWNER_MISMATCH' || event?.error_code === 'CARD_LOCKED'
    || (event?.owner_user_id && event.owner_user_id !== owner.id) || (event?.card_id && event.card_id !== operation.card_id)
  async function reconcile() {
    setAwaiting(true)
    await check.run(async () => {
      const card = await queryClient.fetchQuery({ queryKey: ['admin-card', operation.card_id], staleTime: 0,
        queryFn: ({ signal }) => adminApi.card(operation.card_id, signal) })
      if (card.owner_id !== owner.id || card.status !== 'ACTIVE') throw new ApiError(409, 'INVALID_STATE', 'Thẻ không khớp phiên cấp.')
      return card
    }, (card) => {
      void queryClient.invalidateQueries({ queryKey: ['cards'] })
      void queryClient.invalidateQueries({ queryKey: ['card-images'] })
      void queryClient.invalidateQueries({ queryKey: ['admin-user', owner.id] })
      onIssued(card)
    })
  }
  return <div className="space-y-3">
    <p>Chủ thẻ <strong>{owner.username}</strong> · Card ID dự kiến <code className="break-all">{operation.card_id}</code></p>
    <p>Hạn phiên cấp <EpochTime seconds={operation.expires_at} /> · Chu kỳ PIN 90 ngày · Chu kỳ khóa ký 365 ngày</p>
    {!opened && <Button disabled={!!maintenance || operation.expires_at * 1000 <= Date.now()}
      onClick={() => setOpened(true)}>Mở dịch vụ cấp thẻ</Button>}
    {opened && !terminal && !invalidCard && <BridgeFrame flow="enroll" operationId={operation.id} onStatus={setEvent}
      allowReconnect={false} reconcile={() => void reconcile()} />}
    {invalidCard && <InlineFeedback state="warning">{event?.error_code === 'CARD_LOCKED' ? 'Thẻ đã khóa.' : 'Sai chủ thẻ.'}
      {' '}Dừng cấp thẻ và kiểm tra thẻ trong đầu đọc.</InlineFeedback>}
    {event?.status === 'cancelled' && <InlineFeedback>Đã hủy thao tác trên dịch vụ thẻ.</InlineFeedback>}
    {event?.status === 'failed' && !invalidCard && <InlineFeedback state="warning">Dịch vụ thẻ báo thao tác thất bại.</InlineFeedback>}
    {awaiting && !check.pending && check.error instanceof ApiError && check.error.status === 404 &&
      <InlineFeedback state="warning">Chưa xác định kết quả. Backend chưa có thẻ này. Kiểm tra lại bằng cùng Card ID.</InlineFeedback>}
    {check.error && !(check.error instanceof ApiError && check.error.status === 404) ? <ErrorBanner error={check.error} /> : null}
    {(terminal || event?.status === 'offline' || invalidCard) && <Button variant="secondary" loading={check.pending}
      onClick={() => void reconcile()}>Kiểm tra kết quả tại backend</Button>}
  </div>
}

function EnrollmentResult({ card, owner, operation, profile }: {
  card: Card; owner: UserDetail; operation: Enrollment; profile: InitialProfile
}) {
  const { maintenance } = useSession()
  const [change, setChange] = useState<ProfileChange>()
  const save = useIdempotentMutation(setChange)
  const result = useQuery({ queryKey: ['enrollment-result', operation.id], enabled: isMockMode,
    queryFn: ({ signal }) => cardLabApi.result(operation.id, signal), gcTime: 0 })
  const { display_name, department, job_title, email, photo } = profile
  return <div className="space-y-4">
    <InlineFeedback state={result.data?.photo_status === 'failed' ? 'warning' : 'success'}>
      {result.data?.photo_status === 'failed' ? 'Đã cấp thẻ; chưa lưu được ảnh' : 'Đã cấp thẻ'}
    </InlineFeedback>
    <p>Chủ thẻ <strong>{owner.username}</strong> · Card ID <code className="break-all">{card.id}</code>
      <CopyField value={card.id} label="Card ID" /></p>
    {isMockMode ? <QueryView query={result}>{(value) => <>
      <p>{value.profile_saved ? 'Đã lưu hồ sơ.' : 'Chưa xác nhận lưu hồ sơ.'} {value.photo_status === 'saved' ? 'Đã lưu ảnh.' :
        value.photo_status === 'omitted' ? 'Chưa chọn ảnh hồ sơ.' : ''}</p>
      {value.photo_status === 'failed' && <Link className="read-button" to={cardHref(card.id, true)}>Cập nhật ảnh</Link>}
    </>}</QueryView> : <>
      <p>Chủ thẻ cần xác nhận PIN để áp dụng hồ sơ và ảnh.</p>
      {!change && <Button disabled={!!maintenance} loading={save.pending} onClick={() => {
        if (save.canRetry) save.retry()
        else save.run(createJsonMutationIntent({ fields: { display_name, department, job_title, email }, photo }),
          (intent) => cardsApi.createChange(card.id, intent))
      }}>{save.canRetry ? 'Thử lại' : 'Tạo phiên xác nhận hồ sơ'}</Button>}
      {save.error ? <ErrorBanner error={save.error} /> : null}
      {change && <ProfileChangeTracker initial={change} />}
    </>}
    <p>Chủ thẻ đăng nhập bằng tài khoản {owner.username} và mở mục Thẻ của tôi để kiểm tra thẻ.</p>
    <Link className="read-link" to={cardHref(card.id)}>Xem chi tiết thẻ</Link>
  </div>
}
