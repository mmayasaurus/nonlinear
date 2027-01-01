import { history, redo, undo } from '@codemirror/commands'
import { EditorState } from '@codemirror/state'
import { expect, test } from 'vitest'
import { Lost, Refused } from '../../store/carrier.ts'
import type { Store } from '../../store/store.ts'
import type { CodeDraft } from '../../wire/CodeDraft.ts'
import { chosen } from './Both.tsx'
import { Drafts } from './drafts.ts'
import { fileHistory, fileText, showText } from './editor.ts'

test('undo follows my typing when another writer inserts lines before it', () => {
  let state = EditorState.create({ doc: 'first\nsecond\n', extensions: [history()] })
  state = state.update({ changes: { from: 6, insert: 'my ' }, selection: { anchor: 9 } }).state
  state = state.update(showText(state.doc.toString(), 'new\nfirst\nmy second\n', false)).state
  expect(state.selection.main.head).toBe(13)
  expect(undo({ state, dispatch: (tr) => { state = tr.state } })).toBe(true)
  expect(state.doc.toString()).toBe('new\nfirst\nsecond\n')
})

test('undo and redo restore each line ending, also after a save joins another writer’s lines', () => {
  let state = EditorState.create({ doc: 'a\nb', extensions: fileHistory('a\r\nb') })
  const run = (command: typeof undo) => {
    expect(command({ state, dispatch: (tr) => { state = tr.state } })).toBe(true)
  }
  state = state.update({ changes: { from: 1, to: 2 } }).state
  expect(fileText(state)).toBe('ab')
  run(undo)
  expect(fileText(state)).toBe('a\r\nb')

  state = EditorState.create({ doc: 'a\nb\nc', extensions: fileHistory('a\rb\nc') })
  state = state.update({ changes: { from: 2, to: 3 } }).state
  run(undo)
  expect(fileText(state)).toBe('a\rb\nc')

  const original = '\uFEFFa\r\nb\nc\rd'
  state = EditorState.create({ doc: 'a\nb\nc\nd', extensions: fileHistory(original) })
  state = state.update({ changes: [{ from: 1, to: 2 }, { from: 5, to: 6 }] }).state
  run(undo)
  expect(fileText(state)).toBe(original)
  run(redo)
  expect(fileText(state)).toBe('\uFEFFab\ncd')
  state = state.update(showText(state.doc.toString(), '\uFEFFfirst\nab\ncd', false)).state
  run(undo)
  expect(fileText(state)).toBe('\uFEFFfirst\na\r\nb\nc\rd')
  state = state.update({ changes: { from: state.doc.length, insert: '\n' } }).state
  expect(fileText(state)).toBe('\uFEFFfirst\na\r\nb\nc\rd\r')
})

test('a version put back that differs only in its line ends and its mark is undone like any other', () => {
  let state = EditorState.create({ doc: 'a\nb', extensions: fileHistory('\uFEFFa\r\nb') })
  const run = (command: typeof undo) => {
    expect(command({ state, dispatch: (tr) => { state = tr.state } })).toBe(true)
  }
  state = state.update(showText(state.doc.toString(), 'a\nb', true)).state
  expect(fileText(state)).toBe('a\nb')
  run(undo)
  expect(fileText(state)).toBe('\uFEFFa\r\nb')
  run(redo)
  expect(fileText(state)).toBe('a\nb')
  // Another writer adds a line. Undo leaves that one as it is.
  state = state.update(showText(state.doc.toString(), 'new\na\nb', false)).state
  run(undo)
  expect(fileText(state)).toBe('new\na\nb')
})

test('several carets leave the byte order mark and other line ends alone', () => {
  const state = EditorState.create({ doc: 'one\ntwo\nthree', extensions: fileHistory('\uFEFFone\r\ntwo\nthree') })
  const changed = state.update({ changes: [{ from: 2, to: 3, insert: 'E\n' }, { from: 8, to: 13, insert: 'last' }] }).state
  expect(fileText(changed)).toBe('\uFEFFonE\r\n\r\ntwo\nlast')
})

test('typing after a lost draft reply waits for that exact revision to be confirmed', async () => {
  const sent: { seen: string | null; draft: CodeDraft | null }[] = []
  let unsaved = false
  const store = {
    whichData: () => 1,
    subscribe: () => () => undefined,
    keepsBeside: () => ({ is: (state: unknown) => { unsaved = !!state } }),
    call: ({ window }: { window: { code_draft: typeof sent[number] } }) => {
      sent.push(window.code_draft)
      return sent.length === 1 ? Promise.reject(new Lost('No answer')) : Promise.resolve(null)
    },
  }
  const book = new Drafts(store as unknown as Store, 'TST-1')
  const draft = (to: string) => ({
    key: 'one', revision: to, path: 'lines', folder: 'work', place: 0, interrupted: false,
    edit: { stamp: 'branch', from: 'before', to },
  })
  const open = book.open('one', null)
  book.write(open, draft('first'))
  book.flushAll()
  book.write(open, draft('second'))
  await Promise.resolve()
  expect(unsaved).toBe(true)
  expect(book.list()).toEqual([draft('second')])
  book.flushAll()
  await Promise.resolve()
  expect(sent[1]).toEqual(sent[0])
  expect(sent[2]).toMatchObject({ seen: 'first', draft: draft('second') })
  await Promise.resolve()
  expect(unsaved).toBe(false)
})

test('two windows resuming the same draft keep both revisions, including after a refresh', async () => {
  const draft = (to: string) => ({
    key: 'one', revision: to, path: 'lines', folder: 'work', place: 0, interrupted: false,
    edit: { stamp: 'branch', from: 'before', to },
  })
  const sent: { seen: string | null; draft: CodeDraft }[] = []
  const store = {
    whichData: () => 1,
    subscribe: () => () => undefined,
    keepsBeside: () => ({ is: () => undefined }),
    call: ({ window }: { window: { code_draft?: typeof sent[number] } }) => {
      if (!window.code_draft) return Promise.resolve({ drafts: [draft('theirs')], total: 1, at: [1], pending: [], next: null })
      sent.push(window.code_draft)
      return sent.length === 1
        ? Promise.reject(new Refused(400, { message: 'Changed', detail: null, life: null }))
        : Promise.resolve(null)
    },
  }
  const book = new Drafts(store as unknown as Store, 'TST-1')
  const open = book.open('one', 'shared')
  book.load()
  await Promise.resolve()
  book.write(open, draft('mine'))
  book.flushAll()
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
  expect(sent[0]?.seen).toBe('shared')
  expect(open.key).not.toBe('one')
  expect(sent[1]).toMatchObject({ seen: null, draft: { key: open.key, revision: 'mine' } })
  await Promise.resolve()
  expect(book.list().map((one) => one.edit.to)).toEqual(['mine', 'theirs'])
  book.write(open, null)
  expect(sent[2]).toMatchObject({ key: open.key, seen: 'mine', draft: null })
  expect(book.list()).toEqual([draft('theirs')])
})

test('resolving several places preserves everything between and after them', () => {
  const buffer = {
    stamp: '', text: 'theirs\r\n', read_only: null, saved: false, version_count: 0, versions: [], late: [],
    places: [
      { line: 2, above: 'first\r\n', yours: '', theirs: 'remove this\r\n' },
      { line: 4, above: 'in between\r\n', yours: 'mine', theirs: 'theirs' },
    ],
    tail: '',
  }
  expect(chosen(buffer, { 0: 'yours' })).toBeUndefined()
  expect(chosen(buffer, { 0: 'yours', 1: 'both' })).toBe('first\r\nin between\r\ntheirs\r\nmine')
  const first = { line: 1, above: '', theirs: 'disk', yours: '\uFEFFmine' }
  expect(chosen({ ...buffer, places: [first] }, { 0: 'both' })).toBe('\uFEFFdisk\r\nmine')
})
