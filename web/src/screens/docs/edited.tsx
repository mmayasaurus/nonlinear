import { agoShort, calendarDate, exactTime, useClock } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { dayAt } from '../../parts/days.ts'
import { TextLink, useLinks } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { addressOf } from '../shell/screen.ts'

/** The calendar day changes at local midnight, even across a change of the year. */
function editedAt(at: number, now: number) {
  if (dayAt(at) === dayAt(now)) return now - at < 60_000 && now >= at ? 'just now' : agoShort(at, now)
  return calendarDate(at, now)
}

export function Edited({ at, writer, onVersions, folder = false }: { at: number; writer: string | null; onVersions: () => void; folder?: boolean }) {
  const date = useClock((now) => editedAt(at, now))
  const exact = useClock(() => exactTime(at))
  const links = useLinks()
  const owner = writer === 'owner'
  const href = owner ? addressOf('/preferences/:page?', { page: 'general' }) : writer === null ? undefined : links?.agent?.(writer)
  const who = writer !== null && <Words>{owner ? 'you' : writer}</Words>
  return (
    <span className="docs-edited">
      Edited <Button size="small" look="quiet" label={`${date}, ${exact}. ${folder ? 'Show Changes by Nonlinear' : 'Show versions'}`} onPress={onVersions}>
        <time dateTime={new Date(at).toISOString()} title={exact}>{date}</time>
      </Button>
      {writer === null ? null : writer === 'outside' ? ' outside Nonlinear' : <> by {href ? <TextLink href={href}>{who}</TextLink> : who}</>}
    </span>
  )
}
