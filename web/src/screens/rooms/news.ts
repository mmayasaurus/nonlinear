import type { SaidView } from './made-of.ts'
import { isOwn, type Entry } from './words.ts'

/** What has just happened in a room, for whoever can't see it: what others wrote, settled or
    opened again. Nothing that was done here, and nothing about older lines that came in above. The same words stand
    in it once, however many messages came at a time. */
export function newsOf(before: readonly Entry[], now: readonly Entry[]): string[] {
  const last = before.at(-1)
  const was = new Map(before.map((one) => [one.key, one]))
  const news: string[] = []
  for (const one of now) {
    const old = was.get(one.key)
    if (one.is === 'asks') {
      if (!old && isNewer(one, last)) news.push(`${one.ask.crew ?? 'Nonlinear'} asked a question`)
      continue
    }
    if (one.is === 'handoff') {
      if (!old && isNewer(one, last)) news.push(`${one.handoff.by} left a handoff`)
      continue
    }
    if (!old) {
      if (isNewer(one, last)) wrote(news, one.said)
      continue
    }
    if (old.is !== 'talk') continue
    for (const answer of one.answers.slice(old.answers.length)) wrote(news, answer)
    const [by] = one.said.settled ?? []
    if (by !== undefined && old.said.settled === null) news.push(by === 'owner' ? 'You resolved a conversation' : `${by} resolved a conversation`)
    if (by === undefined && old.said.settled !== null) news.push('A conversation reopened')
  }
  return [...new Set(news)]
}

const isNewer = (one: Entry, last: Entry | undefined) => last === undefined || one.at >= last.at

function wrote(news: string[], said: SaidView) {
  if (!isOwn(said)) news.push(`${said.outside ? 'Someone outside' : said.by} sent a message`)
}
