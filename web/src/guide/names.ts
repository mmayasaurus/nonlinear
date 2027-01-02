import { flagKinds, flagName, type FlagKind } from '../icons/marks.tsx'
import { capsFor, type Does } from '../keys.ts'
import { screens } from '../screens/all.ts'
import { settingById, settingHref } from '../screens/settings/table.ts'
import { addressOf, isBuilt, nameOf, type At } from '../screens/shell/screen.ts'
import { about } from '../words/about.ts'
import { articleById } from './articles.ts'
import type { Form } from './forms.ts'

export type Here = Partial<At>

export interface Named {
  words: string
  caps?: string[]
  href?: string
  about?: string
  flag?: FlagKind
}

/** A setting by its name for the window, see ../screens/settings/table.ts. A press goes to it. */
function setting(id: string): Named | undefined {
  const its = settingById(id)
  return its && { words: its.name, href: settingHref(id) }
}

function screen(address: string, at: Here): Named | undefined {
  for (const line of screens) {
    if (!('address' in line)) continue
    const page = Object.keys(line.pages ?? {}).find((id) =>
      line.address === address ? id === at.page : line.address.replace(/:page\??$/, id) === address)
    if (line.address !== address && line.address.replace(/\/:page\?$/, '') !== address && page === undefined) continue
    const words = nameOf({ ...line, ...(page !== undefined && { settings: true }) }, { ...at, page, words: at.words ?? {} })
    if (!isBuilt(line)) return { words }
    const parts: Record<string, string | number> = { ...at.words }
    if (at.issue) parts['issue'] = at.issue
    if (at.team) parts['team'] = at.team.prefix
    if (at.project) parts['project'] = at.project.id
    if (page) parts['page'] = page
    try {
      return { words, href: addressOf(line.address, parts) }
    } catch {
      // An article can be read from anywhere. There may be no issue here to go to.
      return { words }
    }
  }
  return undefined
}

export function named(form: Form, at: Here): Named | undefined {
  if ('key' in form) {
    const caps = capsFor(form.key as Does)
    return caps.length ? { words: caps.join(' '), caps } : undefined
  }
  if ('setting' in form) return setting(form.setting)
  if ('screen' in form) return screen(form.screen, at)
  if ('flag' in form) {
    const flag = flagKinds.find((kind) => kind === form.flag)
    return flag && { words: flagName(flag), flag }
  }
  if ('word' in form) {
    const [key = '', shown, extra] = form.word.split('|')
    if (extra !== undefined || (shown !== undefined && shown.trim() === '')) return undefined
    const entry = about.find((one) => one.word === key || one.was?.includes(key))
    return entry && { words: shown ?? entry.word, about: entry.says }
  }
  if ('article' in form) {
    const article = articleById(form.article)
    return article && { words: article.title, href: article.id }
  }
  // A button has the words on its face. Only the gallery and non can check their own names.
  const words = ('button' in form ? form.button : 'non' in form ? form.non : form.picture).trim()
  if (!words) return undefined
  return { words: 'non' in form ? 'non ' + words : words }
}
