import { useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { useGoesAway, useSentIt, type ReturnTo } from '../../parts/hanging.ts'
import { Icon } from '../../icons/icon.tsx'
import { LongList } from '../../parts/long-list.tsx'
import { ONLY_HERE, AWAY } from '../../parts/away.ts'
import { Popup } from '../../parts/popup.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Passage } from '../../parts/suggested.tsx'
import { toast, useBelowToasts } from '../../parts/toast.tsx'
import { changedLines } from '../folders/written-lines.ts'
import { useSendingTold } from '../panes/sending.tsx'
import { Refused } from '../said/refused.tsx'
import { counted } from '../said/said.ts'
import type { useEditing } from './editing.ts'
import type { PageSuggesting } from './made-of.ts'
import { Quietly, Strip } from './panel.tsx'

/** So many passages are shown at first, before they are sent. */
const SHOWN = 10

interface SuggestFootProps {
  suggesting: PageSuggesting
  edit: Pick<ReturnType<typeof useEditing>, 'foot' | 'root'>
  /** They were sent, and stand beside the page now. */
  onSent: (sent: string) => void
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
        <span role="status">{state ?? (text.isWritten ? 'You haven’t sent your suggestion yet.' : 'You’re suggesting changes. The page won’t change until they’re accepted.')}</span>
        {text.isWritten && (
          <Goes returnTo={toText}>
            <Button look="quiet" onPress={onDiscard}>Discard draft</Button>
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

const passagesOf = (from: string, text: string) => {
  const [was, now] = [from.split('\n'), text.split('\n')]
  return changedLines(was, now).map(({ a0, a1, b0, b1 }) => ({ was: was.slice(a0, a1).join('\n').trim(), now: now.slice(b0, b1).join('\n').trim() }))
    .filter((place) => place.was !== '' || place.now !== '')
    .map((place, id) => ({ id, ...place }))
}

/** What was changed, why, and the press that sends it. Only what shows here is sent: if the draft
    changes meanwhile, in another window, somebody has to look at it again first. */
export function Ready({ suggesting: { text, from, why, onWhy, onSuggest }, onClose, onSent, off }: Pick<SuggestFootProps, 'suggesting' | 'onSent' | 'off'> & { onClose: () => void }) {
  const [shown, show] = useState(() => ({ from, text: text.value, places: passagesOf(from, text.value) }))
  const isOld = shown.text !== text.value || shown.from !== from
  /** These words were sent, and the page had them already. */
  const [said, setSaid] = useState<string>()
  const { places } = shown
  const { send, stateOf } = useSendingTold()
  const { isSending, problem } = stateOf('suggest')
  const suggest = () => {
    send('suggest', { no: 'Your suggestion is still in drafts. Check the page before sending it again.' }, async () => {
      const count = await onSuggest(shown)
      if (count === 0) {
        setSaid(shown.text)
        return
      }
      toast({ text: `Suggested ${counted(count, 'change')}`, icon: 'check', note: 'Each change takes effect when it’s accepted.' })
      onClose()
      onSent(shown.text)
    })
  }
  return (
    <div className="docs-suggest">
      <strong>Suggest a change</strong>
      <Scroller label="What you changed" className="docs-suggest-places">
        <LongList label="Passages" rows={places} first={SHOWN}>
          {(some) => some.map((place) => <div key={place.id} data-key={place.id}><Passage was={place.was} now={place.now} /></div>)}
        </LongList>
      </Scroller>
      <Field label="Why? (optional)" value={why} onChange={onWhy} autoFocus onKeyDown={(event) => {
        if (event.key === 'Enter' && off === undefined && !isSending && !isOld) suggest()
      }} />
      {problem !== undefined && <Refused what="Check the page before trying again.">{problem}</Refused>}
      <p role="status" className="docs-suggest-says">
        {isOld && !isSending ? 'This suggestion was changed in another window. Look at it again before you send it.' : said === text.value ? 'Nothing was sent. The page already says this.' : null}
      </p>
      <div className="docs-suggest-acts">
        <Button size="small" look="quiet" onPress={onClose}>Cancel</Button>
        {isOld && !isSending
          ? <Button size="small" onPress={() => { show({ from, text: text.value, places: passagesOf(from, text.value) }) }}>Show the changes</Button>
          : <Button size="small" off={off} isPending={isSending} onPress={suggest}>Suggest</Button>}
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
          <Button look="text" onPress={() => { sent(); onContinue(name) }}>Resume draft</Button>
          <Quietly><Button look="text" onPress={() => { sent(); onDiscard(name) }}>Discard draft</Button></Quietly>
        </>}
      >
        {names.length === 1 ? 'You have an unsent suggestion for this page.' : `You have ${String(names.length)} unsent suggestions for this page.`}
      </Strip>
    </div>
  )
}
