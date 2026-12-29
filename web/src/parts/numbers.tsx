import { useRef, type ReactNode } from 'react'
import { AnyWords } from './any-words.tsx'
import { MayBeOff } from './button.tsx'
import { useGoesToItsLine } from './to-its-line.ts'
import './numbers.css'

interface NumbersProps {
  /** What the table is about, for VoiceOver. */
  label: string
  heads: readonly { name: string; width?: number; isNumber?: boolean }[]
  children: ReactNode
  /** `low` for many lines close together. */
  look?: 'low' | 'high'
}

/** A table of numbers. The first cell of each row is what the row is about: `<th scope="row">`. */
export function Numbers({ label, heads, children, look = 'low' }: NumbersProps) {
  return (
    <table className="numbers" data-look={look} aria-label={label}>
      <thead>
        <tr>
          {heads.map(({ name, width, isNumber }) => (
            <th key={name} scope="col" style={width === undefined ? undefined : { width }} data-number={isNumber || undefined}><AnyWords>{name}</AnyWords></th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  )
}

interface OpensProps {
  /** What VoiceOver says: "9 of 16 done, show the issues". */
  label: string
  onPress: () => void
  off?: string | undefined
  children: ReactNode
}

/** A number that opens the issues behind it. In a sentence its word belongs into it. It looks like the words around it until somebody is
    at it. If its number changes by itself it still opens the same, so it can be pressed at once. If it goes, the focus stays in its line. */
export function Opens({ label, onPress, off, children }: OpensProps) {
  const button = useGoesToItsLine<HTMLButtonElement>()
  /** `again` lets a press through right after the number changed, and with it the second half of a
      double press. That one opened the same issues already. */
  const isSecond = useRef(false)
  return (
    <MayBeOff
      ref={button}
      again
      className="opens"
      aria-label={label}
      off={off}
      onPointerDownCapture={({ detail }) => { isSecond.current = detail > 1 }}
      onPress={({ pointerType }) => {
        if (pointerType !== 'mouse' || !isSecond.current) onPress()
      }}
    >
      <AnyWords>{children}</AnyWords>
    </MayBeOff>
  )
}
