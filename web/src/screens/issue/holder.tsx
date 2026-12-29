import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Ago, Lasting, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { restKeys, useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { Menu, MenuItem, MenuSection } from '../../parts/menu.tsx'
import { Ask } from '../../parts/popup.tsx'
import type { IssueView } from '../../wire/IssueView.ts'
import type { StatusView } from '../../wire/StatusView.ts'
import { called } from './happened.ts'
import { Face, useOwnDoing, type People } from './pieces.tsx'
import { isOnItsWay, type Writing } from './props.ts'
import { SavingNote } from './saving.tsx'

interface HolderProps {
  issue: IssueView
  people: People
  /** Those of its team, for their names. */
  statuses: readonly StatusView[]
  writing: Writing
  /** While it is put away: when agents find it again. */
  findsAgain?: string | undefined
  onEndClaim: (whose: string) => void
  onGive: (to: string, from: string | null) => void
}

/** The last one who said that it is finished. */
export function finishedBy({ comments }: IssueView) {
  return comments.findLast(({ kind }) => kind === 'resolution')
}

/** What ending the claim does to the issue. Only work that is in progress goes back: a check
    that ends leaves the issue where it is, and so does work in any other status. */
export function afterTheEnd({ claim, status, status_kind: kind }: IssueView, statuses: readonly StatusView[]): string {
  if (!claim) return ''
  if (claim.kind === 'check') return `The issue stays in ${status}.`
  const todo = statuses.find((one) => one.kind === 'todo')?.name ?? 'To do'
  const where = kind === 'progress' ? `goes back to ${todo}` : `stays in ${status}`
  return `The issue ${where}, and what ${claim.crew} found out stays with it.`
}

/** Why nobody can be given the issue now, where the server would refuse it. */
const ONLY_A_CHECK = 'It can’t be given to anybody: the work is finished and only needs a check.'

/** Who has it, and what you can do about that. */
export function Holder({ issue, people, statuses, writing, findsAgain, onEndClaim, onGive }: HolderProps) {
  const { claim, id, status_kind: kind } = issue
  /** The question that is open: about whose claim, and who is to get the issue instead. */
  const [asks, setAsks] = useState<{ crew: string; since: number; to: string | null } | null>(null)
  const [closed, setClosed] = useState(0)
  // It was asked about one claim. If somebody else has the issue by now, or nobody, the
  // question goes, and it never comes again by itself: a press would end another one's claim.
  if (asks && (asks.crew !== claim?.crew || asks.since !== claim.since)) {
    setAsks(null)
    setClosed(closed + 1)
  }
  useLayoutEffect(() => {
    // Somebody may be pressing a key for what was asked.
    if (closed > 0) restKeys()
  }, [closed])
  const box = useRef<HTMLDivElement>(null)
  /** The whole box. It stays whoever has the issue, and gets the focus when its buttons go. */
  const holder = useRef<HTMLElement>(null)
  /** Whether it was ended or given from here. Then nobody is surprised that the buttons change. */
  const { did, isMine } = useOwnDoing(writing)
  const which = claim ? `${claim.crew} ${String(claim.since)}` : ''
  /** The end of the claim is on its way, or whoever gets the issue. Until the server has
      answered, there is no second one. */
  const isGoing = isOnItsWay(writing, 'claim')
  const close = () => {
    setAsks(null)
  }
  const isOver = ['done', 'canceled', 'duplicate'].includes(kind)
  const others = people.crew.filter(({ name }) => name !== claim?.crew)
  const give = !isOver && kind !== 'needs_check' && others.length > 0 && (
    <Menu
      label={`Give ${id} to`}
      width={330}
      returnTo={() => holder.current}
      button={<Button size="snug" isPending={isGoing}>Give it to…</Button>}
      foot={`It then has ${id} beside what it has already. Whoever isn’t on shift can’t be given anything.`}
    >
      <MenuSection title={`Give ${id} to`}>
        {others.map((one) => (
          <MenuItem
              key={one.name}
              text={one.name}
              icon={<Face of={one.name} people={people} size={24} />}
              right={one.now}
              isDisabled={!one.onShift}
              onAction={() => {
                // Whoever has it would lose it. So that is asked first.
                if (claim) setAsks({ crew: claim.crew, since: claim.since, to: one.name })
                else {
                  did('claim', which)
                  onGive(one.name, null)
                }
              }}
            >
              {one.name}
            </MenuItem>
          ))}
      </MenuSection>
    </Menu>
  )
  const nobody = claim ? 'There is nobody else to give it to.' : 'There is nobody to give it to yet.'
  const why = kind === 'needs_check' ? ONLY_A_CHECK : !isOver && others.length === 0 ? nobody : undefined
  const card = (face: ReactNode, who: string, how: ReactNode, foot: string, acts?: ReactNode, note?: string) => (
    <section ref={holder} tabIndex={-1} className="issue-holder" aria-label={who}>
      <div className="issue-holder-who">
        {face}
        <div>
          <h2>{who}</h2>
          <span className="issue-note">{how}</span>
        </div>
      </div>
      {acts && (
        <Acts key={which} at={box} returnTo={() => holder.current} isOwn={() => isMine(which)}>
          {acts}
        </Acts>
      )}
      {note && <p className="issue-note">{note}</p>}
      <p className="issue-note">{foot}</p>
      <SavingNote place="claim" writing={writing} />
    </section>
  )

  // The same box whoever has it, so that it can keep the focus: a question stands beside it
  // only while somebody has the issue.
  const alone = (...of: Parameters<typeof card>) => <>{card(...of)}</>

  if (claim) {
    const { crew, since, last_heard: heard } = claim
    const to = asks?.to ?? null
    return (
      <>
        {card(
          <Face of={crew} people={people} size={44} />,
          claim.kind === 'check' ? `${crew} is checking this` : `${crew} has this`,
          <>
            For <Lasting since={since} />,<br />
            heard from <Ago at={heard} short />
          </>,
          `If ${crew} goes quiet for 30 minutes, the claim ends by itself and its notes stay here.`,
          <>
            <Button
              size="snug"
              isPending={isGoing}
              onPress={() => {
                setAsks({ crew, since, to: null })
              }}
            >
              End claim
            </Button>
            {give}
          </>,
          why,
        )}
        <Ask
          title={to === null ? `End ${crew}’s claim?` : `Give it to ${to}, and end ${crew}’s claim?`}
          about={id}
          anchor={box}
          isOpen={asks !== null}
          onClose={close}
          returnTo={() => holder.current}
          side="bottom end"
          width={300}
          answers={
            <>
              <Button
                look="primary"
                isPending={isGoing}
                onPress={() => {
                  close()
                  did('claim', which)
                  if (to === null) onEndClaim(crew)
                  else onGive(to, crew)
                }}
              >
                {to === null ? 'End the claim' : `Give it to ${to}`}
              </Button>
              <Button onPress={close}>Leave it</Button>
            </>
          }
        >
          {to === null ? afterTheEnd(issue, statuses) : `What ${crew} found out stays with it.`} {crew} is told at its next step.
        </Ask>
      </>
    )
  }

  const last = finishedBy(issue)
  if (kind === 'needs_check' && issue.owner_accepts && last) {
    return alone(
      <Face of={last.author} people={people} size={44} />,
      `${called(last.author)} did this`,
      <>
        It waits for you
        <br />
        since <When at={last.at} form="on" />
      </>,
      'Nobody has it now. If you send it back, it goes to To do with your words, for whoever takes it next.',
    )
  }
  const empty = (
    <span className="issue-nobody">
      <Icon name="nobody" size={26} />
    </span>
  )
  if (isOver) return alone(empty, 'Nobody has it', 'It is over', 'To work on it again, give it another status first.')
  if (kind === 'needs_check') {
    return alone(empty, 'Nobody has it', 'It waits for a check', 'An agent that didn’t work on it finds it when it asks what it could do.', undefined, why)
  }
  if (findsAgain !== undefined) return alone(empty, 'Nobody has it', 'No agent is offered it now', findsAgain, give || undefined, why)
  return alone(empty, 'Nobody has it', 'An agent can claim it', 'Agents find it when they ask what they could do. Only one of them can have it.', give || undefined, why)
}

/** The buttons of whoever has it now. When that changes they go, and the box around them gets
    the focus, so that the next key isn't for a button that means something else. */
function Acts({ at, returnTo, isOwn, children }: { at: RefObject<HTMLDivElement | null>; returnTo: ReturnTo; isOwn: () => boolean; children: ReactNode }) {
  const goes = useGoesAway<HTMLDivElement>(returnTo, isOwn)
  return (
    <div ref={goes} className="issue-goes">
      <div ref={at} className="issue-holder-acts">
        {children}
      </div>
    </div>
  )
}
