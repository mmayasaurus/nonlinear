import { LongList } from '../../parts/long-list.tsx'
import { ViewLines } from '../../parts/actions/lines.tsx'
import { Menu } from '../../parts/menu.tsx'
import { Actions } from '../../parts/actions/actions.tsx'
import { use, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-aria-components/Link'
import { Icon } from '../../icons/icon.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Field } from '../../parts/field.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import { useThrowAway } from '../../parts/thrown-away.ts'
import { Title } from '../../parts/title.tsx'
import { useAnswer, useBasics, useDrafts, useNotNow, useSend, useWhichData } from '../../store/hooks.tsx'
import { same } from '../../store/shown.ts'
import type { SavedView } from '../../wire/SavedView.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { copyLater } from '../copying.ts'
import { changedFrom, changesOf, keepChangedFrom, newerView, viewFrom } from '../issues/kept-view.ts'
import type { View } from '../issues/view.ts'
import { Around } from '../shell/around.ts'
import { entryNow, useAddress, useGo, useWords } from '../shell/router.tsx'
import { addressOf } from '../shell/screen.ts'
import { useNameReview } from './rename.tsx'
import { useUndoing } from '../shell/undoing.tsx'
import type { TableChoice } from '../table/order.ts'

const icons = ['list', 'board', 'table', 'calendar', 'flag', 'tag', 'person', 'star', 'moon'] as const
export const viewIcon = (icon: string) => icons.find((one) => one === icon) ?? 'list'
export const viewAddress = (view: number) => addressOf('/view/:view', { view })
export const useSavedViews = () => useAnswer({ window: 'saved_views' }, { parts: ['views', 'projects', 'teams'] })

export function SavedLinks({ views, here, heading, folded, row, menu }: {
  views: SavedView[]
  here: string
  heading: ReactNode
  folded: boolean
  row: (key: string) => { draggable?: boolean }
  menu: (key: string) => ReactNode
}) {
  if (!views.length) return null
  return (
    <section className="side-group" aria-labelledby="side-views">
      {heading}
      {!folded && <LongList label="Saved views" rows={views} first={8} chosen={({ id }) => here === viewAddress(id)}>
        {(shown) => <div className="saved-links">
          {shown.map(({ id, icon, name }) => (
            <div key={id} data-key={id} data-actions {...row(viewAddress(id))}>
              <Link className="side-entry" href={viewAddress(id)} aria-current={here === viewAddress(id) ? 'page' : undefined}>
                <Icon name={viewIcon(icon)} />
                <span className="side-name"><Title lines={1}>{name}</Title></span>
              </Link>
              <Actions name={name}><ViewLines href={viewAddress(id)} />{menu(viewAddress(id))}</Actions>
            </div>
          ))}
        </div>}
      </LongList>}
    </section>
  )
}

interface Props {
  reload: (next: SavedView) => void
  copy: () => void
  place: string
  saved: SavedView | undefined
  view: View
  table: TableChoice
  team: number | null
  project: number | null
  saving: boolean
  setSaving: (show: boolean) => void
}

export function ViewActions({ reload, copy, place, saved, view, table, team, project, saving, setSaving }: Props) {
  const { teams } = useBasics()
  const [edit, setEdit] = useWords('edit')
  useLayoutEffect(() => {
    if (edit === '1' && saved) { setEdit(''); setSaving(true) }
  }, [edit, saved, setEdit, setSaving])
  const favorites = use(Around)?.favoriteFolders
  const [folder, setFolder] = useState<number | 'skip' | 'top'>('skip')
  const missingFolder = typeof folder === 'number' && !favorites?.folders.some(({ id }) => id === folder)
  const folderOff = missingFolder ? 'Choose another section.' : undefined
  const go = useGo()
  const { entry } = useAddress()
  const undoing = useUndoing()
  const sending = useSend(undoing.sent)
  const off = useNotNow()
  const writing = useDrafts(place)
  const drop = useThrowAway({ ...writing, between: () => ' ' })
  const trigger = useRef<HTMLButtonElement>(null)
  const data = useWhichData()
  const [base, setBase] = useState(() => (saved && changedFrom(place, data)) ?? saved)
  const [restored, setRestored] = useState<SavedView>()
  const apply = useEffectEvent(reload)
  useLayoutEffect(() => {
    if (restored) apply(restored)
  }, [restored])
  const [icon, setIcon] = useState(viewIcon(saved?.icon ?? view.layout))
  const [scope, setScope] = useState(saved ? saved.team ?? 0 : team ?? 0)
  const draft = writing.drafts['view-name']
  // A rename can be reviewed on its own. Keep the old revision guard for every other change.
  const editing = saved && base && saved.revision > base.revision && same({ ...base, name: saved.name, revision: saved.revision }, saved)
    ? saved : base
  const name = draft?.text ?? saved?.name ?? base?.name ?? ''
  const dirty = base && (!same(viewFrom(base.view), viewFrom(view as View & JsonValue)) || !same(base.table, table))
  // Undo saves a new revision too. Leave local edits alone until the owner saves a copy.
  if (saved && base && saved.revision > base.revision && !dirty && !saving && !draft) {
    setBase(saved)
    setIcon(viewIcon(saved.icon))
    setScope(saved.team ?? 0)
    setRestored(saved)
  }
  // Each time: also whoever picks what is chosen already leaves something to forget. But the same
  // view can stand in a second pane, and what was changed there isn't this one's to forget.
  const isMine = useRef(base !== saved)
  useLayoutEffect(() => {
    if (!saved || (!dirty && !isMine.current)) return
    isMine.current = !!dirty
    keepChangedFrom(place, data, dirty ? base : undefined)
  })
  const isNewer = base && newerView(base.view)
  const blocked = isNewer ? 'Open this view in a newer version.' :
    saved && saved.revision !== editing?.revision ? `This view changed in another window. ${dirty ? 'Choose “Save as new” to keep both versions or “Revert to saved view” to discard your changes.' : 'Reopen it or save a new view.'}` : undefined
  const close = () => {
    sending.forget()
    setFolder('skip')
    setIcon(viewIcon(base?.icon ?? view.layout))
    setScope(base ? base.team ?? 0 : team ?? 0)
    setSaving(false)
  }
  const save = (old?: SavedView) => {
    const next: SavedView = {
      id: old?.id ?? 0, revision: old?.revision ?? 0, name: name.trim(), icon,
      team: scope || null, project, view: view as View & JsonValue, table: table as TableChoice & JsonValue,
    }
    const sent = changesOf(place, data)
    sending.send({ owner: { save_view: next } }, (reply) => {
      writing.putAway('view-name', name, next.name)
      setSaving(false)
      if (!reply) return
      const [id, events] = reply
      undoing.noted(events, [], 'Saved view')
      // Only the saved view has an address. Favorites can change separately in another window.
      if (folder !== 'skip') favorites?.putIn(viewAddress(id), folder === 'top' ? null : folder)
      setFolder('skip')
      if (old) {
        const now = { ...next, revision: next.revision + 1 }
        setBase(now)
        // Whoever has gone elsewhere meanwhile finds the view as it is saved now.
        if (changedFrom(place, data)) keepChangedFrom(place, data, same(changesOf(place, data), sent) ? undefined : now)
      } else {
        // The changes have a view of their own now. This one is as it was saved, unless somebody
        // has changed more meanwhile.
        if (saved && same(changesOf(place, data), sent)) keepChangedFrom(place, data, undefined)
        if (entryNow() === entry) go.to(viewAddress(id))
      }
    })
  }
  const saveOff = off ?? blocked ?? folderOff
  const review = useNameReview(saved?.name, draft, saveOff, () => { save(editing) }, () => {
    drop('view-name')
    sending.changed()
  })
  const trash = (id: number) => {
    sending.send({ owner: { trash: [{ kind: 'view', id: String(id) }] } }, (events) => {
      undoing.changed('Moved the view to Trash.', events ?? [], [])
      setSaving(false)
      if (entryNow() === entry) go.to('/')
    })
  }
  return (
    <>
      {dirty || blocked
        ? <Button ref={trigger} onPress={() => { setSaving(true) }}>{dirty ? 'Unsaved changes' : 'View changed'}</Button>
        : saved
          ? <Menu label="Saved view actions" width={246} button={<IconButton data-actions data-action-button ref={trigger} icon="more" label="Saved view actions" />}>
              <ViewLines href={viewAddress(saved.id)} edit={() => { setSaving(true) }} />
            </Menu>
          : <Button ref={trigger} look="text" icon="star" onPress={() => { setSaving(true) }}>Save as a view</Button>}
      <Dialog isOpen={saving} returnTo={() => trigger.current} title={base ? 'Edit saved view' : 'Save view'} onClose={close} actions={
        <>
          {base && <Button off={off} onPress={() => { trash(base.id) }}>Move to Trash</Button>}
          <Button onPress={close}>Cancel</Button>
          {base && <Button off={off ?? folderOff} isDisabled={!name.trim()} onPress={() => { save() }}>Save as new</Button>}
          <Button look="primary" off={review.changed ? off : saveOff} isDisabled={!name.trim()} isPending={sending.isSaving} onPress={review.submit}>{review.changed ? 'Review changes…' : 'Save'}</Button>
        </>
      }>
        {review.question}
        <Field label="View name" value={name} onChange={(value) => { writing.write('view-name', value, saved?.name); sending.changed() }} off={off} />
        <Picker label="Icon" showLabel none="Choose an icon" value={icon} onChange={setIcon}
          choices={icons.map((id) => ({ id, icon: id, name: id.charAt(0).toUpperCase() + id.slice(1) }))} />
        {project === null && <Picker label="Team" showLabel none="All teams" value={scope} onChange={setScope}
          choices={[{ id: 0, name: 'All teams' }, ...teams.map(({ id, name }) => ({ id, name }))]} />}
        {favorites && <Picker<number | 'skip' | 'top'> label="Pin to sidebar" showLabel none="Choose a section" caret
          value={folder} onChange={setFolder} error={folderOff}
          choices={[
            { id: 'skip', name: base ? 'Keep the current pin setting' : 'Don’t pin' },
            { id: 'top', name: favorites.pinned, icon: 'pin' },
            ...favorites.folders.map(({ id, name }) => ({ id, name, icon: 'folder' as const })),
          ]} />}
        {base && <Button icon="link" onPress={() => { copyLater('the view link', Promise.resolve(viewAddress(base.id))) }}>Copy link</Button>}
        <Button onPress={copy}>Copy issues as Markdown</Button>
        {saved && dirty && !isNewer && (
          <Button isDisabled={sending.isSaving} onPress={() => {
            setBase(saved)
            reload(saved)
            close()
            setIcon(viewIcon(saved.icon))
            setScope(saved.team ?? 0)
          }}>Revert to saved view</Button>
        )}
        {blocked && <p>{blocked}</p>}
        <Refused what="View not saved." isKept>{sending.refused}</Refused>
      </Dialog>
    </>
  )
}
