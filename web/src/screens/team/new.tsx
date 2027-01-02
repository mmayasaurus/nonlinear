import { useRef } from 'react'
import { flushSync } from 'react-dom'
import { offToWrite, whileAway } from '../../parts/away.ts'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { letGoOfNo, textOf } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { isOnItsWay } from '../../parts/on-its-way.ts'
import { Picker } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import type { MadeLike } from '../../wire/MadeLike.ts'
import type { Op } from '../../wire/Op.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { useStillSays } from '../panes/still-says.ts'
import type { FromStore } from '../panes/store.ts'
import { isPrefix, prefixFrom } from '../welcome/prefix.ts'
import './settings.css'

export interface TeamNewProps extends Pick<FromStore, 'useSend' | 'useUnsaved' | 'useDrafts'> {
  /** Teams that are there already. Their prefixes can't be used again, and a new team can begin
      like one of them. */
  teams: readonly Pick<TeamView, 'prefix' | 'name'>[]
  /** The server has it. `made` is given when the team was started like another. */
  onMade: (prefix: string, name: string, made: MadeLike | undefined, visit: boolean, event?: number) => void
  /** It is made, and the window doesn't know the new team yet. */
  isMade: boolean
  onClose: () => void
  off?: string | undefined
}

/** Under these names what was begun is kept, as long as there is no such team. Not `new-`, because
    that is how the drafts of a new issue begin. */
const ABOUT = 'add-team'
const NAME = 'name'
const PREFIX = 'prefix'
const LIKE = 'like'
const NONE = ''
const RULE = 'Use 1 to 7 letters (A–Z) or digits (0–9), starting with a letter. You can’t change the prefix later.'

/** Matches `team_settings::goes_along`, `copy_settings` and `add_team_like` in the core. */
export const LIKE_NOTE =
  'Copies statuses, labels, estimates, issue link settings, review rules, and reviewers by work type. Projects, repositories, people, and permissions aren’t copied.'

/** The small window that adds a team. "Cancel" and Esc keep what was written. */
export function TeamNew({ teams, onMade, isMade, onClose, off, useSend, useUnsaved, useDrafts }: TeamNewProps) {
  const writing = useDrafts(ABOUT)
  const sending = useSend()
  const name = textOf(writing, NAME)
  // Until somebody writes one, it goes by the name.
  const own = writing.drafts[PREFIX]?.text
  const prefix = own ?? prefixFrom(name)
  const like = textOf(writing, LIKE)
  const missingSource = like !== NONE && !teams.some(({ prefix: existing }) => existing === like)
  const isUnchanged = useStillSays(JSON.stringify([name, own, like]))
  const taken = teams.map(({ prefix: existing }) => existing)
  const begins = useRef<HTMLInputElement>(null)
  const op: Op = like !== NONE
    ? { owner: { add_team_like: { prefix, name: name.trim(), like } } }
    : { owner: { add_team: { prefix, name: name.trim() } } }
  // Also if it was sent before this window went and came back.
  const isBusy = isOnItsWay(useUnsaved(), op) || sending.isSaving || isMade
  const isTaken = !isBusy && taken.includes(prefix)
  const isOdd = prefix !== '' && !isPrefix(prefix)
  // A name without Latin letters gives nothing to begin with.
  const isMissing = prefix === '' && name.trim() !== ''
  const canAdd = name.trim() !== '' && isPrefix(prefix) && !isTaken && !missingSource
  const add = () => {
    if (!canAdd || isBusy || off !== undefined) return
    const trimmed = name.trim()
    sending.send(op, (answer, _saved, event) => {
      const visit = isUnchanged()
      writing.putAway(NAME, name)
      if (own !== undefined) writing.putAway(PREFIX, own)
      if (like !== NONE) writing.putAway(LIKE, like)
      const made = typeof answer === 'object' && answer !== null && 'took' in answer ? (answer as MadeLike) : undefined
      onMade(prefix, trimmed, made, visit, event)
    })
  }
  return (
    <Dialog
      title="Add a team"
      sub="A team has its own projects, statuses and labels."
      width={520}
      isOpen
      onClose={onClose}
      actions={
        <>
          <Button onPress={onClose}>{isBusy ? 'Close' : 'Cancel'}</Button>
          <Button look="primary" isDisabled={!canAdd} isPending={isBusy} off={off} onPress={add}>{name.trim() === '' ? 'Add team' : `Add ${name.trim()}`}</Button>
        </>
      }
    >
      <div
        className="team-new"
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement)) return
          event.preventDefault()
          add()
        }}
      >
        <Field
          label="Team name"
          width={300}
          autoFocus
          off={whileAway(off)}
          value={name}
          onChange={(text) => {
            letGoOfNo(sending)
            writing.write(NAME, text)
          }}
        />
        {(teams.length > 0 || missingSource) && (
          <div className="team-new-like">
            <div className="team-new-like-pick">
              <Picker
                label="Copy settings from"
                showLabel
                look="field"
                size="medium"
                none="None (default statuses)"
                error={missingSource ? 'That team is no longer available. Choose another team or select None.' : undefined}
                off={offToWrite(off)}
                choices={[
                  { id: NONE, name: 'None (default statuses)' },
                  ...teams.map(({ prefix: existing, name: teamName }) => ({ id: existing, name: teamName, right: existing })),
                ]}
                value={like}
                onChange={(next) => {
                  letGoOfNo(sending)
                  writing.write(LIKE, next)
                }}
              />
            </div>
            {like !== NONE && !missingSource && <p className="team-new-like-note">{LIKE_NOTE}</p>}
          </div>
        )}
        <Field
          label="Issue ID prefix"
          width={300}
          off={whileAway(off)}
          value={prefix}
          inputRef={begins}
          onChange={(typed) => {
            letGoOfNo(sending)
            const large = (text: string) => text.trimStart().toUpperCase()
            const cursor = large(typed.slice(0, begins.current?.selectionStart ?? typed.length)).length
            const to = large(typed).trimEnd()
            flushSync(() => {
              writing.write(PREFIX, to)
            })
            // Another text than the one that was typed puts the cursor at its end.
            if (to !== typed) begins.current?.setSelectionRange(cursor, cursor)
          }}
          autoComplete="off"
          spellCheck="false"
          hint={isPrefix(prefix) ? `Your first issue will be ${prefix}-1. ${RULE}` : RULE}
          error={
            isTaken ? `Another team uses ${prefix}. Choose a different prefix.`
            : isOdd ? `That can’t be used. ${RULE}`
            : isMissing ? `Enter an issue ID prefix. ${RULE}`
            : undefined
          }
        />
        <Refused what="Not added." isKept>{sending.refused}</Refused>
      </div>
    </Dialog>
  )
}
