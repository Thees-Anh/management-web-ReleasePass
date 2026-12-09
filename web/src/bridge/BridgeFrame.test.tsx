import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BridgeFrame } from './BridgeFrame'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

const operationId = 'a492dab6-1427-4b0d-8a9d-4e8100643b39'
const origin = 'http://127.0.0.1:8766'
const message = { type: 'releasepass.bridge', version: 1, flow: 'enroll', operation_id: operationId, status: 'completed' }

function setup() {
  vi.stubEnv('VITE_BRIDGE_ORIGIN', origin)
  const onStatus = vi.fn()
  const reconcile = vi.fn()
  const { container } = render(<BridgeFrame flow="enroll" operationId={operationId} onStatus={onStatus} reconcile={reconcile} />)
  const iframe = screen.getByTitle('Dịch vụ thẻ ReleasePass') as HTMLIFrameElement
  function post(data: unknown, from = origin, source = iframe.contentWindow) {
    act(() => { window.dispatchEvent(new MessageEvent('message', { origin: from, source, data })) })
  }
  return { container, iframe, post, onStatus, reconcile }
}

describe('BridgeFrame', () => {
  it('validates origin, source, type, version, flow and operation before reconciling once', () => {
    const { post, onStatus, reconcile } = setup()
    post(message, 'https://other.invalid')
    post(message, origin, window)
    post({ ...message, type: 'other.bridge' })
    post({ ...message, version: 2 })
    post({ ...message, operation_id: 'old-operation' })
    post({ ...message, flow: 'sign' })
    post({ ...message, status: 'offline' })
    expect(onStatus).not.toHaveBeenCalled()
    expect(reconcile).not.toHaveBeenCalled()

    post({ ...message, status: 'ready' })
    expect(reconcile).not.toHaveBeenCalled()
    post({ ...message, pin: 'private', token: 'private', status: 'unknown' })
    post(message)
    expect(onStatus).toHaveBeenCalledTimes(2)
    expect(onStatus).toHaveBeenLastCalledWith({ status: 'unknown' })
    expect(reconcile).toHaveBeenCalledOnce()
  })

  it('passes only the operation and theme in the URL and renders no React PIN input', () => {
    const { container, iframe, post, reconcile } = setup()
    expect(iframe.getAttribute('src')).toBe(`${origin}/frame/enroll?op=${operationId}&theme=releasepass`)
    expect(iframe.getAttribute('sandbox')).toBe('allow-scripts allow-same-origin')
    expect(container.querySelector('input')).toBeNull()
    post(message)
    expect(reconcile).toHaveBeenCalledOnce()
  })

  it('reports when the bridge does not respond to the handshake', () => {
    vi.useFakeTimers()
    const { onStatus, reconcile } = setup()
    act(() => vi.advanceTimersByTime(8000))
    expect(screen.getByText('Dịch vụ thẻ offline')).toBeVisible()
    expect(onStatus).toHaveBeenCalledWith({ status: 'offline' })
    expect(reconcile).not.toHaveBeenCalled()
  })
})
