import { useState } from 'react'
import { Icon } from '../../../icons/icon.tsx'
import { StatusMark } from '../../../icons/marks.tsx'
import { useClock } from '../../../parts/ago.tsx'
import { MayBeOff } from '../../../parts/button.tsx'
import { useNextLine } from '../../../parts/lines.ts'
import { Words } from '../../../parts/long-words.tsx'
import { Refused } from '../../../parts/refused.tsx'
import { atTime, nameOfWaits, things, type MacNow, type Waits } from '../../around.ts'
import { Goes } from '../../parts/goes.tsx'
import { Big, Say } from '../../parts/press.tsx'
import { Sheet } from '../../parts/sheet.tsx'
import { Small } from '../../parts/screen.tsx'
import { betweenWords } from './words.ts'

/** Above the tabs, where the thumb is: something is between the phone and the Mac, and what waits
    because of it. A press says more. While the Mac is there it shows nothing, unless the Mac said
    no to something. */
export function Band({ mac, waits }: { mac: MacNow; waits: readonly Waits[] }) {
  const [isOpen, setOpen] = useState(false)
  // By the clock, because "at 6:52 PM" becomes "yesterday at 6:52 PM".
  const between = betweenWords(mac, waits.length, useClock((now) => now - (now % 60_000)))
  const refused = waits.filter((one) => one.refused !== undefined).length
  const isNo = between === null && refused > 0
  const bar = between ?? (isNo
    ? { icon: 'blocked' as const, title: `Your Mac didn’t accept ${things(refused)}`, more: 'See why' }
    : null)
  const close = () => { setOpen(false) }
  return (
    <div role="status">
      {bar && (
        <Goes><MayBeOff className="band" onPress={() => { setOpen(true) }}>
          <Icon name={bar.icon} size={24} color={isNo ? 'stuck' : 'acc'} />
          <span className="band-words"><strong><Words>{bar.title}</Words></strong><span>{bar.more}</span></span>
          <Icon name="chevron" size={19} />
        </MayBeOff></Goes>
      )}
      <Sheet title={between?.head ?? 'Your Mac didn’t accept this'} isOpen={isOpen && bar !== null} onClose={close} close={null} foot={<Big onPress={close}>Close</Big>}>
        {between && (
          <>
            <p className="between-text">{between.text}</p>
            <Marked name="Available now" lines={between.works} isNow />
            <Marked name="Available later" lines={between.later} />
          </>
        )}
        <AllWaits waits={between ? waits : waits.filter((one) => one.refused !== undefined)} mac={mac} />
        {between && between.foot !== '' && <Small>{between.foot}</Small>}
      </Sheet>
    </div>
  )
}

function Marked({ name, lines, isNow = false }: { name: string; lines: readonly string[]; isNow?: boolean }) {
  return (
    <section className="marked">
      <h3>{name}</h3>
      <ul>
        {lines.map((line) => (
          <li key={line}>{isNow ? <StatusMark kind="done" size={20} silent /> : <Icon name="away" size={20} color="mut" />}<span>{line}</span></li>
        ))}
      </ul>
    </section>
  )
}

/** Everything that was done here and isn't done on the Mac, each with a way to take it back as
    long as that is sure. */
export function AllWaits({ waits, mac }: { waits: readonly Waits[]; mac: MacNow }) {
  const lines = useNextLine()
  if (waits.length === 0) return null
  const [how, one] = mac.is === 'here' ? ['weren’t accepted', 'wasn’t accepted'] : mac.is === 'asleep' ? ['are waiting for your Mac', 'is waiting for your Mac'] : ['wait to be sent', 'waits to be sent']
  return (
    <section className="marked">
      <h3>{things(waits.length)} {waits.length === 1 ? one : how}</h3>
      <ul ref={lines} className="all-waits">
        {waits.map((it) => <OneWaits key={it.id} one={it} mac={mac} />)}
      </ul>
    </section>
  )
}

function OneWaits({ one, mac }: { one: Waits; mac: MacNow }) {
  const at = useClock((now) => atTime(one.at, now))
  const name = nameOfWaits(one)
  const isNo = one.refused !== undefined
  return (
    <li data-key={one.id}>
      <Icon name={isNo ? 'blocked' : 'away'} size={22} color={isNo ? 'stuck' : 'acc'} />
      <div className="all-waits-words">
        <strong><Words>{name}</Words></strong>
        <p><Words>{`${one.issue === null ? '' : `${one.issue}: `}“${one.says}”`}</Words></p>
        {!isNo && one.takeBack === undefined && mac.is === 'asleep' && <p className="small">Sent {at}</p>}
        {isNo && <Refused what="Not accepted.">{one.refused}</Refused>}
        {(one.again ?? one.letGo) && (
          <div className="all-waits-acts">
            {one.again && <Goes><Say isStrong label={`Try again: ${name}`} onPress={one.again}>Try again</Say></Goes>}
            {one.letGo && <Goes><Say label={`Discard: ${name}`} onPress={one.letGo}>Discard</Say></Goes>}
          </div>
        )}
      </div>
      {!isNo && one.takeBack && <Goes><Say isStrong label={`Undo: ${name}`} onPress={one.takeBack}>Undo</Say></Goes>}
    </li>
  )
}
