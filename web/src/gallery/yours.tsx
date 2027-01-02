import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { IconsProvider } from '../icons/ink.tsx'
import { Empty } from '../parts/empty.tsx'
import { LinksProvider } from '../parts/link.tsx'
import { PageHead } from '../parts/page-head.tsx'
import { toast, Toasts } from '../parts/toast.tsx'
import { Appearance, type AppearancePart } from '../screens/appearance/appearance.tsx'
import type { BadFont } from '../screens/appearance/fonts.tsx'
import { useWholeLook, usualWhole } from '../screens/appearance/wear.ts'
import { Issues } from '../screens/issues/issues.tsx'
import { usualView, type View } from '../screens/issues/view.ts'
import { screens } from '../screens/all.ts'
import { Preferences } from '../screens/preferences/general.tsx'
import { emptyDraft, type IssueDraft } from '../screens/new/draft.ts'
import type { PressedKeys } from '../screens/quick/may-be-keys.ts'
import { QuickAdd } from '../screens/quick/quick-add.tsx'
import { QuickKeys, QuickShortcut, type QuickKeysProps, type Tried } from '../screens/quick/quick-keys.tsx'
import type { Saving } from '../screens/preferences/head.tsx'
import type { Built } from '../screens/shell/screen.ts'
import { Sidebar, useSmallWindow } from '../screens/shell/sidebar.tsx'
import { afterMove } from '../screens/yours/favorites.ts'
import { Favorites, FavoriteStar, OnShiftLine } from '../screens/yours/favorites-list.tsx'
import { moved } from '../screens/yours/field-values.ts'
import { saidInTrash } from '../screens/yours/rename.tsx'
import { TeamFields } from '../screens/yours/team-fields.tsx'
import type { Filled, OwnField, OwnValue, Reaction, ReactsTo, Snoozed, SnoozeOp, WholeLook } from '../screens/yours/made-of.ts'
import type { IssueYours } from '../screens/yours/of-issue.ts'
import { fieldPlace } from '../screens/yours/own-fields.tsx'
import type { Snoozing } from '../screens/yours/snoozed-row.tsx'
import { useLook } from '../theme/look.ts'
import type { ProjectView } from '../wire/ProjectView.ts'
import { asked } from './asked.ts'
import { OneIssue, type YoursTools } from './issue.tsx'
import { known, madeUp, today } from './made-up.ts'
import { basics, rows as madeRows } from './new-and-find-data.ts'
import { NamesPage } from './part.tsx'
import { asleep, dayAway, emoji, faint, favorites, fields, filled, folders, manyFonts, moreFields, onShift, ownFonts, rainy, savedLooks } from './yours-samples.ts'
import '../screens/shell/shell.css'
import './yours.css'

// What makes Nonlinear one's own, with made-up data: `gallery.html?only=yours&show=snoozed`.
// What a page is told to do it does here. `save=saving` and `save=refused` say how far that
// comes, and `off` that the server is away. What somebody else does meanwhile comes through
// `window.yours`, which is there for the tests.

const from = new URLSearchParams(window.location.search)
const AWAY = 'Unavailable while Nonlinear isn’t responding'

declare global {
  interface Window {
    /** What the page sent, the oldest first, and what others do. */
    yours: { sent: unknown[]; does: Record<string, (...what: never[]) => void> }
  }
}
window.yours = { sent: [], does: {} }

export const send = (...what: unknown[]) => {
  window.yours.sent.push(what)
}

/** For the tests: what somebody else can do on this page. Always as it is now. */
export function useOthers(does: Record<string, (...what: never[]) => void>) {
  const now = useEffectEvent((name: string, what: never[]) => {
    does[name]?.(...what)
  })
  const [names] = useState(() => Object.keys(does))
  useEffect(() => {
    window.yours.does = Object.fromEntries(names.map((name) => [name, (...what: never[]) => { now(name, what) }]))
  }, [names])
}

/** How long an answer takes. Without `save` it comes at once. */
export const how = from.get('save') ?? 'yes'

/** Whether the server is away. The tests can change that, and the page knows it at once: the next
    key of a test can come before React has drawn anything. */
function useAway() {
  const [isAway, setAway] = useState(from.has('off'))
  return { off: isAway ? AWAY : undefined, away: (is: boolean) => { flushSync(() => { setAway(is) }) } }
}

/** What a made-up server answers if it says no. */
const FULL = 'The disk of this Mac is full.'

/** Numbers for what is made here. None is ever given twice, also after something went to the trash. */
function useNumbers(first: number) {
  const next = useRef(first)
  return () => next.current++
}

/** A reaction that waits for its answer. */
interface Reacting {
  then: () => void
  to: string
  emoji: string
  /** It is being added. Otherwise it is being taken back. */
  isNew: boolean
}

/** An issue that can be snoozed, with reactions and fields: `show=issue`. */
function OnIssue() {
  const [snoozed, setSnoozed] = useState<Snoozed | null>(from.has('snoozed') ? { until: from.get('snoozed') === 'none' ? null : dayAway(5) } : null)
  const [marks, setMarks] = useState<Record<string, readonly Reaction[]>>({ 'comment 1': [{ emoji: '🎉' }], handoff: [{ emoji: '🙏' }] })
  const [reacting, setReacting] = useState<readonly Reacting[]>([])
  /** The server's no, by what the reaction is for. */
  const [noes, setNoes] = useState<Readonly<Record<string, string | undefined>>>({})
  const [values, setValues] = useState<Partial<Record<string, Filled>>>(filled)
  const [all, setAll] = useState([...fields, ...(from.has('all') ? moreFields : [])])
  const [starts, setStarts] = useState<string | null>(from.has('starts') ? '2026-12-21' : null)
  useOthers({
    snooze: (until: Snoozed | null) => { setSnoozed(until) },
    fill: (id: number, value: OwnValue | null, by: string) => { setValues((now) => ({ ...now, [id]: value === null ? undefined : { value, by } })) },
    react: (key: string, now: readonly Reaction[]) => { setMarks((was) => ({ ...was, [key]: now })) },
    /** To all that wait, or if none does to what is named. */
    refuseReaction: (says: string, about?: string) => { refuse(reacting, says, about) },
    reactionLands: () => {
      for (const { to, emoji: one, isNew, then } of reacting) { settle(to, one, isNew); then() }
      setReacting([])
    },
    dropField: (id: number) => { setAll((now) => now.filter((one) => one.id !== id)) },
  })
  const nameOf = (to: ReactsTo) => ('comment' in to ? `comment ${String(to.comment)}` : 'handoff')
  /** From now on it is there, or it is not. */
  const settle = (to: string, one: string, isThere: boolean) => {
    setMarks((now) => ({ ...now, [to]: (now[to] ?? []).flatMap((mark) => (mark.emoji !== one ? [mark] : isThere ? [{ emoji: one }] : [])) }))
  }
  const refuse = (all: readonly Reacting[], says: string, about?: string) => {
    for (const { to, emoji: one, isNew } of all) settle(to, one, !isNew)
    setReacting([])
    const names = about === undefined ? all.map(({ to }) => to) : [about]
    setNoes((now) => ({ ...now, ...Object.fromEntries(names.map((name) => [name, says])) }))
  }
  /** One goes to the server, and waits there as long as `save` says. */
  const react = (to: ReactsTo, one: string, isNew: boolean, then: () => void) => {
    const name = nameOf(to)
    setNoes((now) => ({ ...now, [name]: undefined }))
    setMarks((now) => {
      const others = (now[name] ?? []).filter((mark) => mark.emoji !== one)
      const its = { emoji: one, isGoing: true }
      return { ...now, [name]: isNew ? [...others, its] : (now[name] ?? []).map((mark) => (mark.emoji === one ? its : mark)) }
    })
    const sent = { to: name, emoji: one, isNew, then }
    if (how === 'yes') { settle(name, one, isNew); then() }
    else if (how === 'refused') refuse([sent], FULL)
    else setReacting((now) => [...now, sent])
  }
  const yours = ({ note, does, endClaim }: YoursTools): IssueYours => ({
    snooze: {
      snoozed,
      onSnooze: (op: SnoozeOp) => {
        note('snooze', op)
        does('snooze', () => {
          setSnoozed({ until: op.until })
          if (op.end_claim !== null) endClaim()
        })
      },
      onWake: () => {
        note('wake')
        does('snooze', () => { setSnoozed(null) })
      },
    },
    reactions: {
      all: emoji,
      of: (to) => marks[nameOf(to)] ?? [],
      refused: (to) => noes[nameOf(to)],
      onReact: (to, one, then) => {
        note('react', to, one)
        react(to, one, true, then)
      },
      onTakeBack: (to, one, then) => {
        note('take back', to, one)
        react(to, one, false, then)
      },
    },
    starts: { on: starts, onChange: (was, to) => { note('starts', was, to); does('starts_on', () => { setStarts(to) }) } },
    fields: {
      all,
      filled: values,
      nameOf: (address) => (address.endsWith('/how-claims-work') ? 'How claims work' : undefined),
      onFill: (field, was, to, then) => {
        note('fill', field.id, was, to)
        does(fieldPlace(field.id), () => {
          setValues((now) => ({ ...now, [field.id]: to === null ? undefined : { value: to, by: 'owner' } }))
          then()
        }, typeof to === 'object' ? null : String(to))
      },
      onPick: (field, change) => {
        note('pick', field.id, change)
        does(fieldPlace(field.id), () => {
          setValues((now) => {
            const { value } = now[field.id] ?? {}
            const all = [...(Array.isArray(value) ? (value as readonly number[]) : []).filter((id) => !change.remove.includes(id)), ...change.add]
            return { ...now, [field.id]: all.length === 0 ? undefined : { value: [...new Set(all)], by: 'owner' } }
          })
        })
      },
    },
  })
  return (
    <OneIssue
      yours={yours}
      around={(page) => (
        <div className="gallery-one-issue">
          <div className="gallery-one-issue-side" />
          <main className="gallery-one-issue-page" tabIndex={-1}><Heading />{page}</main>
        </div>
      )}
    />
  )
}

const more: typeof madeUp = [13, 16, 25, 36].flatMap((number) => {
  const one = madeUp.find(({ id }) => id === 'TST-17')
  const titles: Record<number, [string, number]> = { 13: ['Name an agent’s branch after its issue', 4], 16: ['Show who read a decision', 3], 25: ['A sound when something is done', 4], 36: ['Review the whole import', 3] }
  const [title, priority] = titles[number] ?? ['', 0]
  const backlog = known.teams[0]?.statuses.find(({ kind }) => kind === 'backlog')
  if (!one || madeUp.some(({ id }) => id === `TST-${String(number)}`)) return []
  return [{ ...one, id: `TST-${String(number)}`, title, priority, flags: [], ...(number === 25 && backlog && { status: backlog.id, status_kind: backlog.kind }) }]
})

/** All that is snoozed: `show=snoozed`. */
function SnoozedList() {
  const [rows, setRows] = useState([...madeUp, ...more])
  const [of, setOf] = useState(() => new Map(asleep()))
  const [going, setGoing] = useState<ReadonlySet<string>>(new Set())
  const [view, setView] = useState<View>({ ...usualView, snoozed: 'only' })
  const { off, away } = useAway()
  useOthers({
    away,
    sleep: (which: 'all' | 'open') => { setOf(new Map(rows.filter((row) => which === 'all' || row.finished_at === null).map(({ id }) => [id, { until: null }]))) },
    going: (...ids: string[]) => { setGoing(new Set(ids)) },
    wake: (id: string) => { setOf((now) => new Map([...now].filter(([one]) => one !== id))) },
    snooze: (id: string, until: number | null) => { setOf((now) => new Map([...now, [id, { until }]])) },
    trash: (id: string) => { setRows((now) => now.filter((row) => row.id !== id)) },
    claim: (id: string, crew: string, since: number) => { setRows((now) => now.map((row) => (row.id === id && row.claim ? { ...row, claim: { ...row.claim, crew, since } } : row))) },
    finish: (id: string) => { setRows((now) => now.map((row) => (row.id === id ? { ...row, finished_at: Date.now() } : row))) },
  })
  const wake = (id: string) => {
    send('wake', id)
    if (how !== 'yes') {
      setGoing((now) => new Set([...now, id]))
      return
    }
    setOf((now) => new Map([...now].filter(([one]) => one !== id)))
  }
  const snoozing = useMemo<Snoozing>(() => ({
    of,
    going,
    onWake: wake,
    onSnooze: (id, op) => {
      send('snooze', id, op)
      if (op.end_claim !== null) setRows((now) => now.map((row) => (row.id === id ? { ...row, claim: null } : row)))
      setOf((now) => new Map([...now, [id, { until: op.until }]]))
    },
  }), [of, going])
  const say = (what: string) => () => { toast({ text: `This would ${what}` }) }
  return (
    <Around>
      <Issues
        label="Issues of Claims and status"
        kept="Kept for this project"
        rows={rows}
        known={known}
        today={today}
        view={view}
        onView={setView}
        usual={usualView}
        off={off}
        snoozing={snoozing}
        empty={<Empty title="There is nothing here yet" icon="list" />}
        onSearchEverything={say('search everything')}
        onOpen={(id) => { send('open', id) }}
        onEdit={(edits) => { send('edit', edits) }}
        onTrash={(ids) => { send('trash', ids) }}
      />
    </Around>
  )
}

/** So that the tests know that the page is there. */
const Heading = () => <h1 className="unseen">Gallery: one’s own</h1>

/** The sidebar as the window has it, with every entry that there will be. */
// The gallery has no live store for the sidebar’s counts.
const built = screens.flatMap((line): Built[] => {
  if (!('address' in line)) return []
  const example: Built = { ...line, screen: () => null }
  delete example.useCount
  return [example]
})
const later = [0, 1].map((at): ProjectView => {
  const [one] = known.projects
  if (!one) throw new Error('The made-up team has no project.')
  return { ...one, id: 90 + at, name: ['Look and feel', 'GitHub'][at] ?? '', color: ['check', 'done'][at] ?? null }
})

/** Favorites with folders: `show=favorites`. */
function WithFavorites() {
  const [now, setNow] = useState({ favorites, folders })
  const [closed, setClosed] = useState<ReadonlySet<number>>(new Set(from.has('open') ? [] : [2]))
  const [here, setHere] = useState('/favorite/1')
  const [isStarred, setStarred] = useState(true)
  const [agents, setAgents] = useState(onShift)
  const [hasSide, setHasSide] = useState(true)
  const projectFold = useState(false)
  const isSmall = useSmallWindow()
  const { off, away } = useAway()
  const folderNumber = useNumbers(12)
  const [folder, setFolder] = useState<{ isSaving: boolean; refused?: string; lands?: () => void }>({ isSaving: false })
  useOthers({
    away,
    folderLands: () => { folder.lands?.() },
    leave: () => { setAgents([]) },
    preferences: () => { setHasSide(false) },
    drop: (id: number) => { setNow((all) => ({ ...all, favorites: all.favorites.filter((one) => one.id !== id) })) },
    dropFolder: (id: number) => {
      setNow((all) => ({ folders: all.folders.filter((one) => one.id !== id), favorites: all.favorites.map((one) => (one.folder === id ? { ...one, folder: null } : one)) }))
    },
    empty: () => { setNow({ favorites: [], folders: [] }) },
  })
  const side = (
    <Sidebar
      built={built}
      teams={known.teams}
      team={known.teams[0]?.prefix}
      onTeam={() => undefined}
      onNew={() => undefined}
      projects={[...known.projects.slice(0, 2), ...later]}
      projectFold={projectFold}
      rows={madeUp}
      here={undefined}
      width={isSmall ? 224 : 236}
      isUsual
      onWidth={() => undefined}
      favorites={
        <Favorites
          {...now}
          closed={closed}
          here={here}
          off={off}
          portraitOf={(name) => onShift.find((one) => one.name === name)?.portrait ?? null}
          onFold={(id, isClosed) => {
            setClosed((was) => new Set(isClosed ? [...was, id] : [...was].filter((one) => one !== id)))
          }}
          onOpen={(href) => { send('open', href); setHere(href) }}
          onRename={(id, name) => {
            send('rename', id, name)
            setNow((all) => ({ ...all, folders: all.folders.map((one) => one.id === id ? { ...one, name } : one) }))
          }}
          onMove={(move) => {
            send('move', move)
            setNow((all) => afterMove(all.favorites, all.folders, move))
          }}
          isAddingFolder={folder.isSaving}
          folderRefused={folder.refused}
          onNewFolder={(name, then) => {
            send('folder', name)
            const lands = () => {
              setFolder({ isSaving: false })
              const id = folderNumber()
              setNow((all) => ({ ...all, folders: [...all.folders, { id, name, position: 99 }] }))
              then()
            }
            if (how === 'yes') lands()
            else setFolder(how === 'saving' ? { isSaving: true, lands } : { isSaving: false, refused: FULL })
          }}
        />
      }
      onShift={<OnShiftLine agents={agents} />}
    />
  )
  return (
    <Around side={hasSide && side}>
      <PageHead
        title={
          <span className="yours-title">
            Needs me today
            <FavoriteStar isOn={isStarred} off={off} onChange={(isOn) => { send('star', isOn); setStarred(isOn) }} />
          </span>
        }
      />
    </Around>
  )
}

/** The settings of a team, with its own fields: `show=fields`. */
function FieldsOfTeam() {
  const [all, setAll] = useState<readonly OwnField[]>(from.has('none') ? [] : from.has('all') ? [...fields, ...moreFields] : fields)
  const used: Record<number, number> = { 1: 14, 2: 15, 3: 7, 4: 4, 5: 3, 6: 1 }
  const change = (id: number, more: Partial<OwnField>) => { setAll((now) => now.map((one) => (one.id === id ? { ...one, ...more } : one))) }
  const { off, away } = useAway()
  useOthers({
    away,
    drop: (id: number) => { setAll((now) => now.filter((one) => one.id !== id)) },
    name: (id: number, name: string) => { change(id, { name }) },
  })
  const tabs = [['general', 'General'], ['statuses', 'Statuses'], ['labels', 'Labels'], ['proof', 'Proof'], ['github', 'GitHub'], ['fields', 'Own fields']] as const
  return (
    <Around>
      <TeamFields
        team="Nonlinear"
        tabs={tabs.map(([id, name]) => ({ id, name, href: `#${id}` }))}
        page="fields"
        fields={all}
        off={off}
        used={(id) => used[id] ?? 0}
        issuesOf={(id) => `#issues-${String(id)}`}
        onAdd={() => { send('add') }}
        onName={(id, name, was) => { send('name', id, name, was); change(id, { name }) }}
        onAgents={(id, may) => { send('agents', id, may); change(id, { agents_may_set: may }) }}
        onMove={(id, before) => {
          send('move', id, before)
          setAll((now) => moved(now, id, before).map((one, i) => ({ ...one, position: i + 1 })))
        }}
        onTrash={(field) => {
          send('trash', field.id)
          setAll((now) => now.filter((one) => one.id !== field.id))
          saidInTrash(field.name, () => {
            send('undo', field.id)
            setAll((now) => [...now, field])
          })
        }}
      />
    </Around>
  )
}

const parts = ['colors', 'fonts', 'icons'] as const

/** Appearance, with looks that were saved: `show=look`, and `part=fonts` or `part=icons`. `look=` is
    `rainy`, `faint` or `fonts`, or it is a theme by itself. */
function Looks() {
  const mode = from.get('mode')
  const [look, setLook] = useState<WholeLook>(() => {
    const [one] = [{ rainy, faint, fonts: manyFonts }[from.get('look') ?? '']].filter(Boolean)
    return { ...(one ?? usualWhole), theme: one?.theme ?? from.get('theme') ?? usualWhole.theme, mode: mode === 'dark' || mode === 'mac' ? mode : 'light' }
  })
  const [on, setOn] = useState<number | null>(from.get('look') === 'rainy' ? 1 : null)
  const [saved, setSaved] = useState(savedLooks)
  const [own, setOwn] = useState(from.has('own') ? ownFonts : [])
  const [worn, setWorn] = useState<WholeLook | null>(null)
  const [saving, setSaving] = useState<Saving>('saved')
  const [part, setPart] = useState<AppearancePart>(parts.find((one) => one === from.get('part')) ?? 'colors')
  const [refused, setRefused] = useState<readonly BadFont[]>([])
  const [isLeft, setLeft] = useState(false)
  /** A look that is being saved: what lands once the server has it, or its no. */
  const [keeping, setKeeping] = useState<{ lands?: () => void; refused?: string }>({})
  const lookNumber = useNumbers(100 + savedLooks.length)
  const fontNumber = useNumbers(20)
  /** A color that waits until the server is back. */
  const later = useRef<((look: WholeLook) => WholeLook) | null>(null)
  const [isAdding, setAdding] = useState(false)
  const { off, away } = useAway()
  const icons = useWholeLook(worn ?? look, own)
  const sendLook = (to: WholeLook, by: number | null) => {
    send('look', to, by)
    if (how !== 'yes') {
      setSaving('saving')
      return
    }
    setLook(to)
    setOn(by)
  }
  useOthers({
    away: (is: boolean) => {
      away(is)
      if (is || !later.current) return
      sendLook(later.current(look), on)
      later.current = null
    },
    lookLands: () => { keeping.lands?.() },
    refuseLook: (says: string) => { setKeeping({ refused: says }) },
    adding: (is: boolean) => { setAdding(is) },
    // The server can come back on the very next call. It must already have the other window's look.
    look: (to: Partial<WholeLook>) => { flushSync(() => { setLook((now) => ({ ...now, ...to })) }) },
    fail: () => { setSaving('failed') },
    nameLook: (id: number, name: string) => { setSaved((now) => now.map((one) => (one.id === id ? { ...one, name } : one))) },
    dropLook: (id: number) => { setSaved((now) => now.filter((one) => one.id !== id)) },
    dropFont: (id: number) => { setOwn((now) => now.filter((one) => one.id !== id)) },
    refuseFont: (file: string, why: string) => { setRefused([{ file, why }]) },
    leave: () => { setLeft(true) },
  })
  return (
    <IconsProvider set={icons}>
      <Around>
        {isLeft ? <p>Another page</p> : <Appearance
          saving={saving}
          part={part}
          onPart={setPart}
          look={look}
          on={on}
          saved={saved}
          own={own}
          onWear={setWorn}
          onLook={sendLook}
          onLater={(change) => { later.current = change }}
          onSave={(name, to, then) => {
            send('save', name, to)
            const lands = () => {
              const id = lookNumber()
              setKeeping({})
              setSaved((now) => [...now, { id, name, look: to }])
              setOn(id)
              setLook((now) => ({ ...to, mode: now.mode }))
              then()
            }
            if (how === 'yes') lands()
            else setKeeping(how === 'refused' ? { refused: FULL } : { lands })
          }}
          isSaving={keeping.lands !== undefined}
          saveRefused={keeping.refused}
          onName={(id, name, was) => {
            send('name', id, name, was)
            setSaved((now) => now.map((one) => (one.id === id ? { ...one, name } : one)))
          }}
          onTrash={(one) => {
            send('trash', one.id)
            setSaved((now) => now.filter(({ id }) => id !== one.id))
            saidInTrash(one.name, () => {
              send('undo', one.id)
              setSaved((now) => [...now, one].sort((a, b) => a.id - b.id))
            })
          }}
          onAddFont={(files) => {
            send('font', ...files.map(({ name }) => name))
            const id = fontNumber()
            // As the window does it: one font from the bytes of all its files, under a name that no
            // other one has. Here all that comes at once is one family.
            Promise.all(files.map(async (file) => new FontFace(`own-${String(id)}`, await file.arrayBuffer()).load()))
              .then((faces) => {
                for (const face of faces) document.fonts.add(face)
                const name = files[0]?.name.replace(/(-\w+)?\.\w+$/, '') ?? ''
                setOwn((now) => [...now, { id, name, files: files.map((_, i) => ({ sha: `${String(id)}-${String(i)}`, weight: [400, 400], italic: false })) }])
              })
              .catch(() => { setRefused(files.map(({ name: file }) => ({ file, why: 'This font file may be damaged. Download it again and retry.' }))) })
          }}
          fontRefused={refused}
          isAddingFont={isAdding}
          off={off}
        />}
      </Around>
      <Toasts />
    </IconsProvider>
  )
}

const QUICK = ['⇧', '⌥', '⌘', 'N']

/** The small window over any app, alone in its window: `show=quick`, with `words=` typed already. */
function Quick() {
  const empty = () => emptyDraft('quick', { team: 'TST', project: 1, priority: 3 })
  const [draft, setDraft] = useState<IssueDraft>(() => ({ ...empty(), title: from.get('words') ?? '' }))
  const [isCreating, setCreating] = useState(false)
  const [added, setAdded] = useState<{ id: string; title: string; hasOwner: boolean } | null>(null)
  const [refused, setRefused] = useState<string>()
  const [isOpen, setOpen] = useState(true)
  const [lost, setLost] = useState<readonly string[]>([])
  const [isTurned, setTurned] = useState(false)
  const done = (one: IssueDraft) => {
    setCreating(false)
    setRefused(undefined)
    setAdded({ id: 'TST-44', title: one.title.trim(), hasOwner: one.owners.length > 0 })
    setDraft(empty())
  }
  useOthers({
    lands: () => { done(draft) },
    refuse: (says: string) => { setCreating(false); setRefused(says) },
    lose: (id: string) => { setLost((now) => [...now, id]) },
    turn: () => { setTurned((now) => !now) },
    open: () => { setOpen(true) },
  })
  const typed = draft.title.toLowerCase().split(/\s+/).filter((one) => one.length > 2)
  const found = madeRows.filter(({ id, title }) => !lost.includes(id) && typed.some((one) => title.toLowerCase().includes(one)))
  if (!isOpen) return <main className="yours-quick" tabIndex={-1}><p>The small window is closed.</p></main>
  return (
    <main className="yours-quick">
      <h1 className="unseen">Gallery: the small window</h1>
      <QuickAdd
        draft={draft}
        onChange={(now) => { setDraft(now) }}
        basics={basics}
        found={isTurned ? found.toReversed() : found}
        onOpenIssue={(id) => { send('open', id) }}
        onCreate={(one, opens) => {
          send('create', one.title, opens)
          if (how === 'saving') setCreating(true)
          else if (how === 'refused') setRefused(FULL)
          else done(one)
        }}
        isCreating={isCreating}
        added={added}
        refused={refused}
        keys={QUICK}
        onClose={() => {
          send('close')
          setOpen(false)
          setAdded(null)
        }}
      />
    </main>
  )
}

/** Its keys, in Preferences: `show=keys`. What the Mac says comes through `window.yours`. */
function QuickKeysHere() {
  const [keys, setKeys] = useState<readonly string[] | null>(from.has('none') ? null : QUICK)
  const [isOpen, setOpen] = useState(false)
  const [tried, setTried] = useState<QuickKeysProps['tried']>(null)
  const mac = useRef<PressedKeys>(null)
  const { off: whyOff } = useAway()
  useOthers({ close: () => { setOpen(false) }, says: (says: Tried) => { setTried((now) => (mac.current ? { keys: mac.current, says } : now && { ...now, says })) } })
  const close = () => {
    setOpen(false)
    setTried(null)
  }
  const off = (name: string) => () => {
    send(name)
    setKeys(null)
    close()
  }
  return (
    <Around>
      <Preferences
        saving="saved"
        name={{ value: 'Owner', onChange: () => undefined, saveTyped: () => undefined, saveShown: () => undefined, reset: () => undefined, isWritten: false }}
        atLogin={false}
        onAtLogin={() => undefined}
        quick={<QuickShortcut keys={keys} onChange={() => { setOpen(true) }} onNone={off('none')} off={whyOff} />}
        non={{ path: '~/.local/bin/non', linked: true, problem: null }}
        tells={[]}
        onTell={() => undefined}
        mac="allowed"
        onMac={() => undefined}
        off={whyOff}
      />
      <QuickKeys
        isOpen={isOpen}
        tried={tried}
        onTry={(now) => {
          send('try', now.caps.join(''), now.code)
          // `save=saving`: the Mac takes its time.
          if (how === 'yes') setTried({ keys: now, says: 'waiting' })
          else mac.current = now
        }}
        onDone={() => {
          send('done')
          setKeys(tried?.keys.caps ?? null)
          close()
        }}
        onCancel={() => {
          send('cancel')
          close()
        }}
        onOff={off('off')}
      />
    </Around>
  )
}

/** The window of the app, with room for the sidebar. */
export function Around({ children, side }: { children: ReactNode; side?: ReactNode }) {
  return (
    <div className="gallery-one-issue">
      {side ?? <div className="gallery-one-issue-side" />}
      <main className="gallery-one-issue-page yours-page" tabIndex={-1}><Heading />{children}</main>
    </div>
  )
}

const shows: Readonly<Record<string, { about: string; show: () => ReactNode; ownLook?: boolean }>> = {
  issue: { about: 'An issue: snoozing, reactions, fields of one’s own', show: () => <OnIssue /> },
  snoozed: { about: 'All that is snoozed', show: () => <SnoozedList /> },
  favorites: { about: 'Favorites with folders, in the sidebar', show: () => <WithFavorites /> },
  look: { about: 'Appearance: theme and colors, fonts, icons and rows, saved looks', show: () => <Looks />, ownLook: true },
  quick: { about: 'The small window over any app, for a new issue', show: () => <Quick /> },
  keys: { about: 'The keys that open the small window', show: () => <QuickKeysHere /> },
  fields: { about: 'The fields that somebody added to a team', show: () => <FieldsOfTeam /> },
}

export function Yours() {
  const name = from.get('show')
  const one = name !== null && Object.hasOwn(shows, name) ? shows[name] : undefined
  if (one?.ownLook) return one.show()
  return <InLook>{one ? one.show() : <NamesPage unknown={name} names={Object.entries(shows).map(([id, { about }]) => ({ name: id, href: `/gallery.html?only=yours&show=${id}`, about }))} />}</InLook>
}

function InLook({ children }: { children: ReactNode }) {
  const [look] = useState(asked)
  useLook(look)
  return (
    <IconsProvider set={from.get('icons') ?? 'pencil'}>
      <LinksProvider openLink={(address) => { send('link', address) }} issue={() => undefined}>
        {children}
        <Toasts />
      </LinksProvider>
    </IconsProvider>
  )
}
