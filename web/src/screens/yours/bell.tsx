import { useEffect } from 'react'
import { capsFor } from '../../keys.ts'
import { IconButton } from '../../parts/button.tsx'
import { Keys } from '../../parts/keys.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuRule, MenuSection } from '../../parts/menu.tsx'
import { Popup } from '../../parts/popup.tsx'
import { Switch } from '../../parts/tick.tsx'
import { toast } from '../../parts/toast.tsx'
import { useAnswer, useNotNow, useSend } from '../../store/hooks.tsx'
import type { Bell } from '../../wire/Bell.ts'
import type { BellTarget } from '../../wire/BellTarget.ts'
import { useUndoing } from '../shell/undoing.tsx'
import './bell.css'

const levels = { everything: 'Everything', needs_me: 'When it needs me', nothing: 'Nothing' }
const always = 'Questions and anything in Waiting on you always come through.'

export function Notifications({ what, name, inProject }: { what: BellTarget; name: string; inProject?: boolean }) {
  const { answer, problem } = useAnswer({ window: { bell: what } }, { parts: ['prefs', 'trash'] })
  const undoing = useUndoing()
  const sending = useSend(undoing.sent)
  const away = useNotNow()
  useEffect(() => {
    if (sending.refused) toast({ text: 'Couldn’t change notifications.', note: sending.refused, wrong: true })
  }, [sending.refused])
  const off = away ?? problem ?? (answer === undefined ? 'Loading notifications…' : undefined)
  const label = `Tell me about ${name}`
  const button = (state: string, toggle?: () => void) => (
    <IconButton icon="bell" size={32} iconSize={18} off={off} data-bell="" data-chosen={answer && answer !== 'default' ? '' : undefined}
      label={`${label}, ${state}`} ref={(element) => {
        if (!element || !toggle || off !== undefined || sending.isSaving) return
        element.addEventListener('nonlinear:follow', toggle)
        return () => { element.removeEventListener('nonlinear:follow', toggle) }
      }} />
  )
  const noted = (events: number[] | undefined) => {
    if (events?.length) undoing.noted(events, 'issue' in what ? [what.issue] : [], 'Notifications')
  }
  if ('view' in what) {
    const { begins, finished } = typeof answer === 'object' ? answer.view : { begins: false, finished: false }
    const state = begins ? (finished ? 'New matches and completed issues' : 'New matches') : finished ? 'Completed issues' : 'Off'
    const change = (next: { begins: boolean; finished: boolean }) => {
      sending.send({ owner: { view_bell: { view: what.view, ...next } } }, noted)
    }
    return (
      <Popup label={label} width={370} button={button(state, () => { change({ begins: !begins, finished }) })}>
        <div className="view-bell">
          <strong><Words>{name}</Words></strong>
          <p>New matches appear in Inbox after a minute. Your own changes don’t count.</p>
          <Switch label="Tell me when an issue begins to fit" isSelected={begins} isReadOnly={sending.isSaving}
            onChange={(on) => { change({ begins: on, finished }) }} />
          <Switch label="Tell me when an issue is finished" isSelected={finished} isReadOnly={sending.isSaving}
            onChange={(on) => { change({ begins, finished: on }) }} />
        </div>
      </Popup>
    )
  }
  const issue = 'issue' in what
  const inherited = issue && inProject ? 'Use project settings' : 'Use Preferences'
  const level = typeof answer === 'string' && answer !== 'default' ? answer : null
  const change = (next: Extract<Bell, string>) => {
    sending.send({ owner: { follow: { what, level: next } } }, noted)
  }
  return (
    <Menu label={label} width={issue ? 330 : 344} button={button(level ? levels[level] : inherited, () => { change(level === 'everything' ? 'default' : 'everything') })}
      head={<><Words>{label}</Words><Keys press={capsFor('bell')} /></>}
      foot={issue ? 'Without a choice here, this issue uses its project’s setting, then Preferences.' : 'An issue’s own setting comes first.'}>
      <MenuSection<keyof typeof levels> label={label} value={level} onChange={change}>
        <MenuItem id="everything" note={issue ? 'Each comment, handoff, claim, and completion.' : 'Each new issue, comment, handoff, claim, and completion.'}>{levels.everything}</MenuItem>
        <MenuItem id="needs_me" note="When someone asks you a question, gets stuck, or needs your review.">{levels.needs_me}</MenuItem>
        <MenuItem id="nothing" note={always}>{levels.nothing}</MenuItem>
      </MenuSection>
      {level && <MenuRule />}
      {level && <MenuItem onAction={() => { change('default') }}>{inherited}</MenuItem>}
    </Menu>
  )
}
