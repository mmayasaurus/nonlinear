import { use, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { plainWords } from '../../parts/changed.ts'
import { useBelowToasts } from '../../parts/toast.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Menu, MenuItem, MenuSection } from '../../parts/menu.tsx'
import { StillWrites } from '../../parts/off.tsx'
import { Popup, useHeld } from '../../parts/popup.tsx'
import { draftOffset } from '../folders/written-lines.ts'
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

function Counts({ root, shown, session, page, on, isPressed }: Pick<Edit, 'root' | 'shown'> & { session: Editing; page: boolean; on: boolean; isPressed: boolean }) {
  const { numbers: now, compare, open, close, failed } = useCount(session, root, shown, on)
  // Buttons stand after the count. They stay under the pointer until it is let go.
  const [before, keep] = useState(now)
  if (!isPressed && before !== now) keep(now)
  const numbers = isPressed ? before : now
  if (!on) return null
  if (failed) return <span>Word count is unavailable. Reopen the editor to try again.</span>
  if (!numbers) return null
  const { added, removed, total, chars, selected } = numbers
  // Round a large estimate up to the next hundred, as in the word count drawing.
  const tokens = chars < 4000 ? Math.ceil(chars / 4) : Math.ceil(chars / 400) * 100
  const count = (selected === undefined ? '' : `${number(selected)} of `) + counted(total, 'word')
  return (
    <>
      <span className="foot-compare">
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
function OtherWriter({ page, root, blockAt }: { page: PageView } & Pick<Edit, 'root' | 'blockAt'>) {
  const [before, remember] = useState(page.text)
  const [last, changed] = useState<{ writer: string; heading: string; at: number; source: string }>()
  if (before !== page.text) {
    remember(page.text)
    if (page.writer !== 'owner' && page.here.some(({ name }) => name === page.writer)) {
      const lines = before.split('\n')
      let heading = ''
      let at = 0
      for (const [line, text] of page.text.split('\n').entries()) {
        const title = /^ {0,3}#{1,6}\s+(.+)/.exec(text)?.[1]
        if (title) heading = title
        if (lines[line] !== text) break
        at += text.length + 1
      }
      changed({ writer: page.writer, heading: plainWords(heading), at, source: page.text })
    }
  }
  if (!last || !page.here.some(({ name }) => name === last.writer)) return null
  const go = () => {
    const field = root.current?.querySelector('.page-plain textarea')
    if (field instanceof HTMLTextAreaElement) {
      const at = draftOffset(last.source, last.at, field.value)
      field.focus()
      field.setSelectionRange(at, at)
      return
    }
    blockAt.current?.(last.at)?.scrollIntoView({ block: 'center' })
  }
  // The text keeps the focus, also for the moment in which the browser would take it: leaving it saves
  // the page, and what that says can push this button away mid-press.
  return <span className="foot-other" onMouseDownCapture={(event) => { event.preventDefault() }}>
    <Button look="quiet" preventFocusOnPress onPress={go}><Words>{`${last.writer} edited ${last.heading ? `“${last.heading}”` : 'this page'}`}</Words></Button>
  </span>
}

interface BarProps { edit: Edit; children: ReactNode; page?: PageView | undefined }

export function PageFoot(props: BarProps) {
  useBelowToasts(props.edit.foot)
  return <EditingBar {...props} />
}

/** An issue uses the same controls inline, above its own bottom bar. */
export function EditingBar({ edit: { session, root, shown, foot, blockAt }, children, page }: BarProps) {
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
      // Or the browser gives the focus to the page around it, and that ends the editing.
      onMouseDown={(event) => { event.preventDefault() }}
      onContextMenu={(event) => { event.preventDefault(); open(true) }}
      onKeyDown={(event) => {
        if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) {
          event.preventDefault()
          open(true)
        }
      }}>
      <div className="page-foot-line" ref={around}>
        <StillWrites>
          {session && <Counts session={session} page={!!page && !page.private} root={root} shown={shown} on={on} isPressed={height !== undefined} />}
          {page && <OtherWriter page={page} root={root} blockAt={blockAt} />}
        </StillWrites>
        <div className="foot-saved">{children}</div>
      </div>
      {menu && (
        <Menu label="Editing" anchor={around} side="top start" isOpen onOpenChange={open}
          returnTo={() => root.current?.querySelector<HTMLElement>('[contenteditable=true], textarea')}>
          <MenuSection several label="Editing" value={on ? ['words'] : []} onChange={(keys: string[]) => { set(keys.includes('words')); open(false) }}>
            <MenuItem id="words">{WORD_COUNT}</MenuItem>
          </MenuSection>
        </Menu>
      )}
    </section>
  )
}
