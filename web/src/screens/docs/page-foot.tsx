import { use, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Words } from '../../parts/long-words.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Menu, MenuItem, MenuSection } from '../../parts/menu.tsx'
import { StillWrites } from '../../parts/off.tsx'
import { Popup, useHeld } from '../../parts/popup.tsx'
import { About } from '../said/about.tsx'
import { counted } from '../said/said.ts'
import { useCount } from './use-count.ts'
import type { PageView } from './made-of.ts'
import type { Editing, useEditing } from './editing.ts'
import { EditingComparison } from './versions.tsx'
import { WordCountChoice, WORD_COUNT } from './word-count.ts'
import './page-foot.css'

type Edit = ReturnType<typeof useEditing>
const number = (n: number) => n.toLocaleString('en')

function Counts({ root, shown, session, page, on }: Pick<Edit, 'root' | 'shown'> & { session: Editing; page: boolean; on: boolean }) {
  const { numbers, compare, open, close, failed } = useCount(session, root, shown, on)
  if (!on) return null
  if (failed) return <span>Word count is unavailable. Reopen the editor to try again.</span>
  if (!numbers) return null
  const { added, removed, total, chars, selected } = numbers
  // Round a large estimate up to the next hundred, as in the word count drawing.
  const tokens = chars < 4000 ? Math.ceil(chars / 4) : Math.ceil(chars / 400) * 100
  const count = (selected === undefined ? '' : `${number(selected)} of `) + counted(total, 'word')
  return (
    <>
      <span className="foot-wide">
        {numbers.lost ? <span>Can’t tell which changes are yours.</span> : (
          <Button look="quiet" onPress={open}>
            {added === undefined || removed === undefined ? 'Compare changes' : (
              <>
                <span className="foot-added">+{number(added)}</span> −{counted(removed, 'word')}
                <span className="unseen"> Compare changes since you started editing. {counted(added, 'word')} added, {number(removed)} removed.</span>
              </>
            )}
          </Button>
        )}
      </span>
      <Popup label="Word count" width={318} side="top start" button={<Button look="quiet">{count}</Button>}>
        <div className="foot-details">
          <dl>
            <div><dt>Words</dt><dd>{number(total)}</dd></div>
            <div><dt>Characters</dt><dd>{number(chars)}</dd></div>
            <div><dt>Reading time</dt><dd>About {counted(Math.max(1, Math.round(total / 200)), 'minute')}</dd></div>
          </dl>
          <p>Reading all this text takes about {counted(tokens, 'token')}. Most agents get only the part they need.</p>
        </div>
      </Popup>
      <span className="foot-wide">· {counted(chars, 'character')}</span>
      {page && numbers.long && (
        <span className="foot-wide foot-long">Agents can read this long page one section at a time.
          <About what="How agents read long pages">An agent can ask for a section by its heading or read the whole page.</About>
        </span>
      )}
      {compare !== undefined && (
        <Dialog isOpen title="Changes since you started editing" close="Keep editing" width={900} onClose={close}>
          <EditingComparison was={session.start} now={compare} />
        </Dialog>
      )}
    </>
  )
}

/** A reader may just be reading. Only point to a change that arrived
    while the page was open, and only while its writer is still here. */
function OtherWriter({ page, root }: { page: PageView; root: Edit['root'] }) {
  const [before, remember] = useState(page.text)
  const [last, changed] = useState<{ writer: string; heading: string; at: number }>()
  if (before !== page.text) {
    remember(page.text)
    if (page.writer !== 'owner' && page.here.some(({ name }) => name === page.writer)) {
      const lines = before.split('\n')
      let heading = ''
      let at = 0
      for (const [line, text] of page.text.split('\n').entries()) {
        const title = /^ {0,3}#{1,6}\s+(.+)/.exec(text)?.[1]
        if (title) heading = title.trim()
        if (lines[line] !== text) break
        at += text.length + 1
      }
      changed({ writer: page.writer, heading, at })
    }
  }
  if (!last || !page.here.some(({ name }) => name === last.writer)) return null
  const go = () => {
    const box = root.current
    const field = box?.querySelector('textarea')
    if (field) {
      const at = last.heading ? field.value.indexOf(last.heading) : -1
      field.focus()
      field.setSelectionRange(at < 0 ? last.at : at, at < 0 ? last.at : at)
      return
    }
    const title = box && [...box.querySelectorAll('h1,h2,h3,h4,h5,h6')].find((one) => one.textContent === last.heading)
    const line = page.text.slice(last.at).split('\n', 1)[0]
    const paragraph = box && [...box.querySelectorAll('p,li')].find((one) => one.textContent === line)
    const destination = title ?? paragraph ?? box
    destination?.scrollIntoView({ block: 'center' })
  }
  return <span className="foot-wide foot-other">
    <Button look="quiet" onPress={go}><Words>{`${last.writer} edited ${last.heading ? `“${last.heading}”` : 'this page'}`}</Words></Button>
  </span>
}

export function PageFoot({ edit: { session, root, shown, foot }, children, page }: { edit: Edit; children: ReactNode; page?: PageView | undefined }) {
  const local = useState(true)
  const [on, set] = use(WordCountChoice) ?? local
  const [menu, open] = useState(false)
  const around = useRef<HTMLDivElement>(null)
  // Leaving the editor to press a button can save the page and unwrap the status mid-press.
  const { height, hold } = useHeld()
  // Making room for the bar (or a refusal that wraps) can move the bottom of
  // the scroller above the cursor before the next key tells the editor to scroll.
  useLayoutEffect(() => {
    const bar = foot.current
    if (!bar) return
    const size = new ResizeObserver(() => {
      const field = document.activeElement
      if (!(field instanceof HTMLElement) || !field.isContentEditable || !root.current?.contains(field)) return
      const scroller = field.closest('.docs-page-scroll, .file-markdown')
      const selection = window.getSelection()
      if (!scroller || !selection?.isCollapsed || !selection.rangeCount || !field.contains(selection.anchorNode)) return
      const caret = selection.getRangeAt(0).getBoundingClientRect()
      const below = caret.bottom - scroller.getBoundingClientRect().bottom
      if (below > 0 && below <= bar.offsetHeight) scroller.scrollTop += below + 4
    })
    size.observe(bar)
    return () => { size.disconnect() }
  }, [foot, root])
  return (
    <section aria-label="Editing" className="page-foot" ref={foot} style={{ height }} onPointerDownCapture={hold}
      onContextMenu={(event) => { event.preventDefault(); open(true) }}
      onKeyDown={(event) => {
        if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) {
          event.preventDefault()
          open(true)
        }
      }}>
      <div className="page-foot-line" ref={around}>
        <StillWrites>
          {session && <Counts session={session} page={!!page && !page.private} root={root} shown={shown} on={on} />}
          {page && <OtherWriter page={page} root={root} />}
        </StillWrites>
        <div className="foot-saved">{children}</div>
      </div>
      {menu && (
        <Menu label="Editing" anchor={around} side="top start" isOpen onOpenChange={open}>
          <MenuSection several label="Editing" value={on ? ['words'] : []} onChange={(keys: string[]) => { set(keys.includes('words')) }}>
            <MenuItem id="words">{WORD_COUNT}</MenuItem>
          </MenuSection>
        </Menu>
      )}
    </section>
  )
}
