import type { ReactElement } from 'react'
import { ToggleButton } from 'react-aria-components/ToggleButton'
import { ToggleButtonGroup } from 'react-aria-components/ToggleButtonGroup'
import { AnyWords } from './any-words.tsx'
import { useOff, type CanBeOff } from './off.tsx'
import './press.ts'
import './boxes.css'

type BoxesProps<K extends string> = CanBeOff & {
  /** The question, for VoiceOver: "How big is it?". */
  label: string
  /** `show` stands in the box instead of the name, and has its words in it. `short` are its first
      letters, where there is no room for more: VoiceOver says the name all the same. */
  choices: readonly { id: K; name: string; show?: ReactElement; short?: string }[]
  /** `number` for a few letters, `wide` for words. */
  look?: 'number' | 'wide'
} & (
    /** `null`: nothing is chosen yet, and nothing is until somebody does. */
    | { several?: false; value: K | null; onChange: (value: K) => void }
    | { several: true; value: readonly K[]; onChange: (value: K[]) => void }
  )

/** Boxes beside each other, each big enough to press: the sizes of an issue, or the days of a week.
    The arrow keys go along them and choose nothing. Enter or Space does. */
export function Boxes<K extends string>(props: BoxesProps<K>) {
  const { label, choices, look = 'number' } = props
  const { isOff, whileOff, describedBy, why } = useOff(props.off)
  const { onFocus, onBlur, ...around } = whileOff
  const chosen: readonly K[] = props.several ? props.value : props.value === null ? [] : [props.value]
  return (
    <>
      <ToggleButtonGroup
        {...around}
        aria-label={label}
        className="boxes"
        data-look={look}
        selectionMode={props.several ? 'multiple' : 'single'}
        disallowEmptySelection={!props.several}
        selectedKeys={chosen}
        onSelectionChange={(keys) => {
          if (isOff) return
          const now = choices.map(({ id }) => id).filter((id) => keys.has(id))
          if (props.several) props.onChange(now)
          else if (now[0] !== undefined) props.onChange(now[0])
        }}
      >
        {choices.map(({ id, name, show, short }) => (
          <ToggleButton
            key={id}
            id={id}
            className="box"
            {...(show && { 'aria-label': name })}
            {...(isOff && { 'aria-disabled': true, 'aria-describedby': describedBy, onFocus, onBlur })}
          >
            {show ?? (short === undefined ? <AnyWords inRow>{name}</AnyWords> : <><span aria-hidden="true"><AnyWords inRow>{short}</AnyWords></span><span className="unseen"><AnyWords>{name}</AnyWords></span></>)}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      {why}
    </>
  )
}
