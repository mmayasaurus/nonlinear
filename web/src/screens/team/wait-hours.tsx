import { useLayoutEffect, useRef, useState } from 'react'
import { whileAway } from '../../parts/away.ts'
import { Button } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { Segments } from '../../parts/segments.tsx'
import { WhileHere } from '../../parts/while-here.tsx'
import { useStillSays } from '../panes/still-says.ts'
import { counted } from '../said/said.ts'

export function WaitHours({ quiet = false, hours, off, onChoose }: { quiet?: boolean; hours: number | null; off: string | undefined; onChoose: (hours: number | null, then?: () => void) => void }) {
  const [other, setOther] = useState(false)
  const [typed, setTyped] = useState('')
  const valid = /^[1-9]\d*$/.test(typed.trim()) && Number(typed) <= 4_294_967_295
  const [pending, setPending] = useState<{ from: number | null; to: number }>()
  if (pending && hours !== pending.from) setPending(undefined)
  const shown = pending?.to ?? hours
  const isStill = useStillSays(typed)
  const choices = useRef<HTMLDivElement>(null)
  const saveButton = useRef<HTMLButtonElement>(null)
  const saved = useRef(false)
  useLayoutEffect(() => {
    if (!other && saved.current) {
      saved.current = false
      const now = choices.current?.querySelector<HTMLElement>('.segment[data-selected]')
      // From outside, the group first hands the focus on to the one that had it last, "Other…".
      now?.focus()
      now?.focus()
    }
  }, [other])
  const done = () => {
    if (!isStill()) return
    if (hours !== Number(typed)) setPending({ from: hours, to: Number(typed) })
    saved.current = saveButton.current === document.activeElement
    setOther(false)
    setTyped('')
  }
  const save = () => {
    if (hours === Number(typed)) done()
    else onChoose(Number(typed), done)
  }
  const label = quiet ? 'Wait before a worktree counts as quiet' : 'How long to wait for late checks'
  const values = [{ id: '24', name: '24 hours' }, { id: '168', name: '7 days' }]
  if (shown !== null && shown !== 24 && shown !== 168) values.push({ id: String(shown), name: counted(shown, 'hour') })
  return (
    <>
      <strong>{label}</strong>
      <p>{quiet ? 'With “Never”, a folder can count as finished while someone is still working in it.'
        : 'If checks are still running after a merge, the issue waits in Needs a check. After this time, a late result won’t finish it.'}</p>
      <div ref={choices}>
        <Segments
          label={label} off={off} value={other ? 'other' : shown === null ? 'never' : String(shown)}
          choices={[...values, { id: 'other', name: 'Other…' }, { id: 'never', name: quiet ? 'Never' : 'Until they finish' }]}
          onChange={(to) => {
            setPending(undefined)
            setOther(to === 'other')
            if (to !== 'other') onChoose(to === 'never' ? null : Number(to))
          }}
        />
      </div>
      {other && (
        <WhileHere isOwn={() => saved.current} returnTo={() => choices.current?.querySelector<HTMLElement>('.segment[data-selected]')}>
          <Field label="Hours" look="medium" autoFocus inputMode="numeric" value={typed} onChange={setTyped} off={whileAway(off)}
            error={typed && !valid ? Number(typed) > 4_294_967_295 ? 'Use a smaller number of hours.' : 'Enter a positive whole number of hours.' : undefined}
            end={<Button ref={saveButton} size="small" off={off} isDisabled={!valid} onPress={save}>Save</Button>} />
        </WhileHere>
      )}
    </>
  )
}
