import { renderHooks, resetHooks } from '../../../scripts/hooks.tsx'
import type { ReactElement } from 'react'
import { afterEach, expect, test } from 'vitest'
import type { PageLine } from './made-of.ts'
import { Share } from './share.tsx'

afterEach(() => { resetHooks() })

test('only who is in the crew is said to decide, or the server would refuse each later choice', () => {
  const page: PageLine = { id: 1, name: 'Notes', parent: null, project: null, owner: 'owner', checked: 'no', writer: 'owner', at: 0, private: false, only_owner_writes: false }
  const window = renderHooks(() => Share({
    page, what: 'page', inside: 0, project: undefined, isOpen: true, onClose: () => undefined, returnTo: () => null, off: undefined,
    onAccess: () => Promise.resolve(), crew: ['agent-a'], deciders: ['agent-a', 'agent-b'], onDeciders: () => Promise.resolve(),
  })) as ReactElement<{ children: (ReactElement<{ deciders?: string[] }> | false)[] }>
  expect(window.props.children.flatMap((one) => (one ? one.props.deciders ?? [] : []))).toEqual(['agent-a'])
})
