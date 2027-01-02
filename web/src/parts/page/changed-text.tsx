import { useRef, type ReactNode } from 'react'
import { BesidePlaces, PlaceBar } from './beside.tsx'
import type { ChangedPlace } from '../changed.ts'
import { Markdown, PageLevels, type PageHref, type Slot } from '../markdown.tsx'
import './page.css'

interface MarkedTextProps {
  text: string
  places: readonly ChangedPlace[]
  slots?: readonly Slot[]
  pages?: PageHref | undefined
  /** What stands beside a place, by its number: "1". */
  children: (place: string) => ReactNode
}

/** A text with marks in it, and with something beside each place that has them. */
export function MarkedText({ text, places, slots, pages, children }: MarkedTextProps) {
  const box = useRef<HTMLDivElement>(null)
  return (
    <div className="page-changed">
      <div ref={box}>
        <PageLevels value>
          <Markdown text={text} places={places} pages={pages} {...(slots && { slots })} />
        </PageLevels>
      </div>
      <BesidePlaces box={box}>{children}</BesidePlaces>
    </div>
  )
}

interface ChangedTextProps extends Omit<MarkedTextProps, 'children'> {
  /** What it is the text of, for VoiceOver. */
  name: string
  /** Who changed a place, by its number from 1, in the place of that number. */
  who?: ((place: number) => ReactNode) | undefined
}

/** The text of a page with what somebody has just changed in it. It can only be read: the old
    words are in it too. */
export function ChangedText({ name, who, ...rest }: ChangedTextProps) {
  return (
    <div className="page-text" role="group" aria-label={`${name}, marked changes`}>
      <MarkedText {...rest}>
        {/* VoiceOver hears the number where the words are: "Place 1. New: …" */}
        {(number) => <PlaceBar>{who ? who(Number(number)) : <span aria-hidden="true">{number}</span>}</PlaceBar>}
      </MarkedText>
    </div>
  )
}
