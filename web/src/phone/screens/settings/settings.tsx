import { useState, type ReactNode } from 'react'
import { StatusMark } from '../../../icons/marks.tsx'
import { Portrait } from '../../../icons/portraits.tsx'
import { useClock } from '../../../parts/ago.tsx'
import { Words } from '../../../parts/long-words.tsx'
import { tellings, type Telling } from '../../../screens/preferences/telling.ts'
import { fonts } from '../../../theme/fonts.ts'
import type { Look } from '../../../theme/look.ts'
import { themes } from '../../../theme/palettes.ts'
import { Icon } from '../../../icons/icon.tsx'
import { atTime, things, type Around } from '../../around.ts'
import { Flip } from '../../parts/flip.tsx'
import { Goes } from '../../parts/goes.tsx'
import { Pick } from '../../parts/pick.tsx'
import { Big, Line } from '../../parts/press.tsx'
import { Back, Screen, Small } from '../../parts/screen.tsx'
import { Sheet } from '../../parts/sheet.tsx'
import { AWAY_FROM_YOUR_MAC, CLEARED, GOES_AT_ONCE, KEPT_FOR_EVER, LOST_PHONE, UNLOCKED } from '../../safety.ts'
import { sizeInWords } from '../../../screens/said/said.ts'
import { HowLong } from './how-long.tsx'
import './settings.css'

export interface PhonePrefs {
  /** Which notices this phone shows. */
  tell: Readonly<Record<Telling, boolean>>
  /** "Notices at night": quiet, or never quiet. */
  isQuiet: boolean
  /** When the night begins and ends, by the clock of this phone: "10:00 PM". */
  night: readonly [from: string, to: string]
  /** `null`: as on the Mac. */
  look: Look | null
  /** After so many days without a word from the Mac it clears its copy. `null`: never. */
  clearsAfter: number | null
  /** For so many seconds an answer waits before it goes. `null`: it goes at once. */
  answerWaits: number | null
}

export interface SettingsProps {
  around: Around
  /** What this phone is called on the Mac. */
  name: string
  /** Back to where it was opened. */
  back: string
  prefs: PhonePrefs
  onChange: (some: Partial<PhonePrefs>) => void
  /** Whether the iPhone lets Nonlinear show notices. Whoever hasn't been asked yet sees a button. */
  notices: 'unasked' | 'on' | 'off'
  /** Asks the iPhone. It has to ask in the very same press, or it asks nobody. */
  onAskIPhone: () => void
  /** How much is kept here, in bytes. */
  kept: number
  /** What the phone looks like if nothing else is chosen on it. */
  macLook: Look
}

const usual = tellings.filter((one) => one.usual)
const others = tellings.filter((one) => !one.usual)
type Open = 'others' | 'looks' | 'kept' | 'more' | 'off'

/** The settings of this phone. They count for this phone alone. */
export function Settings(props: SettingsProps) {
  const { around: { mac, owner }, name, back, prefs, onChange, notices, onAskIPhone, kept } = props
  const [open, setOpen] = useState<Open | null>(null)
  const last = useClock((now) => {
    const seconds = Math.max(0, Math.round((now - mac.at) / 1000))
    if (mac.is !== 'here') return `Last connected to your Mac ${atTime(mac.at, now)}`
    return seconds < 60 ? `Connected to your Mac ${String(seconds)} ${seconds === 1 ? 'second' : 'seconds'} ago` : 'Connected to your Mac'
  })
  const on = others.filter(({ id }) => prefs.tell[id]).length
  const tell = (id: Telling, isOn: boolean) => { onChange({ tell: { ...prefs.tell, [id]: isOn } }) }
  const flips = (some: readonly { id: Telling; name: string }[]) => <ul className="lines">{some.map(({ id, name: what }) => <li key={id}><Flip isOn={prefs.tell[id]} onChange={(now) => { tell(id, now) }}>{what}</Flip></li>)}</ul>
  const close = () => { setOpen(null) }
  return (
    <>
      <Screen label="This phone" head={<><Back to={back}>Back</Back><h1 className="settings-title">This phone</h1></>}>
        <div className="settings-of-phone">
          <div className="settings-me">
            <Portrait name={owner} owner size={44} silent />
            <span><strong><Words>{name}</Words></strong><span className="small">{last}</span></span>
            {mac.is === 'here' ? <StatusMark kind="done" name="Paired" size={23} /> : <Icon name={mac.is === 'offline' ? 'cloud' : mac.is === 'asleep' ? 'moon' : 'away'} size={23} color="mut" />}
          </div>
          <Box name="Phone notifications">
            {notices === 'unasked' && <Goes><div className="settings-ask"><p>Get notified when an agent needs you?</p><Big look="yes" onPress={onAskIPhone}>Yes, let my iPhone ask</Big></div></Goes>}
            {notices === 'off' && <p className="settings-ask">Notifications are off. Turn them on in your iPhone’s Settings under Notifications.</p>}
            {flips(usual)}
            <Line leads now={`${String(others.length)}, ${on === 0 ? 'all off' : on === others.length ? 'all on' : `${String(on)} on`}`} onPress={() => { setOpen('others') }}>Everything else</Line>
          </Box>
          <Box name="Notifications at night">
            <Flip
              isOn={prefs.isQuiet}
              onChange={(isQuiet) => { onChange({ isQuiet }) }}
              hint={prefs.isQuiet ? 'In the morning, you’ll see a count of pending notifications.' : 'No quiet hours.'}
            >
              {`Quiet from ${prefs.night[0]} to ${prefs.night[1]}`}
            </Flip>
          </Box>
          <Box name="This phone">
            <ul className="lines">
              <li><Line leads now={prefs.look === null ? 'Match my Mac' : (themes.find(({ id }) => id === prefs.look?.theme)?.name ?? 'Customize for this phone')} onPress={() => { setOpen('looks') }}>Appearance</Line></li>
              <li><Line leads now={sizeInWords(kept)} onPress={() => { setOpen('kept') }}>Data on this phone</Line></li>
              <li><Line leads onPress={() => { setOpen('off') }}>Disconnect this phone</Line></li>
            </ul>
          </Box>
        </div>
      </Screen>
      <Sheet title="Everything else" isOpen={open === 'others'} onClose={close} close="Done">{flips(others)}</Sheet>
      <Sheet title="Appearance" isOpen={open === 'looks'} onClose={close} close="Done"><Looks {...props} /></Sheet>
      <Sheet title="Data on this phone" isOpen={open === 'kept' || open === 'more'} onClose={close}>
        <Kept {...props} isMore={open === 'more'} onMore={() => { setOpen(open === 'more' ? 'kept' : 'more') }} />
      </Sheet>
      <Sheet title="Disconnect this phone" isOpen={open === 'off'} onClose={close} close={null} foot={<Big onPress={close}>Close</Big>}>
        <p className="between-text">To remove Nonlinear from this phone, cancel the phone on your Mac in Settings under Phones and other devices.</p>
        <p className="between-text">{UNLOCKED}</p>
        <p className="between-text">{LOST_PHONE}</p>
        <p className="between-text">{AWAY_FROM_YOUR_MAC}</p>
      </Sheet>
    </>
  )
}

function Box({ name, children }: { name: string; children: ReactNode }) {
  return <section className="settings-box"><h2>{name}</h2><div>{children}</div></section>
}

const modes = [{ id: 'light', name: 'Light' }, { id: 'dark', name: 'Dark' }, { id: 'mac', name: 'Match my iPhone' }] as const

/** As on the Mac, or something of its own. */
function Looks({ prefs: { look }, onChange, macLook }: SettingsProps) {
  const own = look ?? macLook
  const put = (some: Partial<Look>) => { onChange({ look: { ...own, ...some } }) }
  return (
    <>
      <Pick
        label="Appearance"
        choices={[{ id: 'mac', name: 'Match my Mac', note: 'If you change it there, it changes here too.' }, { id: 'own', name: 'Customize for this phone' }]}
        value={[look === null ? 'mac' : 'own']}
        onPick={(id, isOn) => { if (isOn) onChange({ look: id === 'own' ? macLook : null }) }}
      />
      {look !== null && (
        <>
          <Pick label="Colors" choices={themes.map(({ id, name }) => ({ id, name, group: 'Colors' }))} value={[look.theme]} onPick={(theme, isOn) => { if (isOn) put({ theme }) }} />
          <Pick label="Light or dark" choices={modes.map(({ id, name }) => ({ id, name, group: 'Light or dark' }))} value={[look.mode]} onPick={(mode, isOn) => { if (isOn) put({ mode: mode as Look['mode'] }) }} />
          <Pick label="Font" choices={fonts.map(({ id, name }) => ({ id, name, group: 'Font' }))} value={[look.font]} onPick={(font, isOn) => { if (isOn) put({ font }) }} />
        </>
      )}
    </>
  )
}

function Kept({ around: { waits }, prefs, onChange, kept, isMore, onMore }: SettingsProps & { isMore: boolean; onMore: () => void }) {
  return (
    <>
      <p className="between-text">Open and recently completed work: {sizeInWords(kept).replace(' ', '\u00a0')}.</p>
      <p className="between-text"><strong>{waits.length === 0 ? 'Nothing queued to send.' : `${things(waits.length)} ${waits.length === 1 ? 'waits' : 'wait'} to be sent.`}</strong> {CLEARED}</p>
      <Line leads={!isMore} now={isMore ? 'Less' : undefined} onPress={onMore}>More options</Line>
      {isMore && (
        <>
          <section className="settings-more">
            <h3>When disconnected from your Mac</h3>
            <Small>After this many days, your phone clears its copy but keeps unsent items.</Small>
            <HowLong label="When disconnected from your Mac" value={prefs.clearsAfter} usual={[7, 30, 90]} unit={['day', 'days']} never="Never" risk={KEPT_FOR_EVER} onPick={(clearsAfter) => { onChange({ clearsAfter }) }} />
          </section>
          <section className="settings-more">
            <h3>Time to undo sending a reply</h3>
            <HowLong label="Time to undo sending a reply" value={prefs.answerWaits} usual={[5, 10, 30]} unit={['second', 'seconds']} never="Not at all" risk={GOES_AT_ONCE} onPick={(answerWaits) => { onChange({ answerWaits }) }} />
          </section>
        </>
      )}
    </>
  )
}
