import type { LookValue } from '../../wire/LookValue.ts'
import type { ProjectLook } from '../../wire/ProjectLook.ts'

export const groups = {
  colors: { title: 'Colors', one: 'color', prefix: '' },
  fonts: { title: 'Fonts', one: 'font', prefix: 'font-' },
  sizes: { title: 'Text sizes', one: 'text size', prefix: 'size-' },
  spacing: { title: 'Spacing', one: 'spacing value', prefix: 'space-' },
  shadows: { title: 'Shadows', one: 'shadow', prefix: 'shadow-' },
  corners: { title: 'Corners', one: 'corner radius', prefix: 'corner-' },
  logos: { title: 'Logos', one: 'logo', prefix: 'logo-' },
  parts: { title: 'HTML parts', one: 'part', prefix: 'part:' },
} as const
export type Group = keyof typeof groups
export const kinds = Object.keys(groups) as Group[]
export type Entry = LookValue & { kind: Group }
export const token = ({ kind, name }: Entry) => groups[kind].prefix + name
export const inDark = (one: { dark?: string; value: string }, dark: boolean) => dark && one.dark ? one.dark : one.value

export function entries(look: ProjectLook): Entry[] {
  const all: Entry[] = []
  for (const kind of kinds) {
    if (kind === 'colors') {
      for (const { light, ...one } of look.colors) all.push({ ...one, kind, value: light })
    } else {
      for (const one of look[kind] ?? []) all.push({ ...one, kind })
    }
  }
  return all
}

export function projectLook(rows: readonly Entry[]): ProjectLook {
  const look: ProjectLook = { colors: [], fonts: [], sizes: [], corners: [] }
  for (const { kind, value, dark, ...one } of rows) {
    if (kind === 'colors') look.colors.push({ ...one, light: value, dark: dark ?? '' })
    else (look[kind] ??= []).push({ ...one, value, ...(dark && { dark }) })
  }
  return look
}

export function editValue(one: Entry, dark: boolean, value: string): Entry {
  const edited = { ...one, [dark ? 'dark' : 'value']: value }
  if (dark) delete edited.dark_source
  else delete edited.source
  return edited
}

export interface Reading {
  rows: Entry[]
  left: string[]
}

type Side = 'value' | 'dark' | 'usage'
export interface Choice {
  id: string
  side: Side | 'kind'
  options: Entry[]
}

/** A file that supplies one mode never replaces the other. Even a second
    declaration in the same file has to be chosen if it differs. */
export function review(current: readonly Entry[], reading: Reading) {
  const left = [...reading.left]
  const all = new Map<string, Entry[]>()
  const variants = new Map<string, Entry[]>()
  for (const one of [...current, ...reading.rows]) {
    const key = one.kind + '/' + token(one)
    const list = all.get(key)
    if (!list) all.set(key, [one])
    else list.push(one)
  }
  const choices: Choice[] = []
  const rows: Entry[] = []
  for (const list of all.values()) {
    const first = list[0]
    if (!first) continue
    const key = token(first)
    if (!list.some((one) => one.value)) {
      for (const one of list) left.push(`${one.dark_source?.join(' · ') ?? key} · Missing light mode value`)
      continue
    }
    const row: Entry = { name: first.name, kind: first.kind, value: '' }
    for (const side of ['value', 'dark', 'usage'] as const) {
      const seen = new Set<string>()
      const options = list.filter((item) => {
        const value = item[side]
        if (!value || seen.has(value)) return false
        seen.add(value)
        return true
      })
      if (!options[0]) continue
      take(row, side, options[0])
      if (options.length > 1) choices.push({ id: key + '/' + side + '/' + row.kind, side, options })
    }
    const others = variants.get(key)
    if (others) others.push(row)
    else {
      variants.set(key, [row])
      rows.push(row)
    }
  }
  for (const [key, options] of variants) {
    if (options.length > 1) choices.unshift({ id: key + '/kind', side: 'kind', options })
  }
  return { rows, choices, left }
}

function take(to: Entry, side: Side, from: Entry) {
  to[side] = from[side] ?? ''
  if (side === 'usage') return
  const key = side === 'dark' ? 'dark_source' : 'source'
  if (from[key]) to[key] = from[key]
  else if (side === 'dark') delete to.dark_source
  else delete to.source
}

export function chosen(reviewed: ReturnType<typeof review>, picks: ReadonlyMap<string, Entry>): Entry[] {
  const rows = reviewed.rows.map((one) => ({ ...(picks.get(token(one) + '/kind') ?? one) }))
  const byName = new Map(rows.map((one) => [token(one), one]))
  for (const { id, side } of reviewed.choices) {
    const picked = picks.get(id)
    const row = picked && byName.get(token(picked))
    if (picked && row && row.kind === picked.kind && side !== 'kind') take(row, side, picked)
  }
  return rows
}
