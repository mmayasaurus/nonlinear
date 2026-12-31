import { Button } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { Picker } from '../../parts/picker.tsx'
import type { IssueDraft } from '../new/draft.ts'
import type { OwnField } from '../table/own.ts'
import { kindNames } from './field-values.ts'

/** The draft keeps the same Name=Value lines that non create uses. */
export function NewFields({ fields, draft, change }: {
  fields: readonly OwnField[]
  draft: IssueDraft
  change: (next: string[]) => void
}) {
  const lines = draft.fields ?? []
  const unavailable = lines.filter((line) => !fields.some(({ name }) => line.startsWith(`${name}=`)))
  const inputs = fields.map(({ id, name, kind, choices }) => {
    const prefix = `${name}=`
    const value = lines.find((line) => line.startsWith(prefix))?.slice(prefix.length) ?? ''
    const set = (text: string) => {
      const others = lines.filter((line) => !line.startsWith(prefix))
      change(text ? [...others, prefix + text] : others)
    }
    const options = kind === 'yes_no' ? [{ id: 'yes', name: 'Yes' }, { id: 'no', name: 'No' }]
      : choices.filter((c) => !c.retired).map((c) => ({ id: kind === 'person' && !c.id ? 'owner' : c.name, name: c.name }))
    if (kind === 'some_of') return <Picker key={id} label={name} showLabel none="None" several
      choices={options} value={value ? value.split(',') : []} onChange={(names) => { set(names.join(',')) }} />
    if (options.length > 0) return <Picker key={id} label={name} showLabel none="None"
      choices={[{ id: '', name: 'None' }, ...options]} value={value || null} onChange={set} />
    return <Field key={id} label={name} value={value} placeholder={kind === 'date' ? 'YYYY-MM-DD' : kindNames[kind]} onChange={set} />
  })
  return <>
    {inputs}
    {unavailable.map((line) => (
      <p key={line}>
        {line} — This field is unavailable. Check the team or remove the value.
        <Button onPress={() => { change(lines.filter((other) => other !== line)) }}>Remove value</Button>
      </p>
    ))}
  </>
}
