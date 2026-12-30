import { useRef } from 'react'
import { flushSync } from 'react-dom'
import { whileAway } from '../../parts/away.ts'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { letGoOfNo, textOf } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { isOnItsWay } from '../../parts/on-its-way.ts'
import { Refused } from '../../parts/refused.tsx'
import type { Op } from '../../wire/Op.ts'
import type { FromStore } from '../panes/store.ts'
import { isPrefix, prefixFrom } from '../welcome/prefix.ts'
import './settings.css'

export interface TeamNewProps extends Pick<FromStore, 'useSend' | 'useUnsaved' | 'useDrafts'> {
  /** The prefixes that other teams have. */
  taken: readonly string[]
  /** The server has it. */
  onMade: (prefix: string) => void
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
const RULE = 'It takes 1 to 7 letters or digits, and starts with a letter. It can’t be changed later.'

/** The small window that adds a team. "Cancel" and Esc keep what was written. */
export function TeamNew({ taken, onMade, isMade, onClose, off, useSend, useUnsaved, useDrafts }: TeamNewProps) {
  const writing = useDrafts(ABOUT)
  const sending = useSend()
  const name = textOf(writing, NAME)
  // Until somebody writes one, it goes by the name.
  const own = writing.drafts[PREFIX]?.text
  const prefix = own ?? prefixFrom(name)
  const begins = useRef<HTMLInputElement>(null)
  const op: Op = { owner: { add_team: { prefix, name: name.trim() } } }
  // Also if it was sent before this window went and came back.
  const isBusy = isOnItsWay(useUnsaved(), op) || sending.isSaving || isMade
  const isTaken = !isBusy && taken.includes(prefix)
  const isOdd = prefix !== '' && !isPrefix(prefix)
  // A name without Latin letters gives nothing to begin with.
  const isMissing = prefix === '' && name.trim() !== ''
  const canAdd = name.trim() !== '' && isPrefix(prefix) && !isTaken
  const add = () => {
    if (!canAdd || isBusy || off !== undefined) return
    sending.send(op, () => {
      writing.putAway(NAME, name)
      if (own !== undefined) writing.putAway(PREFIX, own)
      onMade(prefix)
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
