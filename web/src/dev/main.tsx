// For development only, and in nothing that ships: the issues in a list, with titles that can
// be changed. It shows that the store works, before there is a screen.
import { given } from '../given.ts'
import '../theme/theme.css'
import { memo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { I18nProvider, useLocale } from 'react-aria-components/I18nProvider'
import { Virtualizer } from 'react-aria-components/Virtualizer'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { Button } from '../parts/button.tsx'
import { Dialog } from '../parts/dialog.tsx'
import { Field } from '../parts/field.tsx'
import { NotSaved } from '../not-saved.tsx'
import { ListLayout } from '../parts/list-layout.ts'
import { Words } from '../parts/long-words.tsx'
import { Toasts } from '../parts/toast.tsx'
import { DropFiles } from '../screens/files/drop.tsx'
import { Files } from '../screens/files/files.tsx'
import { useIssueFiles } from '../screens/files/live.ts'
import { StoreProvider, useDrafts, useField, useIssue, useNotNow, useRow, useRows, useSend, useStanding, useUnsaved, useUnsavedHere } from '../store/hooks.tsx'
import { Store } from '../store/store.ts'
import { ChosenLook } from '../screens/appearance/chosen.tsx'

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

/** A field of an issue that somebody types in. `shown`: what the server says is there. The field
    is drawn only once that is here. */
function Typed({ id, field, shown }: { id: string; field: 'title' | 'area'; shown: string }) {
  const { value, onChange, saveTyped, saveShown, reset } = useField({ issue: id }, field, shown)
  return (
    <Field
      label={`The ${field} of ${id}`}
      value={value}
      onChange={onChange}
      onBlur={saveTyped}
      onKeyDown={({ key }) => {
        if (key === 'Enter') saveShown()
        if (key === 'Escape') reset()
      }}
    />
  )
}

/** Every one of them: the window leaves all of this issue's to this screen. */
function NotSavedOf({ id }: { id: string }) {
  const left = useUnsavedHere({ issue: id })
  return <output aria-label={`What isn’t saved of ${id}`}>{left.filter((one) => one.state !== 'said').map((one) => `${one.state}: ${one.says}`).join(' ')}</output>
}

/** The files of an issue, with what sends some. */
function FilesOf({ id }: { id: string }) {
  const { issue } = useIssue(id)
  const off = useNotNow()
  const files = issue?.attachments ?? []
  const sending = useIssueFiles(id, files)
  return (
    <DropFiles issue={id} onAttach={sending.onAttach} off={off}>
      <Files {...sending} files={files} fileHref={(file) => `/issue/${id}/file/${String(file.id)}`} off={off} />
    </DropFiles>
  )
}

function NewTeam({ onClose }: { onClose: () => void }) {
  const { send, isSaving, refused, forget } = useSend()
  const [prefix, setPrefix] = useState('')
  return (
    <div role="group" aria-label="A new team">
      <Field
        label="Its prefix"
        value={prefix}
        onChange={setPrefix}
        onKeyDown={({ key }) => { if (key === 'Enter') send({ owner: { add_team: { prefix, name: prefix } } }, onClose) }}
      />
      <p role="alert">{refused}</p>
      <Button isPending={isSaving} onPress={() => { send({ owner: { add_team: { prefix, name: prefix } } }, onClose) }}>
        Add it
      </Button>
      <Button onPress={() => { forget(); onClose() }}>Not now</Button>
    </div>
  )
}

function Comment({ id }: { id: string }) {
  const { send, isSaving, refused } = useSend()
  const { drafts, states, write, putAway } = useDrafts(id)
  const state = states['comment']
  const body = drafts['comment']?.text ?? ''
  // The words stay in the field until the server has them. So the button says that they are
  // on their way, and a second press does nothing.
  const comment = () => {
    send({ comment: { id, body } }, () => { putAway('comment', body) })
  }
  return (
    <>
      <Field label="A comment" value={body} onChange={(text) => { write('comment', text) }} />
      <Button isDisabled={body === ''} isPending={isSaving} onPress={comment}>Send the comment</Button>
      <p role="alert">{refused}</p>
      <output aria-label="The draft">{state && ('says' in state ? state.says : state.state)}</output>
    </>
  )
}

/** A form with a foot that needs all the height of the smallest window. So wide as the address
    says, for the tests. */
function LongForm({ onClose }: { onClose: () => void }) {
  const { drafts, write } = useDrafts('new')
  const width = Number(new URLSearchParams(window.location.search).get('width') ?? 560)
  const foot = (
    <>
      <Button onPress={onClose}>Not now</Button>
      <Button look="primary" onPress={onClose}>Create it</Button>
    </>
  )
  return (
    <Dialog title="A new issue" isOpen onClose={onClose} width={width} actions={foot}>
      {['Title', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'].map((name) => (
        <Field key={name} label={name} value={drafts[name.toLowerCase()]?.text ?? ''} onChange={(text) => { write(name.toLowerCase(), text) }} />
      ))}
    </Dialog>
  )
}

function Dev() {
  const rows = useRows()
  const standing = useStanding()
  const unsaved = useUnsaved()
  const off = useNotNow()
  const { locale } = useLocale()
  const [first] = rows
  const [isElsewhere, setElsewhere] = useState(false)
  const [adds, setAdds] = useState(false)
  const [hasForm, setForm] = useState(false)
  const [hasFiles, setFiles] = useState(false)
  return (
    <main tabIndex={-1} style={{ background: 'var(--panel)' }}>
      <h1>{rows.length} issues</h1>
      <p>{locale}</p>
      <p role="status">{standing.is === 'over' ? standing.says : standing.is}</p>
      <Button off={off} onPress={() => undefined}>Change something</Button>
      <Button onPress={() => { setElsewhere(!isElsewhere); setAdds(false) }}>Go elsewhere</Button>
      <Button onPress={() => { setAdds(true) }}>Add a team</Button>
      {adds && <NewTeam onClose={() => { setAdds(false) }} />}
      <Button onPress={() => { setForm(true) }}>A long form</Button>
      <Button onPress={() => { setFiles(!hasFiles) }}>The files of an issue</Button>
      {hasFiles && first && <FilesOf id={first.id} />}
      {hasForm && <LongForm onClose={() => { setForm(false) }} />}
      {first && !isElsewhere && (
        <>
          <Typed id={first.id} field="title" shown={first.title} />
          <Typed id={first.id} field="area" shown={first.area ?? ''} />
          <NotSavedOf id={first.id} />
          <Comment id={first.id} />
        </>
      )}
      <ul aria-label="Not saved">
        {unsaved.filter((one) => one.state !== 'said').map((one) => (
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
createRoot(root).render(
  <I18nProvider locale={given.locale}>
    <StoreProvider store={store} starting={(problem) => <p>{problem ?? 'Starting'}</p>}>
      <ChosenLook><Dev /></ChosenLook>
      <Toasts>
        <NotSaved />
      </Toasts>
    </StoreProvider>
  </I18nProvider>,
)
