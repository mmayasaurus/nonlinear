import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { choices, page } from '../../gallery/phone-samples.ts'
import { ChangeSheet } from '../../phone/screens/issue/change.tsx'
import { useHold } from './hold.ts'
import { HeldRow } from './phone.tsx'

vi.mock('../../phone/parts/sheet.tsx', () => ({ Sheet: ({ children }: { children: ReactNode }) => children }))
vi.mock('../../phone/parts/press.tsx', () => ({ Line: ({ children }: { children: ReactNode }) => <span>{children}</span> }))
vi.mock('../hanging.ts', () => ({ useFocusBack: () => () => null, useGoesAway: () => ({ current: null }) }))
vi.mock('./hold.ts', () => ({ useHold: vi.fn() }))

test('holding an issue offers its own actions alongside Open and Copy link', () => {
  const actions = { issue: page.issue, choices, tell: 'needs_me' as const, onChange: () => undefined }
  const href = `#issue/${page.issue.id}`
  class Link {
    getAttribute() { return href }
    querySelector() { return null }
  }
  vi.stubGlobal('HTMLAnchorElement', Link)
  try {
    vi.mocked(useHold).mockImplementationOnce((_, hold) => { hold(new Link() as unknown as Element) })
    const props = { ground: { current: null }, issueFor: (link: string) => link === href ? actions : undefined }
    const held = renderToStaticMarkup(<HeldRow {...props} />)
    const menu = renderToStaticMarkup(<ChangeSheet {...actions} page="menu" onPage={() => undefined} />)
    expect(held).toContain('Open')
    expect(held).toContain('Copy link')
    for (const [line] of menu.matchAll(/<span>[^<]*<\/span>/g)) expect(held).toContain(line)
  } finally {
    vi.unstubAllGlobals()
  }
})
