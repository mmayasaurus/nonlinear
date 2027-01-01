import { useRef, useState } from 'react'
import { Button, IconButton } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Field } from '../../parts/field.tsx'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { useDrafts, useNotNow, useSend } from '../../store/hooks.tsx'
import type { DocsEdit } from '../../wire/DocsEdit.ts'
import type { DocsPlace } from '../../wire/DocsPlace.ts'
import { folderHref } from '../find/leads.ts'
import { AsNamed } from '../said/folder-name.tsx'
import { Refused } from '../said/refused.tsx'
import { useGo, useWords } from '../shell/router.tsx'
import { useUndoing } from '../shell/undoing.tsx'
import { folderOf } from './words.ts'

type Action = 'create' | 'rename' | 'trash'
interface Props {
  place: DocsPlace
  /** The parent for a new file, the file itself otherwise. */
  path: string
  file?: string
  off?: string | undefined
}

const last = (path: string) => path.split('/').at(-1) ?? ''

export function FileActions(props: Props) {
  // Compare with what was shown when the question opened, even after a refresh.
  const [draft, setDraft] = useWords('draft')
  const [asked, ask] = useState<{ action: Action; base: string } | undefined>(() => {
    const action = props.file === undefined ? 'create' : 'rename'
    return draft === action ? { action, base: props.file ?? '' } : undefined
  })
  const close = () => {
    if (draft) setDraft('')
    ask(undefined)
  }
  const open = (action: Action) => { ask({ action, base: props.file ?? '' }) }
  return <>
    {props.file === undefined ? (
      <Button icon="plus" off={props.off} onPress={() => { open('create') }}>New file…</Button>
    ) : (
      <Menu label="File actions" width={210} button={<IconButton icon="more" label="File actions" />}>
        <MenuItem icon="write" off={props.off} onAction={() => { open('rename') }}>Rename…</MenuItem>
        <MenuItem icon="trash" off={props.off} onAction={() => { open('trash') }}>Move to Trash…</MenuItem>
      </Menu>
    )}
    {asked && <Ask {...props} {...asked} close={close} />}
  </>
}

function Ask({ action, base, place, path, close, off }: Props & { action: Action; base: string; close: () => void }) {
  const { id, revision } = place
  const go = useGo()
  const here = useRef<HTMLElement>(null)
  const writing = useDrafts(`folder-${String(id)}`)
  const key = `${action} ${path}`
  const { send, refused, changed, isSaving } = useSend(useUndoing().sent)
  const blocked = useNotNow() ?? off
  const original = action === 'rename' ? last(path) : ''
  const name = writing.drafts[key]?.text ?? original
  const parent = action === 'create' ? path : folderOf(path)
  const target = parent ? `${parent}/${name}` : name
  const trash = action === 'trash'
  const title = trash ? 'Move file to the Mac’s Trash?' : action === 'create' ? 'New file' : 'Rename file'
  const invalid = /[\\/:]/.test(name) || name.trim() !== name || name === '.' || name === '..'
  const disabled = !trash && (!name || name === original || invalid)
  const submit = () => {
    if (disabled || isSaving || blocked !== undefined) return
    const edit: DocsEdit = trash ? { trash: { path, base } }
      : action === 'create' ? { create: { path: target } } : { rename: { path, base, to: target } }
    send({ window: { write_docs_text: { id, revision, edit } } }, (saved) => {
      if (saved === undefined) return
      if (!trash) writing.putAway(key, name)
      if (!here.current) return
      close()
      go.to(folderHref(id, trash ? parent : target))
    })
  }
  return (
    <Dialog isOpen ref={here} title={title} width={440} onClose={close} actions={<>
      <Button look="quiet" onPress={close}>Cancel</Button>
      <Button look={trash ? 'secondary' : 'primary'} isPending={isSaving} isDisabled={disabled} off={blocked} onPress={submit}>
        {trash ? 'Move to Trash' : action === 'create' ? 'Create' : 'Rename'}
      </Button>
    </>}>
      <p><AsNamed>{action === 'create' ? last(parent) || place.name : last(path)}</AsNamed></p>
      {trash ? <p>Nonlinear keeps a copy in Changes by Nonlinear so you can restore the file.</p> : (
        <Field autoFocus label="File name" hideLabel value={name} onChange={(value) => {
          changed()
          writing.write(key, value, original)
        }} onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.repeat) { event.preventDefault(); submit() }
        }} />
      )}
      {!trash && invalid && <Refused>Choose a filename without slashes, backslashes or colons. Don’t start or end it with a space, or use “.” or “..” as the name.</Refused>}
      {action === 'rename' && <p>Links in other notes won’t change.</p>}
      {refused && <Refused>{refused}</Refused>}
    </Dialog>
  )
}
