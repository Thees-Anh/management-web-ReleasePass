import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { readApi } from '@/api/endpoints/phase-two'
import { CopyField, EmptyState, EpochTime, HashText, QueryView, ReadPage } from '@/components/ReadUI'

export function MyReceiptsPage({ stored, pending }: { stored?: number; pending?: boolean } = {}) {
  const [limit, setLimit] = useState(10)
  const [offset, setOffset] = useState(0)
  const receipts = useQuery({
    queryKey: ['my-receipts', offset, limit],
    queryFn: ({ signal }) => readApi.receipts(offset, limit, signal),
  })
  return <ReadPage title="Biên nhận đã lưu">
    <section className="panel space-y-4">
      <p>Biên nhận đang lưu trên thẻ: {stored ?? '—'}/32</p>
      {(pending || (stored !== undefined && stored > 0)) && <p role="status">Chờ đối soát</p>}
      <p>Biên nhận trên thẻ được lưu trữ và xác nhận qua dịch vụ thẻ sau khi backend kiểm chứng.</p>
      <button className="read-button" type="button" onClick={() => void receipts.refetch()}>Kiểm tra biên nhận đã lưu</button>
      <label className="inline-flex items-center gap-2 text-sm font-medium">
        <span>Số mục mỗi trang</span>
        <select className="read-select w-auto" value={limit} onChange={(event) => {
          setLimit(Number(event.target.value))
          setOffset(0)
        }}>
          {[1, 10, 25, 50, 100].map((size) => <option key={size} value={size}>{size}</option>)}
        </select>
      </label>
      <QueryView query={receipts}>{(page) => <>
        {page.items.length === 0 ? <EmptyState>Trang này chưa có biên nhận.</EmptyState> : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {page.items.map((item) => <li key={item.id}>
              <details className="px-4">
                <summary className="min-h-11 cursor-pointer py-3">
                  <span className="font-medium">Biên nhận #{item.sign_counter}</span>
                  <span className="ml-3 text-sm text-muted-foreground"><EpochTime seconds={item.archived_at} /></span>
                </summary>
                <dl className="space-y-3 pb-4 text-sm">
                  <div><dt className="text-muted-foreground">Card ID</dt><dd className="break-all font-mono">{item.card_id}</dd></div>
                  <div><dt className="text-muted-foreground">Phiên bản khóa</dt><dd>{item.key_version}</dd></div>
                  <div><dt className="text-muted-foreground">SHA-256 descriptor</dt><dd><HashText hash={item.descriptor_hash} label="SHA-256 descriptor" /></dd></div>
                  <div><dt className="text-muted-foreground">Chữ ký</dt><dd><code className="break-all">{item.signature_hex}</code><CopyField value={item.signature_hex} label="chữ ký" /></dd></div>
                </dl>
              </details>
            </li>)}
          </ul>
        )}
        <nav aria-label="Phân trang biên nhận" className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            {page.items.length > 0 ? `${page.offset + 1}–${page.offset + page.items.length} / ${page.total}` : `0 / ${page.total}`}
          </p>
          <div className="flex gap-2">
            <button className="read-button" type="button" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - limit))}>Trang trước</button>
            <button className="read-button" type="button" disabled={offset + limit >= page.total} onClick={() => setOffset(offset + limit)}>Trang sau</button>
          </div>
        </nav>
      </>}</QueryView>
    </section>
  </ReadPage>
}
