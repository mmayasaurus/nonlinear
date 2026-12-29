import { useState, type ReactNode } from 'react'
import { StatusMark } from '../icons/marks.tsx'
import { Button } from '../parts/button.tsx'
import { Words } from '../parts/long-words.tsx'
import { Markdown } from '../parts/markdown.tsx'
import type { Step } from '../wire/Step.ts'
import { failOf, nameOf, restOf } from './how.ts'
import { Goes, headHere, Pill, Say } from './pieces.tsx'

interface FailedProps {
  step: Step
  kind: string
  /** What can be done about it, the first thing first. */
  children: ReactNode
}

/** That a step didn't work: what came back, what it probably is, and the one thing to try first.
    All of it in our own words. */
export function Failed({ step, kind, children }: FailedProps) {
  const { words, probably, try_first: tryFirst } = failOf(step, kind)
  const more = restOf(words)
  return (
    <section className="walk-failed" role="alert" aria-label={`${nameOf(step.does)}: didn’t pass`}>
      <header>
        <StatusMark kind="stuck" size={19} silent />
        <h2><Say>{nameOf(words)}</Say></h2>
        <Pill tone="stuck">Check failed</Pill>
      </header>
      <div>
        <dl>
          {more !== '' && (
            <>
              <dt>What came back</dt>
              <dd><Say explain>{more}</Say></dd>
            </>
          )}
          <dt>What it probably is</dt>
          <dd><Say explain>{probably}</Say></dd>
          <dt data-loud>Try this first</dt>
          <dd data-loud><Say>{tryFirst}</Say></dd>
        </dl>
        <div className="walk-failed-do">{children}</div>
      </div>
    </section>
  )
}

/** The fence has to be longer than any that the text has inside, or the text could end it. */
export function fenced(text: string): string {
  let longest = 2
  for (const [run] of text.matchAll(/`+/g)) longest = Math.max(longest, run.length)
  const fence = '`'.repeat(longest + 1)
  return `${fence}\n${text}\n${fence}`
}

interface TheirsProps {
  company: string | null
  /** What they said, whole. It is outside text: somebody else wrote it, and nothing in it is a
      link, a heading or a word of ours. */
  text: string
  onCopy: () => Promise<void>
}

/** What a company sent back, word for word, in the frame that all outside text has. */
export function Theirs({ company, text, onCopy }: TheirsProps) {
  const what = company === null ? 'What came back, word for word' : `What ${company} said, word for word`
  return (
    <Goes key={text} returnTo={headHere}>
      <section className="walk-theirs" aria-label={what}>
        <header>
          <h2><Words>{what}</Words></h2>
          <span>Key and account details are left out when copied</span>
          <Copies onCopy={onCopy}>Copy</Copies>
        </header>
        <Markdown text={fenced(text)} outside />
      </section>
    </Goes>
  )
}

/** Copies something. The clipboard can say no, and then it says what to do. Key it or its parent by
    what is copied, or it says "Copied" of something that is new. */
export function Copies({ onCopy, look = 'secondary', children }: { onCopy: () => Promise<void>; look?: 'secondary' | 'text'; children: string }) {
  const [is, setIs] = useState<'nothing' | 'copying' | 'copied' | 'refused'>('nothing')
  const copy = () => {
    setIs('copying')
    onCopy().then(() => { setIs('copied') }, () => { setIs('refused') })
  }
  return (
    <>
      <span role="status" className="walk-copied">
        {is === 'copied' ? <span className="unseen">Copied</span> : is === 'refused' && 'It couldn’t be copied. Try again.'}
      </span>
      <Button look={look} size="small" isPending={is === 'copying'} onPress={copy}>{is === 'copied' ? 'Copied' : children}</Button>
    </>
  )
}
