import { Icon } from '../../icons/icon.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import type { Sending } from '../../parts/drafts.ts'
import { useNextLine } from '../../parts/lines.ts'
import { few } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Title } from '../../parts/title.tsx'
import { useGoesOn } from '../panes/goes-on.ts'
import type { LeadSaving } from './changed.tsx'
import { Bar, Sheet, SheetHead, Tell } from './frame.tsx'
import type { Doer, GoalView, PieceView, PlanView } from './made-of.ts'
import { waves, widest } from './waves.ts'
import { FaceOf, nameOf, type Everybody } from './who.tsx'
import { stepsOf, type LeadName } from './words.ts'

/** Where the answer to each of these is told, in `saving`. */
export const LOOK = 'look at the plan'
export const whoPlace = (piece: string) => `who ${piece}`

interface PlanWaitsProps extends Everybody {
  goal: GoalView
  plan: PlanView
  lead: LeadName
  face: string | null
  saving: LeadSaving
  off: string | undefined
  /** Somebody else does it. `from`: who it was when it was picked. `then`: the server has answered,
      whatever it said. */
  onWho: (piece: string, from: Doer, to: Doer, then: () => void) => void
  /** Puts the beginning of a message into the line of the chat, and leads there: `writeInto`, and
      then `goToLine(onTalk)`, because a small window has no line beside this. Nothing is sent. */
  onWrite: (words: string) => void
  /** Brings up the window of the Mac in which the yes is given. This page starts nobody. */
  onLook: () => void
  /** Leads to where somebody new comes into the crew. */
  onAdd: () => void
  onNotNow: () => void
  onTalk: () => void
}

/** What the orchestrator proposes. None of it is an issue yet. */
export function PlanWaits(props: PlanWaitsProps) {
  return <One key={props.goal.id} {...props} />
}

function One({ goal, plan, lead, face, crew, ownerName, saving, off, onWho, onWrite, onLook, onAdd, onNotNow, onTalk }: PlanWaitsProps) {
  const list = useNextLine()
  const all = waves(plan.pieces, plan.at_once)
  const count = plan.pieces.length
  /** Whoever begins: each does one step at a time, and so many at most at once. */
  const first = [...new Set(all[0]?.pieces.flatMap(({ who }) => (who === 'owner' ? [] : nameOf(who, crew))))].slice(0, plan.at_once ?? undefined)
  // More could be done side by side than there are agents.
  const isFew = crew.length > 0 && crew.length < Math.min(widest(all), plan.at_once ?? Infinity)
  const { least } = plan
  return (
    <Sheet
      bar={
        <Bar
          no={<Refused what="It didn’t open.">{saving[LOOK]?.refused}</Refused>}
          actions={
            <>
              <Button onPress={onNotNow}>Not now</Button>
              <Button look="primary" icon="list" isPending={saving[LOOK]?.isSaving ?? false} off={off} onPress={onLook}>Look at it and start</Button>
            </>
          }
        >
          <p>
            <strong>Nothing has started.</strong>{' '}
            <Words>
              {isFew && first.length > 0
                ? `With your yes, ${few(first)} ${first.length === 1 ? 'begins' : 'begin'}.`
                : `With your yes ${lead.name} makes ${count === 1 ? 'this issue' : `these ${String(count)} issues`}${first.length === 0 ? '' : ` and starts ${few(first)}`}.`}
            </Words>
          </p>
          <p>
            {plan.costs_money ? <strong>Some of it costs money beyond your plans.</strong> : 'It uses your plans, never money.'}
            {least && !isFew && <span className="lead-least"><Words>{` ${least.account} has the least left: ${String(least.left)}% of ${least.window}.`}</Words></span>}
          </p>
        </Bar>
      }
    >
      <SheetHead {...{ lead, face, onTalk }} over={<Words>{`${lead.start}’s plan, ${stepsOf(count)}`}</Words>} title={goal.text} />
      {isFew ? (
        <Tell mark={<Icon name="crew" size={22} color="acc" />} action={<Button icon="plus" onPress={onAdd}>Add an agent…</Button>}>
          <strong>{crew.length === 1 ? 'Your crew can do 1 step at a time.' : `Your crew can do ${String(crew.length)} steps at once.`}</strong> That works too. It only takes longer.
        </Tell>
      ) : <Tell />}
      <ul ref={list} className="lead-flat" aria-label="The plan">
        {all.flatMap(({ title: wave, sub, pieces }, i) => [
          <li key={`wave ${String(i)}`} className="lead-group"><h3>{wave} <small>{sub}</small></h3></li>,
          ...pieces.map((piece, at) => (
            <Step
              key={piece.key}
              piece={piece}
              ends={[at === 0, at === pieces.length - 1]}
              {...{ crew, ownerName, off, onWho, onWrite }}
              sending={saving[whoPlace(piece.key)]}
            />
          )),
        ])}
      </ul>
      <span><Button icon="plus" onPress={() => { onWrite('Add a step: ') }}>Add a step</Button></span>
    </Sheet>
  )
}

interface StepProps extends Pick<PlanWaitsProps, 'crew' | 'ownerName' | 'off' | 'onWho' | 'onWrite'> {
  piece: PieceView & { number: number }
  /** Whether it is the first and the last one of its group. */
  ends: readonly [boolean, boolean]
  sending: Sending | undefined
}

function Step({ piece: { key, title, number, done_means: means, who }, ends: [isFirst, isLast], crew, ownerName, sending, off, onWho, onWrite }: StepProps) {
  const { now, sent } = useGoesOn<Doer>(who)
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
          choices={[
            ...crew.map(({ id, name, strengths }) => ({ id, name, icon: <FaceOf who={id} {...{ crew, ownerName }} size={22} />, ...(strengths.trim() !== '' && { note: strengths }) })),
            { id: 'owner', name: 'You', icon: <FaceOf who="owner" {...{ crew, ownerName }} size={22} /> },
          ]}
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
