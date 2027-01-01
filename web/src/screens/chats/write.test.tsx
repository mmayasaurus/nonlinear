import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import type { SendKey } from '../../keys.ts'
import { SendWithContext } from '../../parts/send-with.ts'
import { WORDS } from './props.ts'
import { Write } from './write.tsx'

type Target = { focus: ReturnType<typeof vi.fn>; tagName: string }
type FieldEl = ReactElement<{ inputRef: { current: Target } }>
type BoxEl = ReactElement<{ children: FieldEl; onKeyDown: (event: object) => void }>

function runWrite(
  extra: { text?: string; write?: ReturnType<typeof vi.fn>; onSay?: ReturnType<typeof vi.fn>; files?: Parameters<typeof Write>[0]['files'] },
  sendWith: SendKey | undefined,
  run: (box: BoxEl['props'], target: Target) => void,
) {
  const props = {
    writing: { drafts: { [WORDS]: { text: extra.text ?? 'A word', from: '' } }, write: extra.write },
    said: [{ by: 'owner', words: 'Earlier' }],
    files: extra.files ?? [],
    saving: {},
    does: { onSay: extra.onSay ?? vi.fn() },
  } as unknown as Parameters<typeof Write>[0]
  const target: Target = { focus: vi.fn(), tagName: 'TEXTAREA' }
  function Chat() {
    const area = Write(props) as ReactElement<{ children: [unknown, unknown, unknown, BoxEl] }>
    const box = area.props.children[3].props
    box.children.props.inputRef.current = target
    run(box, target)
    return null
  }
  renderToStaticMarkup(<SendWithContext value={sendWith}><Chat /></SendWithContext>)
}

test('Enter ignores IME/229, buttons, repeats, rapid second Enter, and uploading files without inserting newlines', () => {
  const onSay = vi.fn()
  runWrite({ onSay }, undefined, (box, target) => {
    const button = { tagName: 'BUTTON' }
    const preventDefault = vi.fn()
    const enter = (more: object = {}) => {
      box.onKeyDown({ key: 'Enter', target, preventDefault, nativeEvent: { isComposing: false, keyCode: 13 }, ...more })
    }
    // IME composition and Safari keyCode 229 leave the event alone and never send.
    enter({ nativeEvent: { isComposing: true, keyCode: 13 } })
    enter({ nativeEvent: { isComposing: false, keyCode: 229 } })
    // Enter on a button beside the field leaves the event alone and never sends.
    enter({ target: button })
    expect(onSay).not.toHaveBeenCalled()
    expect(preventDefault).not.toHaveBeenCalled()

    // Held-down Enter (repeat) prevents default (no silent newline) and does not send.
    enter({ repeat: true })
    expect(onSay).not.toHaveBeenCalled()
    expect(preventDefault).toHaveBeenCalledTimes(1)

    // First Enter sends once; an immediate second Enter before the field clears prevents default
    // and does not send a second time.
    enter()
    enter()
    expect(onSay).toHaveBeenCalledExactlyOnceWith('A word', expect.any(Function))
    expect(preventDefault).toHaveBeenCalledTimes(3)
  })

  // While a file is still uploading, Enter prevents default (no newline) and sends nothing.
  const onSayUploading = vi.fn()
  runWrite(
    { files: [{ key: '1', name: 'a.txt', size: 5, isPicture: false, state: 'sending' }], onSay: onSayUploading },
    undefined,
    (box, target) => {
      const preventDefault = vi.fn()
      box.onKeyDown({ key: 'Enter', target, preventDefault, nativeEvent: { isComposing: false, keyCode: 13 } })
      expect(onSayUploading).not.toHaveBeenCalled()
      expect(preventDefault).toHaveBeenCalledTimes(1)
    },
  )
})

test('Send with "command" (⌘Enter everywhere) requires ⌘Enter in chats, while "usual" keeps Enter', () => {
  const onSay = vi.fn()
  runWrite({ onSay }, 'command', (box, target) => {
    const preventDefault = vi.fn()
    box.onKeyDown({ key: 'Enter', target, preventDefault, nativeEvent: { isComposing: false, keyCode: 13 } })
    expect(onSay).not.toHaveBeenCalled()
    expect(preventDefault).not.toHaveBeenCalled()

    box.onKeyDown({ key: 'Enter', metaKey: true, target, preventDefault, nativeEvent: { isComposing: false, keyCode: 13 } })
    expect(onSay).toHaveBeenCalledExactlyOnceWith('A word', expect.any(Function))
    expect(preventDefault).toHaveBeenCalledTimes(1)
  })
})

test('when onSay reports nothing was started, the guard opens immediately for the next press', () => {
  const onSay = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true)
  runWrite({ onSay }, undefined, (box, target) => {
    const preventDefault = vi.fn()
    const enter = () => {
      box.onKeyDown({ key: 'Enter', target, preventDefault, nativeEvent: { isComposing: false, keyCode: 13 } })
    }
    enter()
    enter()
    enter()
    expect(onSay).toHaveBeenCalledTimes(2)
    expect(preventDefault).toHaveBeenCalledTimes(3)
  })
})

test('Up recalls a sent message only in an empty field and never replaces typed words', () => {
  const write = vi.fn()
  for (const text of ['Still writing', '']) {
    runWrite({ text, write }, undefined, (box, target) => {
      const preventDefault = vi.fn()
      box.onKeyDown({ key: 'ArrowUp', target, preventDefault })
      if (text) {
        expect(write).not.toHaveBeenCalled()
        expect(preventDefault).not.toHaveBeenCalled()
      } else expect(write).toHaveBeenCalledExactlyOnceWith(WORDS, 'Earlier')
    })
  }
})
