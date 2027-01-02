import { Fragment, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Actions } from '../../parts/actions/actions.tsx'
import { MenuItem, MenuRule } from '../../parts/actions/offer.tsx'
import { Button } from '../../parts/button.tsx'
import { Words } from '../../parts/long-words.tsx'
import { inNumbers } from '../../parts/number.ts'
import type { ChatPage } from '../../wire/ChatPage.ts'
import { changedFiles, holds, type AboveId, type AroundSet, type BelowId, type Piece } from './around.ts'
import { Goes } from './keeps-focus.tsx'
import type { OwnSuggestion, Suggestion } from './suggestions.ts'
import { TipAnnouncement, TipBar, type ShownTip } from './tip.tsx'

export interface AroundTip {
  shown: ShownTip | undefined
  onSent: (sent: { text: string; pasted: readonly string[]; hasFiles: boolean; quiet: boolean }) => void
  onAction: (openMessageMenu: () => void) => void
  onLearnMore: (() => void) | undefined
  onClose: () => void
  onHideHere: () => void
  onTurnOff: () => void
  dialog?: ReactNode
}

/** What the window knows of the pieces around the field of one chat. */
export interface Around {
  set: AroundSet
  own: readonly OwnSuggestion[]
  hidden: readonly string[]
  /** A press on a suggestion sends it. At first it only writes it into the field. */
  sendsAtOnce: boolean
  /** How many commands of this chat run now. */
  running: number
  onHide: (id: string, where: 'here' | 'everywhere') => void
  /** Where suggestions are added. */
  settingsHref: string | undefined
  /** The same settings, for this chat alone. */
  settings: ReactNode
  /** Quiet tip line above the field, when a built-in feature can help with what was just sent. */
  tip?: AroundTip | undefined
}

/** The last thing that showed stays until the next turn, and as long as somebody writes. */
export function useHeld<T>(turn: string, isTyping: boolean, now: T): T {
  const [held, setHeld] = useState<{ turn: string; shows: T }>()
  const next = holds(held, turn, isTyping, now)
  if (next !== held) setHeld(next)
  return next.shows
}

interface AboveProps {
  around: Around
  suggestions: readonly Suggestion[]
  isTyping: boolean
  page: ChatPage
  off: string | undefined
  onSuggest: (one: Suggestion) => void
  onRunning: (() => void) | undefined
  onChanged: (said: number) => void
  onMessageMenu?: (() => void) | undefined
  returnTo?: (() => HTMLElement | null | undefined) | undefined
}

/** Above the line to write in: one line for what fits now, and one for what goes on. */
export function Above({ around, suggestions, isTyping, page, off, onSuggest, onRunning, onChanged, onMessageMenu, returnTo }: AboveProps) {
  const runs = useHeld(String(around.running > 0), isTyping, around.running > 0)
  const files = changedFiles(page)
  const latest = page.said.findLast((one) => one.turn_use?.changed)?.id
  const { changed, last } = useHeld(`${String(latest)} ${String(files.count)} ${String(files.atLeast)}`, isTyping, { changed: files, last: latest })
  const rawTip = around.tip?.shown
  const [heldTip, setHeldTip] = useState<ShownTip | undefined>(rawTip)
  // Explicit dismissal/use or turning tips off clears at once; a new tip never appears while writing.
  const shownTip = rawTip === undefined
    ? undefined
    : isTyping && heldTip?.stamp !== rawTip.stamp
      ? heldTip
      : rawTip
  if (shownTip !== heldTip) setHeldTip(shownTip)
  const shown = suggestions.filter(({ id }) => !around.hidden.includes(id))
  const its: Record<AboveId, ReactNode> = {
    suggestions: shown.length > 0 && (
      <ul key="suggestions" className="around-suggestions" aria-label="Suggestions">
        {shown.map((one) => (
          <li key={one.id} data-actions>
            <Button size="snug" off={off} onPress={() => { onSuggest(one) }}><Words>{one.name}</Words></Button>
            <Actions name={one.name} menuName="This suggestion">
              <MenuItem icon="away" onAction={() => { around.onHide(one.id, 'here') }}>Hide in this chat</MenuItem>
              <MenuItem icon="quiet" onAction={() => { around.onHide(one.id, 'everywhere') }}>Never suggest this</MenuItem>
              {around.settingsHref !== undefined && <MenuRule />}
              {around.settingsHref !== undefined && <MenuItem icon="plus" href={around.settingsHref}>Add a suggestion…</MenuItem>}
            </Actions>
          </li>
        ))}
      </ul>
    ),
    running: runs && onRunning && (
      <Button key="running" again look="quiet" size="snug" icon="terminal" onPress={onRunning}>
        {around.running === 0 ? 'Commands finished' : around.running === 1 ? '1 command running' : `${inNumbers(around.running)} commands running`}
      </Button>
    ),
    changed: last !== undefined && changed.count > 0 && (
      <Button key="changed" again look="quiet" size="snug" icon="file" onPress={() => { onChanged(last) }}>
        {`${changed.atLeast ? 'At least ' : ''}${changed.count === 1 ? '1 file' : `${inNumbers(changed.count)} files`} changed in this chat`}
      </Button>
    ),
    tips: shownTip && around.tip && (
      <Goes key="tips" returnTo={returnTo ?? (() => null)}>
        <TipBar
          shown={shownTip}
          off={off}
          settingsHref={around.settingsHref}
          onAction={() => { around.tip?.onAction(onMessageMenu ?? (() => undefined)) }}
          onLearnMore={around.tip.onLearnMore}
          onClose={around.tip.onClose}
          onHideHere={around.tip.onHideHere}
          onTurnOff={around.tip.onTurnOff}
        />
      </Goes>
    ),
  }
  const on = around.set.above.filter((one) => one.on && its[one.id] !== false && its[one.id] !== undefined)
  const announced = on.some((one) => one.id === 'tips') ? shownTip : undefined
  if (on.length === 0) return <TipAnnouncement shown={undefined} />
  return (
    <>
      <TipAnnouncement shown={announced} />
      <div className="around-above">{on.map(({ id }) => its[id])}</div>
    </>
  )
}

interface FootProps {
  below: readonly Piece<BelowId>[]
  work: ChatPage['chat']['work']
  projectName: string | undefined
  /** What the agent may do without asking, and where that is changed. */
  permission: ReactNode
  onReview: () => void
  context: ReactNode
}

/** Below the field: what this chat works on. That it may go ahead without asking is never left out. */
export function Foot({ below, work, projectName, permission, onReview, context }: FootProps) {
  const free = work?.mode.startsWith('Go ahead') ?? false
  const its: Record<BelowId, ReactNode> = {
    project: work && <span key="project" className="work-project"><Words>{projectName ?? String(work.project)}</Words></span>,
    branch: work && [
      <span key="folder" className="work-folder" title={work.path}><Words>{work.folder}</Words></span>,
      work.branch !== null && <span key="branch">Branch <bdi><Words>{work.branch}</Words></bdi></span>,
      work.own_copy && <span key="copy">Own copy</span>,
    ],
    permissions: work && [
      <Fragment key="permissions">{permission}</Fragment>,
      <Button key="access" look="quiet" size="small" onPress={onReview}>Project access…</Button>,
    ],
    context: <div key="context">{context}</div>,
  }
  const shown = below.filter(({ id, on }) => on || (id === 'permissions' && free))
  if (shown.length === 0) return null
  return <div className="work-foot">{shown.map(({ id }) => its[id])}</div>
}

/** As it looks, with made-up content. Nothing in it can be pressed. */
export function AroundExample({ set }: { set: AroundSet }) {
  const words: Record<AboveId | BelowId, string> = {
    suggestions: 'Run the tests', running: '3 commands running', changed: '7 files changed in this chat',
    tips: 'Tip when a feature can help',
    project: 'Your project', branch: 'work · Branch main', permissions: 'Ask me before anything', context: '62% context used',
  }
  const on = <K extends AboveId | BelowId>(all: readonly Piece<K>[]) => all.filter((one) => one.on).map(({ id }) => <span key={id}>{words[id]}</span>)
  return (
    <div className="around-example" aria-hidden="true">
      <div>{on(set.above)}</div>
      <p>Write a message <Icon name="send" size={15} color="mut" /></p>
      <div>{on(set.below)}</div>
    </div>
  )
}
