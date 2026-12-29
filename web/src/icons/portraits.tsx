import type { ReactNode } from 'react'
import { Icon, said } from './icon.tsx'
import { IconsProvider } from './ink.tsx'
import { Logo } from './marks.tsx'
import './icons.css'

// Faces for the crew, taken over from the drawings (docs/mockups/kit.py), on a square of
// 32 by 32. They are pictures: their colors are the same in every theme. Each is named for
// what it shows, never for somebody who wears it.

const puffs = [
  [9.6, 12, 4.7],
  [13.5, 8.4, 4.4],
  [18.8, 8.4, 4.4],
  [22.6, 12, 4.7],
  [7.9, 17.2, 4.2],
  [24.2, 17.2, 4.2],
  [16, 15, 8],
] as const

const shortFringe = [
  [13.3, 12.2, 2.5],
  [16.2, 11.4, 2.7],
  [19, 12.3, 2.4],
] as const
const longFringe = [...shortFringe, [14.2, 14.2, 2.1], [17.7, 14.3, 2.2]] as const

function Puffs({ at }: { at: readonly (readonly [number, number, number])[] }) {
  return at.map(([x, y, r]) => <circle key={`${String(x)} ${String(y)}`} cx={x} cy={y} r={r} />)
}

interface SheepProps {
  wool: string
  ears: string
  face: string
  eyes: string
  fringe?: 'short' | 'long'
  behind?: ReactNode
  patches?: ReactNode
}

function Sheep({ wool, ears, face, eyes, fringe = 'short', behind, patches }: SheepProps) {
  return (
    <>
      {behind}
      <g fill={wool}>
        <Puffs at={puffs} />
      </g>
      {patches}
      <path d="M10.4 16.2c-2.5-1-4.6-.5-6 1.4 1.5 1.7 3.8 2.1 6.1 1.2z" fill={ears} />
      <path d="M21.7 16.2c2.5-1 4.6-.5 6 1.4-1.5 1.7-3.8 2.1-6.1 1.2z" fill={ears} />
      <path
        d="M10.7 15.6c.1-2.9 2.3-4.3 5.3-4.3s5.2 1.4 5.3 4.3c.1 5.3-1.8 11.2-5.3 11.2s-5.4-5.9-5.3-11.2z"
        fill={face}
      />
      <g fill={wool}>
        <Puffs at={fringe === 'long' ? longFringe : shortFringe} />
      </g>
      <circle cx="13.5" cy="18" r="1.5" fill={eyes} />
      <circle cx="18.5" cy="18" r="1.5" fill={eyes} />
      <path
        d="M14.5 23.3c.9.8 2.1.8 3 0"
        fill="none"
        stroke={eyes}
        strokeWidth="1.1"
        strokeLinecap="round"
      />
    </>
  )
}

function Skein({ yarn, shade }: { yarn: string; shade: string }) {
  return (
    <>
      <path
        d="M12.2 7.5c-.4-3.6 7.9-3.7 7.6 0"
        fill="none"
        stroke={shade}
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M9.5 9.3c3.7-3.1 9.3-3 13 .1 1.4 3.3-.6 5.4-3 6.9 2.7 1.8 4.5 4.5 3 7.6-3.7 3.2-9.5 3.2-13.1 0-1.4-3.2.4-5.8 3.1-7.6-2.5-1.5-4.4-3.7-3-7z"
        fill={yarn}
      />
      <g fill="none" stroke={shade} strokeWidth="1.3" strokeLinecap="round">
        <path d="M11 10.5c1 3.2 7.8 5.5 9.5 12.3" />
        <path d="M14.8 8.3c1 3 5.3 4.3 6.5 7" />
        <path d="M10.8 22.6c.6-2.8 2.2-4.3 4.4-5.6" />
        <path d="M15 25c.2-2 1.1-3.6 2.6-5" />
      </g>
    </>
  )
}

const horns = (
  <g fill="none" stroke="#8C7B66" strokeWidth="2.6" strokeLinecap="round">
    <path d="M12.5 7.5C11.5 4.5 9.7 3 7.3 2.6" />
    <path d="M19.5 7.5c1-3 2.8-4.5 5.2-4.9" />
    <path d="M8.3 11c-3.3-.2-5.3 1.5-5.5 4.6" />
    <path d="M23.7 11c3.3-.2 5.3 1.5 5.5 4.6" />
  </g>
)
const darkPatches = (
  <g fill="#38322F">
    <circle cx="8.3" cy="13" r="3.6" />
    <circle cx="23.5" cy="17.5" r="3.5" />
  </g>
)

const spindle = (
  <>
    <path d="M16 3.5l.1 25" stroke="#8A5A34" strokeWidth="2.2" strokeLinecap="round" />
    <path
      d="M16 9.5c3.6 3 6.3 6.6 7.2 11.2-4.7 1.3-9.6 1.3-14.4 0 .9-4.6 3.5-8.2 7.2-11.2z"
      fill="#3F86B8"
    />
    <g fill="none" stroke="#1F5680" strokeWidth="1.2" strokeLinecap="round">
      <path d="M13.3 12.5c1.8.9 3.7.9 5.5 0" />
      <path d="M11.3 15.7c3.1 1.2 6.3 1.2 9.5 0" />
      <path d="M9.8 18.7c4.1 1.3 8.3 1.3 12.5 0" />
    </g>
    <path
      d="M6.3 21.5c6.4-1 13-1 19.4 0 .5.9.4 1.7-.1 2.4-6.4.9-12.9.9-19.3 0-.4-.8-.4-1.6 0-2.4z"
      fill="#B5804F"
    />
  </>
)

const spool = (
  <>
    <path d="M10 8.5h12v15H10z" fill="#4E8B5B" />
    <g fill="none" stroke="#2B5A37" strokeWidth="1.3" strokeLinecap="round">
      <path d="M10 11.7c4-.8 8-.8 12 .3" />
      <path d="M10 14.9c4-.8 8-.8 12 .3" />
      <path d="M10 18.1c4-.8 8-.8 12 .3" />
      <path d="M10 21.2c4-.8 8-.8 12 .3" />
    </g>
    <path
      d="M7 5.3c6-.7 12-.7 18 0 .5 1.3.4 2.5 0 3.7-6 .6-12 .6-18 0-.4-1.2-.5-2.4 0-3.7z"
      fill="#B5804F"
    />
    <path
      d="M7 23c6-.7 12-.7 18 0 .5 1.3.4 2.5 0 3.7-6 .6-12 .6-18 0-.4-1.2-.5-2.4 0-3.7z"
      fill="#B5804F"
    />
  </>
)

const woolOnStick = (
  <>
    <path
      d="M15.6 14.5c.2 4.7.3 9.3.2 14"
      fill="none"
      stroke="#7A4E2C"
      strokeWidth="2.6"
      strokeLinecap="round"
    />
    <path
      d="M16 2.5c4.5 1.5 7.3 4.7 7.3 9 0 4.2-2.9 7-7.3 8.2-4.5-1.2-7.4-4-7.4-8.2 0-4.3 2.9-7.5 7.4-9z"
      fill="#FFFFFF"
    />
    <g fill="none" stroke="#B99E7C" strokeWidth="1.3" strokeLinecap="round">
      <path d="M16 5c-2.3 4-2.3 8.7 0 13" />
      <path d="M12.2 7.5c-1 2.8-.8 5.6.6 8.3" />
      <path d="M19.8 7.5c1 2.8.8 5.6-.6 8.3" />
    </g>
    <path
      d="M10.3 14.7c3.7 1.7 7.6 1.7 11.4 0"
      fill="none"
      stroke="#B4382F"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
  </>
)

interface Face {
  /** What it is called where somebody picks one. */
  name: string
  ground: string
  draw: ReactNode
}

const faces = {
  'sheep-white': {
    name: 'White sheep',
    ground: '#7F9DB5',
    draw: <Sheep wool="#FFFFFF" ears="#D9A08B" face="#EDBBA8" eyes="#3B2A26" />,
  },
  'sheep-brown': {
    name: 'Brown sheep',
    ground: '#E3CDB8',
    draw: <Sheep wool="#7B5843" ears="#4B3328" face="#3A2820" eyes="#F1E4DA" />,
  },
  'sheep-tan-face': {
    name: 'Sheep with a tan face',
    ground: '#6F9382',
    draw: <Sheep wool="#FBF4E6" ears="#A08870" face="#C9AF93" eyes="#2F2620" fringe="long" />,
  },
  'sheep-four-horns': {
    name: 'Sheep with four horns',
    ground: '#B9B4C6',
    draw: (
      <Sheep
        wool="#F6F4F1"
        ears="#38322F"
        face="#38322F"
        eyes="#F6F4F1"
        behind={horns}
        patches={darkPatches}
      />
    ),
  },
  'sheep-gray': {
    name: 'Gray sheep',
    ground: '#D8C3A5',
    draw: <Sheep wool="#A9AFB6" ears="#565D66" face="#434951" eyes="#F2F0EC" />,
  },
  'sheep-cream': {
    name: 'Cream sheep',
    ground: '#8FA8A0',
    draw: <Sheep wool="#EFE3CB" ears="#8A6A4F" face="#6B4F3A" eyes="#FBF4E6" fringe="long" />,
  },
  'sheep-black': {
    name: 'Black sheep',
    ground: '#C9D3E3',
    draw: <Sheep wool="#3B3A40" ears="#8C6F60" face="#A98A78" eyes="#241F1E" />,
  },
  'sheep-rust': {
    name: 'Rust sheep',
    ground: '#CFE0D3',
    draw: <Sheep wool="#A8603A" ears="#F0D9C2" face="#F6E6D4" eyes="#4A2C1C" fringe="long" />,
  },
  'skein-red': {
    name: 'Red skein',
    ground: '#F1D3CD',
    draw: <Skein yarn="#B4382F" shade="#7E1F1B" />,
  },
  'skein-yellow': {
    name: 'Yellow skein',
    ground: '#F1E5BC',
    draw: <Skein yarn="#D3A518" shade="#8E6B06" />,
  },
  'skein-blue': {
    name: 'Blue skein',
    ground: '#CFDBEE',
    draw: <Skein yarn="#3C62A8" shade="#1F3A6E" />,
  },
  'skein-violet': {
    name: 'Violet skein',
    ground: '#E2D6EA',
    draw: <Skein yarn="#7E569E" shade="#4C2F66" />,
  },
  'skein-green': {
    name: 'Green skein',
    ground: '#DCE6C8',
    draw: <Skein yarn="#6E8F3A" shade="#41591D" />,
  },
  'skein-orange': {
    name: 'Orange skein',
    ground: '#F6DFC6',
    draw: <Skein yarn="#D97B2B" shade="#8F4A12" />,
  },
  'spindle-blue': { name: 'Blue spindle', ground: '#CFE0EC', draw: spindle },
  'spool-green': { name: 'Green spool', ground: '#D6E5D3', draw: spool },
  'wool-on-stick': { name: 'Wool on a stick', ground: '#EBD9C0', draw: woolOnStick },
} satisfies Record<string, Face>

export type FaceName = keyof typeof faces
export const faceNames = Object.keys(faces) as FaceName[]

function isFace(name: string | null | undefined): name is FaceName {
  return typeof name === 'string' && Object.hasOwn(faces, name)
}

/** What a face is called where somebody picks one. */
export function faceName(face: FaceName): string {
  return faces[face].name
}

interface PortraitProps {
  /** Who it is. VoiceOver says it, unless it is `silent`. */
  name: string
  /** What the crew member's `portrait` says. Without a face, or with one that isn't known
      here, the first letter of the name stands in. */
  face?: string | null | undefined
  /** The owner has no face, only a letter, on blue. */
  owner?: boolean
  /** In pixels, both ways. */
  size?: number
  /** The name stands beside it, so VoiceOver needn't say it twice. */
  silent?: boolean
}

export function Portrait({ name, face, owner = false, size = 22, silent = false }: PortraitProps) {
  const known: Face | undefined = !owner && isFace(face) ? faces[face] : undefined
  const [letter = '?'] = name.trim().toLocaleUpperCase()
  return (
    <svg
      className="portrait"
      width={size}
      height={size}
      viewBox="0 0 32 32"
      style={{
        borderRadius: Math.round(size * 0.3),
        background: known?.ground ?? (owner ? '#2E4A86' : 'var(--sel)'),
      }}
      {...said(silent ? undefined : name)}
    >
      {known?.draw ?? (
        <text
          x="16"
          y="21.5"
          textAnchor="middle"
          fontSize="16"
          fontWeight="700"
          fill={owner ? '#FFFFFF' : 'var(--ink)'}
        >
          {letter}
        </text>
      )}
    </svg>
  )
}

/** The owner in another window, where their own portrait stands beside it for this one. */
export function ElsewherePortrait({ size = 22 }: { size?: number }) {
  return (
    <span className="portrait portrait-ours" style={{ width: size, height: size, borderRadius: Math.round(size * 0.3) }} {...said(undefined)}>
      {/* As every portrait, it looks the same whatever set of icons is on. */}
      <IconsProvider set="pencil">
        <Icon name="mac" size={Math.round(size * 0.6)} />
      </IconsProvider>
    </span>
  )
}

/** Nonlinear itself, where an agent would have its portrait: a notice about a backup, for
    example. */
export function OurPortrait({ size = 22, silent = false }: { size?: number; silent?: boolean }) {
  return (
    <span
      className="portrait portrait-ours"
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.3) }}
      {...said(silent ? undefined : 'Nonlinear')}
    >
      <Logo size={Math.round(size * 0.7)} />
    </span>
  )
}
