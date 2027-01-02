import { basename } from 'node:path'
import { load } from 'js-yaml'
import type { Article, ArticleTip, Head } from '../../src/guide/articles.ts'
import { chapters } from '../../src/guide/chapters.ts'
import { isDay } from '../../src/parts/ago.tsx'
import { bodyOf } from './shape.ts'

export interface Fault {
  file: string
  line: number
  says: string
}

const keys = [
  'title', 'chapter', 'checked', 'tried', 'walk', 'screens', 'does', 'related', 'words', 'files', 'gallery', 'keys', 'phone', 'was', 'tip',
] as const
const tipKeys = new Set(['rule', 'says', 'setting', 'screen', 'action'])
const tipTargets = ['setting', 'screen', 'action'] as const
const required = ['title', 'chapter', 'words', 'files', 'gallery', 'checked', 'tried']
const words = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''

export function readHead(file: string, source: string): Article | Fault[] {
  const lines = source.split(/\r?\n/)
  const end = lines.indexOf('---', 1)
  if (lines[0] !== '---' || end < 0) {
    return [{ file, line: 1, says: 'Put --- on a line of its own before and after the head.' }]
  }
  const faults: Fault[] = []
  const head: Head = {
    id: basename(file, '.md'), title: '', chapter: '', screens: [], does: [], related: [],
    words: [], files: [], gallery: [], keys: [], checked: { day: '', commit: '' }, tried: null,
  }
  const seen = new Map<string, number>()
  for (let i = 1; i < end; i++) {
    const line = lines[i] ?? ''
    if (!line.trim()) continue
    const say = (says: string) => { faults.push({ file, line: i + 1, says }) }
    const name = /^([\w-]+):/.exec(line)?.[1]
    const key = keys.find((one) => one === name)
    if (!key) {
      say(name ? `There is no “${name}” in a head. Check the name.` : 'Start the line with a name and a colon.')
      continue
    }
    if (seen.has(key)) say(`Keep only one line for “${key}”.`)
    seen.set(key, i + 1)
    let value: unknown
    try {
      value = load(line.slice(key.length + 1), { maxAliases: 0 })
    } catch {
      say(`Check the quotes and brackets on the “${key}” line.`)
      continue
    }
    if (key === 'title' || key === 'chapter' || key === 'walk') {
      if (!words(value)) say(`Give “${key}” a value on this line.`)
      else if (key === 'chapter' && !chapters.includes(value)) say('Choose a chapter from src/guide/chapters.ts.')
      else head[key] = value
    } else if (key === 'tip') {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        say('Write “tip” as { rule: …, says: …, setting|screen|action: … }.')
        continue
      }
      const raw = value as Record<string, unknown>
      const unknown = Object.keys(raw).filter((name) => !tipKeys.has(name))
      if (unknown.length > 0) {
        say(`There is no “${unknown[0] ?? ''}” in “tip”. Use rule, says, and one of setting, screen or action.`)
        continue
      }
      const targets = tipTargets.filter((name) => raw[name] !== undefined)
      if (!words(raw['rule']) || !words(raw['says'])) {
        say('Give “tip” both “rule” and “says”.')
      } else if (targets.length !== 1 || !words(raw[targets[0] ?? ''])) {
        say('Give “tip” exactly one of “setting”, “screen” or “action”.')
      } else {
        const target = targets[0]
        const tip: ArticleTip = {
          rule: raw['rule'].trim(),
          says: raw['says'].trim(),
          ...(target === 'setting' && { setting: (raw['setting'] as string).trim() }),
          ...(target === 'screen' && { screen: (raw['screen'] as string).trim() }),
          ...(target === 'action' && { action: (raw['action'] as string).trim() }),
        }
        head.tip = tip
      }
    } else if (key === 'tried' || key === 'checked') {
      if (key === 'tried' && value === 'not yet') continue
      const [day = '', what = '', extra] = words(value) ? value.split(/\s+/) : []
      const valid = key === 'checked' ? /^[a-f0-9]{7,40}$/.test(what) : /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(what)
      if (!isDay(day) || !valid || extra !== undefined) {
        say(`Give “${key}” a day (YYYY-MM-DD) and ${key === 'checked' ? 'a commit' : 'the app version, or write “not yet”'}.`)
      } else if (key === 'checked') head.checked = { day, commit: what }
      else head.tried = { day, version: what }
    } else {
      if (!Array.isArray(value) || !value.every(words)) {
        say(`Write “${key}” as a list of words in square brackets.`)
        continue
      }
      const entries = value.map((one) => one.trim())
      if (new Set(entries.map((one) => one.toLowerCase())).size !== entries.length) say(`List each entry in “${key}” once.`)
      if (key === 'words' && value.length < 3) say('Give at least three words to look for.')
      if ((key === 'files' || key === 'screens') && !value.length) say(`Give at least one entry for “${key}”.`)
      if (key === 'related' && value.length > 3) say('Choose up to three related articles.')
      head[key] = entries
    }
  }
  for (const key of required) {
    if (!seen.has(key)) faults.push({ file, line: end + 1, says: `Add a line for “${key}” before the end of the head.` })
  }
  const does = seen.get('does')
  if (does && !seen.has('screens')) faults.push({ file, line: does, says: 'Add “screens” or leave out “does”.' })
  if (faults.length) return faults

  const text = lines.slice(end + 1).join('\n')
  return { ...head, ...bodyOf(text, head.screens.length > 0) }
}
