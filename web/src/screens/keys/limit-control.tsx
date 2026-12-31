import { useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { Segments } from '../../parts/segments.tsx'
import type { KeyLimit } from '../../wire/KeyLimit.ts'
import { parseDollarCents } from './money.ts'
import './keys.css'

export type LimitMode = 'amount' | 'no' | null

export interface LimitDraft {
  mode: LimitMode
  /** Raw dollar text typed by the user, e.g. "20" or "2.50". */
  text: string
}

export function draftFromLimit(limit: KeyLimit): LimitDraft {
  if (limit === 'no') return { mode: 'no', text: '' }
  const dollars = limit.cents / 100
  const text = limit.cents % 100 === 0 ? String(dollars) : dollars.toFixed(2)
  return { mode: 'amount', text }
}

/** Converts a LimitDraft to a wire KeyLimit, or returns an error string when incomplete/invalid. */
export function resolveLimit(draft: LimitDraft, label: string): { limit: KeyLimit; error?: undefined } | { limit?: undefined; error: string } {
  if (draft.mode === null) return { error: `Choose an amount or “No limit” for ${label.toLowerCase()}.` }
  if (draft.mode === 'no') return { limit: 'no' }
  const cents = parseDollarCents(draft.text)
  if (cents === null) return { error: 'Enter a dollar amount like 20 or 2.50, or choose No limit.' }
  return { limit: { cents } }
}

interface LimitControlProps {
  label: string
  hint?: string
  value: LimitDraft
  onChange: (next: LimitDraft) => void
  presets?: readonly number[]
  /** Show an error if the user tried to submit without picking or with an invalid amount. */
  showError?: boolean
  off?: string | undefined
}

const DEFAULT_PRESETS = [2, 10, 20, 50] as const

/** Side-by-side "Set a limit" and "No limit" control, equally easy to choose. */
export function LimitControl({ label, hint, value, onChange, presets = DEFAULT_PRESETS, showError = false, off }: LimitControlProps) {
  const [touched, setTouched] = useState(false)
  const resolved = resolveLimit(value, label)
  const error = (showError || (touched && value.mode === 'amount')) && resolved.error !== undefined ? resolved.error : undefined

  return (
    <div className="key-limit-box">
      <div className="key-limit-head">
        <span>{label}</span>
        <Segments
          label={label}
          value={value.mode}
          off={off}
          onChange={(mode) => {
            onChange({ ...value, mode })
          }}
          choices={[
            { id: 'amount', name: 'Set a limit' },
            { id: 'no', name: 'No limit' },
          ]}
        />
      </div>
      {value.mode === 'amount' && (
        <div className="key-limit-amount">
          <Field
            label={`${label} in US dollars`}
            hideLabel
            look="medium"
            width={150}
            placeholder="$20"
            value={value.text}
            onChange={(text) => {
              setTouched(true)
              onChange({ mode: 'amount', text })
            }}
            error={error}
            off={off}
            autoComplete="off"
          />
          <div className="key-presets">
            {presets.map((dollars) => (
              <Button
                key={dollars}
                size="small"
                look={value.text.trim().replace(/^\$/, '') === String(dollars) ? 'primary' : 'secondary'}
                off={off}
                onPress={() => {
                  setTouched(true)
                  onChange({ mode: 'amount', text: String(dollars) })
                }}
              >
                ${dollars}
              </Button>
            ))}
          </div>
        </div>
      )}
      {value.mode === 'no' && (
        <p className="keys-all-note">Spending continues until your credit or balance at the company runs out.</p>
      )}
      {value.mode === null && (
        <p className="keys-all-note" role={error ? 'alert' : undefined}>
          {error ? <span className="keys-spend-warn">{error}</span> : hint ?? 'Choose a dollar limit or No limit.'}
        </p>
      )}
    </div>
  )
}
