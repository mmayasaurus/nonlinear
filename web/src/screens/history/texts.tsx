import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { FromOutside } from '../../icons/marks.tsx'
import { BothText, differing, whatDiffers } from '../../parts/both-values.tsx'
import { Button } from '../../parts/button.tsx'
import { copyHere } from '../../parts/copy.ts'
import { Dialog } from '../../parts/dialog.tsx'
import { restKeys, useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { toast } from '../../parts/toast.tsx'
import { useStore } from '../../store/hooks.tsx'
import { answerIn } from '../../store/in-parts.ts'
import type { Answered } from '../../store/store.ts'
import { words } from '../../store/words.ts'
import { Refused } from '../said/refused.tsx'
import { pastInWords, type PastLine } from './past.ts'

/** Keep the opened line even when new ones push it off the page. A change to the trash
    can make its words private or remove them for good, also when the line isn't here. */
export function useHistoryTexts(lines: readonly PastLine[], data: number) {
  const store = useStore()
  const [reading, setReading] = useState<{ data: number; line: PastLine }>()
  const event = reading?.data === data ? reading.line.event : undefined
  const found = event === undefined ? undefined : lines.find((one) => one.event === event)
  const op = useMemo(() => event === undefined ? undefined : { window: { history_texts: { event } } }, [event])
  useEffect(() => op && store.watch(op, { parts: ['trash'] }), [store, op])
  const read = useSyncExternalStore(store.subscribe, () => op && store.answered(op) as Answered<PastLine>)
  const [over, setOver] = useState<{ text: string }>()
  if (reading && (data !== reading.data || (found && !found.more_text) || read?.isGone)) {
    setReading(undefined)
    setOver({ text: data !== reading.data ? words.notInThisData : 'These texts are no longer available.' })
  }
  useLayoutEffect(() => {
    if (!over) return
    restKeys()
    toast(over)
  }, [over])
  const show = (event: number) => {
    if (data !== store.whichData()) return
    const line = lines.find((one) => one.event === event)
    if (line?.more_text) setReading({ data, line })
  }
  const close = () => { setReading(undefined) }
  const answer = read && answerIn(read, data)
  const line = found ?? reading?.line
  return { show, close, line, answer, problem: answer ? undefined : read?.problem }
}

export type Texts = ReturnType<typeof useHistoryTexts>

export function ShowTexts({ event, words, show }: { event: number; words: string; show: Texts['show'] }) {
  return (
    <Button look="quiet" size="small" label={`Show both texts: ${words}`} data-history-texts={event} onPress={() => { show(event) }}>
      Show both texts
    </Button>
  )
}

/** Splitting millions of letters into sentences can take longer than the comparison itself.
    For those, and for a change within a single sentence, mark the span that changed. */
function compare(before: string, after: string) {
  if (before === '' || after === '' || before === after) return
  if (Math.max(before.length, after.length) <= 100_000) {
    const pieces = differing(before, after)
    if (pieces) return { pieces, note: whatDiffers(pieces) }
  }
  let start = 0
  let end = 0
  const shorter = Math.min(before.length, after.length)
  while (start < shorter && before[start] === after[start]) start++
  while (end < shorter - start && before.at(-1 - end) === after.at(-1 - end)) end++
  // Two emoji may have half a character in common.
  if (/[\udc00-\udfff]/.test(before.charAt(start))) start--
  if (end && /[\udc00-\udfff]/.test(before.charAt(before.length - end))) end--
  if (start === 0 && end === 0) return
  const side = (text: string) => [
    { text: text.slice(0, start), differs: false },
    { text: text.slice(start, text.length - end), differs: true },
    { text: text.slice(text.length - end), differs: false },
  ]
  return { pieces: [side(before), side(after)], note: 'The underlines run from the first difference to the last.' }
}

function Undo({ onPress, isPending, off, returnTo }: {
  onPress: () => void
  isPending: boolean | undefined
  off: string | undefined
  returnTo: ReturnTo
}) {
  const button = useGoesAway<HTMLButtonElement>(returnTo)
  return <Button ref={button} icon="undo" isPending={isPending} off={off} onPress={onPress}>Undo</Button>
}

export function HistoryTexts({ texts, onUndo, isUndoing, off }: {
  texts: Texts
  onUndo: (line: PastLine) => void
  isUndoing?: boolean
  off: string | undefined
}) {
  const { line, answer, problem, close } = texts
  const closeButton = useRef<HTMLButtonElement>(null)
  const about = [answer?.issue ?? line?.issue, answer?.about].filter(Boolean).join(' ')
  const before = answer?.before ?? ''
  const after = answer?.after ?? ''
  const difference = useMemo(() => compare(before, after), [before, after])
  return (
    <Dialog
      title={line ? pastInWords(line) : 'Both texts'}
      sub={<>
        {about && <div><Words>{about}</Words></div>}
        {difference?.note}
      </>}
      width={860}
      isOpen={line !== undefined}
      onClose={close}
      actions={
        <>
          {line?.can_undo && answer?.can_undo && (
            <Undo
              returnTo={() => closeButton.current}
              isPending={isUndoing}
              off={off}
              onPress={() => {
                close()
                onUndo(line)
              }}
            />
          )}
          <Button ref={closeButton} onPress={close}>Close</Button>
        </>
      }
    >
      {problem !== undefined ? (
        <Refused what="The texts couldn’t be read.">{problem}</Refused>
      ) : !answer ? (
        <p role="status">Loading both texts…</p>
      ) : (
        <div className="both-texts">
          {[before, after].map((text, i) => (
            <BothText
              key={i}
              title={i === 0 ? 'Before' : 'After'}
              face={null}
              note={answer.outside || line?.outside ? <FromOutside /> : null}
              text={text}
              pieces={difference?.pieces[i]}
              icon="docs"
              press={i === 0 ? 'Copy the text before the change' : 'Copy the text after the change'}
              onPress={() => {
                copyHere(text).then(
                  () => toast({ text: 'Copied', icon: 'check' }),
                  () => toast({ text: 'It couldn’t be copied', note: 'Mark the words with the pointer, and press ⌘C.', wrong: true }),
                )
              }}
            />
          ))}
        </div>
      )}
    </Dialog>
  )
}
