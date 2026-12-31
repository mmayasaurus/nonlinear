import { useRef, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { PriorityMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { useClock, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { dayAt } from '../../parts/days.ts'
import { Dialog } from '../../parts/dialog.tsx'
import { letGoOfNo, type Sending } from '../../parts/drafts.ts'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Title } from '../../parts/title.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { Ms, UndoAll } from '../rooms/made-of.ts'
import { useNow } from '../rooms/use-now.ts'
import { pastInWords } from '../history/past.ts'
import { Goes } from '../goes.tsx'
import { counted } from '../said/said.ts'
import { No } from './no.tsx'
import { OwnTime, readOwnTime, type OwnTimeValue } from './own-time.tsx'
import { useRestsForNewWords } from './rests.ts'
import { goesBack, movedOn, whatStays, type Value } from './taken-back.ts'
import { sinceChoices, sinceSaid } from './times.ts'
import './there.css'

export interface TakeBackProps {
  crew: Pick<CrewView, 'name' | 'portrait'>
  since: Ms
  /** Another time was chosen. Ask the server again, and give `all` as nothing until it answers. */
  onSince: (since: Ms) => void
  /** What the server says would happen, for exactly this `since`. Nothing while it looks. */
  all: UndoAll | undefined
  /** Why it couldn't look. */
  trouble?: string | undefined
  /** Looks again. */
  onAgain: () => void
  onOlder?: () => void
  onNewest?: (() => void) | undefined
  saving: Sending
  /** The numbers of the changes that go back: only those that were shown. */
  onTakeBack: (events: number[]) => void
  onClose: () => void
  returnTo?: ReturnTo | undefined
  off?: string | undefined
}

const OWN = 'own'

/** Show the changes first. Only a press on Undo takes them back. */
export function TakeBack({ crew, since, onSince, all, trouble, onAgain, onOlder, onNewest, saving, onTakeBack, onClose, returnTo, off }: TakeBackProps) {
  const { isSaving, refused } = saving
  const now = useNow()
  const [own, setOwn] = useState<OwnTimeValue | null>(null)
  /** Those that somebody has changed since, and that shall go back anyway. */
  const [also, setAlso] = useState<ReadonlySet<number>>(new Set())
  const [last, setLast] = useState(all)
  if (last !== all) {
    setLast(all)
    setAlso(new Set(all?.moved_on.map(({ event }) => event).filter((event) => also.has(event))))
  }
  const inside = useRef<HTMLDivElement>(null)
  const { name } = crew
  const back = all?.back ?? []
  // Undo takes a whole call back. Its fields and shapes share one choice.
  const choices = new Map<number, UndoAll['moved_on']>()
  for (const one of all?.moved_on ?? []) {
    const group = choices.get(one.event)
    if (group) group.push(one)
    else choices.set(one.event, [one])
  }
  const events = [...back.map(({ event }) => event), ...[...choices.keys()].filter((event) => also.has(event))]
  // The yes is about what is shown. Agents go on working, and the list changes with that.
  const { begins, isStill } = useRestsForNewWords(JSON.stringify([since, all, events]))
  const close = () => {
    if (isSaving && off === undefined) return
    letGoOfNo(saving)
    onClose()
  }
  const isNothing = all !== undefined && back.length + all.moved_on.length + all.cant.length === 0
  return (
    <Dialog
      isOpen
      width={720}
      title={`Undo changes by ${name}`}
      onClose={close}
      {...(returnTo && { returnTo })}
      note={refused !== undefined && !isSaving ? <No>{refused}</No> : <><strong>Nothing is changed yet.</strong> Afterwards one Undo puts all of it back.</>}
      actions={
        <>
          <Button onPress={close}>Cancel</Button>
          <Button
            look="primary"
            icon="undo"
            off={off}
            onPressStart={begins}
            isPending={isSaving}
            isDisabled={events.length === 0 || own !== null}
            onPress={() => { if (isStill()) onTakeBack(events) }}
          >
            {events.length === 0 ? 'Undo changes' : `Undo ${counted(events.length, 'change')}`}
          </Button>
        </>
      }
    >
      <div className="take-back" ref={inside} tabIndex={-1}>
        <Since name={name} portrait={crew.portrait} since={since} now={now} own={own} onOwn={setOwn} onSince={onSince} off={off} />
        {onNewest && <Button look="text" isDisabled={isSaving} onPress={onNewest}>Back to newest</Button>}
        <div role="status" className="take-back-says">
          {all === undefined && trouble === undefined && <p>{`Looking at what ${name} changed…`}</p>}
          {isNothing && <p>{`${name} has changed nothing since then.`}</p>}
          {all && !isNothing && events.length === 0 && all.moved_on.length === 0 && <p>None of these changes can be undone.</p>}
        </div>
        {trouble !== undefined && all === undefined && (
          <p className="take-back-trouble"><No>{trouble}</No> <Goes to={inside}><Button look="text" off={off} onPress={onAgain}>Check again</Button></Goes></p>
        )}
        {all && back.length > 0 && <GoesBack lines={back} />}
        {all && all.moved_on.length > 0 && (
          <section>
            <h3>{`Changed again since then, ${String(choices.size)}`} <small>You choose</small></h3>
            <ul className="there-card take-back-moved">
              {[...choices].map(([event, group]) => {
                const first = group[0]
                if (!first) return null
                const { what, keep, back: put } = movedOn(first, name, now)
                const several = group.length > 1
                return (
                  <li key={event}>
                    <span className="take-back-issue">{first.issue}</span>
                    <div>
                      {group.map((one, index) => {
                        const words = movedOn(one, name, now)
                        return <div key={index}>
                          <p><Words>{one.changed.field === null ? one.changed.what : words.what}</Words></p>
                          <small><Words>{words.said}</Words></small>
                        </div>
                      })}
                      {(several || first.together) && <p>These changes go back together.</p>}
                      {first.together?.map((line) => (
                        <p key={line.event}><Words>{[line.issue, pastInWords(line)].filter(Boolean).join(' · ')}</Words></p>
                      ))}
                    </div>
                    <Segments
                      label={`${several ? 'Changes' : what}${first.issue === null ? '' : ` of ${first.issue}`}`}
                      choices={[{ id: 'keep', name: several ? 'Keep changes' : keep }, { id: 'back', name: several ? 'Restore changes' : put }]}
                      value={also.has(event) ? 'back' : 'keep'}
                      onChange={(to) => {
                        saving.changed?.()
                        setAlso(new Set(to === 'back' ? [...also, event] : [...also].filter((id) => id !== event)))
                      }}
                    />
                  </li>
                )
              })}
            </ul>
          </section>
        )}
        {all && all.cant.length > 0 && <Stays cant={all.cant} />}
        {all && all.left > 0 && <p className="take-back-left">
          {counted(all.left, 'older change')} {onOlder && <Button look="text" isDisabled={isSaving} onPress={onOlder}>Show older changes</Button>}
        </p>}
      </div>
    </Dialog>
  )
}

interface SinceProps {
  name: string
  portrait: string | null
  since: Ms
  now: Ms
  own: OwnTimeValue | null
  onOwn: (own: OwnTimeValue | null) => void
  onSince: (since: Ms) => void
  off: string | undefined
}

function Since({ name, portrait, since, now, own, onOwn, onSince, off }: SinceProps) {
  const usual = sinceChoices(now)
  const isUsual = usual.some(({ at }) => at === since)
  // What was chosen stays on the button while the clock goes on.
  const choices = [
    ...(isUsual ? [] : [{ id: 'asked', name: sinceSaid(since, now) }]),
    ...usual.map(({ id, name: said, note }) => ({ id, name: said, note })),
    { id: OWN, name: 'Another time…' },
  ]
  const read = own && readOwnTime(own, 'behind', now)
  const box = useRef<HTMLDivElement>(null)
  return (
    <div className="take-back-since">
      <div ref={box}>
        <Portrait name={name} face={portrait} size={36} silent />
        <span><Words>{`Changes by ${name} since`}</Words></span>
        <Picker
          label="Since when"
          icon="away"
          none="Another time…"
          caret
          off={off}
          choices={choices}
          value={own ? OWN : (usual.find(({ at }) => at === since)?.id ?? 'asked')}
          onChange={(id) => {
            if (id === OWN) {
              onOwn({ day: dayAt(now), text: '' })
              return
            }
            onOwn(null)
            const one = usual.find((choice) => choice.id === id)
            if (one) onSince(one.at)
          }}
        />
      </div>
      {own && (
        <Own returnTo={() => box.current?.querySelector('button')}>
          <OwnTime value={own} onChange={onOwn} read={read} />
          <Button
            off={off}
            isDisabled={!read || !('at' in read)}
            onPress={() => {
              if (!read || !('at' in read)) return
              onSince(read.at)
              onOwn(null)
            }}
          >
            Show changes
          </Button>
        </Own>
      )}
    </div>
  )
}

/** Goes once a time was chosen, and the focus goes to where that stands from then on. */
function Own({ returnTo, children }: { returnTo: ReturnTo; children: ReactNode }) {
  return <div ref={useGoesAway<HTMLDivElement>(returnTo)} className="take-back-own">{children}</div>
}

function GoesBack({ lines }: { lines: UndoAll['back'] }) {
  const today = useClock(dayAt)
  return (
    <section>
      <h3>{`Goes back, ${String(lines.length)}`} <small>As it is now, and as it will be</small></h3>
      <ul className="there-card take-back-goes">
        {lines.map((line) => {
          const { what, now, then } = goesBack(line, today)
          return (
            <li key={line.event}>
              <span className="take-back-issue">{line.issue}</span>
              <span className="take-back-what"><Title lines={1}>{what}</Title></span>
              <span className="take-back-both">
                <OneValue value={now} />
                <Icon name="chevron" size={12} color="mut" />
                <span className="unseen">, then </span>
                <strong><OneValue value={then} /></strong>
              </span>
              <small><When at={line.at} /></small>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function OneValue({ value: { words, priority } }: { value: Value }) {
  return (
    <span className="take-back-value">
      {priority !== undefined && <PriorityMark level={priority} size={15} silent />}
      <Title lines={1}>{words}</Title>
    </span>
  )
}

function Stays({ cant }: Pick<UndoAll, 'cant'>) {
  const lines = whatStays(cant)
  const reasons = new Set(lines.map(({ why }) => why))
  // One reason for all of them stands once, above.
  const [only] = reasons.size === 1 ? reasons : []
  return (
    <section>
      <h3>{`Stays as it is, ${String(lines.length)}`} {only !== undefined && <small><Words>{only.replace(/\.$/, '')}</Words></small>}</h3>
      <ul className="take-back-stays">
        {lines.map(({ key, issue, said, why }) => (
          <li key={key}>
            <span className="take-back-issue">{issue}</span>
            <span><Words>{only === undefined ? `${said}. ${why}` : said}</Words></span>
          </li>
        ))}
      </ul>
    </section>
  )
}
