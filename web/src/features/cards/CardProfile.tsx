import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import type { z } from 'zod'
import { ApiError } from '@/api/client'
import { cardsApi, type CardRecord, type Profile, type ProfileChange, type ProfileChangeInput, type ProfilePhoto } from '@/api/endpoints/cards'
import { cardLabApi } from '@/api/endpoints/extended/card-lab'
import { createJsonMutationIntent } from '@/api/idempotency'
import { useSession } from '@/auth/session-context'
import { ErrorBanner } from '@/components/ErrorBanner'
import { QueryView } from '@/components/ReadUI'
import { Button } from '@/components/ui/Button'
import { Field } from '@/components/ui/Field'
import { InlineFeedback } from '@/components/ui/InlineFeedback'
import { isMockMode } from '@/config/features'
import { useIdempotentMutation } from '@/features/developer/useIdempotentMutation'
import { ProfileChangeTracker } from './ProfileChangeTracker'
import { PhotoInput, ProfileInputs } from './ProfileInputs'
import { fieldDefaults, photoSource, profileFields, profileKeys, profileLabels } from './profile-fields'

export function CardProfile({ card, changeId, onChangeId }: {
  card: CardRecord; changeId?: string; onChangeId: (id?: string) => void
}) {
  const profile = useQuery({
    queryKey: ['admin-card-profile', card.id], queryFn: ({ signal }) => cardLabApi.profile(card.id, signal),
    enabled: isMockMode, gcTime: 0,
  })
  if (changeId) return <TrackedChange id={changeId} onDone={() => {
    onChangeId()
    if (isMockMode) void profile.refetch()
  }} />
  return isMockMode
    ? <QueryView query={profile}>{({ profile }) => <ProfileEditor key={profile.profile_version}
      card={card} profile={profile} onCreated={(change) => onChangeId(change.id)} />}</QueryView>
    : <ProfileEditor card={card} onCreated={(change) => onChangeId(change.id)} />
}

function TrackedChange({ id, onDone }: { id: string; onDone: () => void }) {
  const change = useQuery({
    queryKey: ['admin-card-change', id], queryFn: ({ signal }) => cardsApi.change(id, signal), gcTime: 0,
  })
  return <QueryView query={change}>{(initial) => <ProfileChangeTracker initial={initial} onDone={onDone} />}</QueryView>
}

function CurrentPhoto({ card, enabled }: { card: string; enabled: boolean }) {
  const photo = useQuery({
    queryKey: ['admin-card-photo', card], gcTime: 0, enabled,
    queryFn: async ({ signal }) => {
      try { return await cardsApi.photo(card, signal) }
      catch (error) {
        if (error instanceof ApiError && error.status === 404) return null
        throw error
      }
    },
  })
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!photo.data) return
    const objectUrl = URL.createObjectURL(photo.data)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [photo.data])
  if (!enabled) return <p>Chưa có ảnh hồ sơ.</p>
  return <QueryView query={photo}>{(blob) => blob
    ? url && <img src={url} alt="Ảnh hồ sơ hiện tại" className="size-28 rounded-control object-contain" />
    : <p>Chưa có ảnh hồ sơ.</p>}</QueryView>
}

function ProfileEditor({ card, profile, onCreated }: {
  card: CardRecord; profile?: Profile; onCreated: (change: ProfileChange) => void
}) {
  const client = useQueryClient()
  const { maintenance } = useSession()
  const before = fieldDefaults(profile, card.owner_display_name)
  const form = useForm<z.input<typeof profileFields>, unknown, z.output<typeof profileFields>>({
    resolver: zodResolver(profileFields), defaultValues: before,
  })
  const [photo, setPhoto] = useState<ProfilePhoto | null>(null)
  const [photoReady, setPhotoReady] = useState(true)
  const [draft, setDraft] = useState<ProfileChangeInput | null>(null)
  const mutation = useIdempotentMutation<ProfileChange>((change) => {
    void client.invalidateQueries({ queryKey: ['admin-audit'] })
    onCreated(change)
  }, (error) => {
    if (!(error instanceof ApiError)) return
    for (const key of profileKeys) {
      const field = error.fieldErrors.find(({ field }) => field === key || field.endsWith('.' + key))
      if (field) form.setError(key, { message: field.message })
    }
  })
  const readOnly = card.status !== 'ACTIVE' || !!maintenance
  const changes = profileKeys.filter((key) => String(draft?.fields?.[key] ?? '') !== before[key])
  return <section className="space-y-3">
    <CurrentPhoto card={card.id} enabled={profile ? !!profile.photo_sha256 : true} />
    <Field label="Mã nhân viên">{(props) => <input {...props} className="read-select" readOnly
      value={profile?.employee_code ?? ''} placeholder="Chưa có dữ liệu từ backend" />}</Field>
    {!profile && <p>Backend hiện cung cấp ảnh hồ sơ. Các trường định danh cần API đọc hồ sơ theo thẻ để xem và sửa tại đây.</p>}
    {!draft ? <form className="space-y-4" noValidate onSubmit={form.handleSubmit((fields) => {
      const fieldsChanged = profile && profileKeys.some((key) => (fields[key] ?? '') !== before[key])
      setDraft({ fields: fieldsChanged ? fields : null, photo })
    })}>
      <fieldset className="space-y-3" disabled={readOnly}>
        {profile && <ProfileInputs form={form} />}
        <PhotoInput photo={photo} onChange={setPhoto} onReady={setPhotoReady} />
        <Button type="submit" disabled={!photoReady || (!photo && !form.formState.isDirty)}>Xem trước thay đổi</Button>
      </fieldset>
    </form> : <section aria-label="Xem trước thay đổi hồ sơ" className="space-y-3">
      <h3 className="section-title">Xem trước thay đổi hồ sơ</h3>
      {draft.fields && <dl className="space-y-2">{changes.map((key) =>
        <div key={key}><dt>{profileLabels[key]}</dt><dd><del>{before[key] || 'Trống'}</del> → {draft.fields?.[key] || 'Trống'}</dd></div>)}</dl>}
      {draft.photo && <img src={photoSource(draft.photo)} alt="Ảnh thay thế" className="size-28 rounded-control object-contain" />}
      {!draft.fields && !draft.photo && <InlineFeedback>Chưa có thay đổi.</InlineFeedback>}
      {mutation.error ? <ErrorBanner error={mutation.error} /> : null}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={mutation.pending} onClick={() => setDraft(null)}>Sửa tiếp</Button>
        {mutation.canRetry
          ? <Button disabled={readOnly} onClick={mutation.retry}>Thử lại</Button>
          : <Button loading={mutation.pending} disabled={readOnly || (!draft.fields && !draft.photo)} onClick={() => {
            mutation.run(createJsonMutationIntent(draft), (intent) => cardsApi.createChange(card.id, intent))
          }}>Tạo phiên sửa hồ sơ</Button>}
      </div>
    </section>}
  </section>
}
