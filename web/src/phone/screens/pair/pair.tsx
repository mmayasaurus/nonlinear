import { useCallback, type ReactNode } from 'react'
import { FileTrigger } from 'react-aria-components/FileTrigger'
import { StatusMark } from '../../../icons/marks.tsx'
import { Field } from '../../../parts/field.tsx'
import { useGoesAway } from '../../../parts/hanging.ts'
import { Words } from '../../../parts/long-words.tsx'
import { AppIcon } from '../../parts/app-icon.tsx'
import { Big } from '../../parts/press.tsx'
import { Back, Screen, Small } from '../../parts/screen.tsx'
import { Steps } from '../../parts/steps.tsx'
import { things } from '../../around.ts'
import './pair.css'

/** The heading of a step, and a sentence below it. */
function Says({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="pair-says"><h1><Words>{title}</Words></h1>{children !== undefined && <p>{children}</p>}</div>
}

// ---------- Scan the picture on the Mac ----------

export interface ScanProps {
  /** What the camera sees. `null` while the iPhone asks, or if there is none. */
  sees: MediaStream | null
  /** The iPhone didn't let it use the camera, or there is none. */
  isRefused: boolean
  /** What was found was no picture of a Mac, or too old: a sentence for it. */
  problem?: string | undefined
  paste: string
  /** A photo of the picture that somebody chose. */
  onPhoto: (photo: File) => void
}

/** The camera finds the picture by itself, so there is nothing to press for it. */
export function Scan({ sees, isRefused, problem, paste, onPhoto }: ScanProps) {
  const show = useCallback((video: HTMLVideoElement | null) => {
    if (!video) return
    video.srcObject = sees
    return () => { video.srcObject = null }
  }, [sees])
  return (
    <main ref={useGoesAway<HTMLElement>()} className="phone-screen scan" tabIndex={-1}>
      <div className="scan-view">
        {/* Muted and in its place, or an iPhone opens it over the whole screen. */}
        <video ref={show} className="scan-sees" autoPlay muted playsInline aria-hidden="true" />
        <div className="scan-says">
          <h1>Scan the code on your Mac</h1>
          <p>On your Mac, open Settings, then Phones and other devices, then Add a phone.</p>
        </div>
        <div className="scan-frame" aria-hidden="true"><span /><span /><span /><span /></div>
      </div>
      <div className="low low-plain">
        <p className="small" role="status">
          {problem ?? (isRefused ? 'Camera access is off. Reopen Nonlinear and allow access, or choose an option below.' : 'If the camera stays black, choose an option below.')}
        </p>
        <div className="low-two">
          <FileTrigger acceptedFileTypes={['image/*']} onSelect={(files) => { const photo = files?.[0]; if (photo) onPhoto(photo) }}>
            <Big icon="proof" onPress={() => undefined}>Use a photo</Big>
          </FileTrigger>
          <Big icon="same" href={paste}>Paste the code</Big>
        </div>
      </div>
    </main>
  )
}

// ---------- Or paste the code ----------

export interface PasteProps {
  scan: string
  code: string
  onType: (code: string) => void
  /** `old`: it works once, and for five minutes. `none`: it is no code of a Mac. */
  problem?: 'old' | 'none' | undefined
  /** Reads what was copied. It has to happen in the very same press, or the iPhone refuses it. */
  onPaste: () => void
  /** Goes on with what stands in the field. */
  onUse: () => void
}

export function Paste({ scan, code, onType, problem, onPaste, onUse }: PasteProps) {
  const isTyped = code.trim() !== '' && problem === undefined
  return (
    <Screen
      label="Paste the code"
      head={<Back to={scan}>Camera</Back>}
      isLowPlain
      low={
        <>
          <div className="code-field" data-wrong={problem !== undefined || undefined}>
            <Field label="The code" hideLabel placeholder="nl1.…" value={code} onChange={onType} autoComplete="off" autoCorrect="off" spellCheck="false" />
          </div>
          {isTyped ? <Big look="yes" onPress={onUse}>Use this code</Big> : <Big look="yes" onPress={onPaste}>{problem === undefined ? 'Paste' : 'Paste new code'}</Big>}
        </>
      }
    >
      <div className="pair-page">
        <Says title="Paste the code" />
        <div role="alert">
          {problem !== undefined && (
            <p className="code-wrong">
              <StatusMark kind="stuck" size={22} silent />
              <span>
                {problem === 'old'
                  ? <><strong>This code expired.</strong> Each code works once within five minutes. </>
                  : <><strong>This isn’t a Mac pairing code.</strong> Mac codes start with nl1. </>}
                Press <strong>Copy the code</strong> on your Mac again, then paste the new one.
              </span>
            </p>
          )}
        </div>
        {problem === undefined && (
          <>
            <Steps>
              {[<>On your Mac, press <strong>Copy the code</strong>.</>, <>Come back here, and press <strong>Paste</strong>.</>]}
            </Steps>
            <Small>What you copy on the Mac can be pasted here if both are signed in with the same Apple Account and near each other. If nothing is there, see whether Bluetooth and Wi-Fi are on.</Small>
          </>
        )}
      </div>
    </Screen>
  )
}

// ---------- The same number on both ----------

/** Six digits that the phone and the Mac have worked out each for itself. Until the owner has said
    yes on the Mac, this phone gets nothing. */
export function Digits({ digits, onDifferent }: { digits: string; onDifferent: () => void }) {
  return (
    <Screen label="Does your Mac show the same number?" isLowPlain low={<Big onPress={onDifferent}>The numbers are different</Big>}>
      <div className="pair-page pair-first">
        <Says title="Does your Mac show the same number?">If the numbers match, this phone is connected only to your Mac.</Says>
        <p className="digits" role="img" aria-label={digits.split(/(?=.)/).join(' ')}><span>{digits.slice(0, 3)}</span><span>{digits.slice(3)}</span></p>
        <p className="digits-next" role="status"><span className="turns" aria-hidden="true" /><span>Now press <strong>Yes, that’s my phone</strong> on your Mac. Until then this phone gets nothing.</span></p>
      </div>
    </Screen>
  )
}

/** It ended before the phone was let in. */
export function NotPaired({ why, scan }: {
  /** `different`: said here. `no`: said on the Mac. `old`: nobody said yes in time. `two`: two
      phones came with the same picture. */
  why: 'different' | 'no' | 'old' | 'two'
  scan: string
}) {
  const [title, text] = {
    different: ['This phone isn’t paired', 'If the numbers differ, stop pairing on your Mac too. No one gets access. Add a phone again on your Mac and scan the new code.'],
    no: ['Your Mac declined pairing', 'This phone received nothing. Add a phone again on your Mac and scan the new code.'],
    old: ['Pairing timed out', 'Each code works once within five minutes. Add a phone again on your Mac and scan the new code.'],
    two: ['Two phones used this code', 'Your Mac blocked both phones. Someone else may have the code. Add a phone again on your Mac and keep the new code private.'],
  }[why]
  return (
    <Screen label={title ?? ''} isLowPlain low={<Big look="yes" href={scan}>Scan a new code</Big>}>
      <div className="pair-page pair-first"><Says title={title ?? ''}>{text}</Says></div>
    </Screen>
  )
}

// ---------- Paired, and may it tell you ----------

export interface PairedProps {
  /** How many open issues are here now. */
  issues: number
  waiting: number
  /** Such as "agent-a has a question": what a notice will look like, with a name of the crew. */
  example: string
  /** Asks the iPhone. It has to ask in the very same press, or it asks nobody. */
  onAskIPhone: () => void
  /** To what waits. */
  notNow: string
}

export function Paired({ issues, waiting, example, onAskIPhone, notNow }: PairedProps) {
  const has = [
    `Your ${issues === 1 ? 'open issue is' : `${String(issues)} open issues are`} here`,
    waiting === 0 ? 'Nothing is waiting for you' : `${things(waiting)} ${waiting === 1 ? 'is' : 'are'} waiting for you`,
    'It works without internet, too',
  ]
  return (
    <Screen
      label="This phone is paired"
      isLowPlain
      low={<><Big look="yes" onPress={onAskIPhone}>Yes, let my iPhone ask</Big><Big look="quiet" href={notNow}>Not now</Big></>}
    >
      <div className="pair-page pair-first">
        <div className="pair-says">
          <h1>This phone is paired</h1>
          <ul className="has">{has.map((one) => <li key={one}><StatusMark kind="done" size={21} silent /><span>{one}</span></li>)}</ul>
        </div>
        <div className="pair-tell">
          <h2>Get notified when an agent needs you?</h2>
          <div className="notice" role="img" aria-label={`What a notice looks like: ${example}. Open Nonlinear to answer.`}>
            <AppIcon size={40} />
            <span aria-hidden="true"><span><strong><Words>{example}</Words></strong><span>now</span></span>Open Nonlinear to answer.</span>
          </div>
          <Small>Notifications say who needs you and why. Issue contents never appear on the lock screen.</Small>
        </div>
      </div>
    </Screen>
  )
}
