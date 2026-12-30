import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { WORDS } from './props.ts'
import { Write } from './write.tsx'

test('Enter can take a word without sending the message, also when WebKit says only 229', () => {
  const onSay = vi.fn()
  const props = {
    writing: { drafts: { [WORDS]: { text: 'A word', from: '' } } }, files: [], saving: {}, does: { onSay },
  } as unknown as Parameters<typeof Write>[0]
  const target = { focus: vi.fn(), tagName: 'TEXTAREA' }
  const button = { tagName: 'BUTTON' }
  const preventDefault = vi.fn()
  type Field = ReactElement<{ inputRef: { current: typeof target } }>
  type Box = ReactElement<{ children: Field; onKeyDown: (event: object) => void }>
  function Chat() {
    const area = Write(props) as ReactElement<{ children: [unknown, unknown, Box] }>
    const box = area.props.children[2].props
    box.children.props.inputRef.current = target
    const enter = (isComposing: boolean, keyCode: number, at: object = target) => {
      box.onKeyDown({ key: 'Enter', target: at, preventDefault, nativeEvent: { isComposing, keyCode } })
    }
    enter(true, 13)
    enter(false, 229)
    enter(false, 13, button)
    expect(onSay).not.toHaveBeenCalled()
    expect(preventDefault).not.toHaveBeenCalled()
    enter(false, 13)
    expect(onSay).toHaveBeenCalledExactlyOnceWith('A word', expect.any(Function))
    return null
  }
  renderToStaticMarkup(<Chat />)
})
