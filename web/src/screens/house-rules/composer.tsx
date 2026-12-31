import type { Ref } from 'react'
import { sendsHere } from '../../keys.ts'
import { whileAway } from '../../parts/away.ts'
import { Button, IconButton } from '../../parts/button.tsx'
import { isComposing } from '../../parts/composing.ts'
import { Dialog } from '../../parts/dialog.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { textOf, type Drafting, type Sending } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Picker, type PickerChoice } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import { useRestsForNewWords } from '../crew/rests.ts'
import { EVERY, Mark, namedOf, type RulesKnown } from './who.tsx'

/** The name of the draft: the words of one rule. */
export const WORDS = 'words'

export interface ComposerProps {
  /** Says what is written here, and for VoiceOver what the field is. */
  label: string
  placeholder?: string
  /** Its words as they stand, for one that is there. */
  from?: string
  /** For whom it is, as `keyOf` says it. */
  whom: readonly string[]
  onWhom: (keys: readonly string[]) => void
  choices: readonly PickerChoice<string>[]
  known: RulesKnown
  writing: Drafting
  sending: Sending
  /** What something in the words looks like, such as a password. It isn't saved yet. */
  looksLike: string | undefined
  /** What stands there now, if another window has changed it since the writing began. Only
      saving on purpose replaces that. */
  conflict?: string | undefined
  /** `notAKey`: the owner has looked at that and says that it is none. */
  onSave: (words: string, notAKey: boolean, replaces: boolean) => void
  onCancel: () => void
  save: string
  off: string | undefined
  /** Opens the same words in a larger box. */
  onLarger?: (() => void) | undefined
  fieldRef?: Ref<HTMLTextAreaElement> | undefined
  /** What has the focus once this has gone: what opens it again. */
  returnTo?: ReturnTo
  autoFocus?: boolean
}

const wordsIn = ({ writing, from = '' }: Pick<ComposerProps, 'writing' | 'from'>) => writing.drafts[WORDS] ? textOf(writing, WORDS) : from

/** Going back to the original words while saving is another edit. */
export function writeRuleWords(writing: Drafting, text: string, from: string | undefined, saving: boolean) {
  if (!saving && text === (from ?? '')) writing.throwAway(WORDS)
  else writing.write(WORDS, text, from)
}

/** The field with the words, and for whom they are. */
function Inside({ lines, look, ...of }: ComposerProps & { lines: number; look: 'large' | 'bare' }) {
  const { label, placeholder, from, whom, choices, known, writing, sending, looksLike, conflict, onSave, off, fieldRef, autoFocus = false } = of
  const { begins, isStill } = useRestsForNewWords(conflict ?? '')
  const onWhom = (keys: readonly string[]) => {
    sending.changed?.()
    of.onWhom(keys)
  }
  const words = wordsIn(of)
  const every = whom.includes(EVERY)
  return (
    <>
      <div className="house-words">
        <Field
          label={label}
          hideLabel
          {...(placeholder !== undefined && { placeholder })}
          lines={lines}
          look={look}
          value={words}
          onChange={(text) => {
            sending.changed?.()
            writeRuleWords(writing, text, from, sending.isSaving)
          }}
          onKeyDown={(event) => {
            // Escape is for the form around it.
            if (event.key === 'Escape') event.continuePropagation()
            if (!sendsHere(event, 'command')) return
            event.preventDefault()
            if (!event.repeat && words.trim() !== '' && off === undefined && conflict === undefined) onSave(words, false, false)
          }}
          off={whileAway(off)}
          {...(fieldRef && { inputRef: fieldRef })}
          autoFocus={autoFocus}
        />
      </div>
      <div className="house-for" role="group" aria-label="Who this rule is for">
        <span className="house-for-word" aria-hidden="true">For:</span>
        {whom.map((key) => {
          const { name, icon } = namedOf(key, known)
          return (
            <span key={key} className="house-chip">
              <Mark icon={icon} />
              <Words>{name}</Words>
              {key !== EVERY && (
                <IconButton
                  icon="close"
                  size={26}
                  iconSize={12}
                  label={`Remove ${name}`}
                  onPress={() => {
                    const left = whom.filter((one) => one !== key)
                    onWhom(left.length > 0 ? left : [EVERY])
                  }}
                />
              )}
            </span>
          )
        })}
        <Picker
          several
          label={every ? 'Choose some agents' : 'Add another'}
          none=""
          says={every ? 'Choose some agents…' : 'Add another…'}
          icon="plus"
          choices={choices}
          value={every ? [] : whom}
          onChange={(keys) => { onWhom(keys.length > 0 ? keys : [EVERY]) }}
          search="Find an agent, model, project or team"
          nothing="Nothing found."
          width={360}
        />
        {whom.length > 1 && <span className="house-once">One rule applies to all your choices.</span>}
      </div>
      {conflict !== undefined && <p className="house-conflict" role="alert">This rule changed in another window. Saving will replace that version with your edits.</p>}
      {looksLike !== undefined && (
        <div className="house-key" role="alert">
          <p>
            <strong>This might contain a password or key.</strong> It would go to the AI company behind each agent this rule applies to and stay in your backups.
          </p>
          <Button size="small" off={off} onPressStart={begins} onPress={() => { if (isStill()) onSave(words, true, conflict !== undefined) }}>Save anyway</Button>
        </div>
      )}
      <Refused what="Not saved.">{sending.refused}</Refused>
    </>
  )
}

export const countWords = (text: string) => text.trim() === '' ? 0 : text.trim().split(/\s+/).length

const WHEN = 'Agents get this rule when they start. If they’re already working, they get it with their next command.'

/** Writing a rule, right where it will stand. */
export function Composer(props: ComposerProps) {
  const { onCancel, onSave, onLarger, save, sending, conflict, off, returnTo } = props
  const { begins, isStill } = useRestsForNewWords(conflict ?? '')
  const words = wordsIn(props)
  const box = useGoesAway<HTMLDivElement>(returnTo)
  return (
    <div
      ref={box}
      className="house-composer"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented || isComposing(event)) return
        event.preventDefault()
        event.stopPropagation()
        onCancel()
      }}
    >
      <Inside {...props} lines={2} look="bare" />
      <div className="house-foot">
        <span>{WHEN}</span>
        {onLarger && <IconButton icon="write" label="Open in a larger box" onPress={onLarger} />}
        <Button size="small" onPress={onCancel}>Cancel</Button>
        <Button
          size="small" look="primary" isPending={sending.isSaving} isDisabled={words.trim() === ''} off={off}
          onPressStart={begins} onPress={() => { if (isStill()) onSave(words, false, conflict !== undefined) }}
        >
          {conflict === undefined ? save : 'Replace saved rule'}
        </Button>
      </div>
    </div>
  )
}

/** The same in a box over the page, with room for a longer text. */
export function CustomInstructions(props: ComposerProps & { isOpen: boolean }) {
  const { isOpen, onCancel, onSave, save, sending, off, returnTo } = props
  const words = wordsIn(props)
  const count = countWords(words)
  return (
    <Dialog
      title="Custom instructions"
      sub="Agents get your words exactly as you write them."
      isOpen={isOpen}
      onClose={onCancel}
      returnTo={returnTo}
      width={620}
      stays={sending.isSaving}
      note={count > 0 ? `${count.toLocaleString('en-US')} ${count === 1 ? 'word' : 'words'}` : undefined}
      actions={
        <>
          <Button onPress={onCancel}>Cancel</Button>
          <Button look="primary" isPending={sending.isSaving} isDisabled={words.trim() === ''} off={off} onPress={() => { onSave(words, false, false) }}>{save}</Button>
        </>
      }
    >
      <div className="house-custom">
        <Inside {...props} lines={7} look="large" autoFocus />
        <p className="house-when">{WHEN}</p>
      </div>
    </Dialog>
  )
}

