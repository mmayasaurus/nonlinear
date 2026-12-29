import { SwitchButton, SwitchField } from 'react-aria-components/Switch'
import { AnyWords } from '../../parts/any-words.tsx'

interface FlipProps {
  children: string
  /** What it does, below its words. */
  hint?: string
  isOn: boolean
  onChange: (isOn: boolean) => void
}

/** Something that is on or off, as an iPhone shows it. The whole line is pressed. */
export function Flip({ children, hint, isOn, onChange }: FlipProps) {
  return (
    <SwitchField className="flip-field" isSelected={isOn} onChange={onChange}>
      <SwitchButton className="line flip">
        <span className="line-words"><AnyWords>{children}</AnyWords>{hint !== undefined && <span className="small"><AnyWords>{hint}</AnyWords></span>}</span>
        <span className="flip-track" aria-hidden="true"><span /></span>
      </SwitchButton>
    </SwitchField>
  )
}
