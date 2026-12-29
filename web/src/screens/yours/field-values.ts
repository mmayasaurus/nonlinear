import { webAddress } from '../../parts/link.tsx'
import { listed } from '../../parts/listed.ts'
import type { FieldKind, OwnField, OwnValue } from './made-of.ts'

// What stands in the fields that somebody added, read and said by the kind of each.

const NUMBER = 'Write a number, such as 4 or 2.5.'
const ADDRESS = 'Write a whole address. It begins with https://'

/** What was typed, as a value. `null`: the field is empty, which is never the same as 0. */
export function read(kind: 'text' | 'number' | 'link', typed: string): { value: string | number | null } | { wrong: string } {
  const text = typed.trim()
  if (text === '') return { value: null }
  if (kind === 'text') return { value: text }
  if (kind === 'link') return webAddress(text) ? { value: text } : { wrong: ADDRESS }
  // One comma is how many people write a point.
  const number = /^[-+]?\d*[.,]?\d+$/.test(text) ? Number(text.replace(',', '.')) : Number.NaN
  return Number.isFinite(number) ? { value: number } : { wrong: NUMBER }
}

export function isSame(one: OwnValue | null, other: OwnValue | null): boolean {
  if (typeof one !== 'object' || typeof other !== 'object' || one === null || other === null) return one === other
  return one.length === other.length && one.every((id) => other.includes(id))
}

/** For VoiceOver, and wherever a value stands in a sentence. */
export function wordsOf({ kind, choices }: Pick<OwnField, 'kind' | 'choices'>, value: OwnValue): string {
  const nameOf = (id: number) => choices.find((one) => one.id === id)?.name ?? 'Something that is gone'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'object') return listed(value.map(nameOf))
  return typeof value === 'number' && kind === 'one_of' ? nameOf(value) : String(value)
}

/** Without what every address has. */
export function linkWords(address: string): string {
  const its = webAddress(address)
  return its ? `${its.host}${its.pathname}${its.search}`.replace(/\/$/, '') : address
}

export const kindNames: Record<FieldKind, string> = {
  text: 'Text', number: 'Number', date: 'Date', yes_no: 'Yes or no', one_of: 'One choice', some_of: 'Several choices', link: 'Link',
}

/** The fields in their new order, if `id` goes before another one or, with `null`, to the end.
    The very same list if nothing changes. */
export function moved<F extends { id: number }>(all: readonly F[], id: number, before: number | null): readonly F[] {
  const it = all.find((one) => one.id === id)
  if (!it || id === before) return all
  const others = all.filter((one) => one !== it)
  const at = before === null ? others.length : others.findIndex((one) => one.id === before)
  const now = [...others.slice(0, at), it, ...others.slice(at)]
  return now.every((one, i) => one === all[i]) ? all : now
}
