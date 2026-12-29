import { useEffect, useRef } from 'react'
import { Input } from 'react-aria-components/Input'
import { SearchField } from 'react-aria-components/SearchField'
import { Icon } from '../../../icons/icon.tsx'
import { FromOutside, StatusMark } from '../../../icons/marks.tsx'
import { useClock, when } from '../../../parts/ago.tsx'
import { Empty } from '../../../parts/empty.tsx'
import { Found } from '../../../parts/found.tsx'
import { Leads } from '../../../parts/link.tsx'
import { Title } from '../../../parts/title.tsx'
import { inGroups, nameOf, whatShows, type Found as FoundHits, type SearchHit } from '../../../screens/find/hits.ts'
import { FlagInside } from '../issues/says.tsx'
import { flagKind } from '../../../icons/marks.tsx'
import type { PhoneLinks } from '../../around.ts'
import { Face, type Faces } from '../../parts/crew-face.tsx'
import { Round, Say } from '../../parts/press.tsx'
import { Rows, Screen, Small } from '../../parts/screen.tsx'
import '../waiting/waiting.css'
import './search.css'

export interface SearchProps {
  to: Pick<PhoneLinks, 'issue'>
  /** Back to where it was opened. */
  cancel: string
  typed: string
  onType: (typed: string) => void
  /** What this phone found in what it holds. It asks nobody. */
  found: FoundHits
  crew: Faces
  /** For how many days finished issues stay on the phone. `null`: always. */
  days: number | null
}

/** Search in what this phone holds. It always says what that is, so that nobody takes "nothing
    found" for "there is nothing". */
export function Search({ to, cancel, typed, onType, found, crew, days }: SearchProps) {
  const { hits, isSearching, isNothing, isMore } = whatShows(found, typed)
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => { field.current?.focus() }, [])
  // Only for its keys, which stay the same when other hits come and go: the phone has one list.
  const newest = inGroups(hits, 'all').flatMap((group) => group.hits).toSorted((a, b) => (atOf(b.hit) ?? 0) - (atOf(a.hit) ?? 0))
  const words = typed.trim()
  return (
    <Screen
      label="Search"
      head={
        <header className="search-head">
          <div role="status"><h1>{words === '' ? 'Search' : isSearching ? 'Searching…' : `${isMore ? 'More than ' : ''}${String(hits.length)} found`}</h1></div>
          {hits.length > 0 && <Small>Newest first</Small>}
        </header>
      }
      isLowPlain
      low={
        <div className="find-line">
          <SearchField className="search-box" aria-label="Search" value={typed} onChange={onType}>
            <Icon name="search" size={22} color="mut" />
            <Input ref={field} placeholder="Search" enterKeyHint="search" autoComplete="off" />
            {typed !== '' && <Round icon="close" size={21} tone="mut" label="Empty it" onPress={() => { onType(''); field.current?.focus() }} />}
          </SearchField>
          <Say href={cancel}>Cancel</Say>
        </div>
      }
    >
      {newest.length > 0 && <Rows>{newest.map(({ key, hit }) => <li key={key} data-key={key}><Hit hit={hit} words={words} crew={crew} href={to.issue(hit.id)} /></li>)}</Rows>}
      {isNothing && <Empty title={`Nothing found for “${words}”`}>Check how it is spelled, or try one word less.</Empty>}
      <div className="well far">
        <Small>This phone holds all open work, and {days === null ? 'everything that was finished' : `what was finished in the last ${String(days)} days`}. {days === null ? 'Long texts are whole on your Mac only.' : 'Older things are on your Mac.'}</Small>
      </div>
    </Screen>
  )
}

const atOf = ({ at, row }: SearchHit) => at ?? row?.updated_at

function Hit({ hit, words, crew, href }: { hit: SearchHit; words: string; crew: Faces; href: string }) {
  const { kind, id, title, snippet, by, at, row, outside } = hit
  const flag = row?.flags.find((one) => one !== 'flagged')
  const day = useClock((now) => (at === undefined ? '' : `, ${when(at, now, 'on')}`))
  const isIssue = kind === 'issue'
  return (
    <Leads href={href} className="row">
      {isIssue ? <StatusMark kind={row?.status_kind ?? 'todo'} size={23} silent /> : <Face name={by} crew={crew} size={26} />}
      <span className="row-words">
        <span className="row-what"><Title found={words}>{isIssue ? title : `${nameOf(by)}${day}`}</Title></span>
        <span className="small">
          {isIssue ? id : `On ${id}`}
          {isIssue && flag !== undefined && row && <>, <FlagInside kind={flagKind(flag)} row={row} /></>}
          {snippet !== '' && <>: “<Found words={words}>{snippet}</Found>”</>}
        </span>
        {outside && <FromOutside />}
      </span>
    </Leads>
  )
}
