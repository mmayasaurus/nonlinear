import { useRef, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Ago, Lasting, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Menu, MenuItem, MenuSection } from '../../parts/menu.tsx'
import { Ask } from '../../parts/popup.tsx'
import type { IssueView } from '../../wire/IssueView.ts'
import { called } from './happened.ts'
import { Face, type People } from './pieces.tsx'
import type { CrewNow, Writing } from './props.ts'
import { SavingNote } from './saving.tsx'

interface HolderProps {
  issue: IssueView
  people: People
  writing: Writing
  onEndClaim: () => void
  onGive: (to: string) => void
}

/** The last one who said that it is finished. */
export function finishedBy({ comments }: IssueView) {
  return comments.findLast(({ kind }) => kind === 'resolution')
}

/** Who has it, and what you can do about that. */
export function Holder({ issue, people, writing, onEndClaim, onGive }: HolderProps) {
  const { claim, id, status_kind: kind } = issue
  const [asks, setAsks] = useState<'end' | CrewNow | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const close = () => {
    setAsks(null)
  }
  const isOver = ['done', 'canceled', 'duplicate'].includes(kind)
  const give = !isOver && (
    <Menu
      label={`Give ${id} to`}
      width={330}
      button={<Button size="snug">Give it to…</Button>}
      foot={`It then has ${id} beside what it has already. Whoever isn’t on shift can’t be given anything.`}
    >
      <MenuSection title={`Give ${id} to`}>
        {people.crew
          .filter(({ name }) => name !== claim?.crew)
          .map((one) => (
            <MenuItem
              key={one.name}
              text={one.name}
              icon={<Face of={one.name} people={people} size={24} />}
              right={one.now}
              isDisabled={!one.onShift}
              onAction={() => {
                // Whoever has it would lose it. So that is asked first.
                if (claim) setAsks(one)
                else onGive(one.name)
              }}
            >
              {one.name}
            </MenuItem>
          ))}
      </MenuSection>
    </Menu>
  )
  const card = (face: ReactNode, who: string, how: ReactNode, foot: string, acts?: ReactNode) => (
    <section className="issue-holder" aria-label={who}>
      <div className="issue-holder-who">
        {face}
        <div>
          <h2>{who}</h2>
          <span className="issue-note">{how}</span>
        </div>
      </div>
      {acts && (
        <div className="issue-holder-acts" ref={box}>
          {acts}
        </div>
      )}
      <p className="issue-note">{foot}</p>
      <SavingNote place="claim" writing={writing} />
    </section>
  )

  if (claim) {
    const { crew, since, last_heard: heard } = claim
    const to = asks !== null && asks !== 'end' ? asks.name : null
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
              onPress={() => {
                setAsks('end')
              }}
            >
              End claim
            </Button>
            {give}
          </>,
        )}
        <Ask
          title={to === null ? `End ${crew}’s claim?` : `Give it to ${to}, and end ${crew}’s claim?`}
          about={id}
          anchor={box}
          isOpen={asks !== null}
          onClose={close}
          side="bottom end"
          width={300}
          answers={
            <>
              <Button
                look="primary"
                onPress={() => {
                  close()
                  if (to === null) onEndClaim()
                  else onGive(to)
                }}
              >
                {to === null ? 'End the claim' : `Give it to ${to}`}
              </Button>
              <Button onPress={close}>Leave it</Button>
            </>
          }
        >
          {to === null ? 'The issue goes back to To do, and what' : 'What'} {crew} found out stays with it. {crew} is told at its next step.
        </Ask>
      </>
    )
  }

  const last = finishedBy(issue)
  if (kind === 'needs_check' && issue.owner_accepts && last) {
    return card(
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
  const nobody = (
    <span className="issue-nobody">
      <Icon name="nobody" size={26} />
    </span>
  )
  if (isOver) return card(nobody, 'Nobody has it', 'It is over', 'To work on it again, give it another status first.')
  if (kind === 'needs_check') {
    return card(nobody, 'Nobody has it', 'It waits for a check', 'An agent that didn’t work on it finds it when it asks what it could do.', give)
  }
  return card(nobody, 'Nobody has it', 'An agent can claim it', 'Agents find it when they ask what they could do. Only one of them can have it.', give)
}
