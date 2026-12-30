import { useRef, useState } from 'react'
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
import type { FromStore } from '../panes/store.ts'
import { isPrefix, prefixFrom } from '../welcome/prefix.ts'
import './settings.css'

export interface TeamNewProps extends Pick<FromStore, 'useSend' | 'useUnsaved' | 'useDrafts'> {
  /** Teams that are there already. Their prefixes can't be used again, and a new team can begin
      like one of them. */
  teams: readonly Pick<TeamView, 'prefix' | 'name'>[]
  /** The server has it. `made` is given when the team was started like another. */
  onMade: (prefix: string, name: string, made?: MadeLike) => void
  /** It is made, and the window doesn't know the new team yet. */
  isMade: boolean
  /** Team prefix chosen in "Like" at first (for the gallery). */
  initialLike?: string | undefined
  onClose: () => void
  off?: string | undefined
}

/** Under these names what was begun is kept, as long as there is no such team. Not `new-`, because
    that is how the drafts of a new issue begin. */
const ABOUT = 'add-team'
const NAME = 'name'
const PREFIX = 'prefix'
const NONE = ''
const RULE = 'It takes 1 to 7 letters or digits, and starts with a letter. It can’t be changed later.'

/** Matches `team_settings::goes_along`, `copy_settings` and `add_team_like` in the core. */
export const LIKE_NOTE =
  'Its statuses, labels and proof rules come along, and also who checks each type of work and whether issues that name each other count as tied. Projects, repositories, people and rights don’t.'

/** The small window that adds a team. "Cancel" and Esc keep what was written. */
export function TeamNew({ teams, onMade, isMade, initialLike = NONE, onClose, off, useSend, useUnsaved, useDrafts }: TeamNewProps) {
  const writing = useDrafts(ABOUT)
  const sending = useSend()
  const name = textOf(writing, NAME)
  // Until somebody writes one, it goes by the name.
  const own = writing.drafts[PREFIX]?.text
  const prefix = own ?? prefixFrom(name)
  const [chosenLike, setChosenLike] = useState(initialLike)
  const like = teams.some(({ prefix: existing }) => existing === chosenLike) ? chosenLike : NONE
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
  const canAdd = name.trim() !== '' && isPrefix(prefix) && !isTaken
  const add = () => {
    if (!canAdd || isBusy || off !== undefined) return
    const trimmed = name.trim()
    sending.send(op, (answer) => {
      writing.putAway(NAME, name)
      if (own !== undefined) writing.putAway(PREFIX, own)
      const made = typeof answer === 'object' && answer !== null && 'took' in answer ? (answer as MadeLike) : undefined
      onMade(prefix, trimmed, made)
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
          <Button look="primary" isDisabled={!canAdd} isPending={isBusy} off={off} onPress={add}>{name.trim() === '' ? 'Add it' : `Add ${name.trim()}`}</Button>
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
          label="What is it called?"
          width={300}
          autoFocus
          off={whileAway(off)}
          value={name}
          onChange={(text) => {
            letGoOfNo(sending)
            writing.write(NAME, text)
          }}
        />
        {teams.length > 0 && (
          <div className="team-new-like">
            <div className="team-new-like-pick">
              <Picker
                label="Like"
                showLabel
                look="field"
                size="medium"
                none="Nothing: the usual statuses"
                off={offToWrite(off)}
                choices={[
                  { id: NONE, name: 'Nothing: the usual statuses' },
                  ...teams.map(({ prefix: existing, name: teamName }) => ({ id: existing, name: teamName, right: existing })),
                ]}
                value={like}
                onChange={(next) => {
                  letGoOfNo(sending)
                  setChosenLike(next)
                }}
              />
            </div>
            {like !== NONE && <p className="team-new-like-note">{LIKE_NOTE}</p>}
          </div>
        )}
        <Field
          label="What do its issues begin with?"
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
          hint={isPrefix(prefix) ? `The first one will be called ${prefix}-1. ${RULE}` : RULE}
          error={
            isTaken ? `Another team has ${prefix} already. Write something else.`
            : isOdd ? `That can’t be used. ${RULE}`
            : isMissing ? `Write what its issues begin with. ${RULE}`
            : undefined
          }
        />
        <Refused what="Not added." isKept>{sending.refused}</Refused>
      </div>
    </Dialog>
  )
}
