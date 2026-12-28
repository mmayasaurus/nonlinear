import { Icon } from '../../icons/icon.tsx'
import { MayBeOff } from '../../parts/button.tsx'
import { Words } from '../../parts/long-words.tsx'
import type { MacNow } from '../around.ts'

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
  /** Inside a message: not as wide. */
  isSmall?: boolean
}

/** A film or a picture that shows that something works, where it is talked about. */
export function Proof({ name, state, mac, onFetch, isSmall = false }: ProofProps) {
  const kind = kindOfProof(name)
  const className = isSmall ? 'proof-of-phone proof-small' : 'proof-of-phone'
  if (state.is === 'here' && kind === 'film') {
    return <video className={className} src={state.url} aria-label={name} controls playsInline preload="metadata" />
  }
  if (state.is === 'here' && kind === 'picture') {
    return <img className={className} src={state.url} alt={name} />
  }
  const canCome = mac.is === 'here'
  const says =
    state.is === 'not' ? state.says
      : state.is === 'coming' ? 'It is on its way'
        : kind === 'other' ? 'It stays on your Mac'
          : canCome ? 'On your Mac' : 'Comes when your Mac is back'
  const canPress = kind !== 'other' && state.is !== 'not' && (canCome || state.is === 'here')
  const inner = (
    <>
      <span className="proof-sign" aria-hidden="true"><Icon name={icons[kind]} size={29} /></span>
      <span className="proof-foot">
        <span className="proof-says">{canPress && <span className="unseen">{verbs[kind]} </span>}<Words>{name}</Words></span>
        <span className="proof-where">{says}</span>
      </span>
    </>
  )
  if (!canPress) return <div className={className} data-rests>{inner}</div>
  return (
    <MayBeOff className={className} isPending={state.is === 'coming'} onPress={onFetch}>
      {inner}
    </MayBeOff>
  )
}
