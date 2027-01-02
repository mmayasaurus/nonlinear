import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { begin, change } from './history.ts'
import { WindowTabs } from './tabs.tsx'

vi.mock('../../store/hooks.tsx', () => ({ useStore: () => ({}), useAnswer: () => ({}) }))

test('the spoken name of a pinned tab breaks up long words too', () => {
  const href = '/docs?doc=1'
  const row = change(begin(href), { pin: 1 })
  const name = 'אع'.repeat(200)
  const html = renderToStaticMarkup(<WindowTabs tabs={{ row, act: vi.fn() }} screens={[]} beside={0} onNew={vi.fn()} onClose={vi.fn()}
    names={[{ id: 1, kind: 'doc', name, href, folder: null, position: 1 }]} />)
  const spoken = /<span class="unseen">(.*?), pinned<\/span>/.exec(html)?.[1]
  expect(spoken).toContain('<wbr')
  expect(spoken?.replaceAll(/<wbr\s*\/?>/g, '')).toBe(name)
})
