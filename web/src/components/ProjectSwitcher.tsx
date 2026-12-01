import { ChevronDown } from 'lucide-react'
import type { Project } from '@/types/phase-one'

export function ProjectSwitcher({ projects, value, loading, onChange }: {
  projects: Project[] | undefined
  value: string
  loading: boolean
  onChange: (id: string) => void
}) {
  return (
    <div className="flex items-center gap-3">
      <label htmlFor="workspace-project" className="text-sm font-semibold text-muted-foreground">Dự án</label>
      <div className="relative">
        <ChevronDown aria-hidden="true" size={16} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground" />
        <select id="workspace-project"
          className="min-h-11 min-w-44 max-w-60 appearance-none rounded-xl border border-input bg-[#faf8f5] px-4 pr-9 text-sm font-semibold"
          value={value} disabled={!projects?.length} onChange={(event) => onChange(event.target.value)}>
          {!projects?.length && <option value="">{loading ? 'Đang tải…' : 'Chưa có dự án'}</option>}
          {projects?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </div>
    </div>
  )
}
