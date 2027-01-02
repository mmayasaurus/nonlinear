import type { ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Logo } from '../../icons/marks.tsx'
import { When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Words } from '../../parts/long-words.tsx'
import { happenedInWords, type Happened } from './telling.ts'
import './preferences.css'

export interface TellMeProps {
  isOpen: boolean
  /** What happened while nobody looked at the window. `null` if it was opened from
      Settings. */
  happened: Happened | null
  /** "Not now", Esc or a press beside it. The Mac isn't asked, and nothing is lost. */
  onClose: () => void
  /** The Mac asks now. */
  onAsk: () => void
}

/** Before the Mac asks whether Nonlinear may show notices. */
export function TellMe({ isOpen, happened, onClose, onAsk }: TellMeProps) {
  return (
    <Dialog
      title="Get a notification on this Mac when an agent needs you?"
      sub={
        happened ? (
          <>
            <Words>{happenedInWords(happened)}</Words> <When at={happened.at} form="at" />, and you weren’t looking at
            Nonlinear. Your Mac can show you something like that right away.
          </>
        ) : (
          'Your Mac can show you right away when an agent asks something, or gets stuck.'
        )
      }
      width={640}
      isOpen={isOpen}
      onClose={onClose}
      note="Choose which notifications you get in Settings > Notifications."
      actions={
        <>
          <Button onPress={onClose}>Not now</Button>
          <Button look="primary" onPress={onAsk}>
            Request permission
          </Button>
        </>
      }
    >
      <Steps
        picture={<MacsQuestion />}
        steps={[
          'Your Mac asks next, at the top right of the screen.',
          <>
            Hold the mouse over its question, and choose <strong>Allow</strong> under <strong>Options</strong>.
          </>,
          'If you click the question itself, your Mac opens its settings. Turn the switch on there.',
        ]}
      />
    </Dialog>
  )
}

export interface TellMeOffProps {
  isOpen: boolean
  /** "Leave it off", Esc, or because the Mac allows notices by now. Then say so in a toast. */
  onClose: () => void
  /** Opens the Mac's settings, at the page of Nonlinear. This stays open meanwhile. */
  onOpenSettings: () => void
}

/** The Mac took it for a no. */
export function TellMeOff({ isOpen, onClose, onOpenSettings }: TellMeOffProps) {
  return (
    <Dialog
      title="Notifications are off"
      sub="Notifications are off. You can turn them on at any time."
      width={640}
      isOpen={isOpen}
      onClose={onClose}
      note="You can also change this in Settings > Notifications."
      actions={
        <>
          <Button onPress={onClose}>Leave it off</Button>
          <Button look="primary" onPress={onOpenSettings}>
            Open System Settings
          </Button>
        </>
      }
    >
      <Steps
        picture={<MacsSwitch />}
        steps={[
          'Open System Settings to see Nonlinear’s notification settings.',
          <>
            Turn on <strong>Allow notifications</strong>.
          </>,
          'Return to Nonlinear. It detects the change automatically.',
        ]}
      />
    </Dialog>
  )
}

function Steps({ picture, steps }: { picture: ReactNode; steps: readonly ReactNode[] }) {
  return (
    <div className="tell">
      {picture}
      <ol>
        {steps.map((step, i) => (
          <li key={i}>
            <span className="tell-number" aria-hidden="true">
              {i + 1}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}

/** The Mac's own question. Only a picture of it: nothing in it can be pressed. */
function MacsQuestion() {
  return (
    <div
      className="tell-picture"
      role="img"
      aria-label="The Mac’s question at the top right of the screen, with Allow in the menu under Options"
    >
      <span className="tell-bar">
        <i style={{ width: 22 }} />
        <i style={{ width: 40 }} />
      </span>
      <span className="tell-question">
        <span className="tell-app">
          <Logo size={22} />
        </span>
        <span>
          <strong>“Nonlinear” Notifications</strong>
          <span>
            <i style={{ width: 104 }} />
            <span className="tell-options">Options</span>
          </span>
        </span>
      </span>
      <span className="tell-menu">
        <span>Allow</span>
        <span>Don’t Allow</span>
      </span>
      <span className="tell-pointer">
        <Icon name="point" size={22} />
      </span>
    </div>
  )
}

/** The page of Nonlinear in the Mac's settings. Only a picture of it, too. */
function MacsSwitch() {
  return (
    <div
      className="tell-picture tell-settings"
      role="img"
      aria-label="The page of Nonlinear in the Mac’s settings, with Allow notifications turned on"
    >
      <span className="tell-settings-head">
        <span className="tell-app">
          <Logo size={22} />
        </span>
        Nonlinear
      </span>
      <span className="tell-settings-box">
        <span>
          Allow notifications
          <span className="tell-on" />
        </span>
        <span>
          <i style={{ width: 90 }} />
          <i style={{ width: 26 }} />
        </span>
        <span>
          <i style={{ width: 120 }} />
          <i style={{ width: 26 }} />
        </span>
      </span>
    </div>
  )
}
