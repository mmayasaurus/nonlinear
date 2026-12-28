import { useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react'
import { Header } from 'react-aria-components/Header'
import { ListBox, ListBoxItem, ListBoxSection } from 'react-aria-components/ListBox'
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
  children: ReactNode
}

/** A screen with its head. It fills whatever is around it. */
export function Screen({ title, sub, right, children }: ScreenProps) {
  return (
    <div className="screen">
      <div className="screen-inside">
        <PageHead title={title}>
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
  /** What VoiceOver says, and what typing ahead goes by. */
  said: string
  content: ReactNode
}

export interface PaneGroup {
  key: string
  title: string
  /** Behind the title: how many there are, or since when. */
  note?: ReactNode
  /** Above the title, if a larger part begins here: "While you were away". */
  part?: ReactNode
  /** The title itself is that of a larger part. */
  isPart?: boolean
  items: readonly PaneItem[]
}

export interface PaneListRef {
  /** Gives the focus to the line that is open, or to the first one if that is gone. */
  focus: () => void
}

interface PaneListProps {
  /** For VoiceOver: "What waits for you". */
  label: string
  groups: readonly PaneGroup[]
  /** The key of the one that is open. */
  open: string | null
  onOpen: (key: string) => void
  ref?: Ref<PaneListRef>
}

/** The list at the left. Tab stops at it once. The arrow keys go from line to line, and what
    they come to is opened at the right. */
export function PaneList({ label, groups, open, onOpen, ref }: PaneListProps) {
  const list = useRef<HTMLDivElement>(null)
  useImperativeHandle(ref, () => ({
    focus: () => {
      const line = (which: string) => list.current?.querySelector<HTMLElement>(`[role=option]${which}`)
      ;(line('[aria-selected=true]') ?? line(''))?.focus()
    },
  }))
  return (
    <ListBox
      ref={list}
      aria-label={label}
      className="pane-list"
      selectionMode="single"
      selectionBehavior="replace"
      disallowEmptySelection
      escapeKeyBehavior="none"
      selectedKeys={open === null ? [] : [open]}
      onSelectionChange={(keys) => {
        const [first] = keys === 'all' ? [] : [...keys]
        if (first !== undefined) onOpen(String(first))
      }}
    >
      {groups.map(({ key, title, note, part, isPart = false, items }) => (
        <ListBoxSection key={key} id={key} className="pane-group">
          <Header className="pane-title">
            {part && <span className="pane-part">{part}</span>}
            <span className={isPart ? 'pane-part' : undefined}>
              <Words>{title}</Words>
              {note !== undefined && <> {note}</>}
            </span>
          </Header>
          {items.map((item) => (
            <ListBoxItem key={item.key} id={item.key} textValue={item.said} className="pane-item">
              {item.content}
            </ListBoxItem>
          ))}
        </ListBoxSection>
      ))}
    </ListBox>
  )
}

/** What is open: what somebody chose, or else the first one there was. That one stays open, too,
    when something new comes in above it or when it goes to another group. Somebody may be
    writing in it. */
export function useStaysOpen(chosen: string | null, first: string | undefined): string | null {
  const [byItself, setByItself] = useState(first)
  // With nothing there at all, whatever comes next is the first one.
  if (first === undefined ? byItself !== undefined : byItself === undefined) setByItself(first)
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
    <section className="opened" aria-label="What is open">
      <Scroller label="What is open" className="opened-scroll">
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
