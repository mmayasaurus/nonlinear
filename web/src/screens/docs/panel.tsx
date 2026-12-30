import type { ReactNode, Ref } from 'react'
import { AnyWords } from '../../parts/any-words.tsx'
import { Button } from '../../parts/button.tsx'
import './docs.css'

interface PanelProps {
  /** The question or the news, for VoiceOver. */
  label: string
  children: ReactNode
  ref?: Ref<HTMLElement>
}

/** What a page asks. It stands in the page, under its name or at its place in the text, and never
    over it. */
export function Panel({ label, children, ref }: PanelProps) {
  return (
    <section ref={ref} className="docs-panel" aria-label={label} tabIndex={-1}>
      {children}
    </section>
  )
}

interface AnswersProps<K extends string> {
  answers: readonly { id: K; name: string; onPress: () => void; off?: string | undefined; isQuiet?: boolean; isDisabled?: boolean }[]
  /** The one that is on its way. The others wait for it. */
  sending?: K | undefined
}

/** The answers side by side. None is filled, so nobody presses one without reading. */
export function Answers<K extends string>({ answers, sending }: AnswersProps<K>) {
  return (
    <div className="docs-answers">
      {answers.map(({ id, name, onPress, off, isQuiet = false, isDisabled = false }) => (
        <Button
          key={id}
          look={isQuiet ? 'quiet' : 'secondary'}
          off={off}
          isPending={sending === id}
          isDisabled={isDisabled || (sending !== undefined && sending !== id)}
          onPress={onPress}
        >
          {name}
        </Button>
      ))}
    </div>
  )
}

interface StripProps {
  /** Who or what it is about: a portrait or an icon. */
  lead: ReactNode
  children: ReactNode
  /** What can be done about it. */
  acts: ReactNode
  /** `quiet`: nothing has happened that anybody has to look at. */
  isQuiet?: boolean
}

/** One quiet line above a text: what has just happened to it, and what can be done about that. */
export function Strip({ lead, children, acts, isQuiet = false }: StripProps) {
  return (
    <div className="docs-strip" data-quiet={isQuiet || undefined}>
      <AnyWords inRow>{lead}</AnyWords>
      <span className="docs-strip-says"><AnyWords>{children}</AnyWords></span>
      <span className="docs-strip-acts"><AnyWords inRow>{acts}</AnyWords></span>
    </div>
  )
}

/** The second thing to do about it, in muted words. */
export function Quietly({ children }: { children: ReactNode }) {
  return <span className="docs-strip-second"><AnyWords inRow>{children}</AnyWords></span>
}
