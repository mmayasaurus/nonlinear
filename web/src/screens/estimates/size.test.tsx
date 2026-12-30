import type { ReactElement, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { AllOff } from '../../parts/off.tsx'
import type { Estimates } from '../planning/made-of.ts'
import { EstimatePick, Steps } from './size.tsx'

let popup: { isOpen?: boolean; onOpenChange?: (isOpen: boolean) => void; children?: ReactNode } = {}
vi.mock('../../parts/popup.tsx', () => ({
  Popup(props: typeof popup) {
    popup = props
    return <AllOff value="Not while Nonlinear doesn’t answer">{props.children}</AllOff>
  },
}))

afterEach(() => {
  vi.unstubAllGlobals()
})

const anyScale: Estimates = { scale: 'any', longer: false, zero: false, split_above: null }
const AWAY = 'Not while Nonlinear doesn’t answer'

test('Enter in an any-number estimate does nothing while off (inherited or direct), and submits when online', () => {
  const onChange = vi.fn()
  const preventDefault = vi.fn()
  type AnyProps = { label: string; value: number | null; onChange: (to: number) => void; off?: string | undefined }
  type AnyEl = ReactElement<AnyProps, (props: AnyProps) => ReactElement<{ onKeyDown: (event: { key: string; target?: unknown; preventDefault: () => void }) => void }>>
  function Press({ off }: { off?: string | undefined }) {
    const any = Steps({ label: 'How big is it?', estimates: anyScale, value: 5, off, onChange }) as unknown as AnyEl
    const box = any.type(any.props)
    box.props.onKeyDown({ key: 'Enter', preventDefault })
    return null
  }

  renderToStaticMarkup(<AllOff value={AWAY}><Press /></AllOff>)
  expect(preventDefault).toHaveBeenCalledOnce()
  expect(onChange).not.toHaveBeenCalled()

  renderToStaticMarkup(<Press off={AWAY} />)
  expect(onChange).not.toHaveBeenCalled()

  renderToStaticMarkup(<Press />)
  expect(onChange).toHaveBeenCalledExactlyOnceWith(5)
})

test('Enter on the Take it button is left to the button itself rather than double-handled by the wrapper', () => {
  class FakeButton extends EventTarget {
    closest(selector: string) {
      return selector === 'button' ? this : null
    }
  }
  vi.stubGlobal('Element', FakeButton)
  const onChange = vi.fn()
  const preventDefault = vi.fn()
  type AnyProps = { label: string; value: number | null; onChange: (to: number) => void }
  type AnyEl = ReactElement<AnyProps, (props: AnyProps) => ReactElement<{ onKeyDown: (event: { key: string; target: unknown; preventDefault: () => void }) => void }>>
  function Press() {
    const any = Steps({ label: 'How big is it?', estimates: anyScale, value: 5, onChange }) as unknown as AnyEl
    const box = any.type(any.props)
    box.props.onKeyDown({ key: 'Enter', target: new FakeButton(), preventDefault })
    return null
  }

  renderToStaticMarkup(<Press />)
  expect(onChange).not.toHaveBeenCalled()
  expect(preventDefault).not.toHaveBeenCalled()
})

test('EstimatePick refuses to submit when off is set directly or inherited through AllOff', () => {
  const onEstimate = vi.fn(() => Promise.resolve())
  type Box = ReactElement<{ children: [unknown, ReactElement<{ onChange: (to: number) => void }>, unknown] }>
  for (const element of [
    <EstimatePick
      value={5}
      estimates={anyScale}
      isVotedOn={false}
      crew={[]}
      suggested={[]}
      today="2026-12-16"
      onAsk={() => Promise.resolve()}
      onEstimate={onEstimate}
      off={AWAY}
    />,
    <AllOff value={AWAY}>
      <EstimatePick
        value={5}
        estimates={anyScale}
        isVotedOn={false}
        crew={[]}
        suggested={[]}
        today="2026-12-16"
        onAsk={() => Promise.resolve()}
        onEstimate={onEstimate}
      />
    </AllOff>,
  ]) {
    renderToStaticMarkup(element)
    const content = popup.children as Box
    content.props.children[1].props.onChange(2.5)
  }
  expect(onEstimate).not.toHaveBeenCalled()
})
