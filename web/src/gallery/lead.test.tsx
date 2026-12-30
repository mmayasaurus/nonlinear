import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

async function renderLead(search: string) {
  vi.resetModules()
  const dataset: Record<string, string> = {}
  const nothing = () => undefined
  vi.stubGlobal('document', { documentElement: { dataset }, addEventListener: nothing, removeEventListener: nothing })
  vi.stubGlobal('window', {
    location: { search },
    matchMedia: () => ({ matches: false, addEventListener: nothing, removeEventListener: nothing }),
    addEventListener: nothing,
    removeEventListener: nothing,
    HTMLElement: class { readonly nodeType = 1 },
    screen: {},
  })
  const { LeadScreens } = await import('./lead.tsx')
  return renderToStaticMarkup(<LeadScreens />)
}

test('inherited property names such as toString or __proto__ fall back to the board page', async () => {
  for (const show of ['toString', '__proto__', 'constructor']) {
    const html = await renderLead(`?only=lead&show=${show}`)
    expect(html).not.toContain('[object Object]')
    expect(html).toContain('Claims and status')
    expect(html).toContain('class="issue-board"')
  }
}, 15_000)

test('window and document stubs are cleaned up after rendering', () => {
  expect(globalThis.window).toBeUndefined()
  expect(globalThis.document).toBeUndefined()
})
