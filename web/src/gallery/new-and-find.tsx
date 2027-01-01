import { useEffect, useRef, useState } from 'react'
import type { Does } from '../keys.ts'
import { Button } from '../parts/button.tsx'
import { LinksProvider, TextLink } from '../parts/link.tsx'
import { Menu, MenuItem } from '../parts/menu.tsx'
import { hasWords } from '../parts/plain.ts'
import { toast, Toasts } from '../parts/toast.tsx'
import { CommandMenu } from '../screens/command/command-menu.tsx'
import { anywhere, onIssue, onSeveral, type LastChange } from '../screens/command/commands.tsx'
import { titleOf, type SearchHit } from '../screens/find/hits.ts'
import { Search } from '../screens/find/search.tsx'
import { emptyDraft, isEmpty, type DraftLine, type IssueDraft } from '../screens/new/draft.ts'
import { NewIssue, type ReadListAnswer } from '../screens/new/new-issue.tsx'
import { countedIssues } from '../screens/new/several.ts'
import { Shortcuts } from '../screens/shortcuts/shortcuts.tsx'
import { useShortcuts } from '../screens/shortcuts/use-shortcuts.ts'
import { begin } from '../screens/tabs/history.ts'
import { useLook } from '../theme/look.ts'
import type { IssueRow } from '../wire/IssueRow.ts'
import { asked as look } from './asked.ts'
import { basics, hits, made, rows, type KeptDraft } from './new-and-find-data.ts'
import { Part, Row } from './part.tsx'

type Open = 'shortcuts' | 'new' | 'command' | 'search' | null

const AWAY = 'Unavailable while Nonlinear isn’t responding'
const wouldOpen = (id: string) => {
  toast({ text: `This would open ${id}`, icon: 'link' })
}

interface Store {
  /** The one that is open. It is kept while it is empty too: a team or a priority may be
      picked before anything is written. */
  open: KeptDraft
  /** The others. */
  kept: readonly KeptDraft[]
  /** Thrown away, and kept until the word about it is gone. */
  gone: readonly KeptDraft[]
}

const FIRST = { team: 'TST', project: 1 }
const fresh = (title = '', last: Parameters<typeof emptyDraft>[1] = FIRST): KeptDraft => ({
  draft: { ...emptyDraft(crypto.randomUUID(), last), title },
  savedAt: Date.now(),
})
const without = (all: readonly KeptDraft[], id: string) => all.filter((one) => one.draft.id !== id)
/** The others, and the open one among them if something is written in it. */
const aside = ({ open, kept }: Store) => (isEmpty(open.draft) ? kept : [open, ...kept])

/** Keeps the drafts as the window's store will: each change at once, and what was thrown away
    until the word about it is gone. Every change starts from what is so at that moment: the
    answer of a slow server comes long after the press. */
function useDrafts() {
  const [first, ...others] = made
  const [store, change] = useState<Store>(() => ({ open: first ?? fresh(), kept: others, gone: [] }))
  return {
    draft: store.open.draft,
    lines: (sending: string | undefined) =>
      aside(store)
        // What is on its way to the server is no draft to open meanwhile.
        .filter((one) => one.draft.id !== sending || one === store.open)
        .map(({ draft: { id, title, description, project }, savedAt, lost, refused }): DraftLine => ({
          id, savedAt, title, lost, refused, begins: description.slice(0, 60),
          project: basics.projects.find((one) => one.id === project)?.name,
        })),
    change: (next: IssueDraft) => {
      change((all) => (all.open.draft.id === next.id ? { ...all, open: { draft: next, savedAt: Date.now() } } : all))
    },
    open: (id: string) => {
      const next = store.kept.find((one) => one.draft.id === id)
      if (next?.lost) wouldOpen(`${next.lost.issue} with both texts`)
      else change((all) => ({ ...all, open: all.kept.find((one) => one.draft.id === id) ?? all.open, kept: without(aside(all), id) }))
    },
    throwAway: (id: string) => {
      change((all) => ({
        open: all.open.draft.id === id ? fresh() : all.open,
        kept: without(all.kept, id),
        gone: [...all.gone, ...[all.open, ...all.kept].filter((one) => one.draft.id === id)],
      }))
    },
    putBack: (id: string) => {
      change((all) => ({
        ...all,
        kept: [...all.kept, ...all.gone.filter((one) => one.draft.id === id)].sort((a, b) => b.savedAt - a.savedAt),
        gone: without(all.gone, id),
      }))
    },
    forget: (ids: string[]) => {
      change((all) => ({ ...all, gone: all.gone.filter((one) => !ids.includes(one.draft.id)) }))
    },
    /** A new one is open: an empty one, or one with this title. `sent` is on its way to the
        server, and is kept beside it until the answer. */
    begin: (title = '', last?: IssueDraft) => {
      change((all) => ({ ...all, open: fresh(title, last), kept: last ? [all.open, ...all.kept] : aside(all) }))
    },
    /** The server has it. The draft goes, and if it is still the open one, an empty one comes. */
    filed: (id: string) => {
      change((all) => ({ ...all, open: all.open.draft.id === id ? fresh() : all.open, kept: without(all.kept, id) }))
    },
    /** The server said no. If it isn't the open one, it is a draft of its own with the server's words. */
    refused: (id: string, says: string) => {
      change((all) => ({ ...all, kept: all.kept.map((one) => (one.draft.id === id ? { ...one, refused: says } : one)) }))
    },
  }
}

/** Finds issues as the server would, after a moment. A test can say what it found:
    `gallery-found`, with the IDs. */
function useFound() {
  const [asked, setAsked] = useState('')
  const [found, setFound] = useState<{ words: string; issues: readonly IssueRow[] }>({ words: '', issues: [] })
  useEffect(() => {
    const timer = setTimeout(() => {
      const fits = asked.trim() === '' ? [] : rows.filter(({ id, title }) => hasWords(`${id} ${title}`, asked))
      setFound({ words: asked, issues: fits })
    }, 100)
    const other = (event: Event) => {
      const ids = (event as CustomEvent<string[]>).detail
      setFound({ words: asked, issues: ids.flatMap((id) => rows.filter((one) => one.id === id)) })
    }
    window.addEventListener('gallery-found', other)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('gallery-found', other)
    }
  }, [asked])
  return { found, ask: setAsked }
}

/** What a test asks for: `gallery-try`, with some of this. */
interface Tried {
  /** The issue of the command menu is like this now: another one has it, say. */
  row?: Partial<IssueRow>
  /** Three issues are selected, and the command menu is about them. */
  several?: boolean
  /** The first line of the command menu is one that changes something at once. */
  undoFirst?: boolean
  /** The last change, for Undo. */
  last?: LastChange | null
  /** The server takes so many milliseconds to file an issue. */
  lag?: number
  /** And then it says no. */
  refuse?: boolean
  /** Where the keyboard is, for the shortcuts. */
  where?: 'page' | 'list' | 'issue'
  /** Search has no answer yet for what is typed from now on. */
  late?: boolean
  /** Search finds so many. */
  many?: number
  /** The last thing that Search finds is one that an agent passed on. */
  reported?: boolean
  /** Search finds the same in this order now. */
  order?: readonly number[]
  /** The next files that are attached have the contents of the last one, and this name. */
  twin?: string
}

function useTried(): Tried {
  const [tried, setTried] = useState<Tried>({})
  useEffect(() => {
    const change = (event: Event) => {
      setTried((now) => ({ ...now, ...(event as CustomEvent<Tried>).detail }))
    }
    window.addEventListener('gallery-try', change)
    return () => {
      window.removeEventListener('gallery-try', change)
    }
  }, [])
  // It is drawn now, and a test can go on. Each time it is a new one, also with the same in it.
  useEffect(() => {
    window.dispatchEvent(new Event('gallery-tried'))
  }, [tried])
  return tried
}

/** What Search finds for these words. */
function foundFor(words: string, { many, reported = false, order }: Tried): SearchHit[] {
  const fit = hits.filter((hit) => hasWords(`${titleOf(hit)} ${hit.snippet}`, words))
  const all = many === undefined ? fit : Array.from({ length: many }, (_, i) => ({ ...hits[0], kind: 'issue', id: `TST-${String(100 + i)}`, title: 'A long title of many words. '.repeat(18), by: 'somebody-with-a-very-long-name', row: undefined }) as SearchHit)
  const now = order?.flatMap((i) => all[i] ?? []) ?? all
  return now.map((hit, i) => (i === now.length - 1 ? { ...hit, reported } : hit))
}

/** New issue, the command menu, search, and the list of shortcuts, with made-up issues. */
export function NewAndFind() {
  const tried = useTried()
  const [open, setOpen] = useState<Open>(null)
  const [last, setLast] = useState<Does | null>(null)
  const [isAway, setIsAway] = useState(false)
  const [another, setAnother] = useState(false)
  const [filed, setFiled] = useState<{ id: string; hasOwner: boolean }>()
  const number = useRef(37)
  const [creating, setCreating] = useState<string>()
  /** What went to the server last, for the tests. */
  const [sent, setSent] = useState('')
  const [opened, setOpened] = useState(0)
  const drafts = useDrafts()
  const { found, ask } = useFound()
  const [asked, setAsked] = useState('')
  /** The words that Search has an answer for. */
  const [answered, setAnswered] = useState('')
  const off = isAway ? AWAY : undefined
  const close = () => {
    setOpen(null)
    setFiled(undefined)
  }
  useEffect(() => {
    const change = () => {
      setIsAway((now) => !now)
    }
    window.addEventListener('gallery-new-answers', change)
    return () => {
      window.removeEventListener('gallery-new-answers', change)
    }
  }, [])
  /** The draft that New issue shows now, for an answer that comes later. */
  const showing = useRef(drafts.draft.id)
  useEffect(() => {
    showing.current = drafts.draft.id
  })
  const openNew = () => {
    // What is on its way to the server is not what somebody goes on writing.
    if (creating !== undefined && drafts.draft.id === creating) drafts.begin()
    setOpen('new')
  }
  const create = (draft: IssueDraft) => {
    setSent(JSON.stringify(draft))
    setCreating(draft.id)
    // The next one begins at the press, so that nothing typed meanwhile is lost.
    if (another) drafts.begin('', draft)
    const answer = () => {
      setCreating(undefined)
      if (tried.refuse) {
        drafts.refused(draft.id, 'The server’s own sentence.')
        toast({ text: 'It wasn’t filed', note: 'The server’s own sentence.', wrong: true })
        return
      }
      const id = `TST-${String(number.current++)}`
      drafts.filed(draft.id)
      if (another) setFiled({ id, hasOwner: draft.owners.length > 0 })
      // Somebody may have opened it again meanwhile, and is writing the next one.
      else if (showing.current === draft.id) close()
      if (!another) toast({ text: `${id} is filed` })
    }
    if (tried.lag === undefined) answer()
    else setTimeout(answer, tried.lag)
  }
  // The gallery has much else in it that takes keys. So they count only for whoever turned
  // them on.
  const [listens, setListens] = useState(false)
  useShortcuts(
    () => tried.where ?? 'issue',
    (does) => {
      if (!listens) return false
      setLast(does)
      if (does === 'new') openNew()
      else if (does === 'shortcuts' || does === 'command') setOpen(does)
      return true
    },
  )
  const words = drafts.draft.title.toLowerCase()
  return (
    <Part name="Screens: new, find and keys">
      <Row name="Screens">
        <Button onPress={openNew}>Write a new issue</Button>
        <TextLink href="/gallery.html?only=new-list">Pasted list</TextLink>
        <Button
          onPress={() => {
            setOpen('command')
          }}
        >
          Find or do something
        </Button>
        <Button
          onPress={() => {
            setOpen('search')
          }}
        >
          Go to the search page
        </Button>
        <Button
          onPress={() => {
            setOpen('shortcuts')
          }}
        >
          See all shortcuts
        </Button>
        <Button
          look="quiet"
          onPress={() => {
            setListens(!listens)
          }}
        >
          {listens ? 'Shortcuts count here' : 'Let shortcuts count'}
        </Button>
        {/* No `<output>`: that is a status, and other tests look for the only one here. */}
        <span id="last-shortcut">{last}</span>
        <span id="last-sent" hidden>{sent}</span>
        <span id="drafts-opened" hidden>{opened}</span>
        <Menu label="A menu of the page" button={<Button look="quiet">A menu of the page</Button>}>
          <MenuItem>Nothing to do</MenuItem>
        </Menu>
        {/* As a row of a list does: it uses S itself, and says so with `preventDefault`. */}
        <span
          role="button"
          tabIndex={0}
          style={{ padding: '6px 10px' }}
          onKeyDown={(event) => {
            if (event.key === 's') event.preventDefault()
          }}
        >
          A row with a key of its own
        </span>
      </Row>
      <Shortcuts isOpen={open === 'shortcuts'} onClose={close} onGuide={() => { toast({ text: 'It would open the guide' }) }} />
      <NewIssue
        isOpen={open === 'new'}
        onClose={close}
        draft={drafts.draft}
        onChange={(draft) => {
          setFiled(undefined)
          drafts.change(draft)
        }}
        basics={basics}
        kept={isAway ? { state: 'only_here', says: AWAY } : { state: 'saved' }}
        drafts={drafts.lines(creating)}
        onOpenDraft={(id) => {
          setOpened(opened + 1)
          drafts.open(id)
        }}
        onThrowAway={drafts.throwAway}
        onPutBack={drafts.putBack}
        onForget={drafts.forget}
        alike={isAway ? [] : rows.filter(({ title }) => (words.includes('drag a card') && title.toLowerCase().includes('drag a card')) || (words.includes('the same') && /the/i.test(title)))}
        onOpenIssue={wouldOpen}
        filed={filed}
        another={another}
        onAnother={setAnother}
        onCreate={create}
        onReadList={(_team, body): Promise<ReadListAnswer> => {
          const parsed = body.split(/\r?\n/).map((raw) => raw.trim()).filter(Boolean)
          if (parsed.length < 2) return Promise.resolve({ lines: [] })
          const lines = parsed.map((raw) => {
            const ticked = /^[-*]\s*\[[xX]\]\s+/.test(raw)
            const clean = raw.replace(/^[-*•]\s*(?:\[[ xX]\]\s+)?/, '')
            const hit = rows.find((row) => row.title.toLowerCase() === clean.toLowerCase())
            return { line: { title: clean, text: '', under: null, ticked }, duplicates: hit ? [hit.id] : [] }
          })
          const titles = Object.fromEntries(rows.map((row) => [row.id, row.title]))
          return Promise.resolve({ lines, titles })
        }}
        onCreateMany={(draft, { issues }) => {
          setSent(JSON.stringify({ issues }))
          drafts.filed(draft.id)
          close()
          toast({
            text: `${countedIssues(issues.length)} added`,
            action: { name: 'Undo', icon: 'undo', onPress: () => { toast({ text: 'Undone.' }) } },
          })
        }}
        creating={creating}
        onAttach={(chosen) => {
          const { files } = drafts.draft
          const sent = chosen.map(({ name }) => ({ sha: tried.twin === undefined ? crypto.randomUUID() : (files.at(-1)?.sha ?? ''), name: tried.twin ?? name }))
          drafts.change({ ...drafts.draft, files: [...files, ...sent] })
        }}
        more={<MenuItem icon="shape">Type</MenuItem>}
        off={off}
      />
      <CommandMenu
        isOpen={open === 'command'}
        onClose={close}
        groups={[
          ...(tried.undoFirst
            ? [{ title: 'The last change', commands: [{ id: 'undo-first', words: 'Undo it', icon: 'undo' as const, changes: true as const, onDo: () => toast({ text: 'It would do this: undo it' }) }] }]
            : []),
          ...(tried.several
            ? [
                onSeveral(rows.slice(1, 4), (what, ids) => {
                  toast({ text: `It would do this with ${ids.join(', ')}: ${what}` })
                }, off),
              ]
            : rows
                .filter(({ id }) => id === 'TST-14')
                .map((issue) =>
                  onIssue({ ...issue, ...tried.row }, basics.crew, (does) => {
                    const more = does.what === 'end-claim' ? ` of ${does.whose}` : does.what === 'flag' ? (does.on ? ' on' : ' off') : ''
                    toast({ text: `It would do this with ${does.issue}: ${does.what}${more}` })
                  }, off, {
                    tabs: { row: begin('/'), act: () => { toast({ text: 'It would open a tab' }) } },
                    pin: { isOn: false, toggle: () => { toast({ text: 'It would be pinned' }) }, off: undefined },
                  }),
                )),
          ...anywhere((does) => {
            if (does.what === 'new') openNew()
            else toast({ text: `It would do this: ${does.what}${does.what === 'undo' ? ` ${String(does.event)}` : ''}` })
          }, tried.last === undefined ? { event: 71, words: 'TST-21, status', values: ['To do', 'In progress'] } : tried.last, off),
        ]}
        found={found}
        onSearch={ask}
        crew={basics.crew}
        onOpenIssue={wouldOpen}
        onSearchEverything={(typed) => {
          setAsked(typed)
          setAnswered(typed)
          setOpen('search')
        }}
        onNewIssue={(title) => {
          drafts.begin(title)
          setOpen('new')
        }}
        onShortcuts={() => {
          setOpen('shortcuts')
        }}
      />
      {open === 'search' && (
        // Where the page stands in the window, beside the bar at its left.
        <div style={{ position: 'fixed', inset: 0, zIndex: 50, padding: '8px 8px 8px 238px', background: 'var(--side)' }}>
          <Search
            words={asked}
            onWords={(now) => {
              setAsked(now)
              if (!tried.late) setAnswered(now)
            }}
            found={{ words: answered, hits: foundFor(answered, tried) }}
            crew={basics.crew}
            onOpen={(hit) => {
              wouldOpen(titleOf(hit))
            }}
            onNewIssue={(title) => {
              drafts.begin(title)
              setOpen('new')
            }}
            onLeave={close}
          />
        </div>
      )}
      {/* This part is the last one. Without room below it, its buttons can't come up from
          under the messages at the bottom of the window. */}
      <div style={{ height: 260 }} />
    </Part>
  )
}

/** The same alone: `gallery.html?only=new`. */
export function NewAndFindAlone() {
  useLook(look())
  return (
    <LinksProvider openLink={(address) => { toast({ text: `This would open ${address}`, icon: 'link' }) }} issue={() => undefined}>
      <main className="gallery" tabIndex={-1}>
        <h1 className="unseen">New issue, the command menu, Search and the shortcuts</h1>
        <NewAndFind />
      </main>
      <Toasts />
    </LinksProvider>
  )
}
