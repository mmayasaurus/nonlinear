import { useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { useGoesAway, useSentIt, type ReturnTo } from '../../parts/hanging.ts'
import { Icon } from '../../icons/icon.tsx'
import { ONLY_HERE, AWAY } from '../../parts/away.ts'
import { Popup } from '../../parts/popup.tsx'
import { Passage } from '../../parts/suggested.tsx'
import { toast, useBelowToasts } from '../../parts/toast.tsx'
import { changedLines } from '../folders/written-lines.ts'
import { useSendingTold } from '../panes/sending.tsx'
import { Refused } from '../said/refused.tsx'
import { counted } from '../said/said.ts'
import type { useEditing } from './editing.ts'
import type { PageSuggesting } from './made-of.ts'
import { Quietly, Strip } from './panel.tsx'

/** So many passages are shown before they are sent. All of them stand beside the page afterwards. */
const SHOWN = 3

interface SuggestFootProps {
  suggesting: PageSuggesting
  edit: Pick<ReturnType<typeof useEditing>, 'foot' | 'root'>
  /** They were sent, and stand beside the page now. */
  onSent: () => void
  /** Throws the words away, with an Undo. */
  onDiscard: () => void
  off?: string | undefined
}

/** Below the page in "Suggesting": nothing that is written here is in the page, and "Suggest…" sends
    it. It is there from the first moment on, so the text never moves while somebody writes. */
export function SuggestFoot({ suggesting, edit: { foot, root }, onSent, onDiscard, off }: SuggestFootProps) {
  const { text } = suggesting
  useBelowToasts(foot)
  const [isOpen, setOpen] = useState(false)
  const state = text.state !== undefined && 'says' in text.state ? text.state.says : off === AWAY && text.isWritten ? ONLY_HERE : undefined
  const toText = () => root.current?.querySelector<HTMLElement>('.page-write, textarea')
  return (
    <section aria-label="Suggesting" className="page-foot" ref={foot}>
      <div className="page-foot-line docs-suggest-foot">
        <span role="status">{state ?? (text.isWritten ? 'Your suggestion isn’t sent yet.' : 'What you write becomes a suggestion. The page stays as it is.')}</span>
        {text.isWritten && (
          <Goes returnTo={toText}>
            <Button look="quiet" onPress={onDiscard}>Discard</Button>
            <Popup label="Suggest a change" width={340} side="top end" isOpen={isOpen} onOpenChange={setOpen} returnTo={toText}
              button={<Button look="primary" size="small">Suggest…</Button>}>
              <Ready {...{ suggesting, off }} onClose={() => { setOpen(false) }} onSent={onSent} />
            </Popup>
          </Goes>
        )}
      </div>
    </section>
  )
}

/** What was changed, why, and the press that sends it. The two texts are compared once, when it opens. */
function Ready({ suggesting: { text, from, why, onWhy, onSuggest }, onClose, onSent, off }: Pick<SuggestFootProps, 'suggesting' | 'onSent' | 'off'> & { onClose: () => void }) {
  const [places] = useState(() => {
    const [was, now] = [from.split('\n'), text.value.split('\n')]
    return changedLines(was, now).map(({ a0, a1, b0, b1 }) => ({ was: was.slice(a0, a1).join('\n').trim(), now: now.slice(b0, b1).join('\n').trim() }))
      .filter((place) => place.was !== '' || place.now !== '')
  })
  const { send, stateOf } = useSendingTold()
  const { isSending, problem } = stateOf('suggest')
  const suggest = () => {
    send('suggest', { no: 'Your suggestion wasn’t sent. Your text is still in the page’s draft.' }, async () => {
      const count = await onSuggest()
      toast(count === 0
        ? { text: 'Nothing to suggest', note: 'The page already says this.' }
        : { text: `Suggested ${counted(count, 'change')}`, icon: 'check', note: 'The page changes once somebody accepts.' })
      onClose()
      if (count > 0) onSent()
    })
  }
  return (
    <div className="docs-suggest">
      <strong>Suggest a change</strong>
      <div className="docs-suggest-places">
        {places.slice(0, SHOWN).map((place, i) => <Passage key={i} {...place} />)}
        {places.length > SHOWN && <p>And {counted(places.length - SHOWN, 'more passage')}.</p>}
      </div>
      <Field label="Why? (optional)" value={why} onChange={onWhy} autoFocus onKeyDown={(event) => {
        if (event.key === 'Enter' && off === undefined && !isSending) suggest()
      }} />
      {problem !== undefined && <Refused what="Your suggestion wasn’t sent.">{problem}</Refused>}
      <div className="docs-suggest-acts">
        <Button size="small" look="quiet" onPress={onClose}>Cancel</Button>
        <Button size="small" off={off} isPending={isSending} onPress={suggest}>Suggest</Button>
      </div>
    </div>
  )
}

/** They go with the words, when those were sent or thrown away. */
function Goes({ children, returnTo }: { children: React.ReactNode; returnTo: ReturnTo }) {
  const box = useGoesAway<HTMLSpanElement>(returnTo, () => true)
  return <span ref={box} className="docs-suggest-acts">{children}</span>
}

/** A suggestion that was begun and never sent, here or in another window. */
export function Unsent({ names, onContinue, onDiscard, returnTo }: { names: readonly string[]; onContinue: (name: string) => void; onDiscard: (name: string) => void; returnTo: ReturnTo }) {
  const { sent, isOwn } = useSentIt(false)
  const box = useGoesAway<HTMLDivElement>(returnTo, isOwn)
  const [name] = names
  if (name === undefined) return null
  return (
    <div ref={box} className="docs-changed">
      <Strip
        isQuiet
        lead={<span className="docs-strip-icon"><Icon name="comment" size={20} /></span>}
        acts={<>
          <Button look="text" onPress={() => { sent(); onContinue(name) }}>Continue</Button>
          <Quietly><Button look="text" onPress={() => { sent(); onDiscard(name) }}>Discard</Button></Quietly>
        </>}
      >
        {names.length === 1 ? 'You have a suggestion for this page that isn’t sent yet.' : `You have ${String(names.length)} suggestions for this page that aren’t sent yet.`}
      </Strip>
    </div>
  )
}
