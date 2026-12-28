import { expect, test } from 'vitest'
import { isBusy } from './not-saved.tsx'

/** A minimal stand-in for `document` that matches what React Aria puts in the DOM:
    `ModalOverlay` puts `data-exiting` on `.veil`, and `Popover` puts `data-exiting` on `.pop`.
    `Dialog` inside a `Popup` has class `.popup` and never gets `data-exiting` itself. */
type FakeOverlay =
  | { kind: 'veil'; exiting?: boolean }
  | { kind: 'pop'; exiting?: boolean; hasPopupDialog?: boolean }

function page({
  active,
  overlays = [],
}: {
  active?: { tag: string; type?: string; editable?: boolean }
  overlays?: readonly FakeOverlay[]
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

  // Real elements present in the DOM for each overlay.
  const elements = overlays.flatMap((one) => {
    if (one.kind === 'veil') return [{ cls: 'veil', exiting: one.exiting === true }]
    const list = [{ cls: 'pop', exiting: one.exiting === true }]
    // React Aria's Dialog inside Popover never carries `data-exiting`.
    if (one.hasPopupDialog) list.push({ cls: 'popup', exiting: false })
    return list
  })

  return {
    activeElement,
    querySelector: (selector: string) => {
      const found = elements.find((el) =>
        selector.split(',').some((part) => {
          const rule = part.trim()
          if (rule === `.${el.cls}`) return true
          if (rule === `.${el.cls}:not([data-exiting])`) return !el.exiting
          return false
        }),
      )
      return found ? ({} as Element) : null
    },
  }
}

test('an open modal, menu or small window counts as busy, and one that is closing does not', () => {
  expect(isBusy(page({}))).toBe(false)
  expect(isBusy(page({ active: { tag: 'textarea' } }))).toBe(true)
  expect(isBusy(page({ active: { tag: 'input', type: 'text' } }))).toBe(true)
  expect(isBusy(page({ active: { tag: 'input', type: 'checkbox' } }))).toBe(false)
  expect(isBusy(page({ active: { tag: 'button' } }))).toBe(false)

  expect(isBusy(page({ overlays: [{ kind: 'veil' }] }))).toBe(true)
  expect(isBusy(page({ overlays: [{ kind: 'pop' }] }))).toBe(true)
  expect(isBusy(page({ overlays: [{ kind: 'pop', hasPopupDialog: true }] }))).toBe(true)

  // Clicking "Save it again" closes NotSavedList; while its fade finishes, ModalOverlay
  // keeps `.veil[data-exiting]` in the DOM, which must not block the conflict question.
  expect(isBusy(page({ overlays: [{ kind: 'veil', exiting: true }] }))).toBe(false)
  // Popover puts `data-exiting` on `.pop`, not on the `.popup` Dialog inside it.
  expect(isBusy(page({ overlays: [{ kind: 'pop', exiting: true }] }))).toBe(false)
  expect(isBusy(page({ overlays: [{ kind: 'pop', exiting: true, hasPopupDialog: true }] }))).toBe(false)
})
