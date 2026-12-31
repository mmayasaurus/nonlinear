import { useEffect, useEffectEvent, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Button } from '../parts/button.tsx'
import { Empty } from '../parts/empty.tsx'
import { LinksProvider, TextLink } from '../parts/link.tsx'
import { Toasts } from '../parts/toast.tsx'
import type { PageView } from '../screens/docs/made-of.ts'
import { AddFolder } from '../screens/folders/add-folder.tsx'
import { Folders } from '../screens/folders/folders.tsx'
import type { CellChange, FolderEntry, OpenKeys, OpenNote, OpenTable, OpenText } from '../screens/folders/made-of.ts'
import { afterSaving } from '../screens/folders/rows.ts'
import type { Seen } from '../screens/folders/tree.tsx'
import { Quiet } from '../screens/panes/panes.tsx'
import { useLook } from '../theme/look.ts'
import { asked, howMany } from './asked.ts'
import { about, compared, crew, now, projects } from './docs-data.ts'
import { Said, useAgents, useWriting } from './docs.tsx'
import { changes as allChanges, code, costs, ideas, ideasOut, ideasWhole, keys, manyChanges, manyEntries, manyRows, notes, oldNotes, out, seen as firstSeen, seenOld, turned, unseen, unseenWithBreak, withBreak } from './folders-data.ts'
import { madeUp } from './made-up-store.ts'
import './screens-waiting.css'

// A folder of the Mac in Docs, with made-up files: `gallery.html?only=folders`. In the address:
// - `open=Work` or `open=Work/costs.csv` opens something, and `open=` the folder itself
// - `add`: adding a folder. `changes`: what Nonlinear changed there. `out`: another program took out two lines
// - `away`: its disk isn't here. `look`: Nonlinear may only look. `rows=20000`: a long table
// - `changes=150` and `entries=150`: many changes, and many notes in the folder "Work"
// - `tags`: the note "Colors" is nothing but its tags
// - `agents`: agents may read it, also files that may hold passwords. `seeks`: a search has no answer until `finds`
// - `later`: nobody has looked into any folder yet. `turned`: a file whose name turns its letters around
// - `broken`: a folder whose name has a line break in it
// - `windows`: the lines of the script end as on Windows
// - `off`, `slow` and `fails`, as in the other pages
// A test says what happens meanwhile with the event `gallery-do`.

const from = new URLSearchParams(window.location.search)
const AWAY = 'Unavailable while Nonlinear isn’t responding'
const faceOf = (name: string) => crew.find((one) => one.name === name)?.portrait ?? null
const IDEAS = 'Work/Ideas for the phone.md'
const CODE = 'Work/count-words.js'
const fileOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)

/** Gives each made-up file a page number of its own, so drafts never cross from one file to
    another. Keep the known numbers for the two files the browser tests name. */
function fileIds() {
  const ids = new Map<string, number>([[IDEAS, 100], [CODE, 200]])
  let next = 201
  return (path: string) => {
    const has = ids.get(path)
    if (has !== undefined) return has
    const id = next++
    ids.set(path, id)
    return id
  }
}

const viewOf = (entry: FolderEntry, id: number, text: string): PageView => ({
  id, name: entry.name, parent: null, project: null, owner: 'owner', checked: 'no', writer: 'owner', at: entry.at, private: false, only_owner_writes: false,
  text, changed: null, here: [], checked_at: null, beside: [], left_out: null, needs_work: null,
})

export function FolderScreens() {
  useLook(asked())
  const [store] = useState(madeUp)
  const [idOf] = useState(fileIds)
  const isAway = from.has('away')
  const [folder, setFolder] = useState(() => ({ ...(isAway ? oldNotes : notes), ...(from.has('look') && { write: false }), ...(from.has('agents') && { agents: 'read' as const, agents_see_keys: true }) }))
  const [seen, setSeen] = useState<Seen>(from.has('later') ? {} : from.has('turned') ? { ...firstSeen, Work: [turned] } : from.has('broken') ? { ...firstSeen, '': [...(firstSeen[''] ?? []), withBreak] } : isAway ? seenOld : howMany(from.get('entries')) > 0 ? { ...firstSeen, Work: manyEntries(howMany(from.get('entries'))) } : firstSeen)
  const [open, setOpen] = useState(from.get('open') ?? '')
  const [choice, setChoice] = useState({ name: 'Notes', path: '~/Documents/Notes', notes: 148 })
  const [isFinding, setFinding] = useState(from.has('seeks'))
  const [isAtChanges, setAtChanges] = useState(from.has('changes'))
  const [isAdding, setAdding] = useState(from.has('add'))
  const [isAboutOpen, setAbout] = useState(from.has('about'))
  const [off, setOff] = useState(from.has('off') ? AWAY : undefined)
  const [changes, setChanges] = useState(() => (howMany(from.get('changes')) > 0 ? manyChanges(howMany(from.get('changes'))) : allChanges))
  const [texts, setTexts] = useState<Readonly<Record<string, string>>>({ [IDEAS]: from.has('out') ? ideasOut : ideas, ...(from.has('tags') && { 'Work/Colors.md': '---\ntags: [blue]\n---' }), 'Work/count-words.js': from.has('windows') ? code.replaceAll('\n', '\r\n') : code, 'Work/keys.env': keys })
  const [views, setViews] = useState<Readonly<Record<string, Partial<PageView>>>>({
    [IDEAS]: from.has('out') ? { left_out: { by: 'outside', at: now - 5_000, version: 4, pieces: out.texts.map((text) => ({ line: out.line, text, written_at: now - 4 * 60_000 })) } } : {},
  })
  const rows = howMany(from.get('rows'))
  const [table, setTable] = useState(rows > 0 ? manyRows(rows) : costs)
  const [cells, setCells] = useState<readonly CellChange[]>([])
  const [problem, setProblem] = useState<string>()
  const [isSaving, setSaving] = useState(false)

  const all = Object.values(seen).flat()
  const entry = all.find(({ path }) => path === open) ?? null
  const setText = (path: string, text: string) => {
    setTexts((before) => ({ ...before, [path]: text }))
  }
  const goes = (path: string) => {
    setSeen((before) => Object.fromEntries(Object.entries(before).map(([at, its]) => [at, its.filter((one) => one.path !== path)])))
  }
  const does = (said: object, then: () => void) =>
    store.ask(JSON.stringify(said), () => {
      then()
      return undefined
    })
  const change = (path: string, more: Partial<PageView>) => {
    setViews((before) => ({ ...before, [path]: { ...before[path], ...more } }))
  }
  useAgents(store, {
    'takes-out': () => {
      setText(IDEAS, ideasOut)
      change(IDEAS, { left_out: { by: 'outside', at: Date.now(), version: 4, pieces: out.texts.map((text) => ({ line: out.line, text, written_at: Date.now() - 4 * 60_000 })) } })
    },
    // The server keeps its answers to itself, and gives them.
    holds: () => {
      store.hold(true)
    },
    answers: () => {
      store.hold(false)
    },
    finds: () => {
      setFinding(false)
    },
    // Another program changes the table.
    'row-comes': () => {
      setTable({ ...table, rows: [['Rent', '900', 'Each month', '2020', ''], ...table.rows] })
    },
    'phone-changes': () => {
      setTable({ ...table, rows: table.rows.map((row) => (row[0] === 'Phone' ? ['Phone', '20', 'Each year', '2023', ''] : row)) })
    },
    'phone-goes': () => {
      setTable({ ...table, rows: table.rows.filter(([what]) => what !== 'Phone') })
    },
    'phone-back': () => {
      if (table.rows.some(([what]) => what === 'Phone')) return
      const phone = costs.rows.find(([what]) => what === 'Phone')
      if (phone) setTable({ ...table, rows: [...table.rows.slice(0, 1), phone, ...table.rows.slice(1)] })
    },
    'colors-goes': () => {
      goes('Work/Colors.md')
    },
    'only-look': () => {
      setFolder({ ...folder, write: false })
    },
    'may-write': () => {
      setFolder({ ...folder, write: true })
    },
    'disk-goes': () => {
      setFolder({ ...folder, away: { disk: 'Blue disk', seen_at: Date.now() } })
    },
    'open-goes': () => {
      goes(open)
    },
    'open-back': () => {
      setSeen(firstSeen)
    },
    'code-changes': () => {
      setText('Work/count-words.js', `${code}// More\n`)
    },
    back: () => {
      setOff(undefined)
    },
    away: () => {
      flushSync(() => { setOff(AWAY) })
    },
    'disk-back': () => {
      setFolder({ ...folder, away: null })
    },
  })

  const useNote = (path: string, needsAbout: boolean): OpenNote => {
    const id = idOf(path)
    const its = all.find((one) => one.path === path)
    const text = texts[path] ?? `This is the note “${its?.name ?? ''}”.\n`
    const name = useWriting(store, id, 'name', its?.name ?? '', (to) => {
      setSeen((before) => Object.fromEntries(Object.entries(before).map(([at, some]) => [at, some.map((one) => (one.path === path ? { ...one, name: to } : one))])))
    })
    const writing = useWriting(store, id, 'text', text, (to) => {
      setText(path, to)
    })
    return {
      page: its ? { ...viewOf(its, id, text), ...views[path] } : null, name, text: writing, isSaving: name.isSaving || writing.isSaving,
      about: needsAbout ? about : undefined, writing: store.useDrafts(`page-${String(id)}`),
    }
  }
  const useText = (path: string): OpenText => {
    const id = idOf(path)
    const text = all.some((one) => one.path === path) ? (texts[path] ?? '') : null
    const writing = useWriting(store, id, 'text', text ?? '', (to) => {
      setText(path, to)
    })
    return { text, writing, isSaving: writing.isSaving }
  }
  const useKeys = (path: string, isShown: boolean): OpenKeys => ({
    text: !all.some((one) => one.path === path) ? null : isShown ? (texts[path] ?? '') : undefined,
    // Nobody reads the words of such a file in what was sent.
    onSave: ({ text, keeps_old }) => does({ save_file: { path, keeps_old } }, () => { setText(path, text) }),
  })
  const useTable = (path: string): OpenTable => ({
    table: all.some((one) => one.path === path) ? table : null, changes: cells, onChanges: setCells, isSaving, problem,
    onSave: (some, sent) => {
      setSaving(true)
      setProblem(undefined)
      does({ change_table: { path, changes: some } }, () => {
        const next = { ...table, rows: table.rows.map((row, i) => row.map((cell, j) => some.find((one) => one.row === i && one.column === j)?.to ?? cell)) }
        setTable(next)
        setCells((now) => afterSaving(now, sent, table.rows))
      })
        .catch((why: unknown) => { setProblem(why instanceof Error ? why.message : String(why)) })
        .finally(() => { setSaving(false) })
    },
  })
  const useFound = (words: string) => (words === '' || isFinding ? undefined : [...all, ...Object.values(unseen).flat()].filter((one, i, some) => some.findIndex(({ path }) => path === one.path) === i && one.name.toLowerCase().includes(words.toLowerCase())))

  const go = (path: string) => {
    setAtChanges(false)
    setOpen(path)
    // What was found lies in a folder that nobody has looked into.
    const more = Object.fromEntries(Object.entries(unseen).filter(([at]) => path.startsWith(`${at}/`) && !seen[at]))
    if (Object.keys(more).length > 0) setSeen({ ...seen, ...more })
  }
  const goTo = useEffectEvent(() => {
    const path = decodeURI(window.location.hash.slice(1))
    if (path === 'changes') setAtChanges(true)
    else if (Object.values({ ...unseen, ...seen }).flat().some((one) => one.path === path) || path === '') go(path)
  })
  // The links are those of the app: they lead to a file by its address.
  useEffect(() => {
    window.addEventListener('hashchange', goTo)
    return () => {
      window.removeEventListener('hashchange', goTo)
    }
  }, [])
  const nothing = () => does({}, () => undefined)
  const screen: ReactNode = isAdding ? (
    <AddFolder
      choice={choice}
      projects={projects}
      docsHref="#docs"
      onChoose={() => does({ choose_folder: {} }, () => { setChoice({ name: 'Diary', path: '~/Documents/Diary', notes: 12 }) })}
      onAdd={(folder) => does({ add_folder: folder }, () => { setAdding(false) })}
      onCancel={() => { setAdding(false) }}
      off={off}
    />
  ) : (
    <Folders
      folder={folder}
      open={open}
      entry={entry}
      isAtChanges={isAtChanges}
      onOpen={go}
      seen={seen}
      onLook={(path) =>
        store.ask(JSON.stringify({ folder: { id: folder.id, path } }), () => {
          setSeen((before) => ({ ...before, [path]: (from.has('broken') ? unseenWithBreak[path] : undefined) ?? unseen[path] ?? firstSeen[path] ?? [] }))
          return undefined
        })
      }
      changes={changes}
      docsHref="#docs"
      settingsHref="#folder-1"
      changesHref="#changes"
      hrefOf={(path) => `#${encodeURI(path)}`}
      onNewNote={async (at, name) => {
        const path = `${at === '' ? '' : `${at}/`}${name}.md`
        await does({ new_note: { folder: at, name } }, () => {
          setTexts((before) => ({ ...before, [path]: '' }))
          setSeen((before) => ({ ...before, [at]: [...(before[at] ?? []), { path, name, kind: 'note', at: Date.now(), count: null }] }))
        })
        return path
      }}
      onAddFolder={() => does({ choose_folder: {} }, () => { setAdding(true) })}
      onShowInFinder={(path) => does({ show_in_finder: path }, () => undefined)}
      onOpenIn={(path) => does({ open_in: path }, () => undefined)}
      onPutFilesBack={(ids) => does({ put_back_outside: ids }, () => {
        setChanges((before) => [...before.filter(({ id }) => ids.includes(id)).map((one) => ({ ...one, id: one.id + 100, at: Date.now(), did: 'put_back' as const })), ...before])
      })}
      onLookAt={(id) => { does({ look_at: id }, () => undefined).catch(() => undefined) }}
      onLookAgain={() => store.ask(JSON.stringify({ look_again: folder.id }), () => 'The disk “Blue disk” still isn’t here. Connect it, and look again.')}
      showFile={(one) => <Quiet><Empty icon="proof" title={fileOf(one.path)}>The finished page of a file stands here.</Empty></Quiet>}
      useNote={useNote}
      useText={useText}
      useTable={useTable}
      useKeys={useKeys}
      useFound={useFound}
      usePageVersions={(_page, version) => ({ versions: about.versions, compare: version === null ? undefined : compared(version) })}
      isAboutOpen={isAboutOpen}
      onAbout={setAbout}
      crew={crew.map((one) => one.name)}
      ownerName="Owner"
      faceOf={faceOf}
      off={off}
      onTakeBack={async () => { await nothing(); return { stayed: 0 } }}
      onPutPiecesBack={(page, version) => does({ take_back_pieces: { page, version } }, () => { setText(IDEAS, ideasWhole); change(IDEAS, { left_out: null }) })}
      onLeaveOut={(page, version) => does({ leave_out: { page, version } }, () => { change(IDEAS, { left_out: null }) })}
      onSettle={nothing}
      onCheck={(page, until, how) => does({ check_page: { page, until, how } }, () => { change(open, { checked: { until }, checked_at: Date.now() }) })}
      onKeepWords={nothing}
      onIssue={async () => { await nothing(); return true }}
      onOwner={(page, owner) => does({ page_owner: { page, owner } }, () => { change(open, { owner }) })}
      onOnlyOwnerWrites={(page, isOn) => does({ only_owner_writes: { page, isOn } }, () => { change(open, { only_owner_writes: isOn }) })}
      onShowToAgents={nothing}
      onPutBack={(page, version) => does({ put_back: { page, version } }, () => undefined)}
      onTrash={() => does({ to_trash: open }, () => { goes(open) })}
    />
  )
  return (
    <LinksProvider openLink={() => undefined} issue={() => undefined}>
      <div className="one-screen">
        <nav aria-label="Where the sidebar is">
          <h2 className="unseen">Gallery: folders</h2>
          <TextLink href="/gallery.html">Back to the gallery</TextLink>
          <Button size="small" again onPress={() => { go('') }}>The folder itself</Button>
          <Said store={store} />
        </nav>
        <main tabIndex={-1}>{screen}</main>
      </div>
      <Toasts />
    </LinksProvider>
  )
}
