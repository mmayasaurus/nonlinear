import { useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { MayBeOff } from '../../parts/button.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { PageHead } from '../../parts/page-head.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import type { TeamView } from '../../wire/TeamView.ts'
import type { Kept } from './kept.ts'
import './step.css'

export interface TeamStepProps {
  team: Pick<TeamView, 'name'>
}

/** What a page of a team's settings has in it: one column that scrolls. */
export function TeamPage({ place, children }: { place: string; children: ReactNode }) {
  return <div className="settings team-page" data-place={place}><div>{children}</div></div>
}

/** A page of a team's settings with lists and editors of its own. `said`: what VoiceOver hears,
    from `useSaid`. `kept`: what was begun here. What of it has lost its place stands above
    everything else. */
export function TeamStep({ name, width, said, kept, children }: { name: string; width: number; said?: string; kept?: Kept; children: ReactNode }) {
  return (
    <div className="team-step">
      <PageHead title={name} />
      <Scroller label={name} className="team-step-scroll">
        <div style={{ width }}>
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
    something in it isn't saved, so it is open at first. `stays`: why it can't be closed, as in `More`. */
export function MoreOptions({ count, about, isBegun = false, stays, children }: { count: number; about: string; isBegun?: boolean; stays?: string | undefined; children: ReactNode }) {
  const [isOpen, setOpen] = useState(isBegun)
  if (stays !== undefined && !isOpen) setOpen(true)
  return (
    <div className="more-options">
      <MayBeOff
        ref={useGoesAway<HTMLButtonElement>()}
        again
        off={stays}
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
