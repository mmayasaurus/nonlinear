import { capsFor } from '../../keys.ts'
import { IconButton } from '../../parts/button.tsx'
import { Keys } from '../../parts/keys.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuRule, MenuSection } from '../../parts/menu.tsx'
import { Popup } from '../../parts/popup.tsx'
import { Switch } from '../../parts/tick.tsx'
import { useAnswer, useNotNow, useStore, useUnsaved } from '../../store/hooks.tsx'
import { choiceOf, notificationChoice } from '../../store/ops.ts'
import type { Bell } from '../../wire/Bell.ts'
import type { BellTarget } from '../../wire/BellTarget.ts'
import { useUndoing } from '../shell/undoing.tsx'
import './bell.css'

const levels = { everything: 'All activity', needs_me: 'Only when I’m needed', nothing: 'Mute' }
const always = 'You’ll still see questions and other items in Waiting on you.'

export function Notifications({ what, name, inProject }: { what: BellTarget; name: string; inProject?: boolean }) {
  const { answer: saved, problem } = useAnswer({ window: { bell: what } }, { parts: ['prefs', 'trash'] })
  const undoing = useUndoing()
  const store = useStore()
  const away = useNotNow()
  // Keep the last choice on screen until its read comes back. A refusal
  // goes to Not saved, where the owner can retry or let it go.
  const key = notificationChoice(what)
  let answer: Bell | undefined = saved
  for (const { op, needsYou } of useUnsaved()) {
    if (needsYou || typeof op !== 'object' || !('owner' in op) || typeof op.owner !== 'object') continue
    const { owner } = op
    if ('follow' in owner && choiceOf(op) === key) answer = owner.follow.level
    if ('view' in what && 'view_bell' in owner && owner.view_bell.view === what.view) {
      const current = typeof answer === 'object' ? answer.view : undefined
      const begins = owner.view_bell.begins ?? current?.begins ?? false
      const finished = owner.view_bell.finished ?? current?.finished ?? false
      answer = begins || finished ? { view: { begins, finished } } : 'default'
    }
  }
  const off = away ?? problem ?? (answer === undefined ? 'Loading notifications…' : undefined)
  const label = `Notifications for ${name}`
  const button = (state: string, toggle?: () => void) => (
    <IconButton icon="bell" size={32} iconSize={18} off={off} data-bell="" data-chosen={answer && answer !== 'default' ? '' : undefined}
      label={`${label}, ${state}`} ref={(element) => {
        if (!element || !toggle || off !== undefined) return
        element.addEventListener('nonlinear:follow', toggle)
        return () => { element.removeEventListener('nonlinear:follow', toggle) }
      }} />
  )
  const noted = (events: number[] | undefined) => {
    if (events?.length) undoing.noted(events, 'issue' in what ? [what.issue] : [], 'Notifications')
  }
  if ('view' in what) {
    const { begins, finished } = typeof answer === 'object' ? answer.view : { begins: false, finished: false }
    const state = begins ? (finished ? 'Issues added to this view and completed issues' : 'Issues added to this view') : finished ? 'Completed issues' : 'Off'
    const change = (next: { begins: boolean } | { finished: boolean }) => {
      undoing.sent(store.send({ owner: { view_bell: { view: what.view, ...next } } }, noted).answer)
    }
    return (
      <Popup label={label} width={370} button={button(state, () => { change({ begins: !begins }) })}>
        <div className="view-bell">
          <strong><Words>{name}</Words></strong>
          <p>You’ll see a notification in your Inbox if an issue stays in this view for a minute. Your own changes won’t trigger notifications.</p>
          <Switch label="Notify me when an issue appears" isSelected={begins}
            onChange={(on) => { change({ begins: on }) }} />
          <Switch label="Notify me when an issue is completed" isSelected={finished}
            onChange={(on) => { change({ finished: on }) }} />
        </div>
      </Popup>
    )
  }
  const issue = 'issue' in what
  const inherited = issue && inProject ? 'Use the project’s notification setting' : 'Use notification defaults'
  const level = typeof answer === 'string' && answer !== 'default' ? answer : null
  const change = (next: Extract<Bell, string>) => {
    undoing.sent(store.send({ owner: { follow: { what, level: next } } }, noted).answer)
  }
  return (
    <Menu label={label} width={issue ? 330 : 344} button={button(level ? levels[level] : inherited, () => { change(level === 'everything' ? 'default' : 'everything') })}
      head={<><Words>{label}</Words><Keys press={capsFor('bell')} /></>}
      foot={issue ? 'By default, this issue uses the project’s notification setting. If none is set, it uses your preferences.' : 'Individual issue settings override this setting.'}>
      <MenuSection<keyof typeof levels> label={label} value={level} onChange={change}>
        <MenuItem id="everything" note={issue ? 'Comments, handoffs, claims, and completed issues.' : 'New issues, comments, handoffs, claims, and completed issues.'}>{levels.everything}</MenuItem>
        <MenuItem id="needs_me" note="Questions, stuck agents, and work that needs your review.">{levels.needs_me}</MenuItem>
        <MenuItem id="nothing" note={always}>{levels.nothing}</MenuItem>
      </MenuSection>
      {level && <MenuRule />}
      {level && <MenuItem onAction={() => { change('default') }}>{inherited}</MenuItem>}
    </Menu>
  )
}
