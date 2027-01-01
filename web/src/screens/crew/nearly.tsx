import { activeScreen } from '../../parts/panes/active.ts'
import type { ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { when } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { Ms, NearlyUsed } from '../rooms/made-of.ts'
import { useNow } from '../rooms/use-now.ts'
import { atTime, untilDay } from '../rooms/words.ts'
import { around, percent } from '../usage/words.ts'
import { allowanceWords } from './there.ts'

/** Behind "full again" or "waits until": the time for today, and the day for later. */
const again = (at: Ms, now: Ms) => (when(at, now, 'day') === 'Today' ? atTime(at, now) : `${/^tomorrow/.test(untilDay(at, now)) ? '' : 'on '}${untilDay(at, now)}`)

export type GiveControl = (issue: string, label: string, proposed?: string) => ReactNode

interface NearlyProps {
  give?: GiveControl | undefined
  one: NearlyUsed
  crew: readonly Pick<CrewView, 'id' | 'name' | 'portrait'>[]
  /** Gives its issue to the one that is proposed. It asks first. */
  onTakeOver: () => void
  /** Opens the menu that gives the issue to anybody. */
  onSomebodyElse: () => void
  /** Fine as it is. The card goes. */
  onLeave: () => void
  off: string | undefined
}

/** Whose issue would wait, and who could take it over. */
export function Nearly({ one, crew, give, onTakeOver, onSomebodyElse, onLeave, off }: NearlyProps) {
  const now = useNow()
  const card = useGoesAway<HTMLElement>(() => activeScreen().querySelector<HTMLElement>('.crew-list'))
  const { account, used, runs_out, full_again, has, could } = one
  const of = (id: number) => crew.find((agent) => agent.id === id)
  const [holder, other] = [of(has.crew), could ? of(could.crew) : undefined]
  const name = holder?.name ?? 'An agent that isn’t in the crew any more'
  const says = [
    runs_out !== null && runs_out > now ? `At this speed it runs out ${around(runs_out, now)}.` : '',
    full_again === null ? '' : `It is full again ${again(full_again, now)}.`,
  ].filter(Boolean).join(' ')
  const move = other && `Give ${has.issue} to ${other.name}…`
  const title = allowanceWords(one.allowance, account).nearly
  return (
    <section className="nearly" aria-label={title} ref={card}>
      <header>
        <Icon name="away" size={19} color="stuck" />
        <div>
          <h2><Words>{title}</Words></h2>
          {says !== '' && <p>{says}</p>}
        </div>
        <span className="nearly-used">
          <svg aria-hidden="true"><rect width={`${String(Math.max(0, Math.min(100, used)))}%`} height="7" rx="3.5" /></svg>
          <strong>{percent(used)} used</strong>
        </span>
      </header>
      <div className="nearly-who">
        <div className="nearly-line">
          <Portrait name={name} face={holder?.portrait} size={34} silent />
          <div>
            <h3><Words>{`${name} has ${has.issue}, ${has.title}`}</Words></h3>
            <p>
              <Words>{full_again === null ? `If it runs out first, the issue waits.` : `If it runs out first, the issue waits until ${untilDay(full_again, now)}.`}</Words>
            </p>
          </div>
        </div>
        {could && other && (
          <div className="nearly-line">
            <Portrait name={other.name} face={other.portrait} size={34} silent />
            <div>
              <h3><Words>{`${other.name} could take it over`}</Words></h3>
              <p><Words>{`Is free, and has used ${percent(could.used).toLowerCase()} of ${allowanceWords(could.allowance).share}.`}</Words></p>
            </div>
          </div>
        )}
        <div className="nearly-does">
          {other && move && (give ? give(has.issue, move, other.name) : <Button look="primary" off={off} onPress={onTakeOver}>{move}</Button>)}
          {give ? give(has.issue, 'Choose another agent…') : <Button off={off} onPress={onSomebodyElse}>Choose another agent…</Button>}
          <Button look="quiet" off={off} onPress={onLeave}>{`Leave it with ${name}`}</Button>
        </div>
      </div>
      <footer><Words>{`Nothing moves by itself. Until ${account} has room again, ${name} hears only from you.`}</Words></footer>
    </section>
  )
}
