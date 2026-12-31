import { useRef } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { Around } from '../screens/shell/around.ts'
import { PageHead } from './page-head.tsx'
import { BothValues, differing, whatDiffers } from './both-values.tsx'
import { Button } from './button.tsx'
import { Dialog } from './dialog.tsx'
import { Field } from './field.tsx'
import { MenuSection } from './menu.tsx'
import { NotSavedBar } from './not-saved.tsx'
import { Picker } from './picker.tsx'
import { Ask, Popup } from './popup.tsx'
import { Slider } from './slider.tsx'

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

test('the track of a slider tells the guard that it takes a press', () => {
  const html = renderToStaticMarkup(<Slider label="Effort" value={2} from={1} to={3} step={1} onChange={nothing} onChangeEnd={nothing} />)
  const track = html.match(/<[^>]*class="slider-track"[^>]*>/)?.[0]
  expect(track).toContain('data-takes-press')
  expect(track).toContain('data-again')
})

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

test('the bar says both: what somebody has to decide about, and what only waits', () => {
  const bar = (count: number, waiting: number) =>
    renderToStaticMarkup(<NotSavedBar count={count} waiting={waiting} onLook={nothing} />).replace(/<[^>]+>/g, '|')
  expect(bar(0, 0)).toBe('')
  expect(bar(2, 0)).toContain('2 changes aren’t saved')
  expect(bar(2, 0)).not.toContain('more')
  expect(bar(0, 3)).toContain('3 changes are only in this window until Nonlinear responds')
  expect(bar(2, 3)).toContain('2 changes aren’t saved')
  expect(bar(2, 3)).toContain('3 more are only in this window until Nonlinear responds')
  expect(bar(1, 1)).toContain('1 change isn’t saved')
  expect(bar(1, 1)).toContain('1 more is only in this window until Nonlinear responds')
  expect(bar(1, 1)).toContain('Review changes')
  expect(bar(1, 0)).toContain('Review change')
})

test('two texts that differ only in spaces or lines are said to, and nothing is said to be underlined', () => {
  const marked = differing('One. Two.', 'One. Three.')
  expect(marked?.some((side) => side.some(({ differs }) => differs))).toBe(true)
  expect(whatDiffers(marked)).toBe(' What differs is underlined.')
  // An empty line less, and a space at the end.
  const blank = differing('One.\n\nTwo.', 'One.\nTwo. ')
  expect(blank).toBeDefined()
  expect(whatDiffers(blank)).toBe(' They differ only in spaces or line breaks.')
  // Too different to be marked: then nothing is said about marks.
  expect(whatDiffers(differing('One.', 'Something else.'))).toBe('')
})

test('a head in the window has one guide button that says whether the guide is open', () => {
  const head = <PageHead title="History" />
  expect(renderToStaticMarkup(head)).not.toContain('<button')
  for (const isOpen of [false, true]) {
    const guide = { isOpen, toggle: nothing }
    const around = { entry: 'here', instead: false, takeKeys: () => nothing, isBuilt: () => true, team: undefined, guide }
    const html = renderToStaticMarkup(<Around value={around}>{head}</Around>)
    expect(html.match(/<button /g)).toHaveLength(1)
    expect(html).toContain(`aria-label="${isOpen ? 'Close guide' : 'Open guide for this screen'}"`)
    expect(html).toContain(`aria-expanded="${String(isOpen)}"`)
  }
})
