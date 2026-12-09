import { useId, useState, type ReactNode } from 'react'

export function Tabs({ label, items, value, onChange }: { label: string; value?: string; onChange?: (id: string) => void; items: { id: string; label: string; content: ReactNode }[] }) {
  const id = useId()
  const [selected, setSelected] = useState(items[0]?.id)
  const select = onChange ?? setSelected
  const active = items.find((item) => item.id === (value ?? selected)) ?? items[0]
  if (!active) return null
  return <div>
    <div role="tablist" aria-label={label} className="flex flex-wrap gap-2 border-b border-border pb-2">
      {items.map((item, index) => <button key={item.id} id={`${id}-tab-${item.id}`} type="button"
        role="tab" aria-selected={item === active} aria-controls={`${id}-panel-${item.id}`}
        tabIndex={item === active ? 0 : -1}
        className={`ui-button ${item === active ? 'bg-primary-soft text-primary-hover' : ''}`}
        onClick={() => select(item.id)} onKeyDown={(event) => {
          const count = items.length
          const next = { ArrowLeft: (index + count - 1) % count, ArrowRight: (index + 1) % count, Home: 0, End: count - 1 }[event.key]
          if (next === undefined) return
          event.preventDefault()
          select(items[next].id)
          document.getElementById(`${id}-tab-${items[next].id}`)?.focus()
        }}>{item.label}</button>)}
    </div>
    {items.map((item) => <div key={item.id} role="tabpanel" id={`${id}-panel-${item.id}`}
      aria-labelledby={`${id}-tab-${item.id}`} hidden={item !== active} tabIndex={0} className="mt-3">{item.content}</div>)}
  </div>
}
