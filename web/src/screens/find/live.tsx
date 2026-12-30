import { useEffect, useEffectEvent, useMemo, useState } from 'react'
import { toast } from '../../parts/toast.tsx'
import { useBasics, useRows } from '../../store/hooks.tsx'
import type { Hit } from '../../wire/Hit.ts'
import { useNewIssues } from '../new/live.tsx'
import { useIsBuilt, useKept } from '../shell/around.ts'
import { entryNow, useAddress, useGo, useWords } from '../shell/router.tsx'
import { hitChoices, MOST, type Found, type HitChoice } from './hits.ts'
import { isFact, leadsTo, placeOfHit } from './leads.ts'
import { useLook } from './look.ts'
import { Search } from './search.tsx'

/** After so long without a letter, in milliseconds, the words are looked for, and stand in the
    address. */
const PAUSE = 200

const nothing: Found = { words: '', hits: [] }

/** The words around what was found are those of the title, which stands above them already. */
const saysTitle = ({ kind, place }: Found['hits'][number]) => kind === 'issue' && place === 'title'

/** Search as a page of the window: the words stand in its address, and the hits come from the
    core. */
export function LiveSearch() {
  const go = useGo()
  const { step } = useAddress()
  const isBuilt = useIsBuilt()
  const { crew } = useBasics()
  const newIssues = useNewIssues()
  const { typed, asked, onType, flush } = useTyped()

  const words = asked.trim()
  // One more than there is room for says that there are more.
  const said = useLook(words === '' ? undefined : { search: { words, limit: MOST + 1 } }, { anyIssue: true, parts: ['brain'] })
  // Until the answer for the new words is there, the last one stays. Each answer belongs to its
  // words, so a late one never takes the place of a newer one.
  const [last, setLast] = useState(nothing)
  if (words !== '' && said?.answer && (last.words !== words || last.hits !== said.answer)) setLast({ words, hits: said.answer })

  // The window has every open issue. What was finished long ago has to be asked for.
  const rows = useRows()
  const known = useMemo(() => new Map(rows.map((row) => [row.id, row])), [rows])
  const others = [...new Set(last.hits.filter(({ kind, id }) => kind === 'issue' && !known.has(id)).map(({ id }) => id))].slice(0, MOST)
  const older = useLook(others.length === 0 ? undefined : { window: { rows: { these: others } } }, { issues: others })?.answer
  const found = useMemo<Found>(() => {
    const finished = new Map((older?.rows ?? []).map((row) => [row.id, row]))
    return { words: last.words, hits: last.hits.map((hit) => ({ ...hit, ...(saysTitle(hit) && { snippet: '' }), where: placeOfHit(hit), row: known.get(hit.id) ?? finished.get(hit.id) })) }
  }, [last, known, older])

  const [marked, setMarked] = useKept<string | undefined>('marked', undefined)
  const [choice, setChoice] = useKept<HitChoice>('kind', 'all')
  // A line of the shared brain that is for no project stands on no page, so it opens in its place.
  const isFolded = (hit: Hit) => isFact(hit) && leadsTo(hit, isBuilt) === undefined
  const [unfolded, setUnfolded] = useKept<string | null>('unfolded', null)
  // With other words it can be gone from the list. Then nothing of it is read out any more.
  const isListed = last.hits.some((hit) => hit.id === unfolded && isFolded(hit))
  const page = useLook(unfolded === null || !isListed ? undefined : { window: { brain: { project: null, before: Number(unfolded) + 1, limit: 1 } } }, { parts: ['brain'] })
  const fact = page?.answer?.lines[0]
  const whole = unfolded === null || !isListed ? undefined : {
    id: unfolded,
    text: String(fact?.id) === unfolded ? fact?.text : undefined,
    problem: page?.problem ?? (page?.answer && String(fact?.id) !== unfolded ? 'It isn’t in the shared brain any more.' : undefined),
  }
  return (
    <Search
      words={typed}
      onWords={onType}
      found={found}
      problem={said?.problem}
      marked={marked}
      onMark={setMarked}
      choice={hitChoices.find(({ id }) => id === choice)?.id ?? 'all'}
      onChoice={setChoice}
      crew={crew}
      isFolded={isFolded}
      whole={whole}
      onOpen={(hit) => {
        if (isFolded(hit)) {
          setUnfolded(unfolded === hit.id ? null : hit.id)
          return
        }
        const address = leadsTo(hit, isBuilt)
        if (address === undefined) {
          toast({ text: 'This version has no page for that yet.', note: 'A later one opens it from here.' })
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
  )
}

/** What is typed, and what of it is looked for: a moment after the last letter. That stands in
    the address too. If another address comes, such as from the command menu, what was typed there
    counts, and else its words. */
function useTyped() {
  const [inAddress, setInAddress] = useWords('words')
  const { entry } = useAddress()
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
