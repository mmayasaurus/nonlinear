import { useEffect, useEffectEvent, useState, type RefObject } from 'react'
import { When } from '../../parts/ago.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Refused } from '../../parts/refused.tsx'
import type { ChatHandoff } from '../../wire/ChatHandoff.ts'
import type { HandoffLine } from '../../wire/HandoffLine.ts'
import { About } from '../said/about.tsx'
import type { ChatProps } from './props.ts'
import { isBusy } from './words.ts'
import './handoff.css'

export function StaysHere() {
  return <span>You stay in the same chat. The agent continues from a handoff. <About what="What’s a handoff?">A short document the agent writes for itself: what you asked for, what was decided, what’s done and what’s next. You can read and change it.</About></span>
}

export function Boundary({ at, open }: { at: number; open: () => void }) {
  return <div className="chat-boundary">
    <div className="chat-day">
      <span>Context refreshed at <When at={at} form="time" /></span> ·
      <Button look="text" size="snug" onPress={open}>Handoff</Button>
    </div>
    <StaysHere />
  </div>
}

interface Here extends Pick<ChatProps, 'page' | 'writing' | 'does' | 'saving' | 'off'> {
  box: RefObject<HTMLDivElement | null>
  reveal: (one: HTMLElement) => void
}

export function useHandoff({ page, does, saving, writing, off, box, reveal }: Here) {
  const [opened, open] = useState<number>()
  const [hidden, hide] = useState<number>()
  const [target, follow] = useState<number>()
  const correction = writing.drafts['handoff correction']
  const putAway = useEffectEvent(() => {
    if (correction && page.said.some((s) => String(s.id) === correction.from && s.handoff?.corrections.includes(correction.text))) {
      writing.putAway('handoff correction', correction.text)
    }
  })
  useEffect(() => { putAway() }, [page.said, correction])
  const job = page.refresh
  const preview = job?.stage === 'review' ? job : undefined
  const selected = preview && preview.note !== hidden ? preview.note : opened
  const document = selected === preview?.note ? preview?.handoff : page.said.find((s) => s.id === selected)?.handoff
  const latest = page.said.at(-1)?.id
  const savingNow = saving?.refresh?.isSaving
  const why = off ?? (savingNow || job ? 'A refresh is already in progress.' :
    isBusy(page.chat) || page.chat.has_open_ask || page.chat.work?.asking ? 'Wait for the answer or question to finish.' :
      !latest ? 'Send a message first.' : undefined)
  const locate = useEffectEvent(() => {
    const one = box.current?.querySelector<HTMLElement>(`[data-said="${String(target)}"]`)
    if (one) {
      reveal(one)
      one.tabIndex = -1
      one.focus({ preventScroll: true })
      queueMicrotask(() => { follow(undefined) })
    } else if (page.more && !saving?.older?.refused && !saving?.older?.isSaving && !off) does.onOlder()
  })
  useEffect(() => { if (target !== undefined) locate() }, [target, page.said, saving?.older?.isSaving, off])
  const close = () => { open(undefined); hide(preview?.note) }
  const press = does.onRefresh
  return {
    open, off: why, now: () => { if (latest) press?.(latest, 'now') },
    notice: <>
      {job && <div className="chat-refresh" role="status">
        {job.stage === 'review'
          ? <Button size="snug" look="text" onPress={() => { hide(undefined) }}>Review handoff</Button>
          : job.stage === 'waiting' ? (isBusy(page.chat) ? 'Refreshes context after this answer' : 'Refreshes context when the chat is quiet')
            : job.stage === 'writing' ? 'Writing a handoff…' : 'Refreshing context…'}
        <Button size="snug" look="text" off={off} onPress={() => { press?.(job.note, 'skip') }}>Not now</Button>
      </div>}
      <Refused what="Context unchanged.">{saving?.refresh?.refused}</Refused>
    </>,
    panel: selected && document && <Panel key={selected} note={selected} handoff={document}
      preview={preview?.note === selected} editable={page.boundary === selected && !job}
      {...{ writing, saving, does, off, close, follow, page }} />,
  }
}

interface PanelProps extends Pick<Here, 'page' | 'writing' | 'does' | 'saving' | 'off'> {
  note: number
  handoff: ChatHandoff
  preview: boolean
  editable: boolean
  close: () => void
  follow: (id: number) => void
}

function Panel({ note, handoff: h, preview, editable, close, follow, writing, page, does, off, saving }: PanelProps) {
  const name = 'handoff correction'
  const draft = writing.drafts[name]
  const [editing, edit] = useState(draft?.from === String(note))
  const words = editing ? draft?.text ?? '' : ''
  const show = ({ text, source }: HandoffLine, i: number) => {
    const at = page.said.find((s) => s.id === source)?.at
    return <p key={i}><Words>{text}</Words>{' '}
      <Button size="tiny" look="text" onPress={(event) => { const pane = event.target.closest('aside'); if (pane && getComputedStyle(pane).position === 'absolute') close(); follow(source) }}>
        {at === undefined ? 'Show message' : <><span className="unseen">Show message at </span><When at={at} form="time" /></>}
      </Button>
    </p>
  }
  const save = () => {
    does.onRefresh?.(note, preview ? { accept: words } : { correct: { revision: h.corrections.length, words } }, () => {
      if (words && !preview) writing.putAway(name, words)
      edit(false)
      close()
    })
  }
  return <aside className="chat-handoff" aria-label="Handoff">
    <header>
      <strong>Handoff</strong>
      {(preview || editable) && !editing && <Button size="snug" look="quiet" icon="write" onPress={() => { edit(true) }}>Edit</Button>}
      <IconButton size={26} icon="close" label="Close handoff" onPress={close} />
    </header>
    <div>
      <h3>What you asked for</h3>
      {h.requests.map(show)}
      <h3>From the agent</h3>
      {([['Why', h.aim], ['Decided', h.decisions], ['Done', h.done], ['What didn’t work', h.failed], ['Open', h.open], ['Next', h.next]] as const)
        .map(([label, line]) => <section key={label}><h4>{label}</h4>{show(line, 0)}</section>)}
      <div className="handoff-added">
        <h3>Added by Nonlinear</h3>
        {h.added.map(show)}
      </div>
      {h.corrections.length > 0 && <h3>Your corrections</h3>}
      {h.corrections.map((text, i) => <p key={i}><Words>{text}</Words></p>)}
      {editing && draft && draft.from !== String(note) && <p>This draft is from an earlier handoff. Check it before saving.</p>}
      {editing && (preview || editable) && <Field label="Your correction" lines={3} value={words}
        hint={preview ? 'Your correction takes priority.' : 'Goes with your next message.'}
        onChange={(text) => { writing.write(name, text, String(note)) }} />}
    </div>
    {editable && !editing && page.can_go_back && <footer>
      <Button look="quiet" size="snug" off={off} onPress={() => {
        does.onRefresh?.(page.said.at(-1)?.id ?? note, { go_back: { boundary: note } }, close)
      }}>Go on with the old conversation</Button>
      <small>Later messages stay in a separate chat.</small>
    </footer>}
    {(preview || (editable && editing)) && <footer>
      <Button size="snug" look="primary" off={off ?? (!preview && !words.trim() ? 'Write your correction first.' : undefined)}
        isPending={saving?.refresh?.isSaving ?? false} onPress={save}>{preview ? 'Refresh context now' : 'Save correction'}</Button>
      {preview && <Button look="quiet" size="snug" off={off} onPress={() => { does.onRefresh?.(note, 'skip') }}>Not now</Button>}
    </footer>}
  </aside>
}
