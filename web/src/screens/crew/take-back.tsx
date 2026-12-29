import { useRef, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { PriorityMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { useClock, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { dayAt } from '../../parts/days.ts'
import { Dialog } from '../../parts/dialog.tsx'
import type { Sending } from '../../parts/drafts.ts'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Title } from '../../parts/title.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { Ms, UndoAll } from '../rooms/made-of.ts'
import { useNow } from '../rooms/use-now.ts'
import { Goes } from '../goes.tsx'
import { counted } from '../said/said.ts'
import { No } from './no.tsx'
import { OwnTime, readOwnTime, type OwnTimeValue } from './own-time.tsx'
import { useRestsForNewWords } from './rests.ts'
import { goesBack, movedOn, whatStays, type Value } from './taken-back.ts'
import { sinceChoices } from './times.ts'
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
  saving: Sending
  /** The numbers of the changes that go back: only those that were shown. */
  onTakeBack: (events: number[]) => void
  onClose: () => void
  returnTo?: ReturnTo | undefined
  off?: string | undefined
}

const OWN = 'own'

/** "Take back what agent-a did", since a time. First it shows everything, and a press does it. */
export function TakeBack({ crew, since, onSince, all, trouble, onAgain, saving: { isSaving, refused }, onTakeBack, onClose, returnTo, off }: TakeBackProps) {
  const now = useNow()
  const [own, setOwn] = useState<OwnTimeValue | null>(null)
  /** Those that somebody has changed since, and that shall go back anyway. */
  const [also, setAlso] = useState<ReadonlySet<number>>(new Set())
  const inside = useRef<HTMLDivElement>(null)
  const { name } = crew
  const back = all?.back ?? []
  const events = [...back.map(({ event }) => event), ...(all?.moved_on ?? []).filter(({ event }) => also.has(event)).map(({ event }) => event)]
  // The yes is about what is shown. Agents go on working, and the list changes with that.
  const { begins, isStill } = useRestsForNewWords(JSON.stringify([since, all]))
  const close = () => {
    if (!isSaving || off !== undefined) onClose()
  }
  const isNothing = all !== undefined && back.length + all.moved_on.length + all.cant.length === 0
  return (
    <Dialog
      isOpen
      width={720}
      title={`Take back what ${name} did`}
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
            again
            onPressStart={begins}
            isPending={isSaving}
            isDisabled={events.length === 0}
            onPress={() => { if (isStill()) onTakeBack(events) }}
          >
            {events.length === 0 ? 'Take back' : `Take back ${counted(events.length, 'change')}`}
          </Button>
        </>
      }
    >
      <div className="take-back" ref={inside} tabIndex={-1}>
        <Since name={name} portrait={crew.portrait} since={since} now={now} own={own} onOwn={setOwn} onSince={onSince} off={off} />
        <div role="status" className="take-back-says">
          {all === undefined && trouble === undefined && <p>{`Looking at what ${name} changed…`}</p>}
          {isNothing && <p>{`${name} has changed nothing since then.`}</p>}
          {all && !isNothing && events.length === 0 && all.moved_on.length === 0 && <p>Nothing of this can go back.</p>}
        </div>
        {trouble !== undefined && all === undefined && (
          <p className="take-back-trouble"><No>{trouble}</No> <Goes to={inside}><Button look="text" off={off} onPress={onAgain}>Look again</Button></Goes></p>
        )}
        {all && back.length > 0 && <GoesBack lines={back} />}
        {all && all.moved_on.length > 0 && (
          <section>
            <h3>{`Somebody has changed it since, ${String(all.moved_on.length)}`} <small>You choose</small></h3>
            <ul className="there-card take-back-moved">
              {all.moved_on.map((one) => {
                const { what, said, keep, back: put } = movedOn(one, name, now)
                return (
                  <li key={one.event}>
                    <span className="take-back-issue">{one.issue}</span>
                    <div>
                      <p><Words>{what}</Words></p>
                      <small><Words>{said}</Words></small>
                    </div>
                    <Segments
                      label={`${what}${one.issue === null ? '' : ` of ${one.issue}`}`}
                      choices={[{ id: 'keep', name: keep }, { id: 'back', name: put }]}
                      value={also.has(one.event) ? 'back' : 'keep'}
                      onChange={(to) => { setAlso(new Set(to === 'back' ? [...also, one.event] : [...also].filter((event) => event !== one.event))) }}
                    />
                  </li>
                )
              })}
            </ul>
          </section>
        )}
        {all && all.cant.length > 0 && <Stays cant={all.cant} />}
        {all && all.left > 0 && <p className="take-back-left">{`${counted(all.left, 'older change')} ${all.left === 1 ? 'doesn’t' : 'don’t'} fit in here. Take these back first, and then look again.`}</p>}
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
  const [asked] = sinceChoices(since + 60 * 60_000)
  // What was chosen stays on the button while the clock goes on.
  const choices = [
    ...(isUsual || !asked ? [] : [{ id: 'asked', name: asked.name }]),
    ...usual.map(({ id, name: said, note }) => ({ id, name: said, note })),
    { id: OWN, name: 'Another time…' },
  ]
  const read = own && readOwnTime(own, 'behind', now)
  const box = useRef<HTMLDivElement>(null)
  return (
    <div className="take-back-since">
      <div ref={box}>
        <Portrait name={name} face={portrait} size={36} silent />
        <span><Words>{`What ${name} changed since`}</Words></span>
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
            isDisabled={!read || !('at' in read)}
            onPress={() => {
              if (!read || !('at' in read)) return
              onSince(read.at)
              onOwn(null)
            }}
          >
            Look since then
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
