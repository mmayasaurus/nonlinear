import { renderWithHooks, resetHooks, runEffects } from '../../../scripts/hooks.tsx'
import { afterEach, expect, test, vi } from 'vitest'
import type { PageView } from '../docs/made-of.ts'
import type { Folder, OpenNote } from './made-of.ts'
import { Note, STOPS } from './note.tsx'

vi.mock('../../parts/ago.tsx', () => ({ useClock: () => '2026-12-29' }))
vi.mock('../docs/article.tsx', () => ({ Article: () => null }))
vi.mock('./file-frame.tsx', () => ({ SaveBar: () => null }))

afterEach(() => {
  resetHooks()
  vi.useRealTimers()
})

const nothing = () => undefined
const asyncNothing = () => Promise.resolve()
const folder: Folder = { id: 1, name: 'Notes', path: '~/Notes', write: true, agents: 'no', agents_see_keys: false, project: null, away: null }
const page: PageView = {
  id: 100, name: 'Ideas', parent: null, project: null, owner: 'owner', checked: 'no', writer: 'owner', at: 0, private: false, only_owner_writes: false,
  text: 'Start', changed: null, here: [], checked_at: null, beside: [], left_out: null, needs_work: null,
}

function mountNote(read: () => { value: string; isWritten: boolean; isSaving: boolean; saveTyped: () => void; refused?: string }) {
  const draw = () => {
    const { value, isWritten, isSaving, saveTyped, refused } = read()
    const open: OpenNote = {
      page,
      name: { value: page.name, isWritten: false, state: undefined, onChange: nothing, saveTyped: nothing, saveShown: nothing, reset: nothing },
      text: { value, isWritten, state: refused ? { state: 'refused', says: refused } : undefined, onChange: nothing, saveTyped, saveShown: saveTyped, reset: nothing },
      isSaving,
      about: undefined,
      writing: { drafts: {}, write: nothing, putAway: nothing, throwAway: nothing },
    }
    renderWithHooks(
      <Note
        folder={folder}
        file="Ideas.md"
        page={page}
        open={open}
        isNew={false}
        onSeen={nothing}
        isAboutOpen={false}
        onAbout={nothing}
        onVersions={nothing}
        drop={nothing}
        pages={() => undefined}
        crew={[]}
        ownerName="Owner"
        faceOf={() => null}
        returnTo={() => null}
        onTakeBack={() => Promise.resolve({ stayed: 0 })}
        onPutPiecesBack={asyncNothing}
        onLeaveOut={asyncNothing}
        onSettle={asyncNothing}
        onCheck={asyncNothing}
        onKeepWords={asyncNothing}
        onIssue={() => Promise.resolve(true)}
        onOwner={asyncNothing}
        onOnlyOwnerWrites={asyncNothing}
        onShowToAgents={asyncNothing}
        onPutBack={asyncNothing}
        onTrash={asyncNothing}
      />,
      runEffects,
      draw,
    )
  }
  draw()
  return draw
}

test('a note goes on saving by itself after a slow save finishes with a newer draft still waiting', () => {
  vi.useFakeTimers()
  const saved: string[] = []
  let value = 'A'
  let isWritten = true
  let isSaving = false
  const saveTyped = () => {
    if (isSaving) return
    isSaving = true
    saved.push(value)
    draw()
  }
  const draw = mountNote(() => ({ value, isWritten, isSaving, saveTyped }))

  // First autosave fires after STOPS.
  vi.advanceTimersByTime(STOPS)
  expect(saved).toEqual(['A'])
  expect(isSaving).toBe(true)

  // While the slow save is still in flight, the owner types more and waits longer than STOPS.
  value = 'AB'
  draw()
  vi.advanceTimersByTime(STOPS + 500)
  expect(saved).toEqual(['A'])

  // The slow save finally finishes, leaving the newer draft 'AB' still written.
  isSaving = false
  isWritten = true
  draw()

  // The note must re-arm autosave on its own and save 'AB'.
  vi.advanceTimersByTime(STOPS)
  expect(saved).toEqual(['A', 'AB'])
})

test('a note also saves a revert back to its old text typed while a slow save is on its way', () => {
  vi.useFakeTimers()
  const saved: string[] = []
  let value = 'A'
  let isSaving = false
  const saveTyped = () => {
    if (isSaving) return
    isSaving = true
    saved.push(value)
    draw()
  }
  const draw = mountNote(() => ({ value, isWritten: true, isSaving, saveTyped }))

  vi.advanceTimersByTime(STOPS)
  expect(saved).toEqual(['A'])

  // Owner reverts back to the pre-save text 'Start' while 'A' is still saving.
  value = 'Start'
  draw()
  isSaving = false
  draw()

  vi.advanceTimersByTime(STOPS)
  expect(saved).toEqual(['A', 'Start'])
})

test('a refused save does not retry in a loop until the owner writes something else', () => {
  vi.useFakeTimers()
  const saved: string[] = []
  let value = 'Mine'
  let isSaving = false
  let refused: string | undefined
  const saveTyped = () => {
    if (isSaving) return
    isSaving = true
    saved.push(value)
    draw()
    // Immediately fails.
    isSaving = false
    refused = 'No.'
    draw()
  }
  const draw = mountNote(() => ({ value, isWritten: true, isSaving, saveTyped, refused }))

  vi.advanceTimersByTime(STOPS)
  expect(saved).toEqual(['Mine'])
  // No infinite retry loop while unchanged.
  vi.advanceTimersByTime(STOPS * 5)
  expect(saved).toEqual(['Mine'])
  // Typing again arms another autosave.
  value = 'Mine.'
  draw()
  vi.advanceTimersByTime(STOPS)
  expect(saved).toEqual(['Mine', 'Mine.'])
})
