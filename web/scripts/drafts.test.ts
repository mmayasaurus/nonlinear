import { existsSync, globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { OUTPUT_COMMENT } from '../src/parts/drafts.ts'
import { answerDraft } from '../src/parts/question.tsx'
import { CODE_QUOTES_DRAFT } from '../src/parts/side-tabs/code-quote.ts'
import { checkDrafts } from '../src/parts/verdict.tsx'
import { aboutAgent, commentOn } from '../src/phone/screens/crew/drafts.ts'
import { chapterDraft } from '../src/screens/chats/at-message.tsx'
import { INSTRUCTIONS, NAME as CHAT_NAME, WORDS, lineDraft } from '../src/screens/chats/props.ts'
import { agentDraft, WRITTEN } from '../src/screens/crew/agent-draft.ts'
import { WORDS as RULE_WORDS } from '../src/screens/house-rules/composer.tsx'
import { draftOf } from '../src/screens/house-rules/house-rules.tsx'
import { WHOM } from '../src/screens/house-rules/who.tsx'
import { newLine, placeOf } from '../src/screens/issue/props.ts'
import { emptyDraft } from '../src/screens/new/draft.ts'
import { aboutNew, parts } from '../src/screens/new/kept.ts'
import { aboutOf } from '../src/screens/panes/store.ts'
import { ABOUT, NAME } from '../src/screens/preferences/owners-name.ts'
import { filing } from '../src/store/listed.ts'
import { DRAFT, draftAbout, draftsOf, roomKey } from '../src/store/ops.ts'
import type { What } from '../src/wire/What.ts'

const core = join(import.meta.dirname, '../../crates/core/src/prefs.rs')
const src = join(import.meta.dirname, '../src')

const writtenFields = (code: string) => Array.from(code.matchAll(/\bwrite\('([^']+)'[),]/g), ([, field = '']) => field)

test('both a field setter and a direct draft write name their field', () => {
  expect(writtenFields("write('team')\ndrafts.write('note', text)")).toEqual(['team', 'note'])
})

const roomDrafts = {
  abouts: [roomKey('everyone'), roomKey({ one: 4 }), roomKey({ project: 2 })],
  fields: ['comment', 'comment names', 'become m41', CODE_QUOTES_DRAFT],
}

/** Where the drafts are kept under a name that is put together there. */
const byItsPlace: Partial<Record<string, { abouts: string[]; fields: string[] }>> = {
  'screens/code/review-answer.tsx': { abouts: ['review-7'], fields: ['review', 'reply thread-1', 'resolve thread-1', 'leave out reply thread-1', 'leave out resolve thread-1', 'leave out review'] },
  'screens/opinions/ask.tsx': { abouts: ['opinions'], fields: ['opinion idea', 'opinion idea time'] },
  'screens/tabs/save-layout.tsx': { abouts: ['tab-layout'], fields: ['name', 'rename 12345678-1234-1234-1234-123456789abc'] },
  'screens/folders/file-actions.tsx': { abouts: ['folder-5'], fields: ['create path', 'rename path/one.md'] },
  'screens/folders/write-file.tsx': { abouts: ['folder-5'], fields: ['file path/one.md'] },
  'screens/docs/page-notes.tsx': { abouts: ['page-100'], fields: ['page note 2 3 4', 'page note 2 3 4 for'] },
  'screens/crew/own-models.tsx': { abouts: ['crew'], fields: ['model 4'] },
  'screens/chats/context.tsx': { abouts: ['owner', 'project-2', 'crew-4', 'chat-5'], fields: ['long chat tokens', 'long chat percent'] },
  'screens/chats/live.tsx': { abouts: ['chat-5'], fields: [WORDS, 'picks', CODE_QUOTES_DRAFT, CHAT_NAME, INSTRUCTIONS, lineDraft('stop'), 'about', answerDraft(3), chapterDraft(3)] },
  'screens/plan/assign.tsx': { abouts: ['project-2'], fields: ['kind', 'name', 'who', 'face', 'place', 'model', 'effort'].map((part) => `lead ${part}`) },
  'screens/plan/project.tsx': { abouts: ['project-2'], fields: ['lead notes', 'note 4 tick 0', 'note 4 title 0'] },
  'screens/project/plan.tsx': {
    abouts: ['project-2'],
    fields: ['update', 'update health', ...['new milestone', 'milestone 3'].flatMap((one) => ['name', 'note', 'due_on', 'due_by'].map((place) => `${one} ${place}`))],
  },
  'screens/yours/saved-views.tsx': { abouts: ['team-TST', 'project-2', 'saved-2'], fields: ['view-name'] },
  'screens/templates/templates.tsx': { abouts: ['template-1-new'], fields: ['Title', 'Text', 'Done means', 'Sub-issues', 'Name'] },
  'screens/initiatives/screen.tsx': { abouts: ['initiative-0', 'initiative-3'], fields: ['name', 'goal', 'parent', 'projects'] },
  'gallery/rooms.tsx': roomDrafts,
  'screens/rooms/live.tsx': roomDrafts,
  'screens/house-rules/house-rules.tsx': { abouts: [draftOf(0), draftOf(7)], fields: [RULE_WORDS, WHOM] },
  'screens/rules/rules.tsx': { abouts: ['rules-1'], fields: ['new', 'hand on'] },
  'screens/rules/live.tsx': { abouts: ['rules-1-schedule'], fields: ['new', '7'] },
}

test.skipIf(!existsSync(core))('the core tries the draft names of the window, gallery and phone before emptying the trash', () => {
  const forms = readFileSync(core, 'utf8').split('fn what_the_window_and_phone_keep_each_draft_with()')[1]?.split('];')[0] ?? ''
  const names = [...forms.matchAll(/"(draft\.[^"]+)"/g)].map(([, name = '']) => name)
  expect(new Set(names).size).toBe(names.length)
  const hasDrafts = (about: string) => {
    expect(names.some((name) => name.startsWith(`${DRAFT}${about}.`)), about).toBe(true)
  }
  const check = (about: string, field: string) => { expect(names).toContain(`${DRAFT}${about}.${field}`) }

  // Fixed names like Welcome are easy to miss: they don't come from a What.
  for (const file of globSync('**/*.{ts,tsx}', { cwd: src, exclude: ['**/*.test.*', 'wire/**'] })) {
    const code = readFileSync(join(src, file), 'utf8')
    const calls = [...code.matchAll(/(?<!`)\buseDrafts\(([^)\n]+)\)/g)]
    for (const [i, call] of calls.entries()) {
      const arg = call[1] ?? ''
      // A declaration, the issue itself, or one of the builders exercised below.
      if (arg.includes(': string') || ['id', 'line.issue', 'issue.id', 'of'].includes(arg)
        || /^(aboutOf\(|aboutAgent\(|aboutNew\(|ask\.issue \?\? )/.test(arg)) continue
      const named = byItsPlace[file]
      if (named) {
        for (const field of named.fields) for (const of of named.abouts) check(of, field)
        continue
      }
      // A page of Docs. "How" and "wrong" are written in its box about whether it is still right.
      if (arg.startsWith('`page-${') || (arg === 'about' && code.includes('const about = `page-${'))) {
        for (const field of ['name', 'text', 'how', 'wrong']) check('page-100', field)
        continue
      }
      // A note that is being written on a canvas, and an answer to one that is there.
      if (/^`(?:canvas|note)-\$\{String\(/.test(arg)) {
        for (const field of arg.startsWith('`note') ? ['answer'] : ['note', 'note place', 'note for']) check(arg.startsWith('`note') ? 'note-99' : 'canvas-99', field)
        continue
      }
      // What is written in a room, from the box of that room.
      if (file === 'screens/rooms/live.tsx' && arg === 'key') {
        for (const field of ['comment', 'comment names', 'become m41']) check('room-everyone', field)
        continue
      }
      const about = arg === 'ABOUT'
        ? /const (?:ABOUT|\[ABOUT, NAME\]) = \[?'([^']+)'/.exec(code)?.[1]
        : /^'([^']+)'$/.exec(arg)?.[1]
      if (!about) throw new Error(`Check what the drafts in ${file} belong to: useDrafts(${arg})`)
      hasDrafts(about)
      // Several screens in one file can each have their own write.
      for (const field of writtenFields(code.slice(call.index, calls[i + 1]?.index))) check(about, field)
    }
  }
  check('team-TST', 'new-field')
  check(ABOUT, NAME)
  const issue = 'TST-1'
  check(roomKey({ issue }), 'room file')
  check(roomKey({ issue }), CODE_QUOTES_DRAFT)
  check(roomKey({ pair: [5, 4] }), CODE_QUOTES_DRAFT)
  const things: What[] = [{ issue }, { team: 'TST' }, { project: 2 }, { status: 1 }, { fact: 3 }, { label: 4 }, { crew: 4 }, { comment: 1 }]
  for (const what of things) {
    const about = draftAbout(what)
    expect(aboutOf(what)).toBe(about)
    hasDrafts(about)
  }
  check(aboutAgent(4), commentOn(issue))
  check('ask-8', answerDraft(8))
  for (const field of [
    placeOf('line', 3), placeOf('tick', 3), placeOf('comment', 1), OUTPUT_COMMENT, newLine(1), newLine(2), answerDraft(3), ...Object.values(checkDrafts(30)),
  ]) check(issue, field)
  for (const part of WRITTEN) {
    check('crew', agentDraft(4, part))
    check('crew', agentDraft(undefined, part))
  }
  for (const part of parts) check(aboutNew('1c3d'), part)
  expect(names).toContain(DRAFT + emptyDraft('d1', { team: 'TST', project: null }).id)
  for (const op of [filing, { owner: { call_owner: { name: 'A name' } } }]) {
    for (const { about, name } of draftsOf(op)) check(about, name)
  }
})
