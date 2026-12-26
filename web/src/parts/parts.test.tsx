import { useRef } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { BothValues } from './both-values.tsx'
import { Button } from './button.tsx'
import { Dialog } from './dialog.tsx'
import { Field } from './field.tsx'
import { MenuSection } from './menu.tsx'
import { Picker } from './picker.tsx'
import { Ask, Popup } from './popup.tsx'

const compared = vi.hoisted(() => vi.fn())
vi.mock('diff', async (original) => {
  const real = await original<typeof import('diff')>()
  return {
    ...real,
    diffSentences: (...all: Parameters<typeof real.diffSentences>) => {
      compared()
      return real.diffSentences(...all)
    },
  }
})
afterEach(() => {
  compared.mockClear()
})

const nothing = () => undefined

test('two texts are compared only while they are shown', () => {
  const value = { title: 'Yours', face: <i />, note: 'Now', press: 'Use mine', onPress: nothing }
  const drawn = (isOpen: boolean) =>
    renderToStaticMarkup(
      <BothValues
        title="Both"
        isOpen={isOpen}
        onClose={nothing}
        texts={[
          { ...value, text: 'One. Two.' },
          { ...value, text: 'One. Three.' },
        ]}
      />,
    )
  drawn(false)
  expect(compared).not.toHaveBeenCalled()
  // Without a page there is no window to draw into, but by then it was compared.
  expect(() => drawn(true)).not.toThrow(TypeError)
  expect(compared).toHaveBeenCalledOnce()
})

// What must not compile. `npm run check` fails if one of these does.
export function Wrong() {
  const input = useRef<HTMLInputElement>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  const anchor = useRef<HTMLElement>(null)
  return (
    <>
      <Field label="One line" inputRef={input} />
      <Field label="Several" lines={2} inputRef={area} />
      {/* @ts-expect-error Nothing in it closes it. */}
      <Dialog title="A dialog" isOpen onClose={nothing}>
        Text
      </Dialog>
      {/* @ts-expect-error It hangs on nothing. */}
      <Popup label="A popup">Text</Popup>
      {/* @ts-expect-error Nobody says whether it is open. */}
      <Popup label="A popup" anchor={anchor}>
        Text
      </Popup>
      {/* @ts-expect-error Which issue? */}
      <Ask title="Move it?" anchor={anchor} isOpen onClose={nothing} answers={null} />
      {/* @ts-expect-error It leads somewhere or does something, but not both. */}
      <Button href="/issue/TST-14" onPress={nothing}>
        Open it
      </Button>
      {/* @ts-expect-error What the server has to find belongs into a `Menu`. */}
      <Picker label="Issue" none="None" choices={[]} value={null} onChange={nothing} onSearch={nothing} />
      {/* @ts-expect-error One of them, so it isn't a list. */}
      <MenuSection label="Status" value="todo" onChange={(value: string[]) => value}>
        Lines
      </MenuSection>
    </>
  )
}
