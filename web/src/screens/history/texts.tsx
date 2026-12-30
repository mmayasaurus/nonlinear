import { useMemo, useState } from 'react'
import { FromOutside } from '../../icons/marks.tsx'
import { BothText, differing, whatDiffers } from '../../parts/both-values.tsx'
import { Button } from '../../parts/button.tsx'
import { copyHere } from '../../parts/copy.ts'
import { Dialog } from '../../parts/dialog.tsx'
import { toast } from '../../parts/toast.tsx'
import { useStore } from '../../store/hooks.tsx'
import { Refused } from '../said/refused.tsx'
import { pastInWords, type PastLine } from './past.ts'

interface Reading {
  data: number
  event: number
  answer?: PastLine
  problem?: string
}

/** One request per press. A late answer belongs only to the window that asked for it. */
export function useHistoryTexts(lines: readonly PastLine[], data: number) {
  const store = useStore()
  const [reading, setReading] = useState<Reading>()
  const line = reading && lines.find((one) => one.event === reading.event)
  const close = () => { setReading(undefined) }
  if (reading && (reading.data !== data || !line?.more_text)) close()
  const show = (event: number) => {
    if (data !== store.whichData()) return
    const request = { data, event }
    setReading(request)
    const take = (reply: Reading) => { setReading((now) => now === request ? reply : now) }
    store.call({ window: { history_texts: { event } } }).then(
      (answer) => { take({ ...request, answer }) },
      (why: unknown) => { take({ ...request, problem: why instanceof Error ? why.message : String(why) }) },
    )
  }
  return { show, close, line, answer: reading?.answer, problem: reading?.problem }
}

export type Texts = ReturnType<typeof useHistoryTexts>

export function ShowTexts({ event, show }: { event: number; show: Texts['show'] }) {
  return <Button look="quiet" size="small" onPress={() => { show(event) }}>Show both texts</Button>
}

/** Splitting millions of letters into sentences can take longer than the comparison itself.
    For those, and for a change within a single sentence, mark the span that changed. */
function compare(before: string, after: string) {
  if (before === after) return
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
  const side = (text: string) => [
    { text: text.slice(0, start), differs: false },
    { text: text.slice(start, text.length - end), differs: true },
    { text: text.slice(text.length - end), differs: false },
  ]
  return { pieces: [side(before), side(after)], note: 'The underlines run from the first difference to the last.' }
}

export function HistoryTexts({ texts, onUndo, isUndoing, off }: {
  texts: Texts
  onUndo: (line: PastLine) => void
  isUndoing?: boolean
  off: string | undefined
}) {
  const { line, answer, problem, close } = texts
  const before = answer?.before ?? ''
  const after = answer?.after ?? ''
  const difference = useMemo(() => compare(before, after), [before, after])
  return (
    <Dialog
      title={line ? pastInWords(line) : 'Both texts'}
      sub={difference?.note}
      width={860}
      isOpen={line !== undefined}
      onClose={close}
      actions={
        <>
          {line?.can_undo && answer?.can_undo && (
            <Button
              icon="undo"
              isPending={isUndoing}
              off={off}
              onPress={() => {
                close()
                onUndo(line)
              }}
            >
              Undo
            </Button>
          )}
          <Button onPress={close}>Close</Button>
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
              press="Copy"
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
