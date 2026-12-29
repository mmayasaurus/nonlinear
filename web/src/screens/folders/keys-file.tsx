import { useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Answers, Panel } from '../docs/panel.tsx'
import { TextView } from '../files/views.tsx'
import type { OpenKeys } from './made-of.ts'
import { Gone } from './gone.tsx'
import { TextFile } from './text-file.tsx'

interface KeysFileProps {
  path: string
  name: string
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

/** A file that may hold passwords. It is only a name until somebody wants to see it, and it is
    closed again as soon as something else is opened. It opens to be read. */
export function KeysFile({ path, name, useKeys, onShowInFinder, onOpenIn, onClose, off, textOff }: KeysFileProps) {
  const [step, setStep] = useState<Step>('asks')
  const [keepsOld, setKeepsOld] = useState(true)
  const open = useKeys(path, step !== 'asks')
  const box = useRef<HTMLElement>(null)
  /** The next step has the focus, because the button that led to it is gone. */
  const go = (to: Step) => {
    setStep(to)
    requestAnimationFrame(() => {
      if (document.activeElement === null || document.activeElement === document.body) box.current?.focus()
    })
  }
  if (step === 'changing') {
    return (
      <section ref={box} className="keys-changing" aria-label={`Changing ${name}`} tabIndex={-1}>
        <TextFile
          name={name}
          open={open}
          onSave={() => {
            open.onSave(keepsOld)
          }}
          onOpenIn={onOpenIn}
          off={textOff}
          foot={keepsOld ? 'The file as it was is kept, so you can put it back.' : 'Nothing of the file as it was is kept.'}
          footRight="No draft of this file is kept. Save it before you close the window."
        />
      </section>
    )
  }
  return (
    <Scroller label={name} className="folder-scroll">
      <section ref={box} className="folder-column" aria-label={name} tabIndex={-1}>
        <h2 className="keys-title"><Icon name="key" size={22} /><Words>{name}</Words></h2>
        {step === 'asks' && (
          <Panel label="Show this file?">
            <div className="docs-panel-inside">
              <h3><Words>{`${name} may hold passwords. Show it?`}</Words></h3>
              <ul className="keys-does">
                <li><Icon name="check" size={17} />It opens here, until you close it.</li>
                <li><Icon name="close" size={17} />Nothing of it goes into search, into the history or to an agent.</li>
              </ul>
              <Answers
                answers={[
                  { id: 'show', name: 'Show it anyway', off, onPress: () => { go('shown') } },
                  { id: 'finder', name: 'Show in Finder', off, onPress: onShowInFinder },
                  { id: 'closed', name: 'Leave it closed', onPress: onClose },
                ]}
              />
            </div>
          </Panel>
        )}
        {step === 'asks to change' && (
          <Panel label="Change this file?">
            <div className="docs-panel-inside">
              <h3><Words>{`Change ${name}?`}</Words></h3>
              <ul className="keys-does">
                <li><Icon name="check" size={17} />The file as it is now is kept in the history, so you can put it back.</li>
                <li><Icon name="key" size={17} />So a password that you take out of it is still in the history. If you don’t want that, keep none.</li>
              </ul>
              <Answers
                answers={[
                  { id: 'keep', name: 'Keep the old one, and change it', off: textOff, onPress: () => { setKeepsOld(true); go('changing') } },
                  { id: 'none', name: 'Keep none, and change it', off: textOff, onPress: () => { setKeepsOld(false); go('changing') } },
                  { id: 'back', name: 'Leave it as it is', onPress: () => { go('shown') } },
                ]}
              />
            </div>
          </Panel>
        )}
        {step === 'shown' && (
          <>
            <div className="keys-acts">
              <span>It is open until you close it. Agents don’t see it.</span>
              <Button size="snug" off={textOff} onPress={() => { go('asks to change') }}>Change it…</Button>
              <Button size="snug" onPress={onClose}>Close it</Button>
            </div>
            {open.text === undefined ? (
              <p className="docs-about-note" aria-busy="true">Opening the file…</p>
            ) : open.text === null ? (
              <Gone what="file" />
            ) : (
              <div className="keys-text"><TextView text={open.text} name={name} /></div>
            )}
          </>
        )}
      </section>
    </Scroller>
  )
}
