import { useEffect, useState } from 'react'
import type { Does } from '../keys.ts'
import { Button } from '../parts/button.tsx'
import { MenuItem } from '../parts/menu.tsx'
import { toast } from '../parts/toast.tsx'
import { CommandMenu } from '../screens/command/command-menu.tsx'
import { anywhere, hasWords, onIssue, onSeveral } from '../screens/command/commands.tsx'
import { titleOf } from '../screens/find/hits.ts'
import { Search } from '../screens/find/search.tsx'
import { emptyDraft, isEmpty, type DraftLine, type IssueDraft } from '../screens/new/draft.ts'
import { NewIssue } from '../screens/new/new-issue.tsx'
import { Shortcuts } from '../screens/shortcuts/shortcuts.tsx'
import { useShortcuts } from '../screens/shortcuts/use-shortcuts.ts'
import type { IssueRow } from '../wire/IssueRow.ts'
import { basics, hits, made, rows, type KeptDraft } from './new-and-find-data.ts'
import { Part, Row } from './part.tsx'

type Open = 'shortcuts' | 'new' | 'command' | 'search' | null

const AWAY = 'Not while Nonlinear doesn’t answer'
const wouldOpen = (id: string) => {
  toast({ text: `This would open ${id}`, icon: 'link' })
}

/** Keeps the drafts as the window's store will: each change at once, and what was thrown away
    until the word about it is gone. */
function useDrafts() {
  const [kept, setKept] = useState<readonly KeptDraft[]>(made)
  const [now, setNow] = useState('one')
  const [gone, setGone] = useState<readonly KeptDraft[]>([])
  const draft = kept.find((one) => one.draft.id === now)?.draft ?? emptyDraft(now, { team: 'TST', project: 1 })
  const begin = () => {
    setNow(crypto.randomUUID())
  }
  return {
    draft,
    lines: kept.map(({ draft: { id, title, description, project }, savedAt, lost }): DraftLine => ({
      id, savedAt, title, lost, begins: description.slice(0, 60),
      project: basics.projects.find((one) => one.id === project)?.name,
    })),
    change: (next: IssueDraft) => {
      const others = kept.filter((one) => one.draft.id !== next.id)
      setKept(isEmpty(next) ? others : [{ draft: next, savedAt: Date.now() }, ...others])
    },
    open: (id: string) => {
      const lost = kept.find((one) => one.draft.id === id)?.lost
      if (lost) wouldOpen(`${lost.issue} with both texts`)
      else setNow(id)
    },
    throwAway: (id: string) => {
      setGone([...gone, ...kept.filter((one) => one.draft.id === id)])
      setKept(kept.filter((one) => one.draft.id !== id))
      if (id === now) begin()
    },
    putBack: (id: string) => {
      setGone((all) => {
        const back = all.filter((one) => one.draft.id === id)
        setKept((some) => [...some.filter((one) => one.draft.id !== id), ...back].sort((a, b) => b.savedAt - a.savedAt))
        return all.filter((one) => one.draft.id !== id)
      })
    },
    begin: (title: string) => {
      const id = crypto.randomUUID()
      setKept([{ draft: { ...emptyDraft(id, { team: 'TST', project: 1 }), title }, savedAt: Date.now() }, ...kept])
      setNow(id)
    },
    filed: () => {
      setKept(kept.filter((one) => one.draft.id !== now))
      begin()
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
  return tried
}

/** New issue, the command menu, search, and the list of shortcuts, with made-up issues. */
export function NewAndFind() {
  const tried = useTried()
  const [open, setOpen] = useState<Open>(null)
  const [last, setLast] = useState<Does | null>(null)
  const [isAway, setIsAway] = useState(false)
  const [another, setAnother] = useState(false)
  const [filed, setFiled] = useState<{ id: string; hasOwner: boolean }>()
  const [number, setNumber] = useState(37)
  const drafts = useDrafts()
  const { found, ask } = useFound()
  const [asked, setAsked] = useState('')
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
  // The gallery has much else in it that takes keys. So they count only for whoever turned
  // them on.
  const [listens, setListens] = useState(false)
  useShortcuts(
    () => 'issue',
    (does) => {
      if (!listens) return false
      setLast(does)
      if (does === 'shortcuts' || does === 'new' || does === 'command') setOpen(does)
      return true
    },
  )
  const words = drafts.draft.title.toLowerCase()
  return (
    <Part name="Screens: new, find and keys">
      <Row name="Screens">
        <Button
          onPress={() => {
            setOpen('new')
          }}
        >
          Write a new issue
        </Button>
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
      </Row>
      <Shortcuts isOpen={open === 'shortcuts'} onClose={close} />
      <NewIssue
        isOpen={open === 'new'}
        onClose={close}
        draft={drafts.draft}
        onChange={(draft) => {
          setFiled(undefined)
          drafts.change(draft)
        }}
        basics={basics}
        kept={isAway ? 'window' : 'saved'}
        drafts={drafts.lines}
        onOpenDraft={drafts.open}
        onThrowAway={drafts.throwAway}
        onPutBack={drafts.putBack}
        alike={isAway || !words.includes('drag a card') ? [] : rows.filter(({ title }) => title.toLowerCase().includes('drag a card'))}
        onOpenIssue={wouldOpen}
        filed={filed}
        another={another}
        onAnother={setAnother}
        onCreate={() => {
          const id = `TST-${String(number)}`
          setNumber(number + 1)
          drafts.filed()
          if (another) {
            setFiled({ id, hasOwner: drafts.draft.owners.length > 0 })
            return
          }
          close()
          toast({ text: `${id} is filed` })
        }}
        onAttach={() => {
          drafts.change({ ...drafts.draft, files: [...drafts.draft.files, { sha: crypto.randomUUID(), name: 'notes.txt' }] })
        }}
        more={<MenuItem icon="shape">Type</MenuItem>}
        off={off}
      />
      <CommandMenu
        isOpen={open === 'command'}
        onClose={close}
        groups={[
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
                  }, off),
                )),
          ...anywhere((what) => {
            if (what === 'new') setOpen('new')
            else toast({ text: `It would do this: ${what}` })
          }, off),
        ]}
        found={found}
        onSearch={ask}
        crew={basics.crew}
        onOpenIssue={wouldOpen}
        onSearchEverything={(typed) => {
          setAsked(typed)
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
            onWords={setAsked}
            hits={hits.filter((hit) => hasWords(`${titleOf(hit)} ${hit.snippet}`, asked))}
            isSearching={false}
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
    </Part>
  )
}
