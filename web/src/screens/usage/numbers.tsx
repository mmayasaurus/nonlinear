import type { ReactNode } from 'react'
import { MayBeOff } from '../../parts/button.tsx'
import type { Behind } from '../usage-and-files.ts'
import { capital } from './words.ts'

export { Numbers } from '../../parts/numbers.tsx'

/** Instead of numbers that aren't here: they come, or why they can't. */
export function NotYet({ off }: { off: string | undefined }) {
  return <p className="muted">{off === undefined ? 'Counting…' : 'Nonlinear doesn’t answer, so these numbers can’t come now. They come once it does.'}</p>
}

interface CountProps {
  behind: Behind
  /** What was counted: "finished by agent-a". */
  what: string
  onShowIssues: (issues: string[], title: string) => void
  children?: ReactNode
}

/** A number that opens the issues behind it. If there are fewer or more issues than the number
    says, as with an issue that was stuck three times, it says both, and so does the title of the
    list that opens. */
export function Count({ behind, what, onShowIssues, children }: CountProps) {
  const { count, issues } = behind
  const words = children ?? count.toLocaleString('en-US')
  if (issues.length === 0) return words
  const said = `${count.toLocaleString('en-US')} ${what}`
  const on = issues.length === 1 ? 'on 1 issue' : `on ${issues.length.toLocaleString('en-US')} issues`
  const isSame = issues.length === count
  return (
    <MayBeOff
      className="count"
      aria-label={isSame ? `${said}, show the issues` : `${said}, ${on}: show ${issues.length === 1 ? 'it' : 'them'}`}
      onPress={() => { onShowIssues([...issues], isSame ? capital(what) : `${capital(said)}, ${on}`) }}
    >
      {words}
    </MayBeOff>
  )
}
