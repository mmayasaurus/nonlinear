import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { isComposing } from '../../parts/composing.ts'
import { lineOf, MOVES } from '../../parts/hanging.ts'
import { useVirtualLines } from '../../parts/lines.ts'
import { Dialog } from '../../parts/dialog.tsx'
import { Field } from '../../parts/field.tsx'
import { Keys } from '../../parts/keys.tsx'
import { Words } from '../../parts/long-words.tsx'
import { MenuItem, MenuLines, MenuSection } from '../../parts/menu.tsx'
import { number } from '../../parts/number.ts'
import { Segments } from '../../parts/segments.tsx'
import { Tick } from '../../parts/tick.tsx'
import { useStore } from '../../store/hooks.tsx'
import type { CodeHit } from '../../wire/CodeHit.ts'
import type { CodeQuery } from '../../wire/CodeQuery.ts'
import { AsNamed } from '../said/folder-name.tsx'
import { asOneLine } from '../said/folders.ts'
import { message } from './drafts.ts'

function Marked({ hit: { text, at, line } }: { hit: CodeHit }) {
  // Match offsets refer to the original name, before hidden characters are made visible.
  const Piece = line === null ? AsNamed : Words
  const pieces = at.map(([from, to], index) => {
    const before = text.slice(at[index - 1]?.[1] ?? 0, from)
    return <span key={from}><Piece>{before}</Piece><mark className="found"><Piece>{text.slice(from, to)}</Piece></mark></span>
  })
  return <bdi className="code-hit">{pieces}<Piece>{text.slice(at.at(-1)?.[1] ?? 0)}</Piece></bdi>
}

interface Results {
  hits: CodeHit[]
  start: number
  counted: number
  hidden: number
  more: boolean
  total: number | null
  problem?: string
}

const empty: Results = { hits: [], start: 0, counted: 0, hidden: 0, more: true, total: null }
const pageSize = 100
const keep = 3 * pageSize

const keyOf = (hit: CodeHit) => JSON.stringify([hit.path, hit.line])

function topHit(menu: HTMLElement, start: number) {
  const top = menu.getBoundingClientRect().top
  const rows = Array.from(menu.querySelectorAll('.pop-line'))
  const index = rows.findIndex((one) => one.getBoundingClientRect().bottom > top)
  const row = rows[index]
  const key = lineOf(row)
  return row && key ? { menu, key, index: start + index, top: row.getBoundingClientRect().top - top } : undefined
}

function count({ start, hits, total, counted }: Results) {
  const through = start + hits.length
  const shown = start ? `${number(start + 1)} to ${number(through)}` : number(through)
  if (total !== null) {
    if (!start && through === total) return `${number(total)} ${total === 1 ? 'result' : 'results'}.`
    return `${shown} of ${number(total)}.`
  }
  if (!through) return 'Searching…'
  if (counted > through) return `${shown} of more than ${number(counted - 1)}.`
  return `${shown} of at least ${number(through)}.`
}

export function Find({ id, folder, onClose, open }: {
  id: string
  folder: string
  onClose: () => void
  open: (path: string, line?: number) => void
}) {
  const store = useStore()
  const [query, change] = useState<CodeQuery>({ words: '', case: false, pattern: false, only: null, changed: false })
  const list = JSON.stringify([id, folder, query])
  const [shown, show] = useState<Results & { list?: string }>(empty)
  const results = shown.list === list ? shown : empty
  const { hits, more, hidden, problem } = results
  const scroll = useRef<((menu: HTMLElement) => void) | undefined>(undefined)
  const box = useRef<HTMLDivElement>(null)
  const anchor = useRef<ReturnType<typeof topHit>>(undefined)
  const waiting = useRef<CodeQuery | undefined>(undefined)
  const [went, go] = useState(false)
  const update = (part: Partial<CodeQuery>) => {
    waiting.current = undefined
    scroll.current = undefined
    go(false)
    show(empty)
    change((was) => ({ ...was, ...part }))
  }
  // Keep the same row under the pointer when an old page leaves or returns.
  useLayoutEffect(() => {
    const was = anchor.current
    anchor.current = undefined
    if (!was) return
    const restore = () => {
      const menu = box.current?.querySelector<HTMLElement>('.pop-lines')
      if (!menu) return
      const row = Array.from(menu.querySelectorAll('.pop-line')).find((one) => lineOf(one) === was.key)
      if (row) menu.scrollTop += row.getBoundingClientRect().top - menu.getBoundingClientRect().top - was.top
    }
    if (was.menu.isConnected) {
      restore()
      return
    }
    const frame = requestAnimationFrame(restore)
    return () => { cancelAnimationFrame(frame) }
  }, [hits])
  useEffect(() => {
    let current = empty
    let next: string | null = null
    let busy = false
    const load = (back: boolean, menu?: HTMLElement) => {
      if (busy || (back ? !current.start : !current.more)) return
      busy = true
      let start = back ? current.start - pageSize : current.start + current.hits.length
      let seek: ReturnType<typeof topHit>
      const batch: CodeHit[] = []
      const restart = () => {
        if (menu && !seek) seek = topHit(menu, current.start)
        current = empty
        batch.length = 0
        start = 0
        back = false
      }
      const leaveMenu = () => {
        if (menu?.contains(document.activeElement)) box.current?.querySelector<HTMLInputElement>('input[type="search"]')?.focus()
      }
      const read = () => {
        const offset = start + batch.length
        void store.call({ window: { code_find: { id, folder, query, next, offset } } }).then((page) => {
          if (scroll.current !== onScroll) return
          next = page.next
          if (page.restarted) restart()
          batch.push(...page.hits)
          const end = start + batch.length
          const loading = batch.length < pageSize && (page.total === null || end < page.total)
          // Publish the first hit immediately for an Enter already pressed.
          if (loading && (offset !== 0 || !batch.length || back || seek)) {
            read()
            return
          }
          const rows = back ? [...batch, ...current.hits] : [...current.hits, ...batch]
          const from = back ? start : current.start + (rows.length > keep ? pageSize : 0)
          const hits = back ? rows.slice(0, keep) : rows.slice(from - current.start)
          // Never splice two orderings, even across a server upgrade.
          if ((back && batch.length !== pageSize) || (current.total !== null && current.total !== page.total)
            || (page.total !== null && from + hits.length > page.total) || new Set(rows.map(keyOf)).size !== rows.length) {
            restart()
            next = null
            read()
            return
          }
          const answer = {
            list, hits, start: from, counted: page.counted, hidden: page.hidden, total: page.total,
            more: page.total === null || from + hits.length < page.total,
          }
          // Stop at the old position if the hit disappeared. Keep the old
          // rows and their focus until the replacement is available.
          const found = seek && hits.some((hit) => keyOf(hit) === seek?.key)
          if (seek && !found && answer.more && end <= seek.index) {
            current = answer
            start = end
            batch.length = 0
            read()
            return
          }
          if (!hits.length) leaveMenu()
          else if (seek) {
            const at = hits[seek.index - from] ?? hits.at(-1)
            anchor.current = found || !at ? seek : { ...seek, key: keyOf(at) }
          } else if (menu && from !== current.start) anchor.current = topHit(menu, current.start)
          show(answer)
          if (loading) read()
          else {
            current = answer
            busy = false
          }
        }, (why: unknown) => {
          if (scroll.current !== onScroll) return
          if (seek) leaveMenu()
          show({ ...(seek ? empty : current), list, more: false, problem: message(why) })
        })
      }
      read()
    }
    const onScroll = (menu: HTMLElement) => {
      if (anchor.current) return
      if (menu.scrollTop < 500 && current.start) load(true, menu)
      else if (menu.scrollHeight - menu.scrollTop - menu.clientHeight < 500) load(false, menu)
    }
    scroll.current = onScroll
    const timer = setTimeout(() => { load(false) }, 100)
    return () => { scroll.current = undefined; clearTimeout(timer) }
  }, [id, folder, store, query, list])
  const first = hits[0]
  const marks = useVirtualLines(list, hits.map(keyOf), !more)
  const take = (hit: CodeHit) => {
    waiting.current = undefined
    onClose()
    open(hit.path, hit.line ?? undefined)
  }
  useEffect(() => {
    if (waiting.current !== query) return
    if (first) take(first)
    else if (!more) waiting.current = undefined
  })
  const section = (title: string, files: boolean) => {
    const items = hits.filter((hit) => (hit.line === null) === files)
    if (!items.length) return null
    return <MenuSection title={title}>
      {items.map((hit) => {
        const key = keyOf(hit)
        return <MenuItem key={key} id={key} icon={files ? 'file' : 'search'} text={asOneLine(hit.text)}
          note={files ? undefined : <><AsNamed>{hit.path}</AsNamed> · Line {hit.line}</>}
          onAction={() => { take(hit) }}>
          <Marked hit={hit} />
        </MenuItem>
      })}
    </MenuSection>
  }
  return <Dialog isOpen label="Find files and code" width={800} close={null} onClose={onClose}>
    <div ref={box} className="code-find" data-enter-opens={query.words && !went ? true : undefined}
      onScrollCapture={({ target }) => {
        if (target instanceof HTMLElement && target.matches('.pop-lines')) scroll.current?.(target)
      }}
      onFocusCapture={marks.onFocusCapture}
      onKeyDownCapture={(event) => {
        if (isComposing(event)) return
        if (MOVES.includes(event.key)) {
          waiting.current = undefined
          if (hits.length) go(true)
        }
        if (went || !query.words || !(event.target instanceof HTMLInputElement) || event.target.type !== 'search') {
          marks.onKeyDownCapture(event)
          return
        }
        if (event.key !== 'Enter' || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
        event.preventDefault()
        event.stopPropagation()
        if (event.target.value !== query.words) return
        if (first) take(first)
        else if (more) waiting.current = query
      }}>
      <MenuLines label="Search results" search="Find files and code" searchNote={<Keys press={['Esc']} />}
        onClose={onClose} filter={false} onSearch={(words) => { update({ words }) }}
        startsAtFirst lines={JSON.stringify([list, hits.length > 0])}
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
              This work folder · {problem ?? count(results)}{' '}
              {hidden > 0 && `Left out ${String(hidden)} ${hidden === 1 ? 'file that may hold passwords' : 'files that may hold passwords'}.`}
            </span>
            <Keys press={['↑', '↓']} /> Choose <Keys press={['Enter']} /> Open
          </div>
        </>}>
        {section('Files', true)}
        {section('In the code', false)}
      </MenuLines>
    </div>
  </Dialog>
}
