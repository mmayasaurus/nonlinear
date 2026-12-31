import { useRef, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { useThrowAway } from '../../parts/thrown-away.ts'
import { Answers, Panel, Quietly, Strip } from '../docs/panel.tsx'
import { TextView } from '../files/views.tsx'
import { useSending } from '../panes/sending.tsx'
import { Gone } from './gone.tsx'
import type { Folder, OpenKeys } from './made-of.ts'
import { toList } from './places.ts'
import { TextFile } from './text-file.tsx'
import { useWrittenKeys } from './written-keys.ts'

interface KeysFileProps {
  folder: Pick<Folder, 'id' | 'agents' | 'agents_see_keys'>
  path: string
  name: string
  /** Somebody took the file away. What was typed in it is still here. */
  isGone?: boolean
  /** What is in it. It is a hook of the store, and asks for nothing before `isShown`. */
  useKeys: (path: string, isShown: boolean) => OpenKeys
  onShowInFinder: () => void
  onOpenIn: () => void
  /** Leaves it closed, or closes it: back to the folder that it lies in. */
  onClose: () => void
  off?: string | undefined
  /** Why nothing can be written there. */
  textOff?: string | undefined
}

type Step = 'asks' | 'shown' | 'asks to change' | 'changing'
const nothing = () => undefined

/** A file that may hold passwords. It is only a name until somebody wants to see it, and it is
    closed again as soon as something else is opened. It opens to be read. What was typed in it stays
    in this window, and nowhere else, until it is saved. */
export function KeysFile({ folder, path, name, isGone = false, useKeys, onShowInFinder, onOpenIn, onClose, off, textOff }: KeysFileProps) {
  const [step, setStep] = useState<Step>('asks')
  const { written, write, save } = useWrittenKeys(folder.id, path)
  const [keepsOld, setKeepsOld] = useState(written?.keepsOld ?? true)
  const { onSave, ...open } = useKeys(path, step !== 'asks' && !isGone)
  const text = isGone ? null : open.text
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('save')
  const around = useGoesAway<HTMLDivElement>(toList)
  const box = useRef<HTMLElement>(null)
  const drop = useThrowAway({
    drafts: written ? { words: { from: written.from, text: written.text } } : {},
    write: (_which, words, from) => { write({ name, text: words, from, keepsOld }) },
    throwAway: () => { write(null) },
  })
  /** The next step has the focus, because the button that led to it is gone. */
  const go = (to: Step) => {
    setStep(to)
    requestAnimationFrame(() => {
      if (document.activeElement === null || document.activeElement === document.body) box.current?.focus()
    })
  }
  const agentsSee = folder.agents !== 'no' && folder.agents_see_keys
  const wasWriting = written && (step === 'asks' || step === 'shown') && (
    <Strip
      isQuiet
      lead={<span className="docs-strip-icon"><Icon name="key" size={20} /></span>}
      acts={
        <>
          <Button look="text" off={isGone ? undefined : textOff} onPress={() => { go('changing') }}>{isGone ? 'Show my changes' : 'Resume draft'}</Button>
          <Quietly>
            <Button
              look="text"
              onPress={() => {
                drop('words')
                // This line goes with them.
                box.current?.focus()
              }}
            >
              Discard changes
            </Button>
          </Quietly>
        </>
      }
    >
      <strong>You have unsaved changes.</strong> They’re only in this window.
    </Strip>
  )
  if (step === 'changing') {
    return (
      <div ref={around} className="keys-file">
        <section ref={box} className="keys-changing" aria-label={`Changing ${name}`} tabIndex={-1}>
          <TextFile
            name={name}
            open={{
              text,
              isSaving: isSending,
              writing: {
                value: written?.text ?? text ?? '',
                isWritten: written !== undefined,
                onChange: (now) => { write({ name, text: now, from: written?.from ?? text ?? '', keepsOld }) },
                saveTyped: nothing,
                saveShown: nothing,
                reset: () => { write(null) },
                state: problem === undefined ? undefined : { state: 'refused', says: problem },
              },
            }}
            onSave={() => {
              if (!written) return
              const { text: sent, from } = written
              send('save', () => save(sent, () => onSave({ text: sent, from, keeps_old: keepsOld })))
            }}
            onOpenIn={onOpenIn}
            off={textOff}
            foot={keepsOld ? 'You can restore the previous version of this file.' : 'No copy of the previous version is kept.'}
            footRight="Until you save, your text exists only in this window. Nonlinear never saves it as a draft."
          />
        </section>
      </div>
    )
  }
  return (
    <div ref={around} className="keys-file">
      <Scroller label={name} className="folder-scroll">
        <section ref={box} className="folder-column" aria-label={name} tabIndex={-1}>
          <h2 className="keys-title"><Icon name="key" size={22} /><Words>{name}</Words></h2>
          {wasWriting}
          {isGone && <Gone what="file" />}
          {step === 'asks' && !isGone && (
            <AskToShow {...{ name, agentsSee }}>
              <Answers answers={[
                { id: 'show', name: 'Show file anyway', off, onPress: () => { go('shown') } },
                { id: 'finder', name: 'Show in Finder', off, onPress: onShowInFinder },
                { id: 'closed', name: 'Keep closed', onPress: onClose },
              ]} />
            </AskToShow>
          )}
          {step === 'asks to change' && !isGone && (
            <Panel label="Change this file?">
              <div className="docs-panel-inside">
                <h3><Words>{`Change ${name}?`}</Words></h3>
                <ul className="keys-does">
                  <li><Icon name="check" size={17} />The current version stays in history so you can restore it.</li>
                  <li><Icon name="key" size={17} />A password you remove will still be in history. Choose “Edit without a copy” to avoid saving the current version.</li>
                </ul>
                <Answers
                  answers={[
                    { id: 'keep', name: 'Save a copy and edit', off: textOff, onPress: () => { setKeepsOld(true); go('changing') } },
                    { id: 'none', name: 'Edit without a copy', off: textOff, onPress: () => { setKeepsOld(false); go('changing') } },
                    { id: 'back', name: 'Cancel', onPress: () => { go('shown') } },
                  ]}
                />
              </div>
            </Panel>
          )}
          {step === 'shown' && !isGone && (
            <>
              <div className="keys-acts">
                <span>This file stays open until you close it. {agentsSee ? 'Agents can see this file.' : 'Agents can’t see this file.'}</span>
                {!written && <Button size="snug" off={textOff} onPress={() => { go('asks to change') }}>Edit file…</Button>}
                <Button size="snug" onPress={onClose}>Close</Button>
              </div>
              {text === undefined ? (
                <p className="docs-about-note" aria-busy="true">Opening the file…</p>
              ) : text === null ? (
                <Gone what="file" />
              ) : (
                <div className="keys-text"><TextView text={text} name={name} /></div>
              )}
            </>
          )}
        </section>
      </Scroller>
    </div>
  )
}

export function AskToShow({ name, agentsSee = false, children }: { name: string; agentsSee?: boolean; children: ReactNode }) {
  return (
    <Panel label="Show this file?">
      <div className="docs-panel-inside">
        <h3><Words>{`${name} may hold passwords. Show it?`}</Words></h3>
        <ul className="keys-does">
          <li><Icon name="check" size={17} />The file stays open here until you close it.</li>
          <li><Icon name="close" size={17} />{agentsSee ? 'Its contents won’t appear in search or history.' : 'Its contents won’t appear in search or history or be sent to agents.'}</li>
          {agentsSee && <li><Icon name="crew" size={17} />Agents can see this file because you’ve allowed access in the folder settings.</li>}
        </ul>
        {children}
      </div>
    </Panel>
  )
}
