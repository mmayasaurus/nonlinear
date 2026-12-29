import { Portrait } from '../../icons/portraits.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import type { Sending } from '../../parts/drafts.ts'
import { useNextLine } from '../../parts/lines.ts'
import { few } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Title } from '../../parts/title.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import { useGoesOn } from '../panes/goes-on.ts'
import type { LeadSaving } from './changed.tsx'
import { Bar, Sheet, SheetHead } from './frame.tsx'
import type { GoalView, PieceView, PlanView } from './made-of.ts'
import { stepsOf, type LeadName } from './words.ts'
import { waves } from './waves.ts'

/** Where the answer to each of these is told, in `saving`. */
export const LOOK = 'look at the plan'
export const whoPlace = (piece: string) => `who ${piece}`

interface PlanWaitsProps {
  goal: GoalView
  plan: PlanView
  lead: LeadName
  face: string | null
  crew: readonly CrewView[]
  saving: LeadSaving
  off: string | undefined
  /** Somebody else does it. `from`: who it was when it was picked. `then`: the server has answered,
      whatever it said. */
  onWho: (piece: string, from: number, to: number, then: () => void) => void
  /** Puts the beginning of a message into the line of the chat, and leads there: `writeInto`, and
      then `goToLine(onTalk)`, because a small window has no line beside this. Nothing is sent. */
  onWrite: (words: string) => void
  /** Brings up the window of the Mac in which the yes is given. This page starts nobody. */
  onLook: () => void
  onNotNow: () => void
  onTalk: () => void
}

/** What the orchestrator proposes. None of it is an issue yet. */
export function PlanWaits(props: PlanWaitsProps) {
  return <One key={props.goal.id} {...props} />
}

function One({ goal, plan, lead, face, crew, saving, off, onWho, onWrite, onLook, onNotNow, onTalk }: PlanWaitsProps) {
  const list = useNextLine()
  const all = waves(plan.pieces, plan.at_once)
  const count = plan.pieces.length
  const nameOf = (id: number) => crew.find((one) => one.id === id)?.name ?? 'somebody who isn’t in the crew'
  const first = [...new Set(all[0]?.pieces.slice(0, plan.at_once ?? undefined).map(({ who }) => nameOf(who)))]
  const { least } = plan
  return (
    <Sheet
      bar={
        <Bar
          no={<Refused what="It didn’t open.">{saving[LOOK]?.refused}</Refused>}
          actions={
            <>
              <Button onPress={onNotNow}>Not now</Button>
              <Button look="primary" icon="check" isPending={saving[LOOK]?.isSaving ?? false} off={off} onPress={onLook}>Look at it and start</Button>
            </>
          }
        >
          <p>
            <strong>Nothing has started.</strong>{' '}
            <Words>{`With your yes ${lead.name} makes ${count === 1 ? 'this issue' : `these ${String(count)} issues`} and starts ${few(first)}.`}</Words>
          </p>
          <p>
            {plan.costs_money ? <strong>Some of it costs money beyond your plans.</strong> : 'It uses your plans, never money.'}
            {least && <Words>{` ${least.account} has the least left: ${String(least.left)}% of ${least.window}.`}</Words>}
          </p>
        </Bar>
      }
    >
      <SheetHead {...{ lead, face, onTalk }} over={<Words>{`${lead.start}’s plan, ${stepsOf(count)}`}</Words>} title={goal.text} />
      <ul ref={list} className="lead-flat" aria-label="The plan">
        {all.flatMap(({ title: wave, sub, pieces }, i) => [
          <li key={`wave ${String(i)}`} className="lead-group"><h3>{wave} <small>{sub}</small></h3></li>,
          ...pieces.map((piece, at) => (
            <Step
              key={piece.key}
              piece={piece}
              ends={[at === 0, at === pieces.length - 1]}
              {...{ crew, off, onWho, onWrite }}
              sending={saving[whoPlace(piece.key)]}
            />
          )),
        ])}
      </ul>
      <span><Button icon="plus" onPress={() => { onWrite('Add a step: ') }}>Add a step</Button></span>
    </Sheet>
  )
}

interface StepProps extends Pick<PlanWaitsProps, 'crew' | 'off' | 'onWho' | 'onWrite'> {
  piece: PieceView & { number: number }
  /** Whether it is the first and the last one of its group. */
  ends: readonly [boolean, boolean]
  sending: Sending | undefined
}

function Step({ piece: { key, title, number, done_means: means, who }, ends: [isFirst, isLast], crew, sending, off, onWho, onWrite }: StepProps) {
  const { now, sent } = useGoesOn(who)
  const step = `step ${String(number)}, “${title}”`
  return (
    <li data-key={key} className="lead-piece" data-first={isFirst || undefined} data-last={isLast || undefined}>
      <span className="lead-piece-number">{number}</span>
      <div className="lead-piece-words">
        <strong><Title>{title}</Title></strong>
        {means.length > 0 && <p><Words>{`Proven when: ${means.join('; ')}`}</Words></p>}
        <Refused what="Not changed.">{sending?.refused}</Refused>
      </div>
      <div className="lead-piece-who">
        <Picker
          label={`Who does ${step}`}
          look="field"
          size="medium"
          none="Nobody yet"
          off={off}
          search={crew.length > 8 ? 'Find somebody' : undefined}
          choices={crew.map(({ id, name, portrait, strengths }) => ({ id, name, icon: <Portrait name={name} face={portrait} size={22} silent />, ...(strengths.trim() !== '' && { note: strengths }) }))}
          value={now}
          onChange={(to) => { if (to !== now) onWho(key, now, to, sent(to)) }}
        />
      </div>
      <span className="lead-piece-more">
        <Menu label={`More about ${step}`} width={240} button={<IconButton icon="more" label={`More about ${step}`} size={28} />}>
          <MenuItem icon="write" onAction={() => { onWrite(`Change ${step}: `) }}>Change this step…</MenuItem>
          <MenuItem icon="close" onAction={() => { onWrite(`Leave out ${step}.`) }}>Leave it out…</MenuItem>
        </Menu>
      </span>
    </li>
  )
}
