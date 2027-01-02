import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Tooltip, TooltipTrigger } from 'react-aria-components/Tooltip'
import { Dialog } from '../../parts/dialog.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { isGoneFrom } from './conversation.tsx'
import { Goes } from './keeps-focus.tsx'
import { When } from '../../parts/ago.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { LongList } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Refused } from '../../parts/refused.tsx'
import type { ChatHandoff } from '../../wire/ChatHandoff.ts'
import type { HandoffLine } from '../../wire/HandoffLine.ts'
import { About } from '../said/about.tsx'
import type { ChatProps } from './props.ts'
import { isBusy } from './words.ts'
import './handoff.css'

export function StaysHere() {
  return <span>You stay in the same chat. The agent continues from a handoff. <About what="What’s a handoff?">The agent summarizes what you asked for, what was decided, what’s done and what’s next. You can read the handoff and add corrections.</About></span>
}

const restoreLabel = 'Restore previous context'
const moves = 'Messages since the refresh move to a separate chat.'

export function Boundary({ at, open, restore }: { at: number; open: () => void; restore?: (() => void) | undefined }) {
  const [confirm, ask] = useState(false)
  const arrow = useRef<HTMLButtonElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  return <div className="chat-boundary">
    <div className="chat-day">
      <span>Context refreshed at <When at={at} form="time" /></span> ·
      <Button look="text" size="snug" ref={button} label="Handoff, show details" onPress={open}>Handoff</Button>
      {restore && <Goes returnTo={() => button.current}>
        <TooltipTrigger delay={250} closeDelay={0}>
          <IconButton ref={arrow} icon="undo" size={26} label={restoreLabel} onPress={() => { ask(true) }} />
          <Tooltip className="off-why" placement="bottom" offset={7}>{restoreLabel}</Tooltip>
        </TooltipTrigger>
        {confirm && <Dialog isOpen title={restoreLabel} onClose={() => { ask(false) }} returnTo={() => arrow.current ?? button.current}
          actions={<Button look="primary" onPress={() => { ask(false); restore() }}>{restoreLabel}</Button>}>
          <p>{moves}</p>
        </Dialog>}
      </Goes>}
    </div>
    <StaysHere />
  </div>
}

interface Here extends Pick<ChatProps, 'page' | 'writing' | 'does' | 'saving' | 'off'> {
  drop: (name: string) => void
  returnTo: ReturnTo
  box: RefObject<HTMLDivElement | null>
  reveal: (one: HTMLElement) => void
}

export function useHandoff({ page, does, saving, writing, drop, off, box, reveal, returnTo }: Here) {
  const review = useRef<HTMLButtonElement>(null)
  const [opened, open] = useState<number>()
  const [hidden, hide] = useState<number>()
  const [target, follow] = useState<number>()
  const correction = writing.drafts['handoff correction']
  const putAway = useEffectEvent(() => {
    if (correction && page.said.some((s) => String(s.id) === correction.from && s.handoff?.corrections.includes(correction.text))) {
      writing.putAway('handoff correction', correction.text, correction.from)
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
    isBusy(page.chat) || page.chat.has_open_ask || page.chat.work?.asking ? 'Wait for the reply to finish or answer the pending question.' :
      !latest ? 'Send a message first.' : undefined)
  const locate = useEffectEvent(() => {
    const one = box.current?.querySelector<HTMLElement>(`[data-said="${String(target)}"]`)
    if (one) {
      reveal(one)
      one.tabIndex = -1
      one.focus({ preventScroll: true })
      queueMicrotask(() => { follow(undefined) })
    } else if (!page.more || saving?.older?.refused) {
      if (target !== undefined && isGoneFrom(page, target)) does.onMissing?.(target)
      queueMicrotask(() => { follow(undefined) })
    } else if (!saving?.older?.isSaving && !off) does.onOlder()
  })
  useEffect(() => { if (target !== undefined) locate() }, [target, page.said, page.more, saving?.older?.isSaving, saving?.older?.refused, off])
  const close = () => { open(undefined); hide(preview?.note) }
  const press = does.onRefresh
  const boundary = page.boundary
  const restore = page.can_go_back && boundary && latest && !why && press
    ? () => { press(latest, { go_back: { boundary } }, close) } : undefined
  const showing = !!selected && !!document
  return {
    restore, open, goTo: follow, off: why, now: () => { if (latest) press?.(latest, 'now') },
    notice: <>
      {job && <Goes returnTo={returnTo}><div className="chat-refresh" role="status">
        {job.stage === 'review'
          ? <Button ref={review} size="snug" look="text" onPress={() => { hide(undefined) }}>Review handoff</Button>
          : job.stage === 'waiting' ? (isBusy(page.chat) ? 'Context refresh pending until this reply finishes.' : 'Waiting for activity in this chat to finish before refreshing context.')
            : job.stage === 'writing' ? 'Writing a handoff…' : 'Refreshing context…'}
        <Button size="snug" look="text" off={off} onPress={() => { press?.(job.note, 'skip') }}>Not now</Button>
      </div></Goes>}
      {correction && !showing && job?.stage !== 'taking' && <Goes returnTo={returnTo}><div className="chat-refresh">
        <span>Unsent correction · <Words>{correction.text}</Words></span>
        <Button size="snug" look="quiet" onPress={() => { drop('handoff correction') }}>Discard</Button>
      </div></Goes>}
      {!showing && <Refused what="Context unchanged.">{saving?.refresh?.refused}</Refused>}
    </>,
    panel: selected && document && <Panel key={selected} note={selected} handoff={document}
      preview={preview?.note === selected} editable={page.boundary === selected && !job}
      returnTo={() => box.current?.querySelector<HTMLElement>(`[data-said="${String(selected)}"] .chat-boundary button`) ?? review.current ?? returnTo()}
      {...{ writing, drop, saving, does, off, close, follow, page, restore }} />,
  }
}

interface PanelProps extends Pick<Here, 'page' | 'writing' | 'drop' | 'does' | 'saving' | 'off'> {
  returnTo: ReturnTo
  restore: (() => void) | undefined
  note: number
  handoff: ChatHandoff
  preview: boolean
  editable: boolean
  close: () => void
  follow: (id: number) => void
}

function Panel({ note, handoff: h, preview, editable, close, follow, writing, drop, page, does, off, saving, returnTo, restore }: PanelProps) {
  const pane = useGoesAway<HTMLElement>(returnTo)
  const add = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const name = 'handoff correction'
  const draft = writing.drafts[name]
  const [adding, edit] = useState(false)
  const editing = adding || draft?.from === String(note)
  const focusEdit = useRef(false)
  useLayoutEffect(() => {
    if (editing && focusEdit.current) {
      input.current?.focus()
      focusEdit.current = false
    }
  }, [editing])
  const words = editing ? draft?.text ?? '' : ''
  const show = ({ text, source }: HandoffLine, i: number) => {
    const at = page.said.find((s) => s.id === source)?.at
    return <p key={i} data-key={i}><Words>{text}</Words>{' '}
      <Button size="tiny" look="text" onPress={(event) => { const pane = event.target.closest('aside'); if (pane && getComputedStyle(pane).position === 'absolute') close(); follow(source) }}>
        {at === undefined ? 'Show message' : <><span className="unseen">Show message at </span><When at={at} form="time" /></>}
      </Button>
    </p>
  }
  const lines = (label: string, rows: HandoffLine[], latestFirst = false) => (
    <LongList label={label} rows={rows.map((line, id) => ({ line, id }))} first={10}
      keep={({ id }) => latestFirst && rows.length > 10 && id === rows.length - 1}>
      {(shown) => shown.map(({ line, id }) => show(line, id))}
    </LongList>
  )
  const save = () => {
    does.onRefresh?.(note, preview ? { accept: words } : { correct: { revision: h.corrections.length, words } }, () => {
      if (words && !preview) writing.putAway(name, words, String(note))
      edit(false)
      close()
    })
  }
  return <aside ref={pane} className="chat-handoff" aria-label="Handoff">
    <header>
      <strong>Handoff</strong>
      {(preview || editable) && !editing && <Button size="snug" look="quiet" icon="write" ref={add} onPress={() => { focusEdit.current = true; edit(true) }}>Add a correction</Button>}
      <IconButton size={26} icon="close" label="Close handoff" onPress={close} />
    </header>
    <div>
      <h3>What you asked for</h3>
      {lines('What you asked for', h.requests, true)}
      <h3>From the agent</h3>
      {([['Why', h.aim], ['Decided', h.decisions], ['Done', h.done], ['What didn’t work', h.failed], ['Still open', h.open], ['Next', h.next]] as const)
        .map(([label, line]) => <section key={label}><h4>{label}</h4>{show(line, 0)}</section>)}
      <div className="handoff-added">
        <h3>Added by Nonlinear</h3>
        {lines('Added by Nonlinear', h.added)}
      </div>
      {h.corrections.length > 0 && <>
        <h3>Your corrections</h3>
        <LongList label="Your corrections" rows={h.corrections.map((text, id) => ({ text, id })).reverse()} first={10}>
          {(shown) => shown.map(({ text, id }) => <p key={id} data-key={id}><Words>{text}</Words></p>)}
        </LongList>
      </>}
      {editing && draft && draft.from !== String(note) && <p>This draft is from an earlier handoff. Check it before saving.</p>}
      {editing && (preview || editable) && <Field inputRef={input} label="Your correction" lines={3} value={words}
        hint={preview ? 'Your correction takes priority.' : 'Your correction goes with your next message.'}
        onChange={(text) => {
          edit(true)
          if (text) writing.write(name, text, String(note), 'message')
          else writing.throwAway(name)
        }} />}
    </div>
    {saving?.refresh?.refused && <footer><Refused what="Context unchanged.">{saving.refresh.refused}</Refused></footer>}
    {saving?.older?.refused && <footer><Refused what="Not shown.">{saving.older.refused}</Refused></footer>}
    {editable && !editing && restore && <Goes returnTo={() => add.current ?? returnTo()}><footer>
      <Button look="quiet" size="snug" onPress={restore}>{restoreLabel}</Button>
      <small>{moves}</small>
    </footer></Goes>}
    {(preview || (editable && editing)) && <footer>
      <Button size="snug" look="primary" off={off ?? (!preview && !words.trim() ? 'Write your correction first.' : undefined)}
        isPending={saving?.refresh?.isSaving ?? false} onPress={save}>{preview ? 'Refresh context now' : 'Save correction'}</Button>
      {editing && <Goes returnTo={() => add.current ?? returnTo()}>
        <Button look="quiet" size="snug" onPress={() => { if (draft) drop(name); edit(false) }}>{draft ? 'Discard' : 'Cancel'}</Button>
      </Goes>}
      {preview && <Button look="quiet" size="snug" off={off} onPress={() => { does.onRefresh?.(note, 'skip') }}>Not now</Button>}
    </footer>}
  </aside>
}
