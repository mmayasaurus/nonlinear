import { useRef, useState, useEffect, useEffectEvent, type ReactNode } from 'react'
import { LongList, RestOf } from '../../parts/long-list.tsx'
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
import { counted, sizeInWords } from '../said/said.ts'
import type { MacWarning } from '../../wire/MacWarning.ts'
import { useAnswer, useNotNow, useSend } from '../../store/hooks.tsx'
import { Goes } from './keeps-focus.tsx'
import './big-start.css'

interface LiveStart {
  model: string
  program: string
  warnings: MacWarning[]
  unload: (model: number) => void
}

interface BigStartProps {
  big: BigStart | LiveStart
  onStart: () => void
  /** With the model that runs now instead. */
  onUseOther?: () => void
  /** The other program gives its memory back. */
  onUnload?: () => void
  onClose: () => void
  saving: Sending
  /** For "Unload", which is another thing. */
  unloading?: Sending
  off?: string | undefined
  checking?: string | undefined
  returnTo?: ReturnTo
}

/** Before a big model starts on this Mac: what it takes, and who has to make room. */
export function BeforeBigStart({ big, onStart, onUseOther, onUnload, onClose, saving, unloading, off, returnTo, checking }: BigStartProps) {
  const cancel = useRef<HTMLButtonElement>(null)
  const { model, program } = big

  const stops = 'warnings' in big ? undefined : big.stops
  return (
    <Dialog
      title={checking ? 'Check memory' : `Start ${model} on this Mac?`}
      sub={checking ? '' : 'warnings' in big ? program : `It runs in ${program}.`}
      width={590}
      isOpen
      onClose={onClose}
      {...(returnTo && { returnTo })}
      note={
        <>
          {'warnings' in big && <Refused what="Couldn’t confirm the unload.">{unloading?.refused}</Refused>}
          <Refused what="Not started.">{saving.refused}</Refused>
          {saving.refused === undefined && (stops !== undefined || ('warnings' in big && big.warnings.some((one) => typeof one === 'object' && 'stops' in one))) && 'Change this limit in Settings > Local models.'}
        </>
      }
      actions={
        <>
          <Button ref={cancel} onPress={onClose}>Not now</Button>
          {stops !== undefined && <Button off={off} onPress={onUseOther}>Use {stops}</Button>}
          {!checking && <Button look="primary" off={off} isPending={saving.isSaving} onPress={onStart}>
            Start it
          </Button>}
        </>
      }
    >
      <div className="big-start">
        {checking ?? ('warnings' in big ? (
          <LongList label="Memory warnings" rows={big.warnings} keep={(one) => typeof one === 'string' || !('held' in one)}>
            {(shown) => shown.map((warning, index) => (
              <div key={index} data-key={index}>
                <Warning returnTo={() => cancel.current} warning={warning} unload={big.unload} off={unloading?.isSaving === true || saving.isSaving ? 'Wait for the model.' : off} />
              </div>
            ))}
          </LongList>
        ) : (
          <SampleWarnings big={big} off={off} {...(unloading && { unloading })} {...(onUnload && { onUnload })} />
        ))}
        <p className="big-start-others">Models on your other computers never show this question.</p>
      </div>
    </Dialog>
  )
}

function SampleWarnings({ big, onUnload, unloading, off }: Pick<BigStartProps, 'onUnload' | 'unloading' | 'off'> & { big: BigStart }) {
  const { model, memory, free, onDisk, held, agents, stops } = big
  return (
    <>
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
            <Button off={off} isPending={unloading?.isSaving ?? false} onPress={onUnload}>Unload</Button>
            <Refused what="Not unloaded.">{unloading?.refused}</Refused>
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
    </>
  )
}

function Warning({ warning, unload, off, returnTo }: { returnTo: ReturnTo; warning: MacWarning; unload: LiveStart['unload']; off: string | undefined }) {
  if (warning === 'unknown_size') return <Line icon="mac" title="Its size isn’t known.">Check the memory available before starting it.</Line>
  if ('short_of_memory' in warning) return <Line icon="mac" title="There may not be enough memory.">The files take {sizeInWords(warning.short_of_memory.size)}. This Mac has {sizeInWords(warning.short_of_memory.free)} free now.</Line>
  if ('big' in warning) return <Line icon="mac" title="This is a large model.">Its files take {sizeInWords(warning.big.size)}. This Mac has {sizeInWords(warning.big.memory)} of memory.</Line>
  if ('agents_work' in warning) return <Line icon="crew" title={counted(warning.agents_work.agents, 'agent at work', 'agents at work')}>Starting this model may slow their work.</Line>
  if ('little_left' in warning) return <Line icon="mac" title="Little memory may be left.">Close other models first if you can.</Line>
  if ('stops' in warning) return <Line icon="moon" title={warning.stops.name}>This model will stop. Its chats stay.</Line>
  const { name, engine, size, model } = warning.held
  return <div className="big-start-held">
    <Line icon="mac" color="prog" title={name}><Words>{engine}</Words> has it in memory{size === null ? '. Its size isn’t known' : ' (about ' + sizeInWords(size) + ')'}. Another program may be using it.</Line>
    {model !== undefined && <Goes returnTo={returnTo}><Button off={off} onPress={() => { unload(model) }}>Unload</Button></Goes>}
  </div>
}

export function StartModel({ model, onClose, onStarted }: { model: number; onClose: () => void; onStarted: () => void }) {
  const saving = useSend()
  const off = useNotNow()
  const { answer, problem } = useAnswer({ window: { chats: 'mac_models' } }, { parts: ['chats'] })
  const before = useSend()
  const unloading = useSend()
  const [warnings, setWarnings] = useState<MacWarning[]>()
  const row = answer?.models.find((one) => one.id === model)
  const refresh = () => {
    before.send({ window: { chats: { mac_before: { model } } } }, setWarnings)
  }
  const check = useEffectEvent(refresh)
  const unload = (held: number) => {
    unloading.send({ window: { chats: { mac_unload: { model: held } } } }, () => {
      setWarnings(undefined)
      refresh()
    })
  }
  useEffect(() => { check() }, [model])
  const checking = row && warnings ? undefined : before.refused ?? problem ?? (answer && !row ? 'The model is missing. Choose another model.' : 'Checking this Mac…')
  return <BeforeBigStart checking={checking} big={{ model: row?.name ?? '', program: row?.line ?? '', warnings: warnings ?? [], unload }} unloading={unloading} saving={saving} off={off} onClose={onClose} onStart={() => {
    saving.send({ window: { chats: { mac_start: { model } } } }, () => { onClose(); onStarted() })
  }} />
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
