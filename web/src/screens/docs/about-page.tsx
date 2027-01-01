import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { dayInWords, useClock, When } from '../../parts/ago.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { DayPick } from '../../parts/day-pick.tsx'
import { dayAt } from '../../parts/days.ts'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { Leads } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Title } from '../../parts/title.tsx'
import { Problem, useSending } from '../panes/sending.tsx'
import { Refused } from '../said/refused.tsx'
import { untilOf, type GoodFor } from './check.tsx'
import type { AboutPage, PageChanges, PageView } from './made-of.ts'
import { accessInWords, accessOf } from './share.tsx'
import { versionInWords, whoIs } from './words.ts'

/** So many of the versions stand here. "See all" has the others. */
const MOST = 2
/** The choice that isn't the name of an agent. */
const NOBODY = ' nobody'

export interface AboutProps extends Pick<PageChanges, 'onOwner' | 'onCheck'> {
  notes?: ReactNode
  page: PageView
  about: AboutPage | undefined
  /** Why that couldn't be loaded. */
  notLoaded?: string | undefined
  /** Who can look after a page, besides the owner: the names of the crew. */
  crew: readonly string[]
  ownerName: string
  faceOf: (name: string) => string | null
  /** What it is: a page, or a note in a folder. */
  what: 'page' | 'note'
  onVersions: () => void
  /** Opens "Share…". */
  onShare: () => void
  /** The button in the column itself. It is only there where the column covers its other one. */
  onClose: () => void
  closeRef: Ref<HTMLButtonElement>
  /** Where the focus goes with the column, if the page goes or another one is opened from here. */
  returnTo: ReturnTo
  off?: string | undefined
}

/** What else there is to know about a page: who has it open, whose it is and until when it is
    good, what has a link to it, and what became of it. It stands beside the page until its button
    is pressed again. */
export function About({ page, notes, about, notLoaded, crew, ownerName, faceOf, what, onVersions, onShare, onClose, closeRef, returnTo, onOwner, onCheck, off }: AboutProps) {
  const face = (name: string, size: number) => <Portrait name={name === 'owner' ? ownerName : name} face={faceOf(name)} owner={name === 'owner'} size={size} silent />
  const owner = usePicked(page.owner, (to) => onOwner(page.id, to))
  const until = usePicked<string | null | undefined>(typeof page.checked === 'object' && 'until' in page.checked ? page.checked.until : undefined, (to) => onCheck(page.id, to ?? null, ''))
  const box = useGoesAway<HTMLElement>(returnTo)
  const problem = owner.problem ?? until.problem
  return (
    <aside ref={box} className="docs-about" aria-label={`About this ${what}`} aria-busy={about === undefined && notLoaded === undefined}>
      <Scroller label={`About this ${what}`} className="docs-about-scroll">
        <span className="docs-about-close">
          <IconButton ref={closeRef} icon="close" iconSize={17} label="Close this column" onPress={onClose} />
        </span>
        {notes}
        {page.here.length > 0 && (
          <Section name="Here now">
            {page.here.map(({ name, doing }) => (
              <li key={name} className="docs-about-who">
                {face(name, 26)}
                <span>
                  <strong><Words>{whoIs(name)}</Words></strong>
                  {doing !== null && <small><Words>{doing}</Words></small>}
                </span>
              </li>
            ))}
          </Section>
        )}
        <Section name={what === 'page' ? 'This page' : 'This note'} isClose>
          <Fact name="Owner">
            {/* Beside the button and not in it: the owner's mark is a letter, and that would be read as a
                part of what the button says. */}
            {owner.value === 'owner' && face('owner', 20)}
            <Picker<string>
              label="Owner"
              look="plain"
              caret
              side="bottom end"
              off={off}
              none="No owner"
              value={owner.value ?? NOBODY}
              choices={[
                { id: 'owner', name: 'You' },
                ...crew.map((name) => ({ id: name, name, icon: face(name, 20) })),
                { id: NOBODY, name: 'No owner', icon: 'nobody' },
              ]}
              onChange={(to) => {
                owner.pick(to === NOBODY ? null : to)
              }}
            />
          </Fact>
          <Fact name="Checked">
            <strong>{page.checked_at === null ? 'Not yet' : <When at={page.checked_at} form="line" />}</strong>
          </Fact>
          <Fact name="Review by">
            <GoodUntil value={until.value} onPick={until.pick} off={off} />
          </Fact>
          <Fact name="Your agents">
            <Button look="text" label={`Your agents: ${accessInWords(accessOf(page))}. Share…`} onPress={onShare}>{`${accessInWords(accessOf(page))} · Share…`}</Button>
          </Fact>
          {problem !== undefined && <li><Refused what="Nothing was changed.">{problem}</Refused></li>}
        </Section>
        {about === undefined ? (
          notLoaded ? <Problem>{notLoaded}</Problem> : <p className="docs-about-note">Looking it up…</p>
        ) : (
          <>
            <Section name="Pages that link here">
              {about.links.length === 0 && <li className="docs-about-note">No pages or issues link here yet.</li>}
              <li className="docs-about-note">Use [[Page name]] in an issue description or comment to keep the link when a page is renamed. Templates, custom text fields and decisions don’t follow renames.</li>
              {about.links.map(({ kind, name, href, status = 'todo' }) => (
                <li key={href}>
                  <Leads href={href} className="docs-about-link">
                    {kind === 'issue' ? <StatusMark kind={status} /> : <Icon name={kind === 'room' ? 'rooms' : 'file'} />}
                    <Title>{name}</Title>
                  </Leads>
                </li>
              ))}
            </Section>
            <Section name="Versions">
              {about.versions.slice(0, MOST).map((one) => (
                <li key={one.version}>
                  <Words>{versionInWords(one)}</Words>
                  <small><When at={one.at} form="line" /></small>
                </li>
              ))}
              {about.versions.length < 2 ? (
                <li className="docs-about-note">Only one version so far.</li>
              ) : (
                <li><Button icon="undo" onPress={onVersions}>See all</Button></li>
              )}
            </Section>
          </>
        )}
      </Scroller>
    </aside>
  )
}

/** A value that is picked. What was picked shows at once, and goes back if the server says no.
    The last choice counts, so another one can be made while the first is on its way. */
function usePicked<T>(shown: T, save: (to: T) => Promise<void>) {
  const [picked, setPicked] = useState<{ to: T }>()
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('it')
  return {
    value: isSending && picked ? picked.to : shown,
    problem,
    pick: (to: T) => {
      setPicked({ to })
      send('it', () => save(to), undefined, true)
    },
  }
}

/** Until when the page is good. To pick a time is to say that it is right now. */
function GoodUntil({ value, onPick, off }: { value: string | null | undefined; onPick: (to: string | null) => void; off: string | undefined }) {
  const [isPicking, setPicking] = useState(false)
  const around = useRef<HTMLSpanElement>(null)
  const today = useClock(dayAt)
  const note = (goodFor: GoodFor) => `until ${dayInWords(untilOf(goodFor, today, null) ?? '', today, 'plain')}`
  return (
    <span ref={around}>
      <Picker<GoodFor>
        label="Review by"
        look="plain"
        caret
        side="bottom end"
        off={off}
        value={null}
        none={value === undefined ? 'No date set' : value === null ? 'No expiration' : dayInWords(value, today, 'plain')}
        choices={[
          { id: 'month', name: '1 month', note: note('month') },
          { id: 'quarter', name: '3 months', note: note('quarter') },
          { id: 'day', name: 'Until a date…' },
          { id: 'good', name: 'No expiration' },
        ]}
        onChange={(goodFor) => {
          if (goodFor === 'day') setPicking(true)
          else onPick(untilOf(goodFor, today, null))
        }}
      />
      <DayPick
        label="Review by"
        value={value ?? null}
        onChange={(day) => {
          if (day !== null) onPick(day)
        }}
        anchor={around}
        isOpen={isPicking}
        onOpenChange={setPicking}
        returnTo={() => around.current?.querySelector('button')}
        side="bottom end"
      />
    </span>
  )
}

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <li className="docs-about-fact">
      <span><Words>{name}</Words></span>
      {children}
    </li>
  )
}

function Section({ name, children, isClose = false }: { name: string; children: ReactNode; isClose?: boolean }) {
  return (
    <section data-close={isClose || undefined}>
      <h3><Words>{name}</Words></h3>
      <ul>{children}</ul>
    </section>
  )
}

/** Where the column covers its button, that button goes when it is opened and comes back when it is
    closed. So the focus goes to the one in the column, and back. */
export function useAboutFocus(isOpen: boolean) {
  const open = useRef<HTMLButtonElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  const was = useRef(isOpen)
  useEffect(() => {
    if (was.current === isOpen) return
    was.current = isOpen
    const [has, to] = [document.activeElement, isOpen ? close.current : open.current]
    if ((has === null || has === document.body || (has === open.current && !open.current.checkVisibility())) && to?.checkVisibility()) to.focus()
  }, [isOpen])
  return { open, close }
}
