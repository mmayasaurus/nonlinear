import type { ReactNode } from 'react'
import { MayBeOff } from '../../parts/button.tsx'
import type { Behind } from '../usage-and-files.ts'
import { capital } from './words.ts'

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
            <th key={name} scope="col" style={width === undefined ? undefined : { width }} data-number={isNumber || undefined}>{name}</th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  )
}

interface CountProps {
  behind: Behind
  /** What was counted: "finished by agent-a". */
  what: string
  onShowIssues: (issues: string[], title: string) => void
  children?: ReactNode
}

/** A number that opens the issues behind it. */
export function Count({ behind, what, onShowIssues, children }: CountProps) {
  const { count, issues } = behind
  const words = children ?? count.toLocaleString('en-US')
  if (issues.length === 0) return words
  return (
    <MayBeOff
      again
      className="count"
      aria-label={`${count.toLocaleString('en-US')} ${what}, show the issues`}
      onPress={() => { onShowIssues([...issues], capital(what)) }}
    >
      {words}
    </MayBeOff>
  )
}
