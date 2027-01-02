import { use, useEffect, useRef, useState, type ComponentType, type ReactNode, type RefObject } from 'react'
import type { ChangedPlace } from '../changed.ts'
import { BesidePlaces, PlaceBar } from './beside.tsx'
import { isTooMuchToEdit, Markdown, PagesAround, type PageHref, type Slot } from '../markdown.tsx'
import type EditorType from './editor.tsx'
import './page.css'

export type FocusEditor = (where?: 'after quote') => void

/** For a page that is written where it is read. */
export interface Writes {
  /** A short field shares its draft with the plain input. */
  field?: { focusRef?: RefObject<FocusEditor | null> | undefined; opened: (element: HTMLElement) => void; failed: () => void; hint?: string | undefined }
  /** Find the rendered block at a character offset in the Markdown. */
  blockAt?: RefObject<((offset: number) => HTMLElement | undefined) | null>
  /** The selected words and their range in the saved Markdown, if known. */
  onNote?: (quote: string, block?: { from: number; to: number }) => void
  /** Somebody begins to write. */
  onCome: (from?: Element | null) => void
  /** The text was left: what was typed can be saved. */
  onLeave: (to?: Element | null) => void
  /** What others wrote at the cursor waits. This is what the text is meanwhile, and what somebody
      writes next goes on from it. `undefined`: nothing waits, and the editor has the `text`. */
  onHold: (text: string | undefined) => void
  /** Opens a page of the window. */
  onGo: (href: string) => void
  /** What can be linked to: the names of pages, and issues. */
  pageNames?: readonly string[] | undefined
  issues?: readonly { id: string; title: string }[] | undefined
}

/** What others changed in the text. `stay`: somebody is writing, so nobody can say anew where it is. */
export type Marks = readonly ChangedPlace[] | 'stay'

export interface PageTextProps {
  /** Markdown. Nothing else is the truth about a page. */
  text: string
  /** Each time that somebody changes something: all of the text. */
  onText: (text: string) => void
  /** Without it the text can only be read. */
  writes?: Writes | undefined
  /** What it is the text of, for VoiceOver. */
  name: string
  /** What the page puts between the pieces, such as a question about one of them. */
  slots?: readonly Slot[]
  /** The lines of the slots count in this very text. Else they are those of the text as it is saved. */
  areLinesOurs?: boolean
  /** Marked in the text, which can be written all the same. */
  marks?: Marks | undefined
  /** What stands beside a mark, by its number from 1. */
  who?: ((place: number) => ReactNode) | undefined
  /** Where a page of this name is, for `[[How claims work]]`. */
  pages?: PageHref | undefined
}

const noSlots: readonly Slot[] = []
/** Whether the text can be written where it is read. Another one opens as text. */
export const canWriteHere = (text: string) => !isTooMuchToEdit(text)

/** The one door through which a page gets its text. The editor is only fetched for a page that can be
    written. Until it is there, and where it can't be opened, the text can be read. */
export function PageText({ text, onText, writes, name, slots = noSlots, areLinesOurs = true, marks, who, pages: given }: PageTextProps) {
  const around = use(PagesAround)
  const box = useRef<HTMLDivElement>(null)
  const pages = given ?? around
  const [Editor, setEditor] = useState<ComponentType<Parameters<typeof EditorType>[0]>>()
  const [hasFailed, setFailed] = useState(false)
  const needsIt = writes !== undefined && !Editor && !hasFailed
  const onFailure = writes?.field?.failed
  useEffect(() => {
    if (!needsIt) return
    let isGone = false
    import('./editor.tsx').then(
      ({ default: found }) => { if (!isGone) setEditor(() => found) },
      () => { if (!isGone) { setFailed(true); onFailure?.() } },
    )
    return () => { isGone = true }
  }, [needsIt, onFailure])
  const toRead = (
    <>
      {!areLinesOurs && slots.map(({ key, show }) => <div key={key} className="markdown-slot">{show}</div>)}
      <Markdown text={text} pages={pages} {...(areLinesOurs && slots.length > 0 && { slots })} {...(areLinesOurs && marks && marks !== 'stay' && { places: marks })} />
    </>
  )
  return (
    <div ref={box} className="page-text" role="group" aria-label={`${name}, the text`}>
      {hasFailed && writes && <p role="alert" className="page-only-read">This page can’t be edited here. Open the More menu, then choose Show as text.</p>}
      {writes && Editor && !hasFailed ? (
        <Editor {...writes} {...{ text, onText, name, slots, areLinesOurs, marks, pages }} onFail={() => { setFailed(true); writes.field?.failed() }}>{toRead}</Editor>
      ) : toRead}
      {(marks === 'stay' || (marks && marks.length > 0)) && <BesidePlaces box={box} isRight>{(place) => <PlaceBar>{who?.(Number(place))}</PlaceBar>}</BesidePlaces>}
    </div>
  )
}
