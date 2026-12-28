import { expect, test } from 'vitest'
import { isBusy } from './not-saved.tsx'

/** A minimal stand-in for `document` with one focused element and zero or more overlays. */
function page({
  active,
  overlays = [],
}: {
  active?: { tag: string; type?: string; editable?: boolean }
  overlays?: readonly { cls: 'veil' | 'popup' | 'pop'; exiting?: boolean }[]
}) {
  const activeElement = active
    ? ({
        matches: (selector: string) =>
          selector.split(',').some((part) => {
            const rule = part.trim()
            if (rule === 'textarea') return active.tag === 'textarea'
            if (rule === '[contenteditable]') return active.editable === true
            if (rule.startsWith('input:not(')) {
              return active.tag === 'input' && active.type !== 'checkbox' && active.type !== 'radio'
            }
            return false
          }),
      } as Element)
    : null
  return {
    activeElement,
    querySelector: (selector: string) => {
      const found = overlays.find((one) =>
        selector.split(',').some((part) => {
          const rule = part.trim()
          if (rule === `.${one.cls}`) return true
          if (rule === `.${one.cls}:not([data-exiting])`) return one.exiting !== true
          return false
        }),
      )
      return found ? ({} as Element) : null
    },
  }
}

test('an open modal or field counts as busy, and one that is already closing does not', () => {
  expect(isBusy(page({}))).toBe(false)
  expect(isBusy(page({ active: { tag: 'textarea' } }))).toBe(true)
  expect(isBusy(page({ active: { tag: 'input', type: 'text' } }))).toBe(true)
  expect(isBusy(page({ active: { tag: 'input', type: 'checkbox' } }))).toBe(false)
  expect(isBusy(page({ active: { tag: 'button' } }))).toBe(false)
  expect(isBusy(page({ overlays: [{ cls: 'veil' }] }))).toBe(true)
  expect(isBusy(page({ overlays: [{ cls: 'popup' }] }))).toBe(true)
  expect(isBusy(page({ overlays: [{ cls: 'pop' }] }))).toBe(true)
  // Clicking "Save it again" closes NotSavedList; while its enter fade finishes, ModalOverlay
  // keeps `.veil[data-exiting]` in the DOM, which must not block the conflict question.
  expect(isBusy(page({ overlays: [{ cls: 'veil', exiting: true }] }))).toBe(false)
  expect(isBusy(page({ overlays: [{ cls: 'popup', exiting: true }] }))).toBe(false)
  expect(isBusy(page({ overlays: [{ cls: 'pop', exiting: true }] }))).toBe(false)
})
