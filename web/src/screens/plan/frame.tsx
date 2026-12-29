import type { ReactNode } from 'react'
import { Portrait } from '../../icons/portraits.tsx'
import { Button } from '../../parts/button.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { Words } from '../../parts/long-words.tsx'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import type { GoalView } from './made-of.ts'
import { goneFrom, type LeadName } from './words.ts'
import './plan.css'

interface PlanFrameProps {
  children: ReactNode
  /** The chat, beside the plan: a `Talk`. In a small window there is no room for it. */
  talk: ReactNode
  /** All drafts of this page: those of the notes and those of the goal. */
  writing: Drafting
  /** The list of notes that shows now, by the number of its offer. */
  offer?: number | undefined
  /** The goal that is being written now. */
  goal?: GoalView | undefined
}

/** The page of the plan: whatever it shows, with the chat beside it. */
export function PlanFrame({ children, talk, writing, offer, goal }: PlanFrameProps) {
  return (
    <div className="lead-beside lead-plan">
      <div className="lead-page">
        <YouWereWriting drafts={writing.drafts} write={writing.write} throwAway={writing.throwAway} gone={(name) => goneFrom(name, offer, goal)} />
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

/** `no`: a `Refused`. It stands above the bar, because red words can't be read well on its ground. */
export function Bar({ children, actions, no }: { children: ReactNode; actions: ReactNode; no: ReactNode }) {
  return (
    <>
      <div className="lead-bar-no">{no}</div>
      <div className="lead-bar">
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
  children?: ReactNode
}

export function SheetHead({ lead, face, over, title, onTalk, children }: SheetHeadProps) {
  return (
    <header className="lead-top">
      <Portrait name={lead.start} face={face} size={52} silent />
      <div className="lead-top-words">
        <p>{over}</p>
        <h2><Words>{title}</Words></h2>
      </div>
      {children}
      <span className="lead-top-talk"><Button icon="comment" onPress={onTalk}>Talk about it</Button></span>
    </header>
  )
}
