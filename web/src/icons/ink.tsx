import { createContext, use, type ReactNode } from 'react'
import { filled, heavy, layersOf, onePath, shapesOf, type IconName } from './icons.ts'

/** One drawing, inked in three ways. Pencil: thin lines, as if drawn by hand. Stamp: filled and
    bold. Yarn: soft thread with a running stitch. */
export const iconSets = ['pencil', 'stamp', 'yarn'] as const
export type IconSet = (typeof iconSets)[number]

const Chosen = createContext<IconSet>('pencil')

interface IconsProviderProps {
  /** One of `iconSets`. One that isn't known here, from a newer version for example, is Pencil. */
  set: string
  children: ReactNode
}

/** The set of icons for everything inside, also for what opens over the page. Without one
    around it an icon is drawn with Pencil. Statuses, priorities and portraits never change. */
export function IconsProvider({ set, children }: IconsProviderProps) {
  return <Chosen value={iconSets.find((one) => one === set) ?? 'pencil'}>{children}</Chosen>
}

/** What stands inside of the `<svg>` of `Icon`, which says that lines are round and have the
    color of the words. The numbers are those of `symbol()` in docs/mockups/kit.py. */
export function Ink({ name }: { name: IconName }) {
  const set = use(Chosen)
  if (set === 'stamp') return <Stamp name={name} />
  if (set === 'yarn' && !filled.has(name)) return <Yarn name={name} />
  return <path d={onePath(name)} />
}

const each = (shapes: readonly string[]) => shapes.map((d) => <path key={d} d={d} />)

const full = (shapes: readonly string[]) => (
  <g fill="currentColor" stroke="currentColor" strokeWidth="1.3">
    {each(shapes)}
  </g>
)

function Stamp({ name }: { name: IconName }) {
  const { body, over, det, line, inStamp } = layersOf(name)
  return (
    <>
      {body && full(body)}
      {over && (
        <>
          <g fill="none" stroke="var(--ko)" strokeWidth="4.2">
            {each(over)}
          </g>
          {full(over)}
        </>
      )}
      {det && (
        <g fill="none" stroke="var(--ko)" strokeWidth="2">
          {each(det)}
        </g>
      )}
      {line && (
        <g
          fill="none"
          stroke="currentColor"
          strokeWidth={heavy.has(name) ? 3.8 : 2.9}
          strokeLinecap="square"
          strokeLinejoin="miter"
          {...inStamp}
        >
          {each(line)}
        </g>
      )}
    </>
  )
}

function Yarn({ name }: { name: IconName }) {
  const [wide, thin] = heavy.has(name) ? [4.6, 2.4] : [3.8, 1.6]
  const all = each(shapesOf(name))
  return (
    <>
      <g strokeWidth={wide} opacity={0.3}>
        {all}
      </g>
      <g strokeWidth={thin} strokeDasharray="2.7 2.6">
        {all}
      </g>
    </>
  )
}
