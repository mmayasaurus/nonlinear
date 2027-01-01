import { useRef, useState } from 'react'
import { useSendingTold } from '../screens/panes/sending.tsx'
import { pieceInWords } from '../screens/docs/words.ts'
import { Refused } from '../screens/said/refused.tsx'
import type { SuggestionAnswer } from '../wire/SuggestionAnswer.ts'
import type { SuggestionView } from '../wire/SuggestionView.ts'
import { Ago } from './ago.tsx'
import { Button } from './button.tsx'
import { plainWords, wordsChanged } from './changed.ts'
import type { Drafting } from './drafts.ts'
import { Field } from './field.tsx'
import { useGoesAway } from './hanging.ts'
import { Words } from './long-words.tsx'
import { Markdown, PageLevels } from './markdown.tsx'
import { Face, type People } from './notes/notes.tsx'
import { whoIs } from './notes/said.ts'
import { YouWereWriting } from './you-were-writing.tsx'
import './suggested.css'

interface SuggestedProps {
  one: SuggestionView
  isOpen: boolean
  onOpen: () => void
  people: People
  useDrafts: (about: string) => Drafting
  /** Shows the passages, where the page itself isn't beside it. */
  showsText?: boolean
  onAnswer: (answer: SuggestionAnswer, why: string | null) => Promise<unknown>
  onReply: (text: string) => Promise<unknown>
  off?: string | undefined
}

const ends = { accepted: 'Accepted', declined: 'Declined', withdrawn: 'Withdrawn' }
/** What was done with it before, in its thread. */
const steps: Readonly<Record<string, string>> = { accepted: 'Accepted it.', declined: 'Declined it.', withdrawn: 'Withdrew it.', reopened: 'Opened it again.', edited: 'Edited it. Before that it said:' }

/** What a suggestion is about, in one line. */
export function suggestionInWords({ why, places, changed }: Pick<SuggestionView, 'why' | 'places' | 'changed'>): string {
  const count = Math.max(places.length, changed.length)
  return why || (count === 1 ? 'Changes one passage' : `Changes ${String(count)} passages`)
}

/** One suggestion with its reason, what others said about it, and its three answers. */
export function Suggested({ one, isOpen, onOpen, people, useDrafts, showsText = false, onAnswer, onReply, off }: SuggestedProps) {
  const { id, author, at, why, places, changed, decided, refused, replies, may_decide: mayDecide } = one
  const writing = useDrafts(`note-${String(id)}`)
  const draft = (name: string) => writing.drafts[name]?.text
  const [does, setDoes] = useState<'edit' | 'decline' | null>(() => (draft('edit-0') === undefined ? draft('why') === undefined ? null : 'decline' : 'edit'))
  const { send, stateOf } = useSendingTold()
  const { isSending, problem } = stateOf('answer')
  const reply = stateOf('reply')
  const card = useRef<HTMLElement>(null)
  const now = changed.length > 0 ? changed.map(({ text }) => text ?? '') : places.map((place) => place.now)
  const answer = (what: SuggestionAnswer, reason: string | null = null, then?: () => void) => {
    send('answer', { no: 'The suggestion is still waiting.' }, () => onAnswer(what, reason), then)
  }
  const back = () => {
    setDoes(null)
    card.current?.focus()
  }
  const drop = (names: readonly string[]) => { for (const name of names) writing.throwAway(name) }
  // The last answer stands above already.
  const said = decided ? replies.filter((_, i) => i !== replies.findLastIndex(({ change_ref: step }) => step !== null)) : replies
  const edits = now.map((_, i) => `edit-${String(i)}`)
  const head = { who: author, at, people }
  if (!isOpen) {
    return (
      <li className="suggested" data-key={id}>
        <Button look="text" again aria-expanded={false} onPress={onOpen}>
          <span className="suggested-closed">
            {/* What one sees is its name. The blanks keep its words apart for VoiceOver. */}
            <Who {...head} />{' '}
            <span><Words>{suggestionInWords(one)}</Words></span>{' '}
            {one.refused && <span className="suggested-changed">This would take a lot out of the page</span>}{' '}
            {changed.length > 0 && <span className="suggested-changed">This part has changed since</span>}
          </span>
        </Button>
      </li>
    )
  }
  return (
    <li className="suggested" data-key={id} data-open="">
      <section ref={card} tabIndex={-1} aria-label={`Suggestion by ${whoIs(author)}`}>
        <Who {...head} />
        {changed.length > 0 && <strong className="suggested-changed">This part has changed since</strong>}
        {refused && !decided && <strong className="suggested-changed">This would take a lot out of the page</strong>}
        {does !== 'edit' && changed.map((place, i) => (
          <div key={i} className="suggested-both">
            <small>Current</small>
            <Passage was={null} now={place.now} />
            <small>Suggested</small>
            <Passage was={place.now} now={place.text} shows="new" />
          </div>
        ))}
        {showsText && does !== 'edit' && places.map((place, i) => <Passage key={i} {...place} />)}
        {why && <p><Words>{why}</Words></p>}
        {decided && (
          <p className="suggested-end">
            {ends[decided.how]} by <Words>{whoIs(decided.by)}</Words> <Ago at={decided.at} />
            {decided.why && <>: <Words>{decided.why}</Words></>}
          </p>
        )}
        {does === 'edit' && !decided && (
          <Form returnTo={() => card.current}>
            {now.map((text, i) => (
              <Field key={i} label={now.length === 1 ? 'Suggested text' : `Suggested text ${String(i + 1)}`} lines={3}
                value={draft(`edit-${String(i)}`) ?? text} onChange={(words) => { writing.write(`edit-${String(i)}`, words, text) }} />
            ))}
            <div className="suggested-acts">
              <Button size="small" off={off} isPending={isSending} onPress={() => {
                answer({ edit: now.map((text, i) => draft(`edit-${String(i)}`) ?? text) }, null, () => { drop(edits); back() })
              }}>Save changes</Button>
              <Button size="small" look="quiet" onPress={() => { drop(edits); back() }}>Cancel</Button>
            </div>
          </Form>
        )}
        {does === 'decline' && !decided && (
          <Form returnTo={() => card.current}>
            <Field label="Why? (optional)" value={draft('why') ?? ''} onChange={(words) => { writing.write('why', words) }} />
            <div className="suggested-acts">
              <Button size="small" off={off} isPending={isSending} onPress={() => { answer('decline', draft('why')?.trim() || null, () => { drop(['why']) }) }}>Decline</Button>
              <Button size="small" look="quiet" onPress={() => { drop(['why']); back() }}>Cancel</Button>
            </div>
          </Form>
        )}
        {does === null && !decided && (mayDecide ? (
          <div className="suggested-acts">
            <Button size="small" off={off ?? (changed.length > 0 ? 'Edit it to fit what the page says now.' : undefined)} isPending={isSending} onPress={() => { answer('accept') }}>Accept</Button>
            <Button size="small" off={off} onPress={() => { setDoes('edit') }}>Edit</Button>
            <Button size="small" off={off} onPress={() => { setDoes('decline') }}>Decline</Button>
          </div>
        ) : <p>You can’t answer this any more.</p>)}
        {decided && mayDecide && <div className="suggested-acts"><Button size="small" icon="undo" off={off} isPending={isSending} onPress={() => { answer('undo') }}>Undo</Button></div>}
        {problem !== undefined && <Refused what="Nothing was changed.">{problem}</Refused>}
        <YouWereWriting drafts={writing.drafts} write={writing.write} throwAway={writing.throwAway}
          gone={(name) => (name === 'answer' || (!decided && !(name.startsWith('edit-') && !edits.includes(name))) ? null : 'about this suggestion, before it was answered or changed')} />
        {said.map(({ id: reply, author: who, at: when, body, change_ref: step }) => (
          <div key={reply} className="suggested-said">
            <Who who={who} at={when} people={people} />
            {step !== null && <p>{steps[step]}</p>}
            {body && <Markdown text={body} />}
          </div>
        ))}
        <Field label="Reply" hideLabel placeholder="Reply…" value={draft('answer') ?? ''} onChange={(words) => { writing.write('answer', words) }} />
        {draft('answer')?.trim() && (
          <div className="suggested-acts">
            <Button size="small" off={off} isPending={reply.isSending} onPress={() => {
              const text = draft('answer') ?? ''
              send('reply', { no: 'Your reply wasn’t sent.' }, () => onReply(text.trim()), () => { writing.putAway('answer', text) })
            }}>Reply</Button>
          </div>
        )}
        {reply.problem !== undefined && <Refused what="Your reply wasn’t sent.">{reply.problem}</Refused>}
      </section>
    </li>
  )
}

function Who({ who, at, people }: { who: string; at: number; people: People }) {
  return (
    <span className="suggested-who">
      <Face who={who} people={people} size={22} />
      <strong><Words>{whoIs(who)}</Words></strong>{' '}
      <small><Ago at={at} /></small>
    </span>
  )
}

/** It goes with the focus in it once its answer is saved, and the card has the focus then. */
function Form({ children, returnTo }: { children: React.ReactNode; returnTo: () => HTMLElement | null }) {
  const box = useGoesAway<HTMLDivElement>(returnTo, () => true)
  return <div ref={box} className="suggested-form">{children}</div>
}

/** One passage with what would change in it. A row alone is no table, so only its words are shown. */
function Passage({ was, now, shows }: { was: string | null; now: string | null; shows?: 'new' }) {
  const text = now ?? ''
  if (!text && !was) return <p className="suggested-none">Nothing stands there.</p>
  if (pieceInWords(text || was || '') === 'row') {
    const runs = wordsChanged(was === null ? plainWords(text) : plainWords(was), plainWords(text)).filter(({ kind }) => !(shows && kind === 'gone'))
    return (
      <p className="page-text">
        {runs.map(({ text: words, kind }, i) => (kind === 'same' ? <Words key={i}>{words}</Words> : kind === 'new'
          ? <mark key={i} className="changed-new"><span className="unseen">added </span><Words>{words}</Words></mark>
          : <del key={i} className="changed-gone"><span className="unseen">removed </span><Words>{words}</Words></del>))}
      </p>
    )
  }
  const places = was === null && !shows ? [] : [{ line: 0, was: was || null, now: text || null, isSuggested: true, ...(shows && { shows }) }]
  return <div className="page-text"><PageLevels value><Markdown text={text} places={places} /></PageLevels></div>
}
