import { useRef } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { MayBeOff } from '../../parts/button.tsx'
import { Words } from '../../parts/long-words.tsx'
import type { MacNow } from '../around.ts'
import { Goes } from './goes.tsx'

/** How far a file is. It lies on the Mac until somebody asks for it, because a phone may be on a
    slow line that costs money. */
export type ProofState =
  | { is: 'on_your_mac' }
  | { is: 'coming' }
  /** `url`: made of the bytes that came, and never an address on the internet. */
  | { is: 'here'; url: string }
  /** It can't be shown on the phone, or it didn't come: why. */
  | { is: 'not'; says: string }

export type ProofKind = 'film' | 'picture' | 'pdf' | 'other'

/** By its name, only to say what it is. Whether it may open in the app is judged by its first
    bytes, by whoever fetches it. */
export function kindOfProof(name: string): ProofKind {
  if (/\.(?:mov|mp4|m4v)$/i.test(name)) return 'film'
  if (/\.(?:png|jpe?g|gif|webp|heic)$/i.test(name)) return 'picture'
  return /\.pdf$/i.test(name) ? 'pdf' : 'other'
}

const icons = { film: 'play', picture: 'proof', pdf: 'docs', other: 'file' } as const
const verbs = { film: 'Play', picture: 'Show', pdf: 'Open', other: 'Show' } as const

interface ProofProps {
  name: string
  state: ProofState
  mac: MacNow
  onFetch: () => void
  /** Hands a PDF that is here to the iPhone's own viewer. It has to do that in the very same press,
      or the iPhone refuses. */
  onOpen: (url: string) => void
  /** `small`: inside a message, not as wide. `line`: a line of text for as long as there is nothing
      to look at. */
  look?: 'small' | 'line'
}

/** A film or a picture that shows that something works, where it is talked about. What comes in
    the place of its button has the focus of that. */
export function Proof(props: ProofProps) {
  const place = useRef<HTMLDivElement>(null)
  const shown = () => place.current?.querySelector<HTMLElement>('.proof-of-phone') ?? null
  return <div ref={place} className="goes"><Shown {...props} shown={shown} /></div>
}

function Shown({ shown, name, state, mac, onFetch, onOpen, look }: ProofProps & { shown: () => HTMLElement | null }) {
  const kind = kindOfProof(name)
  const className = look === undefined ? 'proof-of-phone' : `proof-of-phone proof-${look}`
  if (state.is === 'here' && kind === 'film') {
    // It comes up under the finger that pressed "Play". Once it was seen, each press counts.
    return <Goes key="film" returnTo={shown}><video className={className} src={state.url} aria-label={name} tabIndex={0} controls playsInline preload="metadata" data-takes-press data-again /></Goes>
  }
  if (state.is === 'here' && kind === 'picture') {
    return <Goes key="picture" returnTo={shown}><img className={className} src={state.url} alt={name} tabIndex={-1} /></Goes>
  }
  const canCome = mac.is === 'here'
  const says =
    state.is === 'not' ? state.says
      : state.is === 'coming' ? 'On the way'
        : kind === 'other' ? 'It stays on your Mac'
          : state.is === 'here' ? 'On this phone'
          : canCome ? 'On your Mac' : 'Available when your Mac reconnects'
  const canPress = kind !== 'other' && state.is !== 'not' && (canCome || state.is === 'here')
  const inner = (
    <>
      <span className="proof-sign" aria-hidden="true"><Icon name={icons[kind]} size={look === 'line' ? 20 : 29} /></span>
      <span className="proof-foot">
        <span className="proof-says">{canPress && <span className="unseen">{verbs[kind]} </span>}<Words>{name}</Words></span>
        <span className="proof-where">{says}</span>
      </span>
    </>
  )
  if (!canPress) return <Goes key="rests" returnTo={shown}><div className={className} data-rests tabIndex={-1}>{inner}</div></Goes>
  return (
    <Goes key="press" returnTo={shown}>
      <MayBeOff className={className} isPending={state.is === 'coming'} onPress={() => { if (state.is === 'here') onOpen(state.url); else onFetch() }}>
        {inner}
      </MayBeOff>
    </Goes>
  )
}
