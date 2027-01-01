import { useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { MayBeOff } from '../../parts/button.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { PageHead, type PageTab } from '../../parts/page-head.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import type { TeamView } from '../../wire/TeamView.ts'
import type { Kept } from './kept.ts'
import './step.css'

export interface TeamStepProps {
  team: Pick<TeamView, 'name'>
  /** The pages of the team's settings. This one is a step behind the first. */
  tabs: readonly PageTab[]
}

/** A page one step behind "General" in the settings of a team. The first of the `tabs` leads
    back there. `said`: what VoiceOver hears, from `useSaid`. `kept`: what was begun here. What of
    it has lost its place stands above everything else. */
export function TeamStep({ team, tabs, page, name, width, said, kept, children }: TeamStepProps & { page?: string | undefined; name: string; width: number; said?: string; kept?: Kept; children: ReactNode }) {
  const [first] = tabs
  return (
    <div className="team-step">
      <PageHead title={`${team.name} settings`} tabs={tabs} {...(first && { page: page ?? first.id })} />
      <Scroller label={name} className="team-step-scroll">
        <div style={{ width }}>
          {!page && <div className="team-step-way">
            {first && (
              <>
                <TextLink href={first.href}>{first.name}</TextLink>
                <Icon name="chevron" size={14} color="mut" />
              </>
            )}
            <h2><Words>{name}</Words></h2>
          </div>}
          {said !== undefined && <p className="unseen team-step-said" role="status">{said}</p>}
          {kept && (
            <YouWereWriting
              {...kept}
              write={(key, text) => {
                kept.write(key, text, kept.drafts[key]?.from ?? '')
              }}
            />
          )}
          {children}
        </div>
      </Scroller>
    </div>
  )
}

/** What hardly anybody needs, folded. `count`: how many things there are to set in it. `isBegun`:
    something in it isn't saved, so it is open at first. */
export function MoreOptions({ count, about, isBegun = false, children }: { count: number; about: string; isBegun?: boolean; children: ReactNode }) {
  const [isOpen, setOpen] = useState(isBegun)
  return (
    <div className="more-options">
      <MayBeOff
        ref={useGoesAway<HTMLButtonElement>()}
        again
        className="more-options-button"
        aria-expanded={isOpen}
        onPress={() => {
          setOpen(!isOpen)
        }}
      >
        <span className="more-options-caret"><Icon name="chevron" size={14} color="mut" /></span>
        <strong>More options</strong>
        <span>{count}</span>
        <span>{about}</span>
      </MayBeOff>
      {isOpen && <div className="more-options-inside">{children}</div>}
    </div>
  )
}
