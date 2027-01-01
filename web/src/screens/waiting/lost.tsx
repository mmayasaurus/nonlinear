import { useEffect } from 'react'
import type { Draft } from '../../parts/drafts.ts'
import { answerOnItsWay } from '../../parts/on-its-way.ts'
import { askOfDraft, questionOf } from '../../parts/question.tsx'
import { checkOfDraft } from '../../parts/verdict.tsx'
import { useThrowAway } from '../../parts/thrown-away.ts'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import type { AskView } from '../../wire/AskView.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import type { FromStore } from '../panes/store.ts'
import { finished, saidNothing } from './sort.ts'

export interface LostProps extends Pick<FromStore, 'useUnsaved' | 'useAllDrafts' | 'write'> {
  asks: readonly AskView[]
  checks: readonly IssueView[]
  /** Whether `asks` and `checks` have everything there is. Until then nothing says of a question
      or a check that it is over: it may only not be here yet. */
  knowsAll: boolean
  isSnoozed?: (issue: string) => boolean
  /** The question that is being answered once more. */
  again?: number | null
}

/** Where words were written that were begun as an answer to this question, which has one by now. */
export function overAnswer(ask: AskView, text: string, unsaved: ReturnType<FromStore['useUnsaved']>): string | null {
  // The very words that are on their way aren't over: they may be the answer in a moment.
  if (answerOnItsWay(unsaved, ask.id)?.answer === text.trim()) return null
  // An agent only said that there was an answer: on "Waiting on you" it can still be given.
  return `as an answer to “${questionOf(ask.question).asked}”${saidNothing(ask) ? '' : ', which is over'}`
}

/** The one key for a draft of any issue: what it is about, and its name there. */
const lostKey = (about: string, name: string) => JSON.stringify([about, name])

/** Every answer and every word about a check whose place isn't on the page any more: the
    question was answered by somebody else or is gone, the check is over. A draft is only ever
    shown by its own field, so without this nobody could read such words again. */
export function Lost({ asks, checks, knowsAll, isSnoozed, again = null, useAllDrafts, useUnsaved, write }: LostProps) {
  const all = useAllDrafts()
  const unsaved = useUnsaved()
  /** The words are saved: they are the answer. The page was loaded anew before it could put the
      draft away. */
  const isSaid = (name: string, text: string) => {
    const id = askOfDraft(name)
    const ask = id === null || id === again ? undefined : asks.find((one) => one.id === id)
    return ask !== undefined && ask.answered_at !== null && ask.answer?.trim() === text.trim()
  }
  const said = JSON.stringify(knowsAll ? all.flatMap(({ about, name, text }) => (isSaid(name, text) ? [[about, name]] : [])) : [])
  useEffect(() => {
    for (const [about = '', name = ''] of JSON.parse(said) as string[][]) write(about, name, null)
  }, [said, write])
  const gone = (about: string, name: string, { text }: Draft) => {
    if (!knowsAll || isSnoozed?.(about)) return null
    const id = askOfDraft(name)
    if (id !== null) {
      if (isSaid(name, text)) return null
      const ask = asks.find((one) => one.id === id)
      // An open question has its field. So has one that an agent answered without saying how, and
      // one that is being answered again. A notice of Nonlinear's own has no field for an answer.
      if (ask && ask.issue !== null && (id === again || ask.answered_at === null || saidNothing(ask))) return null
      if (ask) return overAnswer(ask, text, unsaved)
      if (answerOnItsWay(unsaved, id)?.answer === text.trim()) return null
      return `as an answer to a question about ${about} that isn’t here any more`
    }
    const check = checkOfDraft(name)
    if (check === null) return null
    const issue = checks.find((one) => one.id === about)
    if (issue && finished(issue).finishedAt === check.finishedAt) return null
    return `${check.kind === 'check' ? 'what you saw' : 'what is missing'}, at a check of ${about} that is over`
  }
  return <LostAmongAll useAllDrafts={useAllDrafts} write={write} gone={gone} />
}

interface LostAmongAllProps extends Pick<FromStore, 'useAllDrafts' | 'write'> {
  together?: (name: string) => string[]
  /** Where a draft was written, if it has no field any more. */
  gone: (about: string, name: string, draft: Draft) => string | null
}

/** `YouWereWriting` for a page that is about many things: it looks at every draft there is. */
export function LostAmongAll({ useAllDrafts, write, gone, together }: LostAmongAllProps) {
  const all = useAllDrafts()
  const drafts: Record<string, Draft> = Object.fromEntries(all.map(({ about, name, from, text }) => [lostKey(about, name), { from, text }]))
  const placeOf = (key: string): [about: string, name: string] => {
    const [about = '', name = ''] = JSON.parse(key) as string[]
    return [about, name]
  }
  const to = (key: string, text: string | null) => {
    write(...placeOf(key), text)
  }
  const throwAway = (key: string) => { to(key, null) }
  const drop = useThrowAway({ drafts, write: to, throwAway })
  return (
    <YouWereWriting
      drafts={drafts}
      gone={(key, draft) => gone(...placeOf(key), draft)}
      write={to}
      throwAway={throwAway}
      drop={(key) => {
        const [about, name] = placeOf(key)
        drop(together ? together(name).map((one) => lostKey(about, one)) : key)
      }}
    />
  )
}
