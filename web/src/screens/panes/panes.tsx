import { useImperativeHandle, useMemo, useRef, useState, type ReactNode, type Ref, type RefObject } from 'react'
import { ListBox, ListBoxItem } from 'react-aria-components/ListBox'
import { Virtualizer } from 'react-aria-components/Virtualizer'
import { lettersAreShortcuts, useLines } from '../../parts/lines.ts'
import { ListLayout } from '../../parts/list-layout.ts'
import { Words } from '../../parts/long-words.tsx'
import { Markdown } from '../../parts/markdown.tsx'
import { PageHead } from '../../parts/page-head.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import './panes.css'

interface ScreenProps {
  title: string
  /** Beside the title, in muted words. */
  sub?: ReactNode
  /** At the right: the buttons for the whole screen. */
  right?: ReactNode
  menu?: ReactNode
  children: ReactNode
}

/** A screen with its head. It fills whatever is around it. */
export function Screen({ title, sub, right, menu, children }: ScreenProps) {
  return (
    <div className="screen">
      <div className="screen-inside">
        <PageHead title={title} menu={menu}>
          {sub && <p className="screen-sub">{sub}</p>}
          {right}
        </PageHead>
        {children}
      </div>
    </div>
  )
}

/** One quiet message in the middle of a screen that has nothing to show. */
export function Quiet({ children }: { children: ReactNode }) {
  return <div className="screen-quiet">{children}</div>
}

export interface PaneItem {
  /** Stays the same as long as it is the same thing, whatever becomes of it. */
  key: string
  /** What VoiceOver says. */
  said: string
  content: ReactNode
  actions?: ReactNode
}

export interface PaneGroup {
  key: string
  /** Without one its lines stand alone: something above the list names them already. */
  title?: string
  /** Behind the title: how many there are, or since when. */
  note?: ReactNode
  /** Above the title, if a larger part begins here: "While you were away". */
  part?: ReactNode
  /** The title itself is that of a larger part. */
  isPart?: boolean
  items: readonly PaneItem[]
}

export interface PaneListRef {
  /** Gives the focus to a line, wherever it is by then, and doesn't open it. */
  focusOn: (key: string) => void
}

interface PaneListProps {
  /** For VoiceOver: "What waits for you". */
  label: string
  groups: readonly PaneGroup[]
  /** The key of the one that is open. */
  open: string | null
  onOpen: (key: string) => void
  /** A press or Enter on a line, also on the one that is open already. */
  onPress?: (key: string) => void
  /** Whether whoever sits here took this line away, and not an agent. Without it: nobody here did. */
  isOwn?: (key: string) => boolean
  ref?: Ref<PaneListRef>
}

const nobodyHere = () => false
const headKey = (key: string) => `head ${key}`

/** The list at the left. Tab stops at it once. The arrow keys go from line to line, and what
    they come to is opened at the right.

    It is one long list that draws only what is in sight, so it can have thousands of lines.
    The titles of the groups are lines of it: a line that goes to another group stays the same
    line then, and keeps the focus. If an agent takes away the line that has the focus, the
    next one gets it, and the keys rest. */
export function PaneList({ isOwn = nobodyHere, ref, ...list }: PaneListProps) {
  const around = useRef<HTMLDivElement>(null)
  const { focusOn } = usePaneLines(around, [list.groups], isOwn)
  useImperativeHandle(ref, () => ({ focusOn }))
  return <PaneLines {...list} around={around} />
}

/** Keeps the focus for several lists that stand in one place, each a `PaneLines`: a line that
    goes from one to another keeps it, and if a list goes, the next one has it. `lists` are the
    groups of each, and none for one that is folded. */
export function usePaneLines(around: RefObject<HTMLElement | null>, lists: readonly (readonly PaneGroup[])[], isOwn: (key: string) => boolean) {
  const named = lists.map((groups) => groups.flatMap(({ items }) => items.map(({ key }) => key)).join('\n')).join('\n\n')
  const shown = useMemo(() => named.split('\n\n').map((keys, i) => ({ id: `list ${String(i)}`, keys: keys === '' ? [] : keys.split('\n') })), [named])
  return useLines({ around, shown, isOwn })
}

/** The list by itself, for `usePaneLines`. */
export function PaneLines({ label, groups, open, onOpen, onPress, around }: Omit<PaneListProps, 'isOwn' | 'ref'> & { around?: Ref<HTMLDivElement> }) {
  const lines = groups.flatMap((group): (PaneGroup | PaneItem)[] => (group.title === undefined ? [...group.items] : [group, ...group.items]))
  const lineAt = (target: EventTarget) => (target instanceof Element ? target.closest<HTMLElement>('.pane-item')?.dataset['key'] : undefined)
  return (
    <div
      ref={around}
      className="pane-list-around"
      // On its way down, as the Enter below. A press that is held back never gets here.
      onClickCapture={({ target }) => {
        if (target instanceof Element && target.closest('[data-takes-press]')) return
        const key = lineAt(target)
        if (key !== undefined) onPress?.(key)
      }}
      // On its way down: a line keeps its Enter to itself. Keys that rest never get here.
      onKeyDownCapture={({ target, key: pressed }) => {
        const key = lineAt(target)
        if (key !== undefined && pressed === 'Enter') onPress?.(key)
      }}
    >
      <Virtualizer layout={ListLayout} layoutOptions={{ estimatedRowSize: 62, padding: 10 }} shouldObserveItemSize>
        <ListBox
          {...lettersAreShortcuts}
          aria-label={label}
          className="pane-list"
          data-place="pane-list"
          items={lines}
          selectionMode="single"
          selectionBehavior="replace"
          disallowEmptySelection
          escapeKeyBehavior="none"
          selectedKeys={open === null ? [] : [open]}
          onSelectionChange={(chosen) => {
            const [first] = chosen === 'all' ? [] : [...chosen]
            if (first !== undefined) onOpen(String(first))
          }}
        >
          {(line) =>
            'items' in line ? (
              <ListBoxItem id={headKey(line.key)} isDisabled textValue={line.title ?? ''} className="pane-title">
                {line.part && <span className="pane-part">{line.part}</span>}
                <span className={line.isPart ? 'pane-part' : undefined}>
                  <Words>{line.title ?? ''}</Words>
                  {line.note !== undefined && <> {line.note}</>}
                </span>
              </ListBoxItem>
            ) : (
              <ListBoxItem id={line.key} textValue={line.said} className="pane-item" data-actions={line.actions ? true : undefined}>
                {line.content}
                {line.actions}
              </ListBoxItem>
            )
          }
        </ListBox>
      </Virtualizer>
    </div>
  )
}

/** What is open: what somebody chose, or else the first one there was. That one stays open, too,
    when something new comes in above it or when it goes to another group. Somebody may be
    writing in it. `stays`: whether it stays although there is no first one any more. */
export function useStaysOpen(chosen: string | null, first: string | undefined, stays: (key: string) => boolean = () => false): string | null {
  const [byItself, setByItself] = useState(first)
  // With nothing there at all, whatever comes next is the first one.
  if (first === undefined ? byItself !== undefined && !stays(byItself) : byItself === undefined) setByItself(first)
  return chosen ?? byItself ?? null
}

/** The list at the left, and at the right what is open. */
export function Panes({ children }: { children: ReactNode }) {
  return <div className="panes">{children}</div>
}

interface OpenedProps {
  /** Who it comes from, with a portrait: "agent-a passed on an answer of yours". A question
      and its box say that themselves. */
  face?: ReactNode
  who?: ReactNode
  /** Which issue it is about, as a link. */
  about?: ReactNode
  children: ReactNode
  /** What can be done about it, at the bottom, always in sight. */
  foot?: ReactNode
}

/** What is open at the right. */
export function Opened({ face, who, about, children, foot }: OpenedProps) {
  return (
    <section className="opened" aria-label="Selected item">
      <Scroller label="What is open" className="opened-scroll" place="opened">
        <article className="opened-text">
          {who !== undefined && (
            <div className="opened-who">
              {face}
              <div>
                <div className="opened-name">{who}</div>
                {about}
              </div>
            </div>
          )}
          {children}
        </article>
      </Scroller>
      {foot && (
        <div className="opened-foot">
          <div>{foot}</div>
        </div>
      )}
    </section>
  )
}

/** What somebody of the crew said, in quotation marks. */
export function Quote({ text, outside = false }: { text: string; outside?: boolean }) {
  return (
    <div className="quote">
      <Markdown text={text} outside={outside} />
    </div>
  )
}
