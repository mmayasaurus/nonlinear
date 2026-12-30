import { useState, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { KeysFile } from './keys-file.tsx'
import type { OpenKeys, SaveKeys } from './made-of.ts'
import type { TextFile } from './text-file.tsx'
import { hasWrittenKeys } from './written-keys.ts'

const nothing = () => undefined
const folder = { id: 1, agents: 'no', agents_see_keys: false } as const

afterEach(() => {
  vi.unstubAllGlobals()
})

type TextFileProps = Parameters<typeof TextFile>[0]

function findTextFile(node: unknown): TextFileProps | undefined {
  if (!node || typeof node !== 'object') return undefined
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findTextFile(child)
      if (found) return found
    }
    return undefined
  }
  const el = node as ReactElement<{ children?: unknown; open?: { writing?: unknown }; onSave?: unknown }>
  if (el.props.open && typeof el.props.open === 'object' && 'writing' in el.props.open && typeof el.props.onSave === 'function') {
    return el.props as unknown as TextFileProps
  }
  return findTextFile(el.props.children)
}

function findPress(node: unknown, label: string): (() => void) | undefined {
  if (!node || typeof node !== 'object') return undefined
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findPress(child, label)
      if (found) return found
    }
    return undefined
  }
  const el = node as ReactElement<{ children?: unknown; acts?: unknown; answers?: readonly { name: string; onPress?: () => void }[]; onPress?: () => void }>
  const fromAnswers = el.props.answers?.find((one) => one.name === label)?.onPress
  if (fromAnswers) return fromAnswers
  if (el.props.children === label && typeof el.props.onPress === 'function') return el.props.onPress
  return findPress(el.props.acts, label) ?? findPress(el.props.children, label)
}

test('what is in a file that may hold passwords isn’t even asked for before somebody wants to see it', () => {
  // Also if a store hands it over too soon, none of it is on the page.
  const useKeys = vi.fn((): OpenKeys => ({ text: 'PASSWORD=not-a-real-password', onSave: () => Promise.resolve() }))
  const page = renderToStaticMarkup(
    <KeysFile folder={folder} path="Work/keys.env" name="keys.env" useKeys={useKeys} onShowInFinder={nothing} onOpenIn={nothing} onClose={nothing} />,
  )
  expect(useKeys.mock.calls).toEqual([['Work/keys.env', false]])
  expect(page).toContain('keys.env may hold passwords. Show it?')
  expect(page).not.toContain('not-a-real-password')
})

test('reverting to the original text while a save is on its way stays kept and isn’t overwritten when the save finishes', async () => {
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('requestAnimationFrame', () => 0)
  let disk = 'A'
  let saved: SaveKeys | undefined
  let finishSave: (() => void) | undefined
  const onSave = (next: SaveKeys) =>
    new Promise<void>((yes) => {
      saved = next
      finishSave = () => {
        disk = next.text
        yes()
      }
    })
  const useKeys = (): OpenKeys => ({ text: disk, onSave })
  const path = 'Work/revert-while-saving.env'
  let fileProps: TextFileProps | undefined

  function OpenToChanging({ act }: { act: (props: TextFileProps) => void }) {
    const [step, setStep] = useState(0)
    const tree = KeysFile({ folder, path, name: 'keys.env', useKeys, onShowInFinder: nothing, onOpenIn: nothing, onClose: nothing })
    const tf = findTextFile(tree)
    if (tf && step < 4) {
      act(tf)
      setStep(4)
    } else if (tf) {
      fileProps = tf
    } else if (step === 0) {
      const goOn = findPress(tree, 'Go on writing')
      if (goOn) {
        goOn()
        setStep(3)
      } else {
        findPress(tree, 'Show it anyway')?.()
        setStep(1)
      }
    } else if (step === 1) {
      findPress(tree, 'Change it…')?.()
      setStep(2)
    } else if (step === 2) {
      findPress(tree, 'Keep none, and change it')?.()
      setStep(3)
    }
    return null
  }

  // Edit A -> B.
  renderToStaticMarkup(
    <OpenToChanging
      act={(tf) => {
        tf.open.writing.onChange('B')
      }}
    />,
  )
  // Trigger save of B while staying open.
  renderToStaticMarkup(
    <OpenToChanging
      act={(tf) => {
        tf.onSave?.()
      }}
    />,
  )
  // Wait a microtask for useSending's Promise.resolve().then(what) to invoke onSave.
  await Promise.resolve()
  expect(saved).toEqual({ text: 'B', from: 'A', keeps_old: false })

  // Revert back to original text 'A' while the save of 'B' is still on its way.
  renderToStaticMarkup(
    <OpenToChanging
      act={(tf) => {
        tf.open.writing.onChange('A')
      }}
    />,
  )
  // The save of B finishes now: disk is 'B', but the user's revert to 'A' must stay kept.
  finishSave?.()
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()

  renderToStaticMarkup(<OpenToChanging act={nothing} />)
  expect(hasWrittenKeys(folder.id, path)).toBe(true)
  expect(fileProps?.open.text).toBe('B')
  expect(fileProps?.open.writing.value).toBe('A')
  expect(fileProps?.open.writing.isWritten).toBe(true)

  // Clean up module state for subsequent tests.
  renderToStaticMarkup(<OpenToChanging act={(tf) => { tf.open.writing.reset() }} />)
  expect(hasWrittenKeys(folder.id, path)).toBe(false)
})

test('reverting while a save is refused leaves nothing unsaved, and reverting without a save clears at once', async () => {
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('requestAnimationFrame', () => 0)
  let failSave: ((why: Error) => void) | undefined
  const onSave = () =>
    new Promise<void>((_yes, no) => {
      failSave = no
    })
  const useKeys = (): OpenKeys => ({ text: 'A', onSave })
  const path = 'Work/revert-failed.env'

  function OpenToChanging({ act }: { act: (props: TextFileProps) => void }) {
    const [step, setStep] = useState(0)
    const tree = KeysFile({ folder, path, name: 'keys.env', useKeys, onShowInFinder: nothing, onOpenIn: nothing, onClose: nothing })
    const tf = findTextFile(tree)
    if (tf && step < 4) {
      act(tf)
      setStep(4)
    } else if (step === 0) {
      const goOn = findPress(tree, 'Go on writing')
      if (goOn) {
        goOn()
        setStep(3)
      } else {
        findPress(tree, 'Show it anyway')?.()
        setStep(1)
      }
    } else if (step === 1) {
      findPress(tree, 'Change it…')?.()
      setStep(2)
    } else if (step === 2) {
      findPress(tree, 'Keep none, and change it')?.()
      setStep(3)
    }
    return null
  }

  // Without a save in flight, reverting to 'A' clears immediately.
  renderToStaticMarkup(<OpenToChanging act={(tf) => { tf.open.writing.onChange('B') }} />)
  expect(hasWrittenKeys(folder.id, path)).toBe(true)
  renderToStaticMarkup(<OpenToChanging act={(tf) => { tf.open.writing.onChange('A') }} />)
  expect(hasWrittenKeys(folder.id, path)).toBe(false)

  // With a save in flight that fails, reverting stays kept until the refusal, then clears.
  renderToStaticMarkup(<OpenToChanging act={(tf) => { tf.open.writing.onChange('B') }} />)
  renderToStaticMarkup(<OpenToChanging act={(tf) => { tf.onSave?.() }} />)
  await Promise.resolve()
  renderToStaticMarkup(<OpenToChanging act={(tf) => { tf.open.writing.onChange('A') }} />)
  expect(hasWrittenKeys(folder.id, path)).toBe(true)
  failSave?.(new Error('Refused'))
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
  expect(hasWrittenKeys(folder.id, path)).toBe(false)
})
