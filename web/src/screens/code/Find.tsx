import { useEffect, useState } from 'react'
import { Dialog } from '../../parts/dialog.tsx'
import { Field } from '../../parts/field.tsx'
import { Keys } from '../../parts/keys.tsx'
import { Words } from '../../parts/long-words.tsx'
import { MenuItem, MenuLines, MenuSection } from '../../parts/menu.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Tick } from '../../parts/tick.tsx'
import { useStore } from '../../store/hooks.tsx'
import type { CodeHit } from '../../wire/CodeHit.ts'
import type { CodeQuery } from '../../wire/CodeQuery.ts'
import { AsNamed } from '../said/folder-name.tsx'
import { asOneLine } from '../said/folders.ts'
import { message } from './drafts.ts'

function Marked({ hit: { text, at } }: { hit: CodeHit }) {
  const pieces = at.map(([from, to], index) => {
    const before = text.slice(at[index - 1]?.[1] ?? 0, from)
    return <span key={from}><Words>{before}</Words><mark className="found"><Words>{text.slice(from, to)}</Words></mark></span>
  })
  return <bdi className="code-hit">{pieces}<Words>{text.slice(at.at(-1)?.[1] ?? 0)}</Words></bdi>
}

interface Results {
  hits: CodeHit[]
  hidden: number
  more: boolean
  cut: boolean
  problem?: string
}

const empty: Results = { hits: [], hidden: 0, more: true, cut: false }

export function Find({ id, folder, onClose, open }: {
  id: string
  folder: string
  onClose: () => void
  open: (path: string, line?: number) => void
}) {
  const store = useStore()
  const [query, change] = useState<CodeQuery>({ words: '', case: false, pattern: false, only: null, changed: false })
  const [{ hits, more, hidden, cut, problem }, show] = useState<Results>(empty)
  const update = (part: Partial<CodeQuery>) => {
    show(empty)
    change((was) => ({ ...was, ...part }))
  }
  useEffect(() => {
    let gone = false
    const read = (next: string | null) => {
      void store.call({ window: { code_find: { id, folder, query, next } } }).then((page) => {
        if (gone) return
        show((was) => ({ hits: [...was.hits, ...page.hits], hidden: page.hidden, more: !!page.next, cut: page.cut }))
        if (page.next) read(page.next)
      }, (why: unknown) => { if (!gone) show({ ...empty, more: false, problem: message(why) }) })
    }
    const timer = setTimeout(() => { read(null) }, 100)
    return () => { gone = true; clearTimeout(timer) }
  }, [id, folder, store, query])
  const section = (title: string, files: boolean) => {
    const items = hits.filter((hit) => (hit.line === null) === files)
    if (!items.length) return null
    return <MenuSection title={title}>
      {items.map((hit) => {
        const key = JSON.stringify([hit.path, hit.line])
        return <MenuItem key={key} id={key} icon={files ? 'file' : 'search'} text={asOneLine(hit.text)}
          note={files ? undefined : <><AsNamed>{hit.path}</AsNamed> · Line {hit.line}</>}
          onAction={() => { onClose(); open(hit.path, hit.line ?? undefined) }}>
          <Marked hit={hit} />
        </MenuItem>
      })}
    </MenuSection>
  }
  return <Dialog isOpen label="Find files and code" width={800} close={null} onClose={onClose}>
    <MenuLines label="Search results" search="Find files and code" searchNote={<Keys press={['Esc']} />}
      onClose={onClose} filter={false} onSearch={(words) => { update({ words }) }}
      startsAtFirst lines={JSON.stringify([query, hits.length > 0])}
      nothing={problem ?? (more ? 'Searching…' : 'No matches. Try another word or path.')}
      foot={<>
        <div className="code-tools">
          <Segments label="Search in" choices={[{ id: 'changed', name: 'Changed files' }, { id: 'all', name: 'Everywhere' }]}
            value={query.changed ? 'changed' : 'all'} onChange={(where) => { update({ changed: where === 'changed' }) }} />
          <Tick label="Match case" isSelected={query.case} onChange={(on) => { update({ case: on }) }} />
          <Tick label="Pattern" isSelected={query.pattern} onChange={(pattern) => { update({ pattern }) }} />
          <Field label="Only in" hideLabel look="medium" placeholder="Only in, e.g. *.ts" width={168} value={query.only ?? ''} onChange={(only) => { update({ only: only || null }) }} />
        </div>
        <div className="code-tools">
          <span role="status" className="code-title">
            {more ? 'Searching… ' : cut ? 'Showing the first 2,000 results. ' : null}
            {hidden > 0 && `Left out ${String(hidden)} ${hidden === 1 ? 'file that may hold passwords' : 'files that may hold passwords'}.`}
          </span>
          <Keys press={['↑', '↓']} /> Choose <Keys press={['Enter']} /> Open
        </div>
      </>}>
      {section('Files', true)}
      {section('In the code', false)}
    </MenuLines>
  </Dialog>
}
