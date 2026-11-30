import { AlertCircle, Copy } from 'lucide-react'
import { useState } from 'react'
import { ApiError } from '@/api/client'
import { getErrorGuidance } from '@/api/errors'

export function ErrorBanner({ error }: { error: unknown }) {
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const id = error instanceof ApiError ? error.correlationId : null
  const guidance = getErrorGuidance(error instanceof ApiError ? error.code : 'HTTP_ERROR')

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedId(value)
    } catch {
      setCopiedId(null)
    }
  }

  return (
    <div role="alert" className="flex gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-950">
      <AlertCircle aria-hidden="true" size={18} className="mt-0.5 shrink-0" />
      <div className="min-w-0">
        <p className="font-semibold">{guidance.message}</p>
        <p className="mt-1">{guidance.action}</p>
        {id && <div className="mt-2 flex flex-wrap items-center gap-2">
          <span>Mã tra cứu <code className="break-all">{id}</code></span>
          <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-md px-2 underline" onClick={() => void copy(id)}>
            <Copy size={14} aria-hidden="true" /> {copiedId === id ? 'Đã sao chép' : 'Sao chép'}
          </button>
        </div>}
      </div>
    </div>
  )
}
