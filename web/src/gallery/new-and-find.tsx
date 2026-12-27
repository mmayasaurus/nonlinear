import { useEffect, useState } from 'react'
import type { Does } from '../keys.ts'
import { Button } from '../parts/button.tsx'
import { MenuItem } from '../parts/menu.tsx'
import { toast } from '../parts/toast.tsx'
import { emptyDraft, isEmpty, type DraftLine, type IssueDraft } from '../screens/new/draft.ts'
import { NewIssue } from '../screens/new/new-issue.tsx'
import { Shortcuts } from '../screens/shortcuts/shortcuts.tsx'
import { useShortcuts } from '../screens/shortcuts/use-shortcuts.ts'
import { basics, made, rows, type KeptDraft } from './new-and-find-data.ts'
import { Part, Row } from './part.tsx'

type Open = 'shortcuts' | 'new' | null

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
    filed: () => {
      setKept(kept.filter((one) => one.draft.id !== now))
      begin()
    },
  }
}

/** New issue, the command menu, search, and the list of shortcuts, with made-up issues. */
export function NewAndFind() {
  const [open, setOpen] = useState<Open>(null)
  const [last, setLast] = useState<Does | null>(null)
  const [isAway, setIsAway] = useState(false)
  const [another, setAnother] = useState(false)
  const [filed, setFiled] = useState<{ id: string; hasOwner: boolean }>()
  const [number, setNumber] = useState(37)
  const drafts = useDrafts()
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
      if (does === 'shortcuts' || does === 'new') setOpen(does)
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
        <output aria-label="The last shortcut">{last}</output>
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
        off={isAway ? AWAY : undefined}
      />
    </Part>
  )
}
