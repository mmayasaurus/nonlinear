import { useEffect, useMemo, useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { Ask } from '../../parts/popup.tsx'
import { toast } from '../../parts/toast.tsx'
import { useBasics, useNotNow, useRows, useStore } from '../../store/hooks.tsx'
import { hadOf } from '../../store/ops.ts'
import type { Edit } from '../../wire/Edit.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { ChangeMenu } from '../issues/change-menu.tsx'
import { ClaimQuestion, few } from '../issues/claim-question.tsx'
import type { Changing } from '../issues/rows.ts'
import type { Known } from '../issues/view.ts'
import { Face, whoName } from '../issues/words.tsx'
import { counted } from '../said/said.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { MovingTeam } from '../team/moving.tsx'
import { anchorFor } from './about.ts'

/** What was chosen in the command menu and still needs a choice or a yes. */
export interface Do {
  /** Another one each time, also if the same is chosen again. */
  nth: number
  what: Changing | 'trash' | 'end-claim' | 'move'
  /** As they were when it was chosen: whoever has one of them stands in the question. */
  rows: readonly IssueRow[]
}

interface DoingProps extends Omit<Do, 'nth'> {
  onEdit: (edits: Edit[]) => void
  onEnd: () => void
}

/** The menu or the question that comes after the command menu, with the same words as on the
    list of issues and on the page of one. It hangs on the issue if that is on the screen. */
export function Doing({ what, rows: chosen, onEdit, onEnd }: DoingProps) {
  const basics = useBasics()
  const all = useRows()
  const off = useNotNow()
  const anchor = useMemo(() => anchorFor(chosen.map(({ id }) => id)), [chosen])
  const isReady = useVeilIsGone()
  // As they are now. One that is gone meanwhile isn't asked about any more. The window doesn't have
  // by itself what was finished long ago: that is as it was when the menu opened.
  const rows = chosen.flatMap((one) => all.find(({ id }) => id === one.id) ?? (one.finished_at === null ? [] : [one]))
  const isOver = rows.length < chosen.length
  useEffect(() => {
    if (isOver) onEnd()
  }, [isOver, onEnd])
  if (!isReady || isOver) return null
  if (what === 'move') return <MovingTeam rows={rows} onClose={onEnd} />
  if (what === 'trash') return <Trash {...{ rows, anchor, onEnd, off }} />
  if (what === 'end-claim') return <EndClaim {...{ was: chosen[0], row: rows[0], anchor, onEnd, off }} />
  return (
    <ClaimQuestion rows={rows} shown={rows} known={basics} onEdit={onEdit} returnTo={anchor.line} off={off}>
      <Choice {...{ what, rows, anchor, off }} known={basics} />
    </ClaimQuestion>
  )
}

type Anchor = ReturnType<typeof anchorFor>

/** The command menu holds the focus until it has left the page, and gives it back a picture later.
    What opens before that would lose it again at once, and wouldn't know where it came from. */
function useVeilIsGone(): boolean {
  const [isGone, setIsGone] = useState(false)
  useEffect(() => {
    if (isGone) return
    let left = 3
    let frame = requestAnimationFrame(function look() {
      if (document.querySelector('.veil') === null) left -= 1
      if (left === 0 || (left < 3 && document.activeElement !== document.body)) setIsGone(true)
      else frame = requestAnimationFrame(look)
    })
    return () => {
      cancelAnimationFrame(frame)
    }
  }, [isGone])
  return isGone
}

/** It stays when its menu has closed: a choice that ends a claim is asked about after that. */
function Choice({ what, rows, known, anchor, off }: { what: Changing; rows: readonly IssueRow[]; known: Known; anchor: Anchor; off: string | undefined }) {
  const [isOpen, setIsOpen] = useState(true)
  return <ChangeMenu {...{ what, rows, known, off, anchor, isOpen }} returnTo={anchor.line} onOpenChange={setIsOpen} />
}

/** In words of the bar for several issues, which asks the same. */
function Trash({ rows, anchor, onEnd, off }: { rows: readonly IssueRow[]; anchor: Anchor; onEnd: () => void; off: string | undefined }) {
  const store = useStore()
  const basics = useBasics()
  const { changed } = useUndoing()
  const ids = rows.map(({ id }) => id)
  const isOne = rows.length === 1
  const them = isOne ? 'it' : 'them'
  const [first] = rows
  const claims = new Map<string, string[]>()
  for (const { id, claim } of rows) if (claim) claims.set(claim.crew, [...(claims.get(claim.crew) ?? []), id])
  /** Who has them, as the question says it. If that changes, it is another question. */
  const said = JSON.stringify(rows.map(({ id, claim }) => [id, hadOf(claim)]))
  const [asked] = useState(said)
  useEffect(() => {
    if (asked === said) return
    toast({ text: 'Somebody else has it now, or nobody, so nothing went to the trash.' })
    onEnd()
  }, [asked, said, onEnd])
  const go = () => {
    onEnd()
    store.call({ owner: { trash: rows.map(({ id, claim }) => ({ kind: 'issue', id, held_by: hadOf(claim) })) } }).then(
      (events) => { changed(isOne ? `${ids[0] ?? ''} is in the trash.` : `${counted(ids.length, 'issue')} are in the trash.`, events, ids) },
      () => {
        // The window says that it isn't saved, and why.
      },
    )
  }
  return (
    <Ask
      title={isOne ? `Put ${ids[0] ?? ''} in the trash?` : `Put ${counted(ids.length, 'issue')} in the trash?`}
      about={isOne ? (first?.title ?? '') : few(ids)}
      anchor={anchor}
      width={348}
      isOpen
      onClose={onEnd}
      returnTo={anchor.line}
      answers={
        <>
          <Button look="primary" off={off} onPress={go}>Put in the trash</Button>
          <Button onPress={onEnd}>Keep {them}</Button>
        </>
      }
    >
      {[...claims].map(([crew, its]) => (
        <span key={crew} className="issue-several-claim">
          <Face name={crew} known={basics} size={22} />
          <span>
            <strong>{whoName(crew)} has {few(its)}.</strong> {its.length > 1 ? 'Its claims end' : 'Its claim ends'}, and {whoName(crew)} is told at its next step.
          </span>
        </span>
      ))}
      <span className="issue-several-back">You can take {them} out of the trash again.</span>
    </Ask>
  )
}

/** In words of the page of an issue, which asks the same. */
function EndClaim({ was, row, anchor, onEnd, off }: { was: IssueRow | undefined; row: IssueRow | undefined; anchor: Anchor; onEnd: () => void; off: string | undefined }) {
  const store = useStore()
  const { teams } = useBasics()
  const claim = was?.claim
  // It was asked about this one claim. If somebody else has the issue by now, a yes would end theirs.
  const isStill = claim != null && row?.claim?.crew === claim.crew && row.claim.since === claim.since
  useEffect(() => {
    if (isStill) return
    if (claim) toast({ text: `${claim.crew} doesn’t have ${was.id} any more, so nothing was changed.` })
    onEnd()
  }, [isStill, claim, was, onEnd])
  if (!isStill) return null
  const { id } = row
  const { crew } = claim
  return (
    <Ask
      title={`End ${crew}’s claim?`}
      about={`${id}, ${row.title}`}
      anchor={anchor}
      width={300}
      isOpen
      onClose={onEnd}
      returnTo={anchor.line}
      answers={
        <>
          <Button
            look="primary"
            off={off}
            onPress={() => {
              onEnd()
              store.call({ owner: { end_claim: { id, move_to: null, had: hadOf(claim) } } }).then(
                () => { toast({ text: `${crew}’s claim on ${id} has ended.` }) },
                () => {
                  // The window says that it isn't saved, and why.
                },
              )
            }}
          >
            End the claim
          </Button>
          <Button onPress={onEnd}>Leave it</Button>
        </>
      }
    >
      {whereItGoes(row, teams)} {crew} is told at its next step.
    </Ask>
  )
}

/** What the end of its claim does to an issue: only work that is in progress goes back. */
function whereItGoes({ claim, team, status, status_kind: kind }: IssueRow, teams: readonly TeamView[]): string {
  const statuses = teams.find(({ prefix }) => prefix === team)?.statuses ?? []
  const stays = `stays in ${statuses.find(({ id }) => id === status)?.name ?? 'its status'}`
  if (claim?.kind === 'check') return `The issue ${stays}.`
  const todo = statuses.find((one) => one.kind === 'todo')?.name ?? 'To do'
  return `The issue ${kind === 'progress' ? `goes back to ${todo}` : stays}, and what ${claim?.crew ?? 'they'} found out stays with it.`
}
