import type { Changes, Plain } from './columns.ts'

/** What was typed, as the field keeps it, or why it can't be kept: one sentence that says what to
    write instead. An empty field is `null`. */
export function readTyped(typed: string, change: Extract<Changes, { edits: (rows: never, to: Plain) => unknown }> | Changes): { to: Plain } | { wrong: string } {
  const text = typed.trim()
  if (text === '') return 'needed' in change && change.needed !== undefined ? { wrong: change.needed } : { to: null }
  if (change.as === 'number') {
    // "1,250.5" is how it stands in the cell. Any other comma could be meant as the point of
    // "0,125", so that is asked about and not taken for something.
    const plain = /^[+-]?[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(text) ? text.replaceAll(',', '') : text
    const much = Number(plain)
    return /^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(plain) && Number.isFinite(much) ? { to: much } : { wrong: 'Write a number, such as 12 or 3.5.' }
  }
  if (change.as === 'link') {
    const address = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`
    const isWhole = URL.canParse(address) && /^https?:\/\/(?=[^\s/]+\.\S)\S+$/i.test(address)
    return isWhole ? { to: address } : { wrong: 'Write a whole address, such as https://example.com.' }
  }
  return { to: text }
}

/** What stands in the field when it opens. */
export function asTyped(value: Plain): string {
  return value === null ? '' : String(value)
}
