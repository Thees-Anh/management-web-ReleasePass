import { useAdminAction } from './useAdminAction'
import { useId, useRef } from 'react'
import { ApiError } from '@/api/client'
import { createJsonMutationIntent, type MutationIntent } from '@/api/idempotency'
import { useSession } from '@/auth/session-context'
import { MutationFeedback } from '@/features/developer/MutationFeedback'
import { useIdempotentMutation } from '@/features/developer/useIdempotentMutation'

type Field = {
  name: string; label: string; type?: string; value?: string | number
  pattern?: string; min?: number; max?: number; help?: string
  options?: { value: string; label: string }[]
}
type Props = {
  title: string; submitLabel: string; fields: Field[]; onSaved?: () => void
  action: (fields: FormData) => Promise<unknown>
}

export function AdminForm({ title, submitLabel, fields, action, onSaved }: Props) {
  const mutation = useAdminAction()
  return <AdminFields title={title} submitLabel={submitLabel} fields={fields} {...mutation} onSubmit={(form) => {
    const data = new FormData(form)
    // Keep passwords in the submission scope and clear the input before sending.
    for (const input of form.querySelectorAll<HTMLInputElement>('input[type=password]')) input.value = ''
    void mutation.run(() => action(data), () => { form.reset(); onSaved?.() })
  }} />
}

export function KeyedAdminForm<T>({ title, submitLabel, fields, action, onSaved, serialize = Object.fromEntries }: {
  title: string; submitLabel: string; fields: Field[]
  action: (intent: MutationIntent) => Promise<T>; onSaved: (result: T) => void; serialize?: (data: FormData) => unknown
}) {
  const form = useRef<HTMLFormElement>()
  const mutation = useIdempotentMutation<T>((result) => { form.current?.reset(); onSaved(result) })
  return <AdminFields title={title} submitLabel={submitLabel} fields={fields} {...mutation}
    onSubmit={(element) => {
      form.current = element
      mutation.run(createJsonMutationIntent(serialize(new FormData(element))), action)
    }} />
}

function AdminFields({ title, submitLabel, fields, pending, error, canRetry = false, retry = () => {}, onSubmit }: {
  title: string; submitLabel: string; fields: Field[]; pending: boolean; error: unknown
  canRetry?: boolean; retry?: () => void; onSubmit: (element: HTMLFormElement) => void
}) {
  const { maintenance } = useSession()
  const id = useId()
  return <form className="space-y-3 rounded-lg border border-border p-4" aria-labelledby={id} onSubmit={(event) => {
    event.preventDefault()
    if (!maintenance && !pending) onSubmit(event.currentTarget)
  }}>
    <h3 id={id} className="font-semibold">{title}</h3>
    <fieldset disabled={pending || !!maintenance} className="grid gap-3 sm:grid-cols-2">
      {fields.map((field) => {
        const fieldId = id + field.name
        const message = error instanceof ApiError ? error.fieldErrors.find((issue) => issue.field === field.name)?.message : undefined
        const inputProps = { id: fieldId, name: field.name, required: true, className: 'read-select',
          defaultValue: field.value ?? '', 'aria-invalid': !!message, 'aria-describedby': message || field.help ? fieldId + '-help' : undefined }
        return <div key={field.name} className="space-y-1.5">
          <label htmlFor={fieldId} className="block text-sm font-medium">{field.label}</label>
          {field.options
            ? <select {...inputProps}><option value="">Chọn một mục</option>{field.options.map((item) =>
              <option key={item.value} value={item.value}>{item.label}</option>)}</select>
            : <input {...inputProps} type={field.type ?? 'text'} pattern={field.pattern} min={field.min} max={field.max}
              autoComplete={field.type === 'password' ? 'new-password' : undefined} />}
          {(message || field.help) && <p id={fieldId + '-help'} className={message ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}>{message ?? field.help}</p>}
        </div>
      })}
    </fieldset>
    <button type="submit" className="read-button" disabled={pending || !!maintenance}>{pending ? 'Đang lưu…' : submitLabel}</button>
    <MutationFeedback error={error} canRetry={canRetry} retry={retry} disabled={!!maintenance} />
  </form>
}
