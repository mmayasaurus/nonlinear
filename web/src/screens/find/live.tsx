import { SETTINGS, settingsHref } from '../settings/table.ts'
import { use, useEffect, useEffectEvent, useMemo, useState } from 'react'
import { toast } from '../../parts/toast.tsx'
import { useBasics, useNotNow, useRows } from '../../store/hooks.tsx'
import type { Finds } from '../../wire/Finds.ts'
import type { Hit } from '../../wire/Hit.ts'
import { useIssueActions } from '../issues/live-actions.tsx'
import { useSaidEdit } from '../shell/noted.ts'
import { useSnoozing } from '../yours/live-snooze.ts'
import { useNewIssues } from '../new/live.tsx'
import { Around, useIsBuilt, useKept } from '../shell/around.ts'
import { useEntryNow, useAddress, useGo, useWords } from '../shell/router.tsx'
import { hitChoices, MOST, withPlace, type Found, type HitChoice } from './hits.ts'
import { FactInFull } from './fact.tsx'
import { isFact, leadsTo, placeOfHit } from './leads.ts'
import { useOlderRows } from '../history/titles.ts'
import { useFind, stillReading, WhileReading } from './look.ts'
import { Search } from './search.tsx'

/** After so long without a letter, in milliseconds, the words are looked for, and stand in the
    address. */
const PAUSE = 200

const nothing: { words: string; answer?: Finds } = { words: '' }

/** The words around what was found are those of the title, which stands above them already. */
const saysTitle = ({ kind, place }: Found['hits'][number]) => kind === 'issue' && place === 'title'

/** Search as a page of the window: the words stand in its address, and the hits come from the
    core. */
export function LiveSearch() {
  const go = useGo()
  const { step } = useAddress()
  const isBuilt = useIsBuilt()
  const basics = useBasics()
  const guide = use(Around)?.guide
  const off = useNotNow()
  const snoozing = useSnoozing()
  const onEdit = useSaidEdit()
  const newIssues = useNewIssues()
  const { typed, asked, onType, flush } = useTyped()

  const words = asked.trim()
  const [show, setShow] = useKept('find.show', { words, limit: MOST, expand: false })
  const { limit, expand } = show.words === words ? show : { limit: MOST, expand: false }
  const said = useFind(words, limit, expand)
  // Until the answer for the new words is there, the last one stays. Each answer belongs to its
  // words, so a late one never takes the place of a newer one.
  const [last, setLast] = useState(nothing)
  if (words !== '' && said?.answer && (last.words !== words || last.answer !== said.answer)) setLast({ words, answer: said.answer })

  // The window has every open issue. What was finished long ago has to be asked for.
  const rows = useRows()
  const known = useMemo(() => new Map(rows.map((row) => [row.id, row])), [rows])
  const older = useOlderRows((last.answer?.hits ?? []).flatMap(({ hit }) => hit.kind === 'issue' ? [hit.id] : []))
  const found = useMemo<Found>(() => {
    if (!last.answer) return { words: '', hits: [] }
    const hits = last.answer.hits.map((match) => {
      const hit = withPlace(match)
      return { ...hit, ...(saysTitle(hit) && { snippet: '' }), where: placeOfHit(hit), row: known.get(hit.id) ?? older.get(hit.id) }
    })
    return { words: last.words, hits, answer: last.answer, more: last.answer.more > 0 }
  }, [last, known, older])

  const { actions, moving } = useIssueActions(found.hits.flatMap((hit) => hit.kind === 'issue' && hit.row ? [hit.row] : []))
  const [marked, setMarked] = useKept<string | undefined>('marked', undefined)
  const [choice, setChoice] = useKept<HitChoice>('kind', 'all')
  const [fact, setFact] = useState<Hit>()
  return (
    <>
      {stillReading(said?.answer) && <WhileReading {...{ words, limit, expand }} answer={said.answer} />}
      <Search
        onShowMore={(sparse) => {
          // A category can be rare. Grow faster until there’s enough to scroll.
          setShow({ words, limit: sparse ? limit * 2 : limit + MOST, expand })
        }}
        onExpand={() => { setShow({ words, limit, expand: true }) }}
        onGuide={guide?.open && ((id) => {
          flush()
          guide.open?.(id)
        })}
        pending={words !== '' && !said?.answer}
        projects={basics.projects}
        settings={isBuilt(SETTINGS, 'search') ? settingsHref('search') : undefined}
        words={typed}
        onWords={(now) => { setMarked(undefined); onType(now) }}
        found={found}
        problem={said?.problem}
        marked={marked}
        onMark={setMarked}
        choice={hitChoices.find(({ id }) => id === choice)?.id ?? 'all'}
        onChoice={(now) => { setMarked(undefined); setChoice(now) }}
        crew={basics.crew}
        issues={{ ...actions, known: basics, off, snoozing, onEdit }}
        onOpen={(hit) => {
          const address = leadsTo(hit, isBuilt, typed.trim())
          if (address === undefined && isFact(hit)) {
            setFact(hit)
            return
          }
          if (address === undefined) {
            toast({ text: 'This version can’t open that result yet.', note: 'A later one opens it from here.' })
            return
          }
          // Whoever comes back finds the words as they stand now.
          flush()
          go.to(address)
        }}
        onNewIssue={isBuilt('/new') ? (title) => {
          flush()
          newIssues.begin(title)
          go.to('/new')
        } : undefined}
        onLeave={() => {
          flush()
          // Opened as the first thing in this window, it has nothing to go back to.
          if (step === 0) go.to('/')
          else go.back()
        }}
      />
      {moving}
      {fact && <FactInFull hit={fact} onClose={() => { setFact(undefined) }} />}
    </>
  )
}

/** What is typed, and what of it is looked for: a moment after the last letter. That stands in
    the address too. If another address comes, such as from the command menu, what was typed there
    counts, and else its words. */
function useTyped() {
  const [inAddress, setInAddress] = useWords('words')
  const { entry } = useAddress()
  const entryNow = useEntryNow()
  // Kept with the entry of the history: a key can lead away before the words stand in the address,
  // and by then the address is another one's.
  const [typed, setTyped] = useKept('typed', inAddress)
  const [asked, setAsked] = useState(inAddress)
  const [before, setBefore] = useState(inAddress)
  if (inAddress !== before) {
    setBefore(inAddress)
    // `typed` belongs to the entry already. Nothing to do if they came from here: somebody can
    // have typed on since.
    if (inAddress !== asked) setAsked(inAddress)
  }
  const ask = (now: string) => {
    setAsked(now)
    setInAddress(now)
  }
  // The clock belongs to these words and this entry. Whoever goes to another one stops it, or the
  // last letter from here would come up there. And whoever comes back finds the last word too.
  // The window is at the other entry a moment before that one is drawn and stops the clock.
  const askNow = useEffectEvent(() => { if (entryNow() === entry) ask(typed) })
  useEffect(() => {
    if (typed === asked) return
    const timer = setTimeout(() => { askNow() }, PAUSE)
    return () => {
      clearTimeout(timer)
    }
  }, [typed, asked, entry])
  return {
    typed,
    asked,
    onType: setTyped,
    /** Before somebody goes elsewhere. */
    flush: () => {
      if (typed !== inAddress) ask(typed)
    },
  }
}
