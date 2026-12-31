import { useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { Segments } from '../../parts/segments.tsx'
import { counted } from '../said/said.ts'

export function WaitHours({ quiet = false, hours, off, onChoose }: { quiet?: boolean; hours: number | null; off: string | undefined; onChoose: (hours: number | null) => void }) {
  const [other, setOther] = useState(false)
  const [typed, setTyped] = useState('')
  const valid = /^[1-9]\d*$/.test(typed.trim()) && Number(typed) <= 4_294_967_295
  const label = quiet ? 'Wait before a worktree counts as quiet' : 'How long to wait for late checks'
  const values = [{ id: '24', name: '24 hours' }, { id: '168', name: '7 days' }]
  if (hours !== null && hours !== 24 && hours !== 168) values.push({ id: String(hours), name: counted(hours, 'hour') })
  return (
    <>
      <strong>{label}</strong>
      <p>{quiet ? 'With “Never”, a folder can count as finished while someone is still working in it.'
        : 'If checks are still running after a merge, the issue waits in Needs a check. After this time, a late result won’t finish it.'}</p>
      <Segments
        label={label} off={off} value={other ? 'other' : hours === null ? 'never' : String(hours)}
        choices={[...values, { id: 'other', name: 'Other…' }, { id: 'never', name: quiet ? 'Never' : 'Until they finish' }]}
        onChange={(to) => {
          setOther(to === 'other')
          if (to !== 'other') onChoose(to === 'never' ? null : Number(to))
        }}
      />
      {other && (
        <Field label="Hours" look="medium" autoFocus inputMode="numeric" value={typed} onChange={setTyped} off={off}
          error={typed && !valid ? Number(typed) > 4_294_967_295 ? 'Use a smaller number of hours.' : 'Enter a positive whole number of hours.' : undefined}
          end={<Button size="small" off={off} isDisabled={!valid} onPress={() => { onChoose(Number(typed)) }}>Save</Button>} />
      )}
    </>
  )
}
