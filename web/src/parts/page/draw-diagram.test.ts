import { afterEach, expect, test, vi } from 'vitest'

const render = vi.hoisted(() => vi.fn(() => Promise.resolve({ svg: 'drawing' })))
vi.mock('mermaid', () => ({ default: { initialize: vi.fn(), render } }))
afterEach(() => { vi.unstubAllGlobals() })

test('the diagram frame accepts only its parent with one reply port', async () => {
  const parent = {}
  const frame = Object.assign(new EventTarget(), { parent, location: { origin: 'local' } })
  vi.stubGlobal('window', frame)
  await import('./draw-diagram.ts')
  const port = { postMessage: vi.fn() }
  const send = (source: object, origin: string, ports: (typeof port)[]) => {
    frame.dispatchEvent(Object.assign(new Event('message'), { source, origin, ports, data: 'diagram' }))
  }
  send({}, 'local', [port])
  send(parent, 'elsewhere', [port])
  send(parent, 'local', [port, port])
  send(parent, 'local', [port])
  await vi.waitFor(() => { expect(port.postMessage).toHaveBeenCalled() })
  expect(render).toHaveBeenCalledTimes(1)
})
