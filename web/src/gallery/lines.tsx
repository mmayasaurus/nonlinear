import { useEffect, useMemo, useRef, useState } from 'react'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { ListLayout, Virtualizer } from 'react-aria-components/Virtualizer'
import { Button } from '../parts/button.tsx'
import { Field } from '../parts/field.tsx'
import { useLines } from '../parts/lines.ts'
import { Menu, MenuItem } from '../parts/menu.tsx'
import { Popup } from '../parts/popup.tsx'
import { toast, Toasts } from '../parts/toast.tsx'
import { usualLook, useLook } from '../theme/look.ts'
import './gallery.css'

type Where = 'open' | 'done'
interface Line {
  id: string
  where: Where
}
const all: readonly Line[] = Array.from({ length: 120 }, (_, i) => ({ id: `LIN-${String(i + 1)}`, where: i < 60 ? 'open' : 'done' }))
const columns = [{ id: 'open', name: 'Open lines' }, { id: 'done', name: 'Done lines' }] as const

/** Two lists that draw only what is in sight, as every list and board of ours does:
    `gallery.html?only=lines`. The element of a line that goes is used again there for another
    line. Agents move the lines: the tests say which, with the event `gallery-line`. S opens a
    menu on a line, N a note, and D takes the line away. The text above them is for writing
    while the keys of the lines rest. */
export function Lines() {
  useLook({ ...usualLook, mode: 'light' })
  const [lines, setLines] = useState(all)
  const [open, setOpen] = useState<{ what: 'menu' | 'note'; id: string } | null>(null)
  const around = useRef<HTMLDivElement>(null)
  /** What was taken away by hand here. */
  const own = useRef(new Set<string>())
  const shown = useMemo(
    () => columns.map(({ id }) => ({ id, keys: lines.filter(({ where }) => where === id).map((one) => one.id) })),
    [lines],
  )
  const { line, returnTo } = useLines({ around, shown, isOwn: (id) => own.current.has(id) })

  useEffect(() => {
    const onLine = (event: Event) => {
      const { id, to } = (event as CustomEvent<{ id: string; to: Where | null }>).detail
      setLines((now) => {
        const others = now.filter((line) => line.id !== id)
        return to === null ? others : [...others, { id, where: to }]
      })
    }
    window.addEventListener('gallery-line', onLine)
    return () => {
      window.removeEventListener('gallery-line', onLine)
    }
  }, [])

  const hung = {
    label: open ? `${open.what === 'menu' ? 'For' : 'Note on'} ${open.id}` : '',
    anchor: line,
    side: 'bottom start',
    onOpenChange: () => {
      setOpen(null)
    },
    returnTo,
  } as const
  return (
    <main className="gallery" tabIndex={-1}>
      <h1>Gallery: lines that agents move</h1>
      <Button>Somewhere else</Button>
      <Field label="Description" lines={2} width={320} />
      <div
        className="gallery-lines"
        ref={around}
        onKeyDown={(event) => {
          const { key, target, currentTarget } = event
          if (!(target instanceof HTMLElement) || !currentTarget.contains(target)) return
          const id = target.dataset['key']
          if (id === undefined || !'snd'.includes(key)) return
          event.preventDefault()
          if (key === 'd') {
            own.current.add(id)
            setLines((now) => now.filter((line) => line.id !== id))
            return
          }
          setOpen({ what: key === 's' ? 'menu' : 'note', id })
        }}
      >
        {columns.map(({ id, name }) => (
          <Virtualizer key={id} layout={ListLayout} layoutOptions={{ rowSize: 34 }}>
            <GridList aria-label={name} items={lines.filter(({ where }) => where === id)} disallowTypeAhead>
              {(line) => <GridListItem id={line.id} textValue={line.id} className="gallery-line">{line.id}</GridListItem>}
            </GridList>
          </Virtualizer>
        ))}
      </div>
      <Menu {...hung} isOpen={open?.what === 'menu'}>
        <MenuItem
          onAction={() => {
            toast({ text: `Changed ${open?.id ?? ''}` })
          }}
        >
          Change it
        </MenuItem>
      </Menu>
      <Popup {...hung} isOpen={open?.what === 'note'}>
        <div style={{ padding: 14 }}>
          <Field label="Words for it" />
        </div>
      </Popup>
      <Toasts />
    </main>
  )
}
