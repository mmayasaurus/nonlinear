import { useEffect, useMemo, useRef, useState } from 'react'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { Virtualizer } from 'react-aria-components/Virtualizer'
import { Button } from '../parts/button.tsx'
import { useChosen } from '../parts/chosen.ts'
import { DayPick } from '../parts/day-pick.tsx'
import { Field } from '../parts/field.tsx'
import { lettersAreShortcuts, useLines } from '../parts/lines.ts'
import { ListLayout } from '../parts/list-layout.ts'
import { Menu, MenuItem, SubMenu } from '../parts/menu.tsx'
import { Popup } from '../parts/popup.tsx'
import { Tick } from '../parts/tick.tsx'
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
    menu on a line, N a note, T a day to pick, and D takes the line away. X chooses a line, and while some are
    chosen, S and D are for those. The text above them is for writing while the keys of the
    lines rest, and the box to tick for what isn't writing. */
export function Lines() {
  useLook({ ...usualLook, mode: 'light' })
  const [lines, setLines] = useState(all)
  const [open, setOpen] = useState<{ what: 'menu' | 'note' | 'day'; id: string } | null>(null)
  /** What became of the line "Give it to". */
  const [giving, setGiving] = useState<'off' | 'gone'>()
  const around = useRef<HTMLDivElement>(null)
  /** What was taken away by hand here. */
  const own = useRef(new Set<string>())
  const shown = useMemo(
    () => columns.map(({ id }) => ({ id, keys: lines.filter(({ where }) => where === id).map((one) => one.id) })),
    [lines],
  )
  const isOwn = (id: string) => own.current.has(id)
  const { line, returnTo } = useLines({ around, shown, isOwn })
  const { chosen, choose } = useChosen({ shown, isOwn })

  useEffect(() => {
    const onLine = (event: Event) => {
      const { id, to } = (event as CustomEvent<{ id: string; to: Where | null }>).detail
      setLines((now) => {
        const others = now.filter((line) => line.id !== id)
        return to === null ? others : [...others, { id, where: to }]
      })
    }
    const onGiving = (event: Event) => {
      setGiving((event as CustomEvent<'off' | 'gone'>).detail)
    }
    window.addEventListener('gallery-line', onLine)
    window.addEventListener('gallery-giving', onGiving)
    return () => {
      window.removeEventListener('gallery-line', onLine)
      window.removeEventListener('gallery-giving', onGiving)
    }
  }, [])

  const hung = {
    label: open ? `${{ menu: 'For', note: 'Note on', day: 'Day for' }[open.what]} ${open.id}` : '',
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
      <Tick label="Marked" />
      <p role="status">{chosen.size} chosen</p>
      <div
        className="gallery-lines"
        ref={around}
        onKeyDown={(event) => {
          const { key, target, currentTarget } = event
          if (!(target instanceof HTMLElement) || !currentTarget.contains(target)) return
          const id = target.dataset['key']
          if (id === undefined || !'sntdx'.includes(key)) return
          event.preventDefault()
          if (key === 'x') {
            choose(new Set(chosen.has(id) ? [...chosen].filter((one) => one !== id) : [...chosen, id]))
            return
          }
          // While some are chosen, a key is for those.
          const meant = chosen.size > 0 ? [...chosen] : [id]
          if (key === 'd') {
            for (const one of meant) own.current.add(one)
            setLines((now) => now.filter((line) => !meant.includes(line.id)))
            return
          }
          setOpen({ what: key === 's' ? 'menu' : key === 't' ? 'day' : 'note', id: chosen.size > 0 ? `${String(chosen.size)} chosen` : id })
        }}
      >
        {columns.map(({ id, name }) => (
          <Virtualizer key={id} layout={ListLayout} layoutOptions={{ rowSize: 34 }}>
            <GridList aria-label={name} items={lines.filter(({ where }) => where === id)} {...lettersAreShortcuts}>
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
        {giving !== 'gone' && (
          <SubMenu label="Give it to" off={giving && 'Nobody is on shift'}>
            <MenuItem
              onAction={() => {
                toast({ text: `Gave ${open?.id ?? ''} away` })
              }}
            >
              agent-b
            </MenuItem>
          </SubMenu>
        )}
      </Menu>
      <Popup {...hung} isOpen={open?.what === 'note'}>
        <div style={{ padding: 14 }}>
          <Field label="Words for it" />
          <Menu label="More" button={<Button>More</Button>}>
            <SubMenu label="Show it to">
              <MenuItem>agent-b</MenuItem>
            </SubMenu>
          </Menu>
        </div>
      </Popup>
      <DayPick
        {...hung}
        isOpen={open?.what === 'day'}
        value={null}
        today="2026-12-26"
        onChange={(day) => {
          toast({ text: `${open?.id ?? ''} on ${day ?? 'no day'}` })
        }}
      />
      <Toasts />
    </main>
  )
}
