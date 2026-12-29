import { useState, type ReactElement } from 'react'
import { StatusMark } from '../../icons/marks.tsx'
import { Button } from '../../parts/button.tsx'
import { DayPick } from '../../parts/day-pick.tsx'
import { textOf, type Drafting } from '../../parts/drafts.ts'
import { FieldAsk } from '../../parts/field-ask.tsx'
import { Field } from '../../parts/field.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import { caretAtEnd } from '../issue/facts.tsx'
import { FoundLine, foundMark } from '../issue/found-line.tsx'
import { filedBy } from './filed.tsx'
import type { Need } from './made-of.ts'
import type { ShownProps } from './shown.tsx'
import { needsSays, QUESTION, WHY } from './sort.ts'

interface AnswersProps extends ShownProps {
  /** What is still missing, once somebody wanted to take it. */
  lacks: readonly Need[]
  onTake: (to: string) => void
}

/** A team can hide both statuses that an issue could go to from here. */
const NOWHERE = 'This team shows neither To do nor Backlog. Show one of them in the settings of the team.'

type Asking = 'decline' | 'duplicate' | 'away' | 'back'

/** The five answers. Three of them and "Take it" have a key, which means what is open. */
export function Answers(props: AnswersProps) {
  const { issue, team, today, refused, lacks, returnTo, off, found, onSearch, onAnswer, onTake, useKeys, useDrafts, hrefOf } = props
  const { id } = issue
  const writing = useDrafts(id)
  const [asking, setAsking] = useState<Asking | null>(null)
  const [typed, setTyped] = useState('')
  /** What opens for an answer, and what closes it. */
  const opens = (what: Asking) => ({
    isOpen: asking === what,
    onOpenChange: (isOpen: boolean) => {
      setAsking((now) => (isOpen ? what : now === what ? null : now))
    },
  })

  const ways = team.statuses.filter(({ kind, hidden }) => !hidden && (kind === 'todo' || kind === 'backlog'))
  const [picked, setPicked] = useState<number | null>(null)
  const to = ways.find((one) => one.id === picked) ?? ways.find(({ kind }) => kind === 'todo') ?? ways[0]
  const take = () => {
    if (to) onTake(to.name)
  }

  useKeys(
    () => 'triage',
    (does) => {
      if (off !== undefined) return false
      if (does === 'take') take()
      else if (does === 'decline' || does === 'duplicate') setAsking(does)
      else if (does === 'put-away') setAsking('away')
      else return false
      return true
    },
  )

  const reader = issue.outside || issue.created_by === 'owner' || issue.created_by === 'system' ? null : filedBy(issue)
  const isWritten = (name: string) => textOf(writing, name).trim() !== ''
  return (
    <>
      <div role="group" aria-label="Your answer" className="triage-answers">
        <Button look="primary" keys="1" off={off ?? (to ? undefined : NOWHERE)} onPress={take}>Take it</Button>
        <Say
          {...opens('decline')}
          title={`Why not ${id}?`}
          field="Why not"
          name={WHY}
          writing={writing}
          off={off}
          returnTo={returnTo}
          hint={reader === null ? 'It is kept on the issue.' : `${reader} reads it at its next step. It is kept on the issue.`}
          act="Decline it"
          button={<Button keys="2" off={off}>{isWritten(WHY) ? 'Go on declining…' : 'Decline…'}</Button>}
          onSay={(why, then) => {
            onAnswer({ decline: { why } }, then)
          }}
        />
        <Menu
          {...opens('duplicate')}
          label={`${id} is the same as`}
          side="top start"
          width={470}
          returnTo={returnTo}
          button={<Button keys="3" off={off}>Duplicate…</Button>}
          head={<strong>{`${id} is the same as…`}</strong>}
          search="Find an issue"
          onSearch={(now) => {
            setTyped(now)
            onSearch(now)
          }}
          filter={false}
          nothing={found === null ? 'Searching…' : 'No issue has this number or these words.'}
        >
          {(found ?? [])
            .filter((one) => one.id !== id)
            .map((one) => (
              <MenuItem
                key={one.id}
                text={`${one.id} ${one.title}`}
                icon={foundMark(one)}
                onAction={() => {
                  onAnswer({ duplicate: { of: one.id } })
                }}
              >
                <FoundLine issue={one} typed={typed} />
              </MenuItem>
            ))}
        </Menu>
        <DayPick
          {...opens('away')}
          label={`Put ${id} away until`}
          side="top start"
          today={today}
          isLater
          none="Until somebody writes"
          value={issue.away ? issue.away.until : undefined}
          returnTo={returnTo}
          button={<Button keys="H" off={off}>Put away…</Button>}
          onChange={(until) => {
            onAnswer({ put_away: { until } })
          }}
        />
        <Say
          {...opens('back')}
          title={`What do you want to know about ${id}?`}
          field="Your question"
          name={QUESTION}
          writing={writing}
          off={off}
          returnTo={returnTo}
          hint={`${reader === null ? 'It is kept on the issue as a comment.' : `${reader} reads it at its next step.`} Until somebody writes, ${id} is put away.`}
          act="Ask"
          button={<Button off={off}>{isWritten(QUESTION) ? 'Go on asking…' : 'Ask back…'}</Button>}
          onSay={(question, then) => {
            onAnswer({ ask_back: { question } }, then)
          }}
        />
      </div>
      <Refused what="Your answer didn’t get there." isKept={isWritten(WHY) || isWritten(QUESTION)}>{refused}</Refused>
      <p className="triage-lacks" role="status">
        {lacks.length > 0 && (
          <>
            <Words>{needsSays(id, lacks)}</Words>
            {lacks.some((need) => need === 'estimate' || need === 'done_means') && (
              <> You can add {lacks.length === 1 ? 'it' : 'the rest'} on <TextLink href={hrefOf(id)}>its own page</TextLink>.</>
            )}
          </>
        )}
      </p>
      {to && (
        <div className="triage-to">
          If you take it, it goes to
          <Picker
            label="Where it goes"
            none="To do"
            caret
            off={off}
            choices={ways.map((one) => ({ id: one.id, name: one.name, icon: <StatusMark kind={one.kind} size={15} silent /> }))}
            value={to.id}
            onChange={setPicked}
          />
          {to.kind === 'todo' ? 'and an agent can begin on it.' : 'and no agent begins on it yet.'}
        </div>
      )}
    </>
  )
}

interface SayProps {
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  title: string
  /** What the field is called. */
  field: string
  /** The name of its draft. */
  name: string
  writing: Drafting
  off: string | undefined
  returnTo: ReturnTo
  hint: string
  /** What the button that sends it says. */
  act: string
  button: ReactElement
  onSay: (words: string, then: () => void) => void
}

/** An answer in words. They are a draft until the server has them: "Cancel" and Esc only close
    the window. */
function Say({ title, field, name, writing, off, hint, act, onSay, ...hung }: SayProps) {
  const text = textOf(writing, name)
  const isNothing = text.trim() === ''
  const say = () => {
    if (off !== undefined || isNothing) return
    onSay(text.trim(), () => {
      writing.putAway(name, text)
    })
  }
  return (
    <FieldAsk
      {...hung}
      title={title}
      side="top start"
      width={400}
      answers={(close) => (
        <>
          <Button look="primary" isDisabled={isNothing} off={off} keys="⌘ Enter" onPress={say}>{act}</Button>
          <Button look="quiet" onPress={close}>Cancel</Button>
        </>
      )}
    >
      <div
        className="triage-say"
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || !event.metaKey) return
          event.preventDefault()
          say()
        }}
      >
        <Field
          label={field}
          hideLabel
          lines={2}
          autoFocus
          inputRef={caretAtEnd}
          value={text}
          hint={<Words>{hint}</Words>}
          onChange={(now) => {
            writing.write(name, now)
          }}
        />
      </div>
    </FieldAsk>
  )
}
