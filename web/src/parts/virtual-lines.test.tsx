import { useState, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { hits } from '../gallery/new-and-find-data.ts'
import { CommandMenu, type CommandMenuProps } from '../screens/command/command-menu.tsx'
import { inGroups } from '../screens/find/hits.ts'
import { Search } from '../screens/find/search.tsx'
import { PAUSE } from './hanging.ts'

class Line extends EventTarget {
  dataset: { key: string }
  constructor(key: string) {
    super()
    this.dataset = { key }
  }
  closest() { return this }
}

afterEach(() => {
  vi.advanceTimersByTime(PAUSE)
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

// Both events come from the list itself, outside any menu hanging on a result.
const currentTarget = { contains: () => true }
type Box = ReactElement<{
  onFocusCapture?: (event: { currentTarget: typeof currentTarget; target: Line }) => void
  onKeyDownCapture?: (event: { currentTarget: typeof currentTarget; key: string; target: EventTarget; nativeEvent: Event; preventDefault: () => void; stopPropagation: () => void }) => void
}>

const nothing = () => undefined
for (const screen of ['search', 'command menu']) {
  test(`${screen}: Enter waits when the mark has passed to a neighbor by itself`, () => {
    vi.useFakeTimers()
    vi.stubGlobal('window', new EventTarget())
    vi.stubGlobal('Element', Line)
    vi.stubGlobal('HTMLElement', Line)
    vi.stubGlobal('HTMLTextAreaElement', class extends Line {})
    class Field extends EventTarget { type = 'search' }
    vi.stubGlobal('HTMLInputElement', Field)
    const field = new Field()
    const groups = [{ title: 'Choices', commands: ['first', 'second'].map((id) => ({ id, words: id, icon: 'search' as const, onDo: nothing })) }]
    const command = {
      groups, isOpen: true, crew: [], found: { words: '', issues: [] }, onClose: nothing, onSearch: nothing,
      onOpenIssue: nothing, onSearchEverything: nothing, onNewIssue: nothing, onShortcuts: nothing,
    }
    // Draw the inside of the dialog without opening a window. Send the same focus events
    // as React Aria when the first line goes and the second gets the mark.
    const dialog = CommandMenu(command) as ReactElement<{ children: ReactElement<CommandMenuProps, (props: CommandMenuProps) => Box> }>
    const Open = dialog.props.children.type
    const keys = inGroups(hits.slice(0, 2), 'all').flatMap((group) => group.hits.map(({ key }) => key))
    const enter = (box: Box) => {
      const nativeEvent = Object.assign(new Event('keydown', { cancelable: true }), { key: 'Enter' })
      // React asks the browser's event once, when it makes its own of it. So a screen that goes by
      // its own only hears of what was done to that one.
      const own = { isPrevented: false, isStopped: false }
      box.props.onKeyDownCapture?.({
        key: 'Enter', target: field, currentTarget, nativeEvent,
        preventDefault: () => { own.isPrevented = true },
        stopPropagation: () => { own.isStopped = true },
      })
      expect(own).toEqual({ isPrevented: nativeEvent.defaultPrevented, isStopped: nativeEvent.defaultPrevented })
      return nativeEvent.defaultPrevented
    }
    let again: () => boolean = () => { throw new Error('No second visit') }
    function Screen() {
      const [first, setFirst] = useState(true)
      const remaining = first ? 0 : 1
      const box: Box = screen === 'search'
        ? Search({ words: 'marker', found: { words: 'marker', hits: hits.slice(remaining, 2) }, crew: [], onOpen: nothing, onWords: nothing, onLeave: nothing, onNewIssue: nothing })
        : Open({ ...command, groups: groups.map((group) => ({ ...group, commands: group.commands.slice(remaining) })) })
      const key = screen === 'search' ? keys[remaining] : first ? 'first' : 'second'
      box.props.onFocusCapture?.({ target: new Line(key ?? ''), currentTarget })
      if (first) {
        expect(enter(box)).toBe(false)
        setFirst(false)
      } else again = () => enter(box)
      return null
    }
    renderToStaticMarkup(<Screen />)
    expect(again()).toBe(true)
    vi.advanceTimersByTime(PAUSE)
    expect(again()).toBe(false)
  })
}
