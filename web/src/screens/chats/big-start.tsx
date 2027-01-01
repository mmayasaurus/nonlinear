import { RestOf } from '../../parts/long-list.tsx'
import type { ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import type { Color } from '../../theme/palettes.ts'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import type { Sending } from '../../parts/drafts.ts'
import type { ReturnTo } from '../../parts/hanging.ts'
import { few } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import { Refused } from '../../parts/refused.tsx'
import type { BigStart } from './not-in-wire.ts'
import './big-start.css'

interface BigStartProps {
  big: BigStart
  onStart: () => void
  /** With the model that runs now instead. */
  onUseOther: () => void
  /** The other program gives its memory back. */
  onUnload: () => void
  onClose: () => void
  saving: Sending
  /** For "Unload", which is another thing. */
  unloading: Sending
  off?: string | undefined
  returnTo?: ReturnTo
}

/** Before a big model starts on this Mac: what it takes, and who has to make room. */
export function BeforeBigStart({ big, onStart, onUseOther, onUnload, onClose, saving, unloading, off, returnTo }: BigStartProps) {
  const { model, program, memory, free, onDisk, held, agents, stops } = big
  return (
    <Dialog
      title={`Start ${model} on this Mac?`}
      sub={`It runs in ${program}.`}
      width={590}
      isOpen
      onClose={onClose}
      {...(returnTo && { returnTo })}
      note={
        <>
          <Refused what="Not started.">{saving.refused}</Refused>
          {saving.refused === undefined && 'Change this limit under Your own models.'}
        </>
      }
      actions={
        <>
          <Button onPress={onClose}>Not now</Button>
          {stops !== undefined && <Button off={off} onPress={onUseOther}>Use {stops}</Button>}
          <Button look="primary" off={off} isPending={saving.isSaving} onPress={onStart}>
            Start it
          </Button>
        </>
      }
    >
      <div className="big-start">
        <p className="big-start-memory">
          <strong>This Mac:</strong> {memory} GB of memory, {free} GB free now
        </p>
        <Line icon="mac" color="acc" title="It is big.">
          <Words>{model}</Words> takes {onDisk} GB on the disk, and about as much memory while it runs.
        </Line>
        {held && (
          <div className="big-start-held">
            <Line icon="mac" color="prog" title={`${held.program} holds ${held.model}, ${String(held.memory)} GB in memory.`}>
              Another program on this Mac may be using it. Nonlinear never unloads it by itself.
            </Line>
            <Button off={off} isPending={unloading.isSaving} onPress={onUnload}>Unload</Button>
            <Refused what="Not unloaded.">{unloading.refused}</Refused>
          </div>
        )}
        {agents.length > 0 && (
          <Line icon="crew" title={agents.length === 1 ? '1 agent is working.' : `${String(agents.length)} agents are working.`}>
            <Words>{few(agents)}</Words> may be building and testing. What they run may get slow, or fail.
          </Line>
        )}
        <RestOf names={agents} label="Working agents" />
        {stops !== undefined && (
          <Line icon="moon" title={`${stops} stops.`}>
            One model runs at a time on this Mac. Its chats stay, and it can start again.
          </Line>
        )}
        <p className="big-start-others">Models on your other computers never show this question.</p>
      </div>
    </Dialog>
  )
}

function Line({ icon, color = 'mut', title, children }: { icon: IconName; color?: Color; title: string; children: ReactNode }) {
  return (
    <div className="big-start-line">
      <Icon name={icon} color={color} />
      <p>
        <strong><Words>{title}</Words></strong> {children}
      </p>
    </div>
  )
}
