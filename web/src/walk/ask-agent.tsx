import { useRef } from 'react'
import { Icon } from '../icons/icon.tsx'
import { Button, IconButton } from '../parts/button.tsx'
import { isComposing } from '../parts/composing.ts'
import { useGoesAway } from '../parts/hanging.ts'
import { Field } from '../parts/field.tsx'
import { Words } from '../parts/long-words.tsx'
import { Picker } from '../parts/picker.tsx'
import { Refused } from '../parts/refused.tsx'
import { Scroller } from '../parts/scroller.tsx'
import { Copies } from './failed.tsx'
import { withNumbers } from './how.ts'
import { Goes, headHere, Say } from './pieces.tsx'
import type { Asking } from './props.ts'

/** The chat beside a step. Before anything goes, all that goes along stands there word for word,
    and to whom it goes. */
export function AskAgent({ asking, onCopy, off }: { asking: Asking; onCopy: () => Promise<void>; off?: string | undefined }) {
  const { first, missing, models, model, onModel, goesTo, question, onQuestion, onSend, isSending, refused, talk, onClose } = asking
  const isEmpty = question.trim() === ''
  const field = useRef<HTMLInputElement>(null)
  // While the chat stays open, the step's head can be hidden in a narrow window.
  const close = useRef<HTMLButtonElement>(null)
  const inChat = () => close.current
  const send = () => {
    if (isEmpty || isSending || off !== undefined || model === null) return
    onSend()
    // Send turns off as soon as the question clears.
    field.current?.focus()
  }
  return (
    <section
      ref={useGoesAway<HTMLElement>(headHere)}
      className="walk-ask"
      aria-label="Ask an agent"
      onKeyDown={(event) => {
        // What hangs on something in here, such as the list of models, closes by itself.
        if (event.key !== 'Escape' || isComposing(event) || !event.currentTarget.contains(event.target as Node)) return
        onClose()
      }}
    >
      <header>
        <Icon name="rooms" size={17} color="mut" />
        <h2>Ask an agent</h2>
        <span>· Talks only, presses nothing</span>
        <IconButton ref={close} icon="close" label="Close the chat" size={28} iconSize={15} onPress={onClose} />
      </header>
      <Scroller label="The chat" className="walk-ask-scroll">
        <div className="walk-ask-inside">
          <section className="walk-sent" aria-labelledby="walk-sent">
            <header>
              <Icon name="seal" size={15} color="done" />
              <h3 id="walk-sent">{talk === undefined ? 'This goes with your question' : 'Sent with your question'}</h3>
              <Goes key={first} returnTo={inChat}><Copies onCopy={onCopy} look="text">Copy for somebody</Copies></Goes>
            </header>
            <pre><Words>{withNumbers(first)}</Words></pre>
            <p>This is all of it. Your key, your name, your mail address and your account are left out.</p>
          </section>
          {talk}
        </div>
      </Scroller>
      <footer>
        {missing !== undefined ? (
          <p role="status"><Say>{missing}</Say> You can copy the text above for somebody who knows.</p>
        ) : (
          <Goes returnTo={inChat}>
            <form onSubmit={(event) => { event.preventDefault(); send() }}>
              <Field
                label="Your question"
                inputRef={field}
                hideLabel
                autoFocus
                placeholder={talk === undefined ? 'What do you want to know?' : 'Ask another question…'}
                value={question}
                onChange={onQuestion}
                autoComplete="off"
                end={
                  <>
                    <Picker label="Who answers" none="Pick a model" caret choices={models} value={model} onChange={onModel} off={off} />
                    <Button type="submit" look="primary" size="snug" icon="send" isDisabled={isEmpty} isPending={isSending} off={off ?? (model === null ? 'Pick a model first' : undefined)}>
                      Send
                    </Button>
                  </>
                }
              />
              <Refused isKept>{refused && <Say>{refused}</Say>}</Refused>
              <p><Say>{goesTo}</Say> It can’t read a key or press a button.</p>
            </form>
          </Goes>
        )}
      </footer>
    </section>
  )
}
