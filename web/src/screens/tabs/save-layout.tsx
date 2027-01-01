import { use, useState, type ReactNode } from 'react'
import { MenuItem, SubMenu } from '../../parts/actions/offer.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Field } from '../../parts/field.tsx'
import { Refused } from '../../parts/refused.tsx'
import { toast } from '../../parts/toast.tsx'
import { useDrafts, useNotNow, useSend, useStore } from '../../store/hooks.tsx'
import { Around } from '../shell/around.ts'
import type { OpenTabs } from '../shell/router.tsx'
import { keepLayout, layoutPin, layouts, prefix, readLayout, type Layout } from './layouts.ts'

export function openLayout(act: OpenTabs['act'], layout: Layout) {
  act({ layout })
  toast({ text: `Opened “${layout.name}”.` })
}

export function LayoutLines({ act, save, children }: { act: OpenTabs['act']; save: (() => void) | undefined; children: ReactNode }) {
  const store = useStore()
  const around = use(Around)
  const off = useNotNow()
  const saved = layouts(store)
  if (!children && !save && !saved.length) return null
  return <SubMenu icon="beside" label="Layout" width={250}>
    {children}
    {save && <MenuItem icon="beside" off={off} onAction={save}>Save this layout…</MenuItem>}
    {saved.length > 0 && <SubMenu icon="beside" label="Saved layouts" width={280}>
      {saved.map(({ key, layout }) => {
        const pin = around?.favoriteFor?.(layoutPin(key))
        const action = pin?.isOn ? 'Unpin from sidebar' : 'Pin to sidebar'
        return <SubMenu key={key} label={layout.name} width={230}>
          <MenuItem text={`Open ${layout.name}`} onAction={() => { openLayout(act, layout) }}>Open layout</MenuItem>
          {pin && <MenuItem text={`${action} · ${layout.name}`} icon="pin" off={pin.off} onAction={pin.toggle}>{action}</MenuItem>}
        </SubMenu>
      })}
    </SubMenu>}
  </SubMenu>
}

export function SaveLayout({ row, close }: { row: OpenTabs['row']; close: () => void }) {
  const store = useStore()
  const off = useNotNow()
  const sending = useSend()
  const writing = useDrafts('tab-layout')
  const [key] = useState(() => prefix + crypto.randomUUID())
  const name = writing.drafts['name']?.text ?? ''
  const label = name.trim()
  const twice = !!label && layouts(store).some((saved) => saved.key !== key && saved.layout.name === label)
  const save = () => {
    if (!label || twice || sending.isSaving || off) return
    const value = keepLayout(row, label)
    if (!readLayout(value)) {
      toast({ text: 'This layout has an address that can’t be saved. Put that tab away and try again.', wrong: true })
      return
    }
    sending.send({ window: { set_pref: { key, value } } }, () => {
      writing.putAway('name', name)
      close()
    })
  }
  return <Dialog isOpen width={440} title="Save this layout…" onClose={close}
    returnTo={() => document.querySelector<HTMLElement>('.window-tab[aria-selected=true]')}
    actions={<>
      <Button onPress={close}>Cancel</Button>
      <Button look="primary" isDisabled={!label || twice} isPending={sending.isSaving} off={off} onPress={save}>Save</Button>
    </>}>
    <Field label="Name" autoFocus value={name} onChange={(text) => { writing.write('name', text); sending.changed() }}
      {...(twice && { error: 'You already have a layout with this name.' })}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && !event.nativeEvent.isComposing) save()
        else event.continuePropagation()
      }} />
    <Refused what="Not saved." isKept>{sending.refused}</Refused>
  </Dialog>
}
