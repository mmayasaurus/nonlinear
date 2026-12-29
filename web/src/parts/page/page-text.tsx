import type { ReactNode } from 'react'
import { Markdown } from '../markdown.tsx'
import './page.css'

export interface PageTextProps {
  /** Markdown. Nothing else is the truth about a page. */
  text: string
  /** Each time that somebody changes something: all of the text. */
  onText: (text: string) => void
  /** It can only be read now. */
  readOnly: boolean
  /** What it is the text of, for VoiceOver. */
  name: string
  /** What draws a block of code with this name in another way, such as `issues`. */
  blocks: Readonly<Record<string, (code: string) => ReactNode>>
}

/** The one door through which a page gets its text. The editor of Task 7 goes in here, and
    nothing around it changes then. Until it is there the text can only be read here, a block of
    code is code, and "Show as text" is where somebody writes: `PlainText`. */
export function PageText({ text, name }: PageTextProps) {
  return (
    <div className="page-text" role="group" aria-label={`${name}, the text`}>
      <Markdown text={text} />
    </div>
  )
}
