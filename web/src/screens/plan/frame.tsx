import { activeScreen, activeMain } from '../../parts/panes/active.ts'
import { useEffect, useEffectEvent, type ReactNode } from 'react'
import { Portrait } from '../../icons/portraits.tsx'
import { Button } from '../../parts/button.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { useGoesAway } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { isShown, useStaysShown } from '../../parts/stays-shown.ts'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import type { FailedView, GoalView } from './made-of.ts'
import { goneFrom, type LeadName, type NotesHere } from './words.ts'
import './plan.css'

/** At or above this width, in pixels, the plan and its chat stand side by side
    (matches `@container lead-both (width < 860px)` in `plan.css`). */
const SIDE_BY_SIDE = 860

interface PlanFrameProps {
  children: ReactNode
  /** The chat, beside the plan: a `Talk`. In a small window there is no room for it. */
  talk: ReactNode
  /** In a small window, the chat stands in the plan's place until it is closed. */
  isTalkOpen?: boolean | undefined
  /** Called if the frame widens enough for both sides to stand side by side while `isTalkOpen` is true. */
  onWide?: (() => void) | undefined
  /** All drafts of this page: those of the notes and those of the goal. */
  writing: Drafting
  /** The list of notes that shows now. */
  notes?: NotesHere | undefined
  /** Other suggestions can still be reviewed. Null while loading. */
  lists?: readonly NotesHere[] | null
  /** The goal that is being written now. */
  goal?: GoalView | undefined
  /** The question that shows now, after several tries. */
  failed?: FailedView | undefined
  /** What the page's `useThrowAway` gave, if something else on it throws words away too. */
  drop?: (name: string) => void
}

/** The page of the plan: whatever it shows, with the chat beside it. */
export function PlanFrame({ children, talk, isTalkOpen = false, onWide, writing, notes, lists, goal, failed, drop }: PlanFrameProps) {
  const frame = useStaysShown<HTMLDivElement>(toTalk)
  const widened = useEffectEvent(() => { onWide?.() })
  useEffect(() => {
    const one = frame.current
    if (!one || !isTalkOpen) return
    const watching = new ResizeObserver(([entry]) => {
      if (entry && entry.contentRect.width >= SIDE_BY_SIDE) {
        // The panel buttons change places. Close can become Open in Chats.
        const buttons = activeScreen().querySelector('.lead-talk .lead-panes:focus-within')
        if (buttons && one.contains(buttons)) {
          one.querySelector<HTMLTextAreaElement>('.lead-talk .chat-write textarea')?.focus()
        }
        widened()
      }
    })
    watching.observe(one)
    return () => { watching.disconnect() }
  }, [frame, isTalkOpen])
  return (
    <div ref={frame} className="lead-beside lead-plan" data-open={isTalkOpen || undefined}>
      <div className="lead-page">
        <YouWereWriting drafts={writing.drafts} write={writing.write} throwAway={writing.throwAway} gone={(name) => lists === null ? null : goneFrom(name, notes, goal, failed, lists)} {...(drop && { drop })} />
        {children}
      </div>
      {talk}
    </div>
  )
}

/** What a page shows, and below it the bar that says what a press does. */
export function Sheet({ children, bar }: { children: ReactNode; bar?: ReactNode }) {
  const sheet = useGoesAway<HTMLDivElement>(toTheTop)
  return (
    <>
      <div ref={sheet} className="lead-sheet" data-place="plan">{children}</div>
      {bar}
    </>
  )
}

/** Where the focus goes when what had it goes with the page around it: to the title of the page
    that is there then. What isn't drawn can't have it. */
export const toTheTop = () =>
  [...activeScreen().querySelectorAll<HTMLElement>('.lead-top h2')].find(isShown) ?? [...activeScreen().querySelectorAll<HTMLElement>('.lead-none h2')].find(isShown) ?? null

/** Where the focus goes when the chat of the plan goes out of sight, or the button that leads to it:
    to that button if it is there, else to the title of the page, else to the page itself. */
export const toTalk = () =>
  [...activeScreen().querySelectorAll<HTMLElement>('.lead-top-talk button')].find(isShown) ?? toTheTop() ?? activeMain()

/** `no`: a `Refused`. It stands above the bar, because red words can't be read well on its ground. */
export function Bar({ children, actions, no }: { children: ReactNode; actions: ReactNode; no: ReactNode }) {
  const box = useGoesAway<HTMLDivElement>(toTheTop)
  return (
    <>
      <div className="lead-bar-no">{no}</div>
      <div ref={box} className="lead-bar">
        <div className="lead-bar-words">{children}</div>
        <div className="lead-bar-acts">{actions}</div>
      </div>
    </>
  )
}

interface SheetHeadProps {
  lead: LeadName
  face: string | null
  over: ReactNode
  title: string
  /** Leads to the chat, where it doesn't stand beside this. */
  onTalk: () => void
  /** Over a question it is a bit smaller, because the question is what counts. */
  size?: 44 | 52
  children?: ReactNode
}

export function SheetHead({ lead, face, over, title, onTalk, size = 52, children }: SheetHeadProps) {
  return (
    <header className="lead-top">
      <Portrait name={lead.start} face={face} size={size} silent />
      <div className="lead-top-words">
        <p>{over}</p>
        <h2 tabIndex={-1}><Words>{title}</Words></h2>
      </div>
      {children}
      <span className="lead-top-talk"><Button icon="comment" onPress={onTalk}>Discuss plan</Button></span>
    </header>
  )
}

/** What is different right now, in one line above the plan. Its `role="status"` is always there,
    and empty while nothing is: VoiceOver only reads what comes into something that it knows. */
export function Tell({ mark, action, children }: { mark?: ReactNode; action?: ReactNode; children?: ReactNode }) {
  return (
    <div className={children === undefined ? 'unseen' : 'lead-tell'}>
      {children !== undefined && <span className="lead-tell-mark">{mark}</span>}
      <p role="status">{children}</p>
      {children !== undefined && action}
    </div>
  )
}
