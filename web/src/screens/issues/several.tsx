import { useEffectEvent, useLayoutEffect, useRef, useState, type ReactElement } from 'react'
import { Toolbar } from 'react-aria-components/Toolbar'
import type { IconName } from '../../icons/icons.ts'
import { PriorityMark, ProjectMark, StatusMark } from '../../icons/marks.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { Keys } from '../../parts/keys.tsx'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { useBelowToasts } from '../../parts/toast.tsx'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { ChangeMenu } from './change-menu.tsx'
import { useAsked } from './claim-question.tsx'
import { toFlagged } from './edits.ts'
import type { Changing } from './rows.ts'
import { claimsOf, TrashQuestion } from './trash-question.tsx'
import type { Known } from './view.ts'
import { Face, issues, listed, whoName } from './words.tsx'

interface SeveralProps {
  /** The issues that are chosen. Without any the bar isn't there. */
  rows: readonly IssueRow[]
  known: Known
  /** After the question was answered. The claims that agents have on them end. */
  onTrash?: ((ids: string[]) => void) | undefined
  /** Opens the question to which team. All of them go, or none. */
  onMove?: ((ids: string[]) => void) | undefined
  onCopy?: ((ids: string[]) => void) | undefined
  onNone: () => void
  /** The bar goes, and it has the focus. */
  onGone: () => void
  /** Where the focus goes after something that opened here, if the bar is gone by then. */
  returnTo: ReturnTo
  /** Which menu a key has opened. */
  open: Changing | null
  onOpen: (what: Changing | null) => void
  off?: string | undefined
}

const changes: { what: Changing; name: string; icon: IconName | ReactElement; key?: string }[] = [
  { what: 'status', name: 'Status', icon: <StatusMark kind="progress" size={16} silent />, key: 'S' },
  { what: 'priority', name: 'Priority', icon: <PriorityMark level={2} size={15} silent />, key: 'P' },
  { what: 'labels', name: 'Label', icon: 'tag', key: 'L' },
  { what: 'cycle', name: 'Cycle', icon: 'cycle', key: '⇧C' },
  { what: 'project', name: 'Project', icon: <ProjectMark color={null} /> },
  { what: 'owners', name: 'Owner', icon: 'person', key: 'A' },
]


/** The bar over several issues that are chosen. It says who has one of them before anything
    changes, and that it is asked first. So it stands in a `ClaimQuestion`. */
export function SeveralBar(props: SeveralProps) {
  return props.rows.length > 0 && <Bar {...props} />
}

function Bar({ rows, known, onTrash, onMove, onCopy, onNone, onGone, returnTo, open, onOpen, off }: SeveralProps) {
  const change = useAsked()
  const box = useRef<HTMLDivElement>(null)
  /** A question about all of them hangs on this. */
  const bar = useRef<HTMLDivElement>(null)
  useBelowToasts(box)
  const leave = useEffectEvent(onGone)
  useLayoutEffect(() => {
    const { current } = box
    return () => {
      if (current?.contains(document.activeElement)) leave()
    }
  }, [])
  const [isAsking, setIsAsking] = useState(false)
  const trash = useRef<HTMLSpanElement>(null)
  const ids = rows.map(({ id }) => id)
  const claims = claimsOf(rows)
  const [first, ...others] = claims
  const them = ids.length === 1 ? 'it' : 'them'
  const putsFlagOn = toFlagged(rows, true).length > 0
  return (
    <div
      ref={box}
      className="issue-several-place"
      onKeyDown={(event) => {
        // A menu or the question that hangs on it closes first.
        if (event.key !== 'Escape' || !event.currentTarget.contains(event.target as Node)) return
        event.stopPropagation()
        onNone()
      }}
    >
      <Toolbar ref={bar} className="issue-several" aria-label={`${issues(ids.length)} selected`}>
        {first && (
          <p className="issue-several-note">
            <Face name={first.crew} known={known} />
            <span>
              <strong>{claims.length > 3
                ? `${String(claims.length)} agents have ${issues(claims.flatMap((one) => one.ids).length)} of these.`
                : `${listed(claims.map((one) => `${whoName(one.crew)} has ${one.ids.length > 3 ? issues(one.ids.length) : listed(one.ids)}`))}.`}</strong>{' '}
              <span>You’re asked before {others.length + first.ids.length > 1 ? 'a' : 'its'} claim ends.</span>
            </span>
          </p>
        )}
        <div className="issue-several-line">
          <span className="issue-several-count" role="status">{ids.length} selected</span>
          <span className="issue-several-rule" />
          {changes.filter(({ what }) => what !== 'cycle' || known.teams.some((team) => team.cycles && rows.every((row) => row.team === team.prefix))).map(({ what, name, icon, key }) => (
            <ChangeMenu
              key={what}
              what={what}
              rows={rows}
              known={known}
              asksOn={bar}
              isOpen={open === what && off === undefined}
              onOpenChange={(isOpen) => {
                onOpen(isOpen ? what : null)
              }}
              returnTo={returnTo}
              button={
                <Button look="plain" size="tall" icon={icon} off={off}>
                  {name}
                  {key && <span className="where-wide" aria-hidden="true"><Keys press={[key]} /></span>}
                </Button>
              }
            />
          ))}
          <span className="issue-several-rule" />
          {onTrash && (
            <span ref={trash}>
              <Button
                look="plain"
                size="tall"
                icon="trash"
                off={off}
                onPress={() => {
                  setIsAsking(true)
                }}
              >
                Trash
              </Button>
            </span>
          )}
          <Menu
            label={`More for ${issues(ids.length)}`}
            side="top end"
            width={262}
            returnTo={returnTo}
            button={<IconButton icon="more" label="More" size={34} iconSize={17} />}
          >
            <MenuItem icon="goal" off={off} onAction={() => { onOpen('milestone') }}>Set milestone…</MenuItem>
            <MenuItem icon="calendar" off={off} onAction={() => { onOpen('starts_on') }}>Set start date…</MenuItem>
            <MenuItem icon="calendar" off={off} onAction={() => { onOpen('due_on') }}>Set due date…</MenuItem>
            {onMove && (
              <MenuItem
                icon="folder"
                off={off}
                onAction={() => {
                  onMove(ids)
                }}
              >
                Move {them} to another team…
              </MenuItem>
            )}
            <MenuItem
              icon="flag"
              off={off}
              onAction={() => {
                change(toFlagged(rows, putsFlagOn), bar)
              }}
            >
              {putsFlagOn ? `Put your flag on ${them}` : 'Take your flag off'}
            </MenuItem>
            {onCopy && (
              <MenuItem
                icon="docs"
                onAction={() => {
                  onCopy(ids)
                }}
              >
                Copy as Markdown
              </MenuItem>
            )}
          </Menu>
          <Button look="quiet" size="tall" icon="close" onPress={onNone}>
            <span className="unseen">Select none</span>
            <span className="where-wide" aria-hidden="true"><Keys press={['Esc']} /></span>
          </Button>
        </div>
      </Toolbar>
      {/* The button can't open it now. A key does, and each line says why nothing can be
          changed, as on a single row. */}
      {open && (off !== undefined || open === 'milestone' || open === 'starts_on' || open === 'due_on') && (
        <ChangeMenu
          what={open}
          {...{ rows, known, off, returnTo }}
          anchor={bar}
          isOpen
          onOpenChange={() => {
            onOpen(null)
          }}
        />
      )}
      {onTrash && (
        <TrashQuestion
          {...{ rows, known, off, returnTo }}
          anchor={trash}
          side="top end"
          isOpen={isAsking}
          onClose={() => {
            setIsAsking(false)
          }}
          onYes={() => {
            onTrash(ids)
          }}
        />
      )}
    </div>
  )
}
