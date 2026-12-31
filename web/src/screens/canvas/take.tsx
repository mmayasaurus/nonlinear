import { useEffect, useRef, useState } from 'react'
import { Picker } from '../../parts/picker.tsx'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import { counted } from '../said/said.ts'
import { kindOf, nameOf, titled, typeOf } from './said.ts'

// What of a canvas is saved or sent, and how that looks: the same in both dialogs.

/** One choice. `ids`: `null` is the whole canvas. */
export interface Part {
  id: string
  name: string
  /** "3 things", "Screen". */
  note: string
  ids: readonly string[] | null
  /** Its number, if it is one thing. Only that can be linked. */
  hasHtml?: boolean
  thing: number | null
}

/** What a file of this is called. An agent can have named it, so nothing that can't be seen goes into the
    name, and nothing that the Mac doesn't take. */
export const fileNameOf = (name: string, otherwise: string) =>
  Array.from(name.replace(/[\p{C}“”/:\\]/gu, '')).slice(0, 60).join('').trim().replace(/^\./, '') || otherwise

/** Everything, what is selected, and each screen and picture. */
export function partsOf(things: readonly CanvasThing[], selected: readonly CanvasThing[], inside: ReadonlyMap<string, string>): Part[] {
  const one = (thing: CanvasThing): Part => {
    const kind = kindOf(thing)
    // A shape's own ID can be "all" or "selected".
    return { id: `#${String(thing.n)}`, name: nameOf(thing, inside.get(thing.id)).name, note: `${kind.charAt(0).toUpperCase()}${kind.slice(1)}`, ids: [thing.id], thing: thing.n, hasHtml: typeof thing.screen?.html === 'number' }
  }
  const [first] = selected
  const chosen: Part[] = !first ? []
    : selected.length > 1 ? [{ id: 'selected', name: 'Selection', note: counted(selected.length, 'thing'), ids: selected.map(({ id }) => id), thing: null }]
    : [{ ...one(first), id: 'selected', name: titled(first, inside.get(first.id)), note: 'Selection' }]
  const alone = things.filter((thing) => ['frame', 'image'].includes(typeOf(thing)) && !(selected.length === 1 && thing.id === first?.id))
  return [{ id: 'all', name: 'Whole canvas', note: counted(things.length, 'thing'), ids: null, thing: null }, ...chosen, ...alone.map(one)]
}

/** Which part, with a small picture of it. */
export function WhatToTake({ parts, value, onChange, draw }: {
  parts: readonly Part[]
  value: Part
  onChange: (part: Part) => void
  /** Draws one. It breaks if there is nothing to draw. */
  draw: (part: Part) => Promise<{ picture: Blob; words: string }>
}) {
  return (
    <div className="canvas-take">
      <Preview key={value.id} part={value} draw={draw} />
      <Picker
        label="What to include"
        showLabel
        look="field"
        size="medium"
        none="Whole canvas"
        choices={parts.map(({ id, name, note }) => ({ id, name, right: <span className="canvas-size">{note}</span> }))}
        value={value.id}
        onChange={(id) => { const part = parts.find((one) => one.id === id); if (part) onChange(part) }}
      />
    </div>
  )
}

function Preview({ part, draw }: { part: Part; draw: (part: Part) => Promise<{ picture: Blob; words: string }> }) {
  const [address, setAddress] = useState<string>()
  const now = useRef(draw)
  useEffect(() => { now.current = draw })
  useEffect(() => {
    let made: string | undefined
    let isOver = false
    now.current(part).then(({ picture: blob }) => {
      if (isOver) return
      made = URL.createObjectURL(blob)
      setAddress(made)
    }, () => undefined) // Its place stays empty, and saving says why.
    return () => {
      isOver = true
      if (made !== undefined) URL.revokeObjectURL(made)
    }
  }, [part])
  return <span className="canvas-take-picture">{address !== undefined && <img src={address} alt={`Preview of ${part.name}`} />}</span>
}
