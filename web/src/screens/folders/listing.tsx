import { Actions } from '../../parts/actions/actions.tsx'
import { useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { useClock, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { dayAt } from '../../parts/days.ts'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { useNextLine } from '../../parts/lines.ts'
import { Leads, TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Title } from '../../parts/title.tsx'
import { Strip } from '../docs/panel.tsx'
import { useSending } from '../panes/sending.tsx'
import { Refused } from '../said/refused.tsx'
import type { Away, Folder, FolderEntry } from './made-of.ts'
import { toOpen } from './places.ts'
import { agentsInWords, iconOf, kindInWords } from './words.ts'

/** So many show at first, and so many more each time. */
const FIRST = 100

interface ListingProps {
  folder: Folder
  /** The name of the folder that is open. */
  name: string
  /** `undefined` while they are looked for. */
  entries: readonly FolderEntry[] | undefined
  hrefOf: (path: string) => string
  settingsHref: string
  onOpen: (path: string) => void
  onLookAgain: () => Promise<void>
  /** Why it wasn't looked into, if that is so. */
  problem: string | undefined
  watch?: ((row: HTMLElement | null) => (() => void) | undefined) | undefined
  onMore?: (() => void) | undefined
  onLook: () => void
}

/** What is in a folder, with what it is and when it was changed. */
export function Listing({ folder, name, entries, hrefOf, settingsHref, onOpen, onLookAgain, problem, onLook, onMore, watch }: ListingProps) {
  const [most, setMost] = useState(FIRST)
  const lines = useNextLine()
  const all = useRef<HTMLDivElement>(null)
  const rest = watch ? 0 : (entries?.length ?? 0) - most
  return (
    <Scroller label={name} className="folder-scroll">
      <div className="folder-column">
        <h2><Words>{name}</Words></h2>
        {folder.away ? (
          <IsAway away={folder.away} onLookAgain={onLookAgain} />
        ) : (
          <p className="folder-who">
            <span><strong>{folder.write ? 'Nonlinear can write here.' : 'Nonlinear has read-only access.'}</strong> {agentsInWords[folder.agents]}</span>
            <TextLink look="words" href={settingsHref}>Folder settings</TextLink>
          </p>
        )}
        {entries === undefined && folder.away ? null : entries === undefined && problem !== undefined ? (
          <NotLooked onLook={onLook}>{problem}</NotLooked>
        ) : entries === undefined ? (
          <p className="docs-about-note" aria-busy="true">Loading folder…</p>
        ) : entries.length === 0 ? (
          <p className="docs-about-note">This folder is empty.</p>
        ) : (
          <div ref={all} className="folder-card">
            <table>
              <thead>
                <tr><th scope="col">Name</th><th scope="col">Kind</th><th scope="col">Last change</th></tr>
              </thead>
              <tbody ref={lines}>
                {entries.slice(0, watch ? undefined : most).map((entry) => (
                  <tr ref={watch} data-actions={entry.kind === 'folder' || undefined} key={entry.path} data-key={entry.path} tabIndex={-1}>
                    <th scope="row">
                      <span>
                        <Icon name={iconOf[entry.kind]} size={20} />
                        {entry.kind === 'keys' ? (
                          <>
                            <span><Title>{entry.name}</Title></span>
                            <Button look="text" label={`Show file anyway: ${entry.name}`} onPress={() => { onOpen(entry.path) }}>Show file anyway</Button>
                          </>
                        ) : (
                          <Leads href={hrefOf(entry.path)} className="docs-table-name"><Title>{entry.name}</Title></Leads>
                        )}
                        {entry.kind === 'folder' && <Actions name={entry.name} href={hrefOf(entry.path)} />}
                      </span>
                    </th>
                    <td>{kindInWords(entry)}</td>
                    <td><LastChange at={entry.at} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {rest > 0 && (
          <More
            count={Math.min(rest, FIRST)}
            onPress={() => {
              setMost(most + FIRST)
            }}
            returnTo={() => all.current?.querySelector<HTMLElement>(`tbody > tr:nth-child(${String(most + 1)})`)}
          />
        )}
        {rest <= 0 && onMore && <More onPress={onMore} returnTo={() => all.current?.querySelector<HTMLElement>(`tbody > tr:nth-child(${String((entries?.length ?? 0) + 1)})`) ?? toOpen()} />}
        <p className="folder-note">
          {folder.away
            ? 'This list will refresh when the folder is available again.'
            : entries?.some(({ kind }) => kind === 'keys') === true && (
              folder.agents !== 'no' && folder.agents_see_keys
                ? 'At first, you’ll see only the names of files that might contain passwords. You’ve allowed agents to see these files.'
                : 'At first, you’ll see only the names of files that might contain passwords. Agents can’t see those files.'
            )}
        </p>
      </div>
    </Scroller>
  )
}

/** With the time if it was today, and else only the day. */
function LastChange({ at }: { at: number }) {
  const isToday = useClock((now) => dayAt(now) === dayAt(at))
  return <When at={at} form={isToday ? 'line' : 'day'} />
}

/** The button for more of a list. With the last of them it goes, and `returnTo` says which new line
    has the focus then. */
export function More({ count, onPress, returnTo }: { count?: number; onPress: () => void; returnTo: ReturnTo }) {
  const box = useGoesAway<HTMLDivElement>(returnTo)
  return (
    <div ref={box} className="folder-more"><Button again onPress={onPress}>{count === undefined ? 'Show more' : `Show ${String(count)} more`}</Button></div>
  )
}

function NotLooked({ onLook, children }: { onLook: () => void; children: string }) {
  const box = useGoesAway<HTMLDivElement>(toOpen)
  return (
    <div ref={box} className="folder-refused">
      <Refused what="Couldn’t load this folder.">{children}</Refused>
      <Button size="small" onPress={onLook}>Check again</Button>
    </div>
  )
}

/** The disk of the folder isn't here. What was seen last still is. */
export function IsAway({ away: { disk, seen_at: seenAt }, onLookAgain }: { away: Away; onLookAgain: () => Promise<void> }) {
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('look')
  const box = useGoesAway<HTMLDivElement>(toOpen)
  return (
    <div ref={box} className="docs-changed">
      <Strip
        isQuiet
        lead={<span className="docs-strip-icon"><Icon name="folder" size={20} /></span>}
        acts={<Button look="text" isPending={isSending} onPress={() => { send('look', onLookAgain) }}>Check again</Button>}
      >
        <strong><Words>{`Can’t reach “${disk}”.`}</Words></strong> Unavailable since <When at={seenAt} form="line" />. Nonlinear will keep checking.
      </Strip>
      {problem !== undefined && <Refused what="The disk is still unavailable.">{problem}</Refused>}
    </div>
  )
}
