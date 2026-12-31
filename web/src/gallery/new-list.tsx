import { useState } from 'react'
import { Button } from '../parts/button.tsx'
import { LinksProvider } from '../parts/link.tsx'
import { toast, Toasts } from '../parts/toast.tsx'
import { emptyDraft, type IssueDraft } from '../screens/new/draft.ts'
import type { Added } from '../screens/new/filing.ts'
import { NewIssue, type ListViewState } from '../screens/new/new-issue.tsx'
import { countedIssues } from '../screens/new/several.ts'
import { useLook } from '../theme/look.ts'
import type { ListPreview } from '../wire/ListPreview.ts'
import { asked } from './asked.ts'
import { basics } from './new-and-find-data.ts'

// Pasted list in "New issue": `gallery.html?only=new-list&state=default`
// States: default, loading, empty, refused, added, away, long, many. Supports `&mode=dark`.

const AWAY = 'Unavailable while Nonlinear isn’t responding'
const LONG_WORD = 'supercalifragilisticexpialidocious'.repeat(3)

const line = (title: string, more: Partial<ListPreview['line']> = {}, duplicates: string[] = []): ListPreview => ({
  line: { title, text: '', under: null, ticked: false, ...more },
  duplicates,
})

const sampleLines: readonly ListPreview[] = [
  line('Add keyboard support to the board', { text: 'Arrow keys move across columns; Space lifts a card.' }),
  line('Drag a card to another column', {}, ['TST-12']),
  line('Announce the new column to VoiceOver', { under: 0 }),
  line('Keep focus when an agent moves a card', { under: 0, text: 'Return focus to the neighbor if the card leaves.' }),
  line('Set up the keyboard shortcuts dialog', { ticked: true }),
  line('Write the guide article for keyboard navigation'),
]

const sampleTitles: Readonly<Record<string, string>> = {
  'TST-12': 'Drag a card to another column',
  'TST-99': LONG_WORD,
}

const longLines: readonly ListPreview[] = [
  line(LONG_WORD, { text: `Notes about ${LONG_WORD} and why it must wrap without pushing the dialog wider.` }, ['TST-99']),
  line(`Subtask_${LONG_WORD}`, { under: 0, text: `Part description with ${LONG_WORD}.` }),
  line('Already finished item', { ticked: true }),
]

const manyLines: readonly ListPreview[] = Array.from({ length: 220 }, (_, i) =>
  line(
    i % 4 === 0 ? `Milestone ${String(Math.floor(i / 4) + 1)}: prepare release step` : `Check step ${String(i + 1)}`,
    {
      under: i % 4 === 0 ? null : i - (i % 4),
      text: i % 8 === 0 ? 'Short description below the title.' : '',
      ticked: i % 15 === 1,
    },
    i === 2 ? ['TST-12'] : [],
  ),
)

const states = ['default', 'loading', 'empty', 'refused', 'added', 'away', 'long', 'many'] as const
type StateName = (typeof states)[number]

const from = new URLSearchParams(window.location.search)
const initial = (states.find((one) => one === from.get('state')) ?? 'default')

function stateFor(name: StateName): { listState: ListViewState; refused?: string; added?: Added; off?: string } {
  switch (name) {
    case 'loading':
      return { listState: { loading: true } }
    case 'empty':
      return { listState: { lines: sampleLines, titles: sampleTitles, ticks: sampleLines.map(() => false) } }
    case 'refused':
      return {
        listState: { lines: sampleLines, titles: sampleTitles },
        refused: 'Two lines have the same title in this list. Untick one, or press the Add button again.',
      }
    case 'added':
      return {
        listState: { lines: sampleLines, titles: sampleTitles },
        added: { round: 0, times: 1, made: [{ id: 'TST-14', request: '', event: 1, now: 'there' }, { id: 'TST-15', request: '', event: 1, now: 'in_trash' }, { id: 'TST-16', request: '', event: 1, now: 'removed' }] },
      }
    case 'away':
      return { listState: { lines: sampleLines, titles: sampleTitles }, off: AWAY }
    case 'long':
      return { listState: { lines: longLines, titles: sampleTitles } }
    case 'many':
      return { listState: { lines: manyLines, titles: sampleTitles } }
    default:
      return { listState: { lines: sampleLines, titles: sampleTitles } }
  }
}

/** Standalone gallery page for pasted lists in New issue: `gallery.html?only=new-list`. */
export function NewListGallery() {
  useLook(asked())
  const [state, setState] = useState<StateName>(initial)
  const [isOpen, setIsOpen] = useState(true)
  const [draft, setDraft] = useState<IssueDraft>(() => ({
    ...emptyDraft('list-demo', { team: 'TST', project: 1 }),
    description: '- Add keyboard support to the board\n- Drag a card to another column',
    list: 'title',
  }))
  const { listState, refused, added, off } = stateFor(state)

  return (
    <LinksProvider openLink={(address) => { toast({ text: `This would open ${address}`, icon: 'link' }) }} issue={() => undefined}>
      <main className="gallery" tabIndex={-1}>
        <h1>Gallery: pasted list in New issue</h1>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
          {states.map((one) => (
            <Button
              key={one}
              look={state === one ? 'primary' : 'secondary'}
              size="small"
              onPress={() => {
                setState(one)
                setIsOpen(true)
              }}
            >
              {one}
            </Button>
          ))}
        </div>
        <NewIssue
          isOpen={isOpen}
          onClose={() => { setIsOpen(false) }}
          draft={draft}
          onChange={(next) => { setDraft(next) }}
          basics={basics}
          kept={off ? { state: 'only_here', says: off } : { state: 'saved' }}
          drafts={[]}
          onOpenDraft={() => undefined}
          onThrowAway={() => undefined}
          onPutBack={() => undefined}
          onForget={() => undefined}
          alike={[]}
          onOpenIssue={(id) => { toast({ text: `This would open ${id}`, icon: 'link' }) }}
          another={false}
          onAnother={() => undefined}
          onCreate={() => undefined}
          onCreateMany={(_draft, { issues }) => {
            setIsOpen(false)
            toast({
              text: `${countedIssues(issues.length)} added`,
              action: { name: 'Undo', icon: 'undo', onPress: () => { toast({ text: 'Undone.' }) } },
            })
          }}
          listState={draft.list !== undefined ? listState : undefined}
          refused={refused}
          added={added}
          onAttach={() => undefined}
          off={off}
        />
      </main>
      <Toasts />
    </LinksProvider>
  )
}
