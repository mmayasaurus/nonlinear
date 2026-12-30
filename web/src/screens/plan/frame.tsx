import { useEffect, useEffectEvent, useRef, type ReactNode } from 'react'
import { Portrait } from '../../icons/portraits.tsx'
import { Button } from '../../parts/button.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { useGoesAway } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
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
  /** Called if the frame narrows and hides the side-by-side chat while the focus was inside it. */
  onNarrow?: (() => void) | undefined
  /** All drafts of this page: those of the notes and those of the goal. */
  writing: Drafting
  /** The list of notes that shows now. */
  notes?: NotesHere | undefined
  /** The goal that is being written now. */
  goal?: GoalView | undefined
  /** The question that shows now, after several tries. */
  failed?: FailedView | undefined
  /** What the page's `useThrowAway` gave, if something else on it throws words away too. */
  drop?: (name: string) => void
}

/** The page of the plan: whatever it shows, with the chat beside it. */
export function PlanFrame({ children, talk, isTalkOpen = false, onWide, onNarrow, writing, notes, goal, failed, drop }: PlanFrameProps) {
  const frame = useRef<HTMLDivElement>(null)
  const inTalk = useRef(false)
  const resized = useEffectEvent((wide: boolean, wasWide: boolean) => {
    if (wide && isTalkOpen) {
      onWide?.()
      return
    }
    if (!wasWide || wide || isTalkOpen || !inTalk.current) return
    const active = document.activeElement
    if (!active || active === document.body || (active instanceof Element && active.closest('.lead-talk') !== null)) {
      inTalk.current = false
      onNarrow?.()
    }
  })
  useEffect(() => {
    const one = frame.current
    if (!one) return
    let wasWide = one.clientWidth >= SIDE_BY_SIDE
    const watching = new ResizeObserver(([entry]) => {
      if (!entry) return
      const wide = entry.contentRect.width >= SIDE_BY_SIDE
      resized(wide, wasWide)
      wasWide = wide
    })
    watching.observe(one)
    return () => { watching.disconnect() }
  }, [isTalkOpen])
  return (
    <div
      ref={frame}
      className="lead-beside lead-plan"
      data-open={isTalkOpen || undefined}
      onFocusCapture={(event) => {
        inTalk.current = event.target instanceof Element && event.target.closest('.lead-talk') !== null
      }}
    >
      <div className="lead-page">
        <YouWereWriting drafts={writing.drafts} write={writing.write} throwAway={writing.throwAway} gone={(name) => goneFrom(name, notes, goal, failed)} {...(drop && { drop })} />
        {children}
      </div>
      {talk}
    </div>
  )
}

/** What a page shows, and below it the bar that says what a press does. */
export function Sheet({ children, bar }: { children: ReactNode; bar?: ReactNode }) {
  return (
    <>
      <div className="lead-sheet" data-place="plan">{children}</div>
      {bar}
    </>
  )
}

/** Where the focus goes when what had it goes with the page around it: to the title of the page
    that is there then. What isn't drawn can't have it. */
export const toTheTop = () => [...document.querySelectorAll<HTMLElement>('.lead-top h2')].find((one) => one.getClientRects().length > 0) ?? null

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
      <span className="lead-top-talk"><Button icon="comment" onPress={onTalk}>Talk about it</Button></span>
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
