import { use, useState, type ComponentProps, type ReactNode } from 'react'
import { MenuItem, SubMenu } from '../../parts/actions/offer.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Field } from '../../parts/field.tsx'
import { Refused } from '../../parts/refused.tsx'
import { toast } from '../../parts/toast.tsx'
import { useDrafts, useNotNow, useSend, useStore } from '../../store/hooks.tsx'
import { same } from '../../store/shown.ts'
import { useUndoing } from '../shell/undoing.tsx'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { Around } from '../shell/around.ts'
import type { OpenTabs } from '../shell/router.tsx'
import { keepLayout, layoutPin, useLayouts, prefix, readLayout, type Layout } from './layouts.ts'

export function openLayout(act: OpenTabs['act'], layout: Layout) {
  act({ layout })
  toast({ text: `Opened layout “${layout.name}”.` })
}

// A preference has no history undo. Keep its old value with the message.
function useLayoutUndo() {
  const store = useStore()
  const undoing = useUndoing()
  const data = store.whichData()
  return (key: string, before: JsonValue, after: JsonValue, pin?: number) => {
    toast({ onlyWayBack: true, text: after === null ? 'Layout deleted.' : 'Layout renamed.', action: {
      icon: 'undo', name: 'Undo', onPress: () => {
        if (data !== store.whichData() || !same(store.pref(key) ?? null, after)) {
          toast({ text: 'Couldn’t undo this change. The layout changed again. Check Saved layouts.', wrong: true })
          return
        }
        store.send({ window: { set_pref: { key, value: before } } }, () => {
          if (pin !== undefined) undoing.undo(pin, 0, undefined, data)
        })
      },
    } })
  }
}

// Command K and screen readers need the name even outside the layout’s submenu.
function LayoutAction({ text, children, ...props }: ComponentProps<typeof MenuItem> & { text: string }) {
  return <MenuItem {...props} text={text}>
    <span aria-hidden="true">{children}</span>
    <span className="unseen">{text}</span>
  </MenuItem>
}

export function LayoutLines({ act, save, rename, children }: { rename: (key: string) => void; act: OpenTabs['act']; save: (() => void) | undefined; children: ReactNode }) {
  const store = useStore()
  const around = use(Around)
  const off = useNotNow()
  const saved = useLayouts()
  const undo = useLayoutUndo()
  const undoing = useUndoing()
  const data = store.whichData()
  if (!children && !save && !saved.length) return null
  return <SubMenu icon="beside" label="Layout" width={250}>
    {children}
    {save && <MenuItem icon="beside" off={off} onAction={save}>Save this layout…</MenuItem>}
    {saved.length > 0 && <SubMenu icon="beside" label="Saved layouts" width={280}>
      {saved.map(({ key, layout, value }) => {
        const pin = around?.favoriteFor?.(layoutPin(key))
        const action = pin?.isOn ? 'Unpin from sidebar' : 'Pin to sidebar'
        const remove = (event?: number) => {
          // Another window may have renamed this layout while the pin was being removed.
          const current = store.pref(key)
          if (data !== store.whichData() || !same(current, value)) {
            if (data === store.whichData() && current && event !== undefined) undoing.undo(event, 0, undefined, data)
            toast({ text: 'The layout changed and wasn’t deleted. Review it in Saved layouts before trying again.', wrong: true })
            return
          }
          store.send({ window: { set_pref: { key, value: null } } }, () => { undo(key, value, null, event) })
        }
        return <SubMenu key={key} label={layout.name} width={230}>
          <LayoutAction text={`Open layout “${layout.name}”`} onAction={() => { openLayout(act, layout) }}>Open layout</LayoutAction>
          {pin && <LayoutAction text={pin.isOn ? `Unpin layout “${layout.name}” from sidebar` : `Pin layout “${layout.name}” to sidebar`} icon="pin" off={pin.off} onAction={pin.toggle}>{action}</LayoutAction>}
          <LayoutAction text={`Rename layout “${layout.name}”…`} icon="write" off={off} onAction={() => { rename(key) }}>Rename…</LayoutAction>
          <LayoutAction text={`Delete layout “${layout.name}”`} icon="trash" off={off ?? pin?.off} onAction={() => {
            if (pin?.unpin) pin.unpin(remove)
            else remove()
          }}>Delete layout</LayoutAction>
        </SubMenu>
      })}
    </SubMenu>}
  </SubMenu>
}

export function SaveLayout({ row, close, editing }: { editing: true | string; row: OpenTabs['row']; close: () => void }) {
  const undo = useLayoutUndo()
  const saved = useLayouts()
  const off = useNotNow()
  const sending = useSend()
  const [key] = useState(() => editing === true ? prefix + crypto.randomUUID() : editing)
  const previous = saved.find((one) => one.key === key)
  const [original] = useState(previous)
  const writing = useDrafts('tab-layout')
  const field = editing === true ? 'name' : 'rename ' + key.slice(prefix.length)
  const name = writing.drafts[field]?.text ?? original?.layout.name ?? ''
  const cancel = () => { sending.forget(); close() }
  const changed = editing !== true && (!previous || !same(previous.value, original?.value)) && !sending.isSaving
  const label = name.trim()
  const twice = !!label && saved.some((saved) => saved.key !== key && saved.layout.name === label)
  const save = () => {
    if (!label || twice || sending.isSaving || off || changed) return
    const before = original?.value
    const value = before && typeof before === 'object' && !Array.isArray(before) ? { ...before, name: label } : keepLayout(row, label)
    if (!readLayout(value)) {
      toast({ text: 'A page in this layout can’t be saved. Hide its pane and try again.', wrong: true })
      return
    }
    sending.send({ window: { set_pref: { key, value } } }, () => {
      if (before) undo(key, before, value)
      writing.putAway(field, name)
      close()
    })
  }
  return <Dialog isOpen width={440} title={editing === true ? 'Save layout' : 'Rename layout'} onClose={cancel}
    returnTo={() => document.querySelector<HTMLElement>('.window-tab[aria-selected=true]')}
    actions={<>
      <Button onPress={cancel}>Cancel</Button>
      <Button look="primary" isDisabled={!label || twice || changed} isPending={sending.isSaving} off={off} onPress={save}>Save</Button>
    </>}>
    <Field label="Name" autoFocus value={name} onChange={(text) => { writing.write(field, text); sending.changed() }}
      {...(changed && { error: 'This layout changed. Close this dialog and reopen Saved layouts.' })}
      {...(twice && { error: 'You already have a layout with this name.' })}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && !event.nativeEvent.isComposing) save()
        else event.continuePropagation()
      }} />
    <Refused what="Not saved." isKept>{sending.refused}</Refused>
  </Dialog>
}
