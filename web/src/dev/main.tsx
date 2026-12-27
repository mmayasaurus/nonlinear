// For development only, and in nothing that ships: the issues in a list, with titles that can
// be changed. It shows that the store works, before there is a screen.
import { given } from '../given.ts'
import '../theme/theme.css'
import { memo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { I18nProvider } from 'react-aria-components/I18nProvider'
import { TextField, Input } from 'react-aria-components/TextField'
import { ListLayout, Virtualizer } from 'react-aria-components/Virtualizer'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { Button } from '../parts/button.tsx'
import { NotSaved } from '../not-saved.tsx'
import { Words } from '../parts/long-words.tsx'
import { Toasts } from '../parts/toast.tsx'
import { StoreProvider, useDrafts, useNotNow, useRow, useRows, useSend, useStanding, useStore, useUnsaved, useUnsavedHere } from '../store/hooks.tsx'
import { Store } from '../store/store.ts'

/** How often a row was drawn, for the test that counts. */
const drawn = { rows: 0 }

const Row = memo(function Row({ id }: { id: string }) {
  const row = useRow(id)
  // eslint-disable-next-line react-hooks/immutability -- that is what it is for
  drawn.rows += 1
  return (
    <span>
      {id} <Words>{row?.title ?? ''}</Words>
    </span>
  )
})

function Title({ id }: { id: string }) {
  const { edit } = useStore()
  const [left] = useUnsavedHere({ issue: id })
  const title = useRow(id)?.title ?? ''
  const [text, setText] = useState<string>()
  const save = () => {
    if (text !== undefined && text !== title) {
      edit([{ what: { issue: id }, changes: [{ field: 'title', from: title, to: text }] }]).catch(() => {
        // It stands beside the field, with the reason.
      })
    }
    setText(undefined)
  }
  return (
    <>
      <TextField aria-label={`The title of ${id}`} value={text ?? title} onChange={setText} onBlur={save}>
        <Input onKeyDown={({ key }) => { if (key === 'Enter') save() }} />
      </TextField>
      <output aria-label={`What isn’t saved of ${id}`}>{left && `${left.state}: ${left.says}`}</output>
    </>
  )
}

function NewTeam({ onClose }: { onClose: () => void }) {
  const { send, isSaving, refused, forget } = useSend()
  const [prefix, setPrefix] = useState('')
  return (
    <div role="group" aria-label="A new team">
      <TextField aria-label="Its prefix" value={prefix} onChange={setPrefix}>
        <Input />
      </TextField>
      <p role="alert">{refused}</p>
      <Button isPending={isSaving} onPress={() => { send({ owner: { add_team: { prefix, name: prefix } } }, onClose) }}>
        Add it
      </Button>
      <Button onPress={() => { forget(); onClose() }}>Not now</Button>
    </div>
  )
}

function Comment({ id }: { id: string }) {
  const { drafts, states, write } = useDrafts(id)
  const state = states['comment']
  return (
    <>
      <TextField
        aria-label="A comment"
        value={drafts['comment']?.text ?? ''}
        onChange={(text) => { write('comment', { from: '', text }) }}
      >
        <Input />
      </TextField>
      <output aria-label="The draft">{state && ('says' in state ? state.says : state.state)}</output>
    </>
  )
}

function Dev() {
  const rows = useRows()
  const standing = useStanding()
  const unsaved = useUnsaved()
  const off = useNotNow()
  const [first] = rows
  const [isElsewhere, setElsewhere] = useState(false)
  const [adds, setAdds] = useState(false)
  return (
    <main tabIndex={-1} style={{ background: 'var(--panel)' }}>
      <h1>{rows.length} issues</h1>
      <p role="status">{standing.is === 'over' ? standing.says : standing.is}</p>
      <Button off={off} onPress={() => undefined}>Change something</Button>
      <Button onPress={() => { setElsewhere(!isElsewhere); setAdds(false) }}>Go elsewhere</Button>
      <Button onPress={() => { setAdds(true) }}>Add a team</Button>
      {adds && <NewTeam onClose={() => { setAdds(false) }} />}
      {first && !isElsewhere && <Title id={first.id} />}
      {first && <Comment id={first.id} />}
      <ul aria-label="Not saved">
        {unsaved.map((one) => (
          <li key={one.key}>
            {one.state}: {one.says} {JSON.stringify(one.both ?? null)}
            <Button onPress={one.again}>Again</Button>
          </li>
        ))}
      </ul>
      <Virtualizer layout={ListLayout} layoutOptions={{ rowSize: 28 }}>
        <GridList aria-label="Issues" items={rows} style={{ height: 500, overflow: 'auto', display: 'block' }}>
          {({ id }) => <GridListItem id={id} textValue={id} style={{ height: 28 }}><Row id={id} /></GridListItem>}
        </GridList>
      </Virtualizer>
    </main>
  )
}

const root = document.getElementById('root')
if (!root) throw new Error('dev.html has no element with the id "root".')
if (!given.carrier) throw new Error('This page needs the address that the test copy printed.')
const store = new Store(given.carrier)
store.start()
Object.assign(window, { drawn, store })
document.documentElement.dataset['theme'] = 'fleece-light'
createRoot(root).render(
  <I18nProvider locale={given.locale}>
    <StoreProvider store={store} starting={(problem) => <p>{problem ?? 'Starting'}</p>}>
      <Dev />
      <Toasts>
        <NotSaved />
      </Toasts>
    </StoreProvider>
  </I18nProvider>,
)
