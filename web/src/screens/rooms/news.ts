import type { Entry } from './words.ts'

/** What has just happened in a room, for whoever can't see it: what others wrote, settled or
    opened again. Nothing that was done here, and nothing about older lines that came in above. */
export function newsOf(before: readonly Entry[], now: readonly Entry[]): string | null {
  const last = before.at(-1)
  if (!last && before.length === 0 && now.length === 0) return null
  const was = new Map(before.map((one) => [one.key, one]))
  const news: string[] = []
  for (const one of now) {
    const old = was.get(one.key)
    if (one.is === 'asks') {
      if (!old && isNewer(one, last)) news.push(`${one.ask.crew ?? 'Nonlinear'} asks something`)
      continue
    }
    if (one.is === 'handoff') {
      if (!old && isNewer(one, last)) news.push(`${one.handoff.by} left a handoff`)
      continue
    }
    if (!old) {
      if (isNewer(one, last)) wrote(news, one.said.by)
      continue
    }
    if (old.is !== 'talk') continue
    for (const answer of one.answers.slice(old.answers.length)) wrote(news, answer.by)
    const [by] = one.said.settled ?? []
    if (by !== undefined && old.said.settled === null) news.push(by === 'owner' ? 'You settled a talk' : `${by} settled a talk`)
    if (by === undefined && old.said.settled !== null) news.push('A talk is open again')
  }
  return news.length === 0 ? null : [...new Set(news)].join('. ')
}

const isNewer = (one: Entry, last: Entry | undefined) => last === undefined || one.at >= last.at

function wrote(news: string[], by: string) {
  if (by !== 'owner') news.push(`${by} wrote something`)
}
