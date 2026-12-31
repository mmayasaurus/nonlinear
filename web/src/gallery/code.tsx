import { useState } from 'react'
import { Button } from '../parts/button.tsx'
import { LinksProvider } from '../parts/link.tsx'
import { Toasts } from '../parts/toast.tsx'
import '../screens/issue/issue.css'
import './code.css'
import type { Side } from '../screens/code/changes.tsx'
import { CodeTab, NoFolder, OpenFile } from '../screens/code/code.tsx'
import { useLook } from '../theme/look.ts'
import type { Against } from '../wire/Against.ts'
import type { CodeChange } from '../wire/CodeChange.ts'
import type { CodeFile } from '../wire/CodeFile.ts'
import type { CodeFolder } from '../wire/CodeFolder.ts'
import type { CodeLook } from '../wire/CodeLook.ts'
import { asked } from './asked.ts'

// The Code tab with all that it can show: `gallery.html?only=code&show=gone`.
// - `show`: `none` (no folder), `empty`, `waits`, `unreadable`, `gone` (the folder went away), or a file: see `texts`.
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
const text = (before: string | null, after: string | null, more: Partial<CodeFile> = {}): CodeFile => ({ kind: 'text', before, now: after, cut: false, ...more })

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

export function CodeScreens() {
  useLook(asked())
  const show = from.get('show') ?? 'text'
  const [folder, setFolder] = useState('1')
  const [against, compare] = useState<Against>('start')
  const [path, open] = useState<string | undefined>(show === 'reverted' ? 'README.md' : texts[show]?.path ?? texts['text']?.path)
  const [follows, follow] = useState(false)
  const [side, setSide] = useState<Side>('one')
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
            path={path} onOpen={open} follows={follows} onFollow={follow} openIn={<Button size="snug">Open in…</Button>}
            open={(file, details) => {
              const its = Object.values(texts).find((entry) => entry.path === file.path)?.file
              const file_ = details.tries > 0 && its ? text('KEY=old\n', 'KEY=made-up\n') : its ?? text('a\n', 'b\n')
              return <OpenFile key={file.path} change={file} {...details} file={file_} problem={undefined} isShowing={false} side={side} onSide={setSide} />
            }} />
        )}
      </main>
      <Toasts />
    </LinksProvider>
  )
}
