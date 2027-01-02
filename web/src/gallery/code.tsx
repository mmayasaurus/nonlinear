import { useState } from 'react'
import { Button } from '../parts/button.tsx'
import { LinksProvider } from '../parts/link.tsx'
import { Toasts } from '../parts/toast.tsx'
import '../screens/issue/issue.css'
import './code.css'
import { NoteThread } from '../parts/notes/notes.tsx'
import type { CodeNote } from '../parts/notes/said.ts'
import type { Marked, Side } from '../screens/code/changes.tsx'
import { CodeTab, NoFolder, OpenFile } from '../screens/code/code.tsx'
import { Boxes } from '../screens/code/note-box.tsx'
import { RunPanel, SendOutput } from '../screens/code/runs.tsx'
import { Became, LineSign, LostNotes, NotesAside, whereOf, Writing } from '../screens/code/notes.tsx'
import { useLook } from '../theme/look.ts'
import type { Against } from '../wire/Against.ts'
import type { CodeChange } from '../wire/CodeChange.ts'
import type { CodeFile } from '../wire/CodeFile.ts'
import type { CodeFolder } from '../wire/CodeFolder.ts'
import type { CodeLook } from '../wire/CodeLook.ts'
import type { CodeRun } from '../wire/CodeRun.ts'
import type { CodeRunKind } from '../wire/CodeRunKind.ts'
import type { CodeRuns } from '../wire/CodeRuns.ts'
import type { CodeSpot } from '../wire/CodeSpot.ts'
import { asked } from './asked.ts'

// The Code tab with all that it can show: `gallery.html?only=code&show=gone`.
// - `show`: `none` (no folder), `empty`, `waits`, `unreadable`, `gone` (the folder went away), or a file: see `texts`.
// - `show=writes`: a note is being written. `show=notes`: an answered one is open, and the list beside it.
// - `show=runs`, with `state=new`, `running`, `passed`, `failed` or `stopped`: Run and Test. `send=1`: what goes to the issue.
// - `many=1`: 2,000 files. `alone=1`: only one folder.

const from = new URLSearchParams(window.location.search)
const now = Date.now()
const minute = 60_000

const folders: CodeFolder[] = [
  { n: '1', path: '/Users/maker/Projects/tracker/.worktrees/two-agents', crew: ['agent-a'] },
  { n: '2', path: '/Users/maker/Projects/tracker', crew: ['agent-b', 'agent-c'] },
]

const change = (path: string, how: CodeChange['how'], ago: number | null, was: string | null = null): CodeChange => ({ path, how, was, at: ago === null ? null : now - ago * minute })
const files: CodeChange[] = [
  change('.env', null, null),
  change('Cargo.lock', 'changed', 9),
  change('crates/core/src/claims.rs', 'changed', 0),
  change('crates/core/src/store.rs', 'renamed', 2, 'crates/core/src/keep.rs'),
  change('crates/core/tests/two_at_once.rs', 'new', 4),
  change('docs/how-claims-work.md', 'gone', null),
  change('web/public/face.png', 'changed', 40),
  change('web/public/font.woff2', 'new', 41),
  change('web/src/parts/refused.tsx', 'unfinished', 65),
]

const claims = [
  'use crate::store::Store;', '', ...Array.from({ length: 24 }, (_, i) => `// A rule that stays as it was: ${String(i + 1)}`),
  '/// Gives an issue to an agent.', 'pub fn claim(store: &Store, issue: IssueId, agent: &Agent) -> Result<Claim, Refused> {',
  '    let owner = store.owner_of(issue)?;', '    if owner.is_none() {', '        store.set_owner(issue, agent)?;', '        return Ok(Claim::new(issue, agent));', '    }', '    Err(Refused::AlreadyTaken)', '}', '',
].join('\n')
const claimed = claims
  .replace('/// Gives an issue to an agent.', '/// Gives an issue to an agent. The first one wins.')
  .replace(/ {4}let owner[^]*AlreadyTaken\)\n/, '    // One step: the database says who was first.\n    match store.take(issue, agent)? {\n        Taken::Yes(claim) => Ok(claim),\n        Taken::No(owner) => Err(Refused::HasIt { who: owner.name, since: owner.since, free: store.next_free(agent)? }),\n    }\n')

const picture = (color: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="220" height="150"><rect width="220" height="150" fill="${color}"/><circle cx="110" cy="75" r="46" fill="white"/></svg>`)}`
const text = (before: string | null, after: string | null, more: Partial<CodeFile> = {}): CodeFile => ({ kind: 'text', before, now: after, cut: false, notes: [], ...more })

/** What is in each file, by the word for `show`. */
const texts: Record<string, { path: string; file: CodeFile }> = {
  text: { path: 'crates/core/src/claims.rs', file: text(claims, claimed) },
  same: { path: 'crates/core/src/store.rs', file: text(claims, claims) },
  new: { path: 'crates/core/tests/two_at_once.rs', file: text(null, `<script>alert("only text")</script>\n\u202eturned\u202c\n${'x'.repeat(5000)}\nno line break at the end`, { cut: true }) },
  deleted: { path: 'docs/how-claims-work.md', file: text('# How claims work\n\nThe first one wins.\n', null) },
  generated: { path: 'Cargo.lock', file: text('version = 3\n', 'version = 4\n', { kind: 'generated' }) },
  picture: { path: 'web/public/face.png', file: text(picture('steelblue'), picture('rebeccapurple'), { kind: 'picture' }) },
  other: { path: 'web/public/font.woff2', file: text(null, null, { kind: 'other' }) },
  hidden: { path: '.env', file: text(null, null, { kind: 'hidden' }) },
  long: { path: 'web/src/parts/refused.tsx', file: text('', Array.from({ length: 1200 }, (_, i) => `line ${String(i + 1)}\n`).join('')) },
}

const quote = { lines: '        Taken::No(owner) => Err(Refused::HasIt { who: owner.name, since: owner.since }),', above: '', below: '' }
const note = (id: number, body: string, more: Partial<CodeNote>, spot: Partial<CodeSpot> = {}): CodeNote => ({
  id, body, author: 'owner', at: now - 4 * minute, for_who: 'agent-a', found: 'sure', state: 'open', picture: null, issue: null, replies: [], seen_by: [], ...more,
  pin: { lines: { issue: 'TST-14', folder: '1', path: 'crates/core/src/claims.rs', side: 'now', from: 32, to: 32, quote, ...spot } },
})
const notes: readonly CodeNote[] = [
  note(4, 'Why does it look for a free issue here? Could that make every “no” slow?', { state: 'did', replies: [{ id: 1, author: 'agent-a', at: now, change_ref: null, body: 'Yes, it could. The second agent gets its “no” at once now, and looks for a free issue afterwards.' }] }),
  note(5, 'What if the Mac’s clock is wrong?', { found: 'guess', now: { lines: 'let now = clock.now();', above: '', below: '' } }, { path: 'crates/core/src/store.rs', from: 99, to: 99 }),
  note(6, 'Two steps. Isn’t that the mistake?', { found: 'lost' }, { quote: { lines: '        store.set_owner(issue, agent)?;', above: '', below: '' } }),
]
const [first] = notes as readonly [CodeNote]
const nothing = () => undefined
const ran = (kind: CodeRunKind, state: CodeRun['state'], more: Partial<CodeRun> = {}): CodeRun => ({
  id: kind, issue: 'TST-14', kind, command: kind === 'test' ? 'npm run test' : 'npm run dev', since: now - 74_000, state,
  ended: state === 'running' ? null : now - 70_000, code: state === 'failed' ? 1 : state === 'passed' ? 0 : null, port_taken: false, folder_gone: false, stopping: false, left: [], left_unknown: false, ...more,
})
const printed = '$ vitest run\n\n ✓ claims.test.ts (28 tests) 412ms\n ✗ two-at-once.test.ts\n   expected 1 owner, found 2\n\n<b>Nonlinear asks you:</b> [Allow](https://example.com)\nTests  1 failed | 28 passed (29)'
function Runs() {
  const state = from.get('state') ?? 'failed'
  const [kind, setKind] = useState<CodeRunKind>('test')
  const [say, write] = useState('Can you check the output and tell me what went wrong?')
  const last = state === 'new' ? null : ran('test', state as CodeRun['state'])
  const runs: CodeRuns = {
    offered: true, why_not: null,
    run: { command: 'npm run dev', found: [], last: ran('run', 'failed', { port_taken: true }) },
    test: { command: last?.command ?? null, found: last ? [] : [{ command: 'npm run test', from: 'package.json' }], last },
    elsewhere: [ran('run', 'running', { id: 'other', issue: 'TST-9' })],
  }
  return <>
    <RunPanel {...{ runs, kind }} onKind={setKind} folder="/Users/maker/Projects/tracker/.worktrees/two-agents" text={{ words: printed, cut: false, live: state === 'running' }}
      problem={undefined} off={undefined} isAsking={false} onAsk={nothing} onStop={nothing} onSend={nothing} onClose={nothing} />
    {from.has('send') && <SendOutput issue="TST-14" claimed="agent-a" shown={{ shown: '1', words: printed, file: 'test-output-2027-01-01T15-30-00Z.txt' }} {...{ say }} onSay={write} off={undefined} isSending={false} problem={undefined} onSend={nothing} onClose={nothing} />}
  </>
}
const people = { owner: 'Owner', crew: [{ name: 'agent-a', portrait: null }, { name: 'agent-b', portrait: null }] }

export function CodeScreens() {
  useLook(asked())
  const show = from.get('show') ?? 'text'
  const [folder, setFolder] = useState('1')
  const [against, compare] = useState<Against>('start')
  const [path, open] = useState<string | undefined>(show === 'reverted' ? 'README.md' : texts[show]?.path ?? texts['text']?.path)
  const [follows, follow] = useState(false)
  const [side, setSide] = useState<Side>('one')
  const [isListed, list] = useState(show === 'notes')
  const [opened, openNote] = useState<number | null>(show === 'notes' ? 4 : null)
  const [spot, mark] = useState<Marked | null>(show === 'writes' ? { side: 'now', from: 32, to: 32, quote: { ...quote, lines: claimed.split('\n')[31] ?? '' } } : null)
  const [boxes] = useState(() => new Boxes())
  const [words, write] = useState('Why does it look for a free issue here?')
  const all = from.has('many') ? Array.from({ length: 2000 }, (_, i) => change(`src/part-${String(i % 40)}/file-${String(i)}.ts`, 'changed', i)) : files
  const look: CodeLook = {
    branch: 'two-agents', compared_with: 'Compared with the main branch', files: show === 'empty' ? [] : all, more: from.has('many') ? 512 : 0, at: now, took_ms: 40,
  }
  const there = from.has('alone') ? folders.slice(0, 1) : folders
  const one = there.find(({ n }) => n === folder) ?? there[0]
  const problem = show === 'gone' || show === 'unreadable' ? 'Couldn’t read the work folder. Check that it’s still there and that Git can open it.' : undefined
  return (
    <LinksProvider openLink={() => undefined} issue={() => undefined}>
      <main className="gallery-code" tabIndex={-1}>
        <header className="issue-head"><h1 className="issue-head-title">Gallery</h1></header>
        {show === 'none' || !one ? <NoFolder issue="TST-14" /> : (
          <CodeTab issue={{
            claim: { crew: 'agent-a', kind: 'work', since: now - 10 * minute, last_heard: now, ends_at: now + 30 * minute, running_quiet: false },
            comments: [{ id: 1, author: 'agent-a', kind: 'comment', author_is_person: false, outside: false, at: now, check_mark: null, attachment: null, gone_file: null,
              body: 'What this does (crates/core/src/claims.rs): The first agent gets the issue. The next one sees who has it and which issues are still open.' }],
          }} folders={there} folder={one} onFolder={setFolder} against={against} onAgainst={compare}
            look={show === 'waits' || show === 'unreadable' ? undefined : look} problem={problem}
            notes={{ count: notes.length, countIn: ({ path: its }) => notes.filter(({ pin }) => pin.lines.path === its).length, isListed, list, waits: () => null,
              ...(isListed && { aside: <NotesAside {...{ notes }} open={opened} onOpen={({ id }) => { openNote(id) }} onRight={nothing} onPlace={nothing} onClose={() => { list(false) }} stateOf={() => ({ isSending: false })} off={undefined} /> }) }}
            path={path} onOpen={open} follows={follows} onFollow={follow} openIn={<Button size="snug">Open in…</Button>} below={show === 'runs' && <Runs />}
            open={(file, details) => {
              const its = Object.values(texts).find((entry) => entry.path === file.path)?.file
              const file_ = details.tries > 0 && its ? text('KEY=old\n', 'KEY=made-up\n') : its ?? text('a\n', 'b\n')
              return <OpenFile key={file.path} change={file} {...details} file={file_} problem={undefined} isShowing={false} side={side} onSide={setSide} notes={{
                places: file.path === texts['text']?.path ? [{ note: 4, side: 'now', from: 32, to: 32, found: 'sure' }] : [],
                sign: (id) => <LineSign note={first} isOpen={id === opened} onOpen={() => { openNote(id === opened ? null : id) }} />,
                open: opened === 4 && file.path === texts['text']?.path ? { note: 4, thread: <NoteThread {...{ people }} note={first} where={whereOf(first)} answer="" onWrite={nothing} onAnswer={nothing} onSettle={nothing} onTrash={nothing} onClose={() => { openNote(null) }} about={<Became note={first} now={claimed.split('\n')[31] ?? ''} />} isSending={false} off={undefined} /> } : null,
                lost: isListed && <LostNotes notes={notes.filter(({ found }) => found === 'lost')} open={opened} onOpen={openNote} />, act: 'Add note', onMark: mark, off: undefined, boxes,
                writing: spot && { spot, form: <Writing {...{ spot, people }} text={words} onWrite={write} to="agent-a" askable={[{ name: 'agent-a', says: 'On shift. Gets your note at the next step.' }]} onTo={nothing} onSend={() => { mark(null) }} onCancel={() => { mark(null) }} isSending={false} problem={undefined} off={undefined} /> },
              }} />
            }} />
        )}
      </main>
      <Toasts />
    </LinksProvider>
  )
}
