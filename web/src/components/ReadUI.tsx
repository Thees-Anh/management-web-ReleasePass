import { Check, Copy, FolderOpen } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { ApiError } from '@/api/client'
import { formatEpochSeconds, shortHash } from '@/lib/format'
import { jobLabels, requestLabels } from '@/types/phase-one'
import { ErrorBanner } from './ErrorBanner'

const labels = {
  ...requestLabels, ...jobLabels,
  ISSUED: 'Đã cấp', CONSUMED: 'Đã sử dụng', REVOKED: 'Đã thu hồi', EXPIRED: 'Hết hạn',
  INVALIDATED: 'Mất hiệu lực', ACTIVE: 'Đang hoạt động', VALID: 'Còn hạn', EXPIRING: 'Sắp hết hạn',
}

const tones = {
  good: 'bg-[#e6f2ea] text-[#24653f] ring-[#cfe6d7]',
  pending: 'bg-[#fbf1da] text-[#7a5500] ring-[#f1dfb4]',
  bad: 'bg-[#fbe7e4] text-[#a1342a] ring-[#f3cdc7]',
  neutral: 'bg-[#efece6] text-[#55504a] ring-[#e2ddd4]',
}
const statusTones: Partial<Record<keyof typeof labels, keyof typeof tones>> = {
  APPROVED: 'good', SUCCEEDED: 'good', ISSUED: 'good', ACTIVE: 'good', VALID: 'good',
  PENDING_APPROVAL: 'pending', PARTIALLY_APPROVED: 'pending', PREPARED: 'pending', STARTED: 'pending', EXPIRING: 'pending',
  REJECTED: 'bad', FAILED: 'bad', UNKNOWN: 'bad', REVOKED: 'bad', EXPIRED: 'bad', INVALIDATED: 'bad',
}

export function StatusBadge({ status }: { status: keyof typeof labels }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ring-1 ring-inset ${tones[statusTones[status] ?? 'neutral']}`}>
    {labels[status]}
  </span>
}

export function CopyField({ value, label }: { value: string; label: string }) {
  const [feedback, setFeedback] = useState<{ value: string; text: string }>()
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setFeedback({ value, text: 'Đã sao chép' })
    } catch {
      setFeedback({ value, text: 'Không thể sao chép' })
    }
  }
  const result = feedback?.value === value ? feedback.text : ''
  const Icon = result === 'Đã sao chép' ? Check : Copy
  return <span className="inline-flex max-w-full items-center gap-1 align-middle">
    <button type="button" aria-label={`Sao chép ${label}`} title={result || `Sao chép ${label}`}
      className="inline-grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-muted"
      onClick={() => void copy()}><Icon aria-hidden="true" size={16} /></button>
    <span role="status" className="sr-only">{result}</span>
  </span>
}

export function HashText({ hash, label = 'SHA-256' }: { hash: string | null; label?: string }) {
  if (!hash) return <span aria-label={`${label} chưa có`}>—</span>
  return <span className="inline-flex items-center gap-1">
    <code title={hash} className="whitespace-nowrap text-sm">{shortHash(hash)}</code>
    <CopyField value={hash} label={label} />
  </span>
}

export function EpochTime({ seconds }: { seconds: number | null }) {
  return seconds === null ? <span>—</span> : <time dateTime={new Date(seconds * 1000).toISOString()}>{formatEpochSeconds(seconds)}</time>
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="grid place-items-center gap-3 rounded-2xl border border-dashed border-input bg-[#fcfbf8] p-8 text-center text-muted-foreground">
    <FolderOpen aria-hidden="true" size={24} />
    <p>{children}</p>
  </div>
}

export function LoadingSkeleton() {
  return <div role="status" className="space-y-3">
    <span className="sr-only">Đang tải dữ liệu…</span>
    {[80, 65, 72].map((width) => <div key={width} aria-hidden="true" style={{ width: `${width}%` }}
      className="h-8 rounded bg-muted motion-safe:animate-pulse" />)}
  </div>
}

export function ReadError({ error }: { error: Error }) {
  return <div className="space-y-2">
    {error instanceof ApiError && error.status === 403 && <p className="font-semibold">403 — Không có quyền truy cập</p>}
    <ErrorBanner error={error} />
  </div>
}

export function QueryView<T>({ query, children }: {
  query: { data?: T; error: Error | null }
  children: (data: T) => ReactNode
}) {
  if (query.error) return <ReadError error={query.error} />
  return query.data === undefined ? <LoadingSkeleton /> : children(query.data)
}

export function ReadPage({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return <div className="space-y-6">
    <header>
      <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h1>
      {subtitle && <p className="mt-1 text-muted-foreground">{subtitle}</p>}
    </header>
    {children}
  </div>
}

export function ReadTable({ headings, children, label }: { headings: string[]; children: ReactNode; label: string }) {
  return <div role="region" aria-label={label} tabIndex={0} className="relative overflow-x-auto rounded-2xl border border-border bg-white">
    <table className="read-table w-full text-left text-sm">
      <thead className="bg-[#faf8f5]"><tr>{headings.map((heading) => <th key={heading} scope="col">{heading}</th>)}</tr></thead>
      <tbody className="divide-y divide-border">{children}</tbody>
    </table>
  </div>
}
