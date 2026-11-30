import { useRef, useState } from 'react'

export function useAdminAction() {
  const running = useRef(false)
  const [state, setState] = useState<{ pending: boolean; error: unknown }>({ pending: false, error: null })
  async function run(action: () => Promise<unknown>, saved?: () => void) {
    if (running.current) return
    running.current = true
    setState({ pending: true, error: null })
    try {
      await action()
      setState({ pending: false, error: null })
      saved?.()
    } catch (error) { setState({ pending: false, error }) }
    finally { running.current = false }
  }
  return { ...state, run }
}

