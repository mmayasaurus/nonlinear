import { Fragment, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { Virtualizer } from 'react-aria-components/Virtualizer'
import { ListLayout } from '../../parts/list-layout.ts'
import { Title } from '../../parts/title.tsx'
import './find.css'
import { Button, IconButton } from '../../parts/button.tsx'
import { dayAt, inFull } from '../../parts/days.ts'
import { counted } from '../said/said.ts'
import { Dialog } from '../../parts/dialog.tsx'
import { Field } from '../../parts/field.tsx'
import { Refused } from '../../parts/refused.tsx'
import { SettingsLine } from '../../parts/settings.tsx'
import { Tick, TickBox } from '../../parts/tick.tsx'
import { useNotNow, useSend, useStore } from '../../store/hooks.tsx'
import type { BringPreview } from '../../wire/BringPreview.ts'
import type { Brought } from '../../wire/Brought.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { Goes } from './keeps-focus.tsx'
import { useNextPart } from './list.ts'
import { LIST_OP } from './props.ts'

const sources = [
  ['Claude', 'Choose the ZIP or JSON file from your data export.'],
  ['ChatGPT', 'Choose the export ZIP or its conversations file.'],
  ['Gemini', 'Try Gemini Apps activity in JSON. Check the preview for missing answers.'],
  ['DeepSeek', 'Choose the version 3 ZIP with the conversation index.'],
  ['On this Mac', 'Choose a Claude Code or Codex conversation in JSON Lines.'],
  ['A file or a text', 'Choose a text file or an export from another program.'],
] as const

/** Until the owner chooses, even a paste stays out of the saved drafts. */
export function useBringIn() {
  const button = useRef<HTMLButtonElement>(null)
  const doneButton = useRef<HTMLButtonElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [words, setWords] = useState('')
  const [pasted, setPasted] = useState<string | null>(null)
  const [preview, setPreview] = useState<BringPreview>()
  const [choices, setChoices] = useState<number[]>([])
  const [search, setSearch] = useState('')
  const find = useSend()
  const store = useStore()
  const from = preview?.talks.length ?? 0
  const total = preview?.total ?? 0
  const batch = preview?.batch
  const pageError = useNextPart(batch, from, total,
    (id) => store.call({ window: { chats: { bring_look: { words: null, more: [id, from] } } } }),
    (part) => {
      if (part) setPreview((current) => current?.batch === part.batch && current.talks.length === from
        ? { ...current, talks: current.talks.concat(part.talks) } : current)
    },
  )
  const [inWords, found] = useState<Set<number>>()
  const [keep, setKeep] = useState(false)
  const [result, setResult] = useState<Brought>()
  const [problem, setProblem] = useState<string>()
  const look = useSend()
  const bring = useSend()
  const forget = useSend()
  const undoing = useUndoing()
  const trash = useSend(undoing.sent)
  const off = useNotNow()
  const [moving, setMoving] = useState(false)
  const [moved, setMoved] = useState(0)
  const step = result ? 'result' : preview ? 'choose' : 'source'
  useLayoutEffect(() => {
    if (open) body.current?.focus()
  }, [step, open])
  const busy = (moving && !trash.refused) || look.isSaving || bring.isSaving || trash.isSaving || find.isSaving
  const back = () => {
    if (preview) forget.send({ window: { chats: { bring_forget: { batch: preview.batch } } } })
    look.forget()
    bring.forget()
    setPreview(undefined)
    setPasted(null)
    setChoices([])
    find.forget()
    found(undefined)
    setKeep(false)
  }
  const close = () => {
    if (busy) return
    back()
    setSearch('')
    setOpen(false)
    setResult(undefined)
    setMoving(false)
    setMoved(0)
    trash.forget()
    setProblem(undefined)
  }
  const read = (text: string | null) => {
    look.send({ window: { chats: { bring_look: { words: text } } } }, (answer) => {
      if (!answer) return
      setPasted(text)
      setPreview(answer)
      setChoices(answer.total === 1 ? [0] : [])
    })
  }
  const shown = useMemo(() => {
    const text = search.trim().toLowerCase()
    return preview?.talks.filter((one) => {
      if (inWords?.has(one.number)) return true
      return (one.name + ' ' + one.source).toLowerCase().includes(text)
    }) ?? []
  }, [preview, inWords, search])
  const chosen = new Set(choices)
  const all = shown.length > 0 && shown.every((one) => chosen.has(one.number))
  // Filtering doesn't uncheck choices the owner made on another search.
  const select = (has: (number: number) => boolean) => {
    const next = new Set(choices)
    for (const { number } of shown) {
      if (has(number)) next.add(number)
      else next.delete(number)
    }
    setChoices([...next].sort((a, b) => a - b))
  }
  // Resume with the first part whose reply hasn't arrived.
  const moveNext = () => {
    const part = result?.added.slice(moved, moved + 1000)
    if (!result || !part?.length || trash.isSaving) return
    trash.send({ owner: { trash: part.map((id) => ({ kind: 'chat', id: String(id) })) } }, (events) => {
      undoing.changed('The new copies are in Trash.', events ?? [], [])
      setMoved(moved + part.length)
      if (moved + part.length === result.added.length) setMoving(false)
    })
  }
  const next = useEffectEvent(moveNext)
  useEffect(() => {
    if (moving && !trash.refused && !trash.isSaving) next()
  }, [moving, moved, trash.refused, trash.isSaving])
  const trigger = (empty: boolean) => empty
    ? <Button ref={button} icon="folder" off={off} onPress={() => { setOpen(true) }}>Bring in conversations…</Button>
    : <IconButton ref={button} icon="folder" label="Bring in conversations…" framed size={34} off={off} onPress={() => { setOpen(true) }} />
  const dialog = open && <Dialog isOpen width={780} title={result ? 'Conversations' : preview ? 'Choose conversations' : 'Bring in conversations'} returnTo={() => button.current}
      sub="Only your copies come into Chats. The originals stay where they are." onClose={close} stays={busy || words.length > 0}
      actions={<Fragment key={step}>{result ? <>
        {result.added.length > moved && <Goes returnTo={() => doneButton.current}><Button isPending={moving && !trash.refused} off={off} onPress={() => {
          if (trash.refused) moveNext()
          else setMoving(true)
        }}>{trash.refused ? 'Continue moving copies to Trash' : 'Move new copies to Trash'}</Button></Goes>}
        <Button ref={doneButton} look="primary" onPress={close} isDisabled={busy}>Done</Button>
      </> : preview ? <>
        <Button onPress={back} off={busy ? 'Please wait.' : undefined}>Back</Button>
        <Button look="primary" isPending={bring.isSaving} isDisabled={find.isSaving || from < total} off={choices.length === 0 ? 'Choose a conversation first.' : off} onPress={() => {
          bring.send({ window: { chats: { bring_in: { batch: preview.batch, choices, keep } } } }, (done) => {
            if (!done) return
            setResult(done)
            setPreview(undefined)
            if (words === pasted) setWords('')
            store.askAgain(LIST_OP).catch(() => { setProblem('Couldn’t refresh Chats. Open Chats again.') })
          })
        }}>Bring in {String(choices.length)}</Button>
      </> : <>
        <Button onPress={close}>Cancel</Button>
        <Button look="primary" isPending={look.isSaving} off={words.trim() ? off : 'Paste a conversation first.'} onPress={() => { read(words) }}>Preview</Button>
      </>}</Fragment>}>
      <div key={step} ref={body} tabIndex={-1}>
      {result ? <div role="status">
        <p>{result.added.length} added, {result.extended} extended and {result.unchanged} already here or in Trash.</p>
        {result.different > 0 && <p>{result.different} differed from your copies. Your copies stayed as they were.</p>}
        {moved > 0 || trash.refused ? <p>{moved} in Trash. {result.added.length - moved} left to move.</p> : <p>Find them in All chats.</p>}
      </div> : preview ? <>
        <Field label="Find by title or source" value={search} isDisabled={busy} onChange={(value) => {
          setSearch(value)
          found(undefined)
          find.forget()
        }} />
        {search.trim() !== '' && <Button off={off} isPending={find.isSaving} isDisabled={bring.isSaving} onPress={() => {
          find.send({ window: { chats: { bring_find: { batch: preview.batch, words: search } } } }, (matches) => {
            if (matches) found(new Set(matches))
          })
        }}>Search messages too</Button>}
        <p role="status">{shown.length} of {total} shown. {from < total && !pageError && 'Searching the rest…'} {choices.length} selected.{inWords && ' Includes matches in messages.'}</p>
        <p>Each copy is read-only. If you already have it, only new messages are added.</p>
        {shown.length > 0 && <>
          <Tick label="Select all shown" isSelected={all} isDisabled={busy || from < total} onChange={(yes) => { select(() => yes) }} />
          <Virtualizer layout={ListLayout} layoutOptions={{ estimatedRowSize: 65 }} shouldObserveItemSize>
            <GridList aria-label="Conversations" className="bring-lines" items={shown} selectionMode="multiple" selectionBehavior="toggle"
              escapeKeyBehavior="none" selectedKeys={chosen} disabledKeys={busy ? shown.map((one) => one.number) : []}
              onSelectionChange={(keys) => { select((number) => keys === 'all' || keys.has(number)) }}>
              {(one) => <GridListItem id={one.number} textValue={one.name || one.source} className="chat-find-line">
                {({ isSelected }) => <>
                  <TickBox on={isSelected} />
                  <div className="find-words">
                    <span className="find-name"><Title>{one.name || one.source}</Title></span>
                    <span className="find-state">{[one.source, counted(one.length, 'message'), one.hidden > 0 && 'Possible keys hidden'].filter(Boolean).join(' · ')}</span>
                  </div>
                  <span className="find-when">{one.begun === null ? 'No date' : inFull(dayAt(one.begun))}</span>
                </>}
              </GridListItem>}
            </GridList>
          </Virtualizer>
        </>}
        {preview.other_answers > 0 && <p>{counted(preview.other_answers, 'other answer')} left out. Only the selected branch is shown.</p>}
        {preview.unreadable + preview.skipped > 0 && <p>{preview.unreadable} couldn’t be read. {counted(preview.skipped, 'other record')} left out.</p>}
        <Tick label="Use my time limit for these copies" isDisabled={busy} isSelected={keep} onChange={setKeep} />
        <p>{keep
          ? 'The time runs from the last message. Older copies can move to Trash at the next daily check.'
          : 'These copies stay until you move them to Trash.'}</p>
      </> : <>
        <ul className="settings-list">
          {sources.map(([name, detail]) => <SettingsLine key={name} name={name} state={detail}
            action={<Button aria-label={'Choose file for ' + name} isPending={look.isSaving} off={off} onPress={() => { read(null) }}>Choose file…</Button>} />)}
        </ul>
        <Field label="Or paste a conversation" lines={6} hint="Start each turn with You: or Assistant:." value={words} onChange={(value) => { look.changed(); setWords(value) }} />
      </>}
      <Refused what="Couldn’t finish.">{pageError ?? look.refused ?? find.refused ?? bring.refused ?? trash.refused ?? problem}</Refused>
      </div>
    </Dialog>
  return { trigger, dialog }
}
