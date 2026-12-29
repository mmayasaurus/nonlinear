import { useEffect, useRef, useState, type ReactNode } from 'react'
import { MenuItem } from '../parts/menu.tsx'
import { IconButton } from '../parts/button.tsx'
import { draftAfter, restAfter, type Draft, type Sending } from '../parts/drafts.ts'
import { LinksProvider } from '../parts/link.tsx'
import { toast, Toasts } from '../parts/toast.tsx'
import { BeforeBigStart } from '../screens/chats/big-start.tsx'
import { Chat } from '../screens/chats/chat.tsx'
import { Chats, sayTrashed } from '../screens/chats/chats.tsx'
import { MacModel } from '../screens/chats/mac-model.tsx'
import type { ChatDoes, ChatPlaceOfNo, ChatWriting, GoingAlong } from '../screens/chats/props.ts'
import { WORDS } from '../screens/chats/props.ts'
import { changed } from '../screens/chats/wish.ts'
import { withNews } from '../screens/chats/words.ts'
import { hasWords } from '../parts/plain.ts'
import { useLook } from '../theme/look.ts'
import type { ChatPage } from '../wire/ChatPage.ts'
import type { ChatRow } from '../wire/ChatRow.ts'
import type { ChatSaid } from '../wire/ChatSaid.ts'
import type { ModelView } from '../wire/ModelView.ts'
import type { Tuning } from '../wire/Tuning.ts'
import { asked as look } from './asked.ts'
import { accounts, away, big, models as allModels, more, picture, samples, setup, type Sample } from './chats-samples.ts'
import './chats.css'

const asked = new URLSearchParams(window.location.search)
const say = (text: string) => { toast({ text }) }

/** What the page was asked to do, as a test reads it: `window.did`. */
function did(what: string, given?: unknown) {
  const there = window as unknown as { did?: unknown[] }
  there.did = [...(there.did ?? []), given === undefined ? what : [what, given]]
}

interface Answers { key?: string; yes: () => void; no: (why: string) => void; letGo?: () => void }
const waiting: Answers[] = []
/** A server that isn't there. It says yes at once. With `&wait=1` it says nothing until it is told
    to: `gallery-answer` without words is a yes, and with words those are its no. `gallery-answer-last`
    says yes to what was asked last. `gallery-let-go`:
    somebody pressed "Let it go" in the list of what isn't saved, so no answer ever comes. */
function ask(answers: Answers) {
  if (asked.has('wait')) waiting.push(answers)
  else answers.yes()
}
window.addEventListener('gallery-answer', (event) => {
  const no = (event as CustomEvent<string | null>).detail ?? ''
  const one = waiting.shift()
  if (no === '') one?.yes()
  else one?.no(no)
})

window.addEventListener('gallery-answer-last', () => {
  const key = waiting.at(-1)?.key
  // Even when the last call answers first, it can't pass an earlier one of the same thing.
  const at = key === undefined ? -1 : waiting.findIndex((one) => one.key === key)
  waiting.splice(at, 1)[0]?.yes()
})
window.addEventListener('gallery-let-go', () => { waiting.shift()?.letGo?.() })

/** With `&late=1` the yes comes first, and the chat as it is then only a moment later. */
const LATE = 100
function thenFresh(shows: () => void) {
  if (asked.has('late')) setTimeout(shows, LATE)
  else shows()
}

const quiet: Sending = { isSaving: false, refused: undefined }

/** One made-up chat, as the store of the window would have it. */
interface Kept {
  page: ChatPage
  drafts: Record<string, Draft>
  files: readonly GoingAlong[]
  saving: Partial<Record<ChatPlaceOfNo, Sending>>
  /** For `&two=1`: what is on its way in the second window, and how the chat was set when that
      window heard of it last. */
  second: Partial<Record<ChatPlaceOfNo, Sending>>
  known?: ChatPage | undefined
  sample: Sample
  /** The last piece of the answer that is coming. */
  piece: number
}
const keep = (sample: Sample): Kept => ({
  page: sample.page,
  drafts: sample.typed === undefined ? {} : { [WORDS]: { from: '', text: sample.typed } },
  files: sample.files ?? [], saving: {}, second: {}, known: asked.has('two') ? sample.page : undefined, sample, piece: 0,
})

const NOT_NOW = 'Not while Nonlinear doesn’t answer'

/** Chats with made-up models: `gallery.html?only=chats`. After the # stands what is open:
    `#chats` nothing yet, `#chats/second` one chat by its name in `chats-samples.ts`,
    `#chats/runs+phone,letter+stuck` two beside each other and two below them, `#alone/second` a
    window of its own, `#mac` the settings of a model on this Mac, `#big` the question before a big
    one starts. More: `&none=1` (no models), `&off=1`, `&plain=1` (only what the server says
    today), `&tabs=1` (as where chats have tabs), and `&wait=1`. While an answer is written, `gallery-words`
    brings more of it and `gallery-end` ends it. `gallery-comes` brings an answer that is whole
    already, and `gallery-off` is the moment in which Nonlinear stops answering, and `gallery-on` the one in which it is back. With
    `gallery-chat-goes` and `gallery-model-goes` another window takes one away, by its number. What
    was asked is in `window.did`. `&two=1` shows the chat in a second window, too. That one knows
    how the chat was set at first, with `gallery-knows` how it is at that moment, and with
    `gallery-hears` all that comes. With `&late=1` a
    yes is here before the chat as it is then. */
export function ChatScreens() {
  const [place, setPlace] = useState(() => window.location.hash.slice(1))
  useLook(look())
  useEffect(() => {
    const onGo = () => { setPlace(window.location.hash.slice(1)) }
    window.addEventListener('hashchange', onGo)
    return () => { window.removeEventListener('hashchange', onGo) }
  }, [])
  return (
    <LinksProvider openLink={(address) => { say(`This would open ${address}`) }} issue={() => undefined}>
      <All place={place} />
      <Toasts />
    </LinksProvider>
  )
}

function All({ place }: { place: string }) {
  const [screen, names = ''] = place.split('/')
  const [chats, setChats] = useState<Record<number, Kept>>(() =>
    asked.has('empty') ? {} : Object.fromEntries(Object.values(samples).map((sample) => [sample.page.chat.id, keep(sample)])),
  )
  const [trash, setTrash] = useState<readonly number[]>([])
  const [goneModels, setGoneModels] = useState<readonly number[]>([])
  const models = allModels.filter(({ id }) => !goneModels.includes(id))
  const numbers = (from: string) => from.split(',').map((column) => column.split('+').flatMap((name) => samples[name]?.page.chat.id ?? []))
  const [open, setOpen] = useState(() => numbers(names))
  const [shownNames, setShownNames] = useState(names)
  if (shownNames !== names) {
    setShownNames(names)
    setOpen(numbers(names))
  }
  const [found, setFound] = useState('')
  const [noSearch, setNoSearch] = useState<{ words: string; says: string }>()
  const [starting, setStarting] = useState(quiet)
  const [isOff, setOff] = useState(asked.has('off'))
  const off = isOff ? NOT_NOW : undefined
  const isPlain = asked.has('plain')
  const next = useRef(1000)
  const starts = useOneSend()
  const unloads = useOneSend()

  const change = (id: number, to: (now: Kept) => Kept) => {
    setChats((now) => {
      const one = now[id]
      return one ? { ...now, [id]: to(one) } : now
    })
  }

  useEffect(() => {
    const listening = new AbortController()
    // Each window has one stream for all its chats.
    const each = (to: (now: Kept) => Kept) => {
      setChats((now) => Object.fromEntries(Object.entries(now).map(([id, one]) => [id, one.page.chat.state === 'writes' ? to(one) : one])))
    }
    window.addEventListener('gallery-words', (event) => {
      const { detail } = event as CustomEvent<string>
      each((now) => {
        const coming = now.page.said.findLast(({ state }) => state === 'coming')
        if (!coming) return now
        const page = withNews(now.page, { chat: now.page.chat.id, said: coming.id, piece: now.piece + 1, words: detail, whole: false }, now.piece)
        return page ? { ...now, page, piece: now.piece + 1 } : now
      })
    }, listening)
    window.addEventListener('gallery-end', () => { each((now) => ended(now, 'whole')) }, listening)
    window.addEventListener('gallery-comes', (event) => {
      const { detail: words } = event as CustomEvent<string>
      const came: ChatSaid = { id: ++next.current, by: 'model', words, files: [], state: 'whole', model: null, at: Date.now() }
      setChats((now) => Object.fromEntries(Object.entries(now).map(([id, it]) => [id, { ...it, page: { ...it.page, said: [...it.page.said, came] } }])))
    }, listening)
    window.addEventListener('gallery-chat-goes', (event) => { setTrash((all) => [...all, Number((event as CustomEvent<string>).detail)]) }, listening)
    window.addEventListener('gallery-model-goes', (event) => { setGoneModels((all) => [...all, Number((event as CustomEvent<string>).detail)]) }, listening)
    window.addEventListener('gallery-knows', () => { setChats((now) => Object.fromEntries(Object.entries(now).map(([id, it]) => [id, { ...it, known: it.page }]))) }, listening)
    window.addEventListener('gallery-hears', () => { setChats((now) => Object.fromEntries(Object.entries(now).map(([id, it]) => [id, { ...it, known: undefined }]))) }, listening)
    window.addEventListener('gallery-off', () => { setOff(true) }, listening)
    window.addEventListener('gallery-on', () => { setOff(false) }, listening)
    return () => { listening.abort() }
  }, [])

  /** A form uses `useSend`, but settings and models go straight to the store's line. */
  const sendsIn = (window: 'saving' | 'second', id: number, place: ChatPlaceOfNo, then: () => void) => {
    const key = `${window} ${String(id)} ${place}`
    const waits = () => waiting.some((one) => one.key === key)
    if (place !== 'tune' && place !== 'model' && waits()) return
    const tell = (now: Sending) => { change(id, (it) => ({ ...it, [window]: { ...it[window], [place]: now } })) }
    tell({ isSaving: true, refused: undefined })
    ask({
      key,
      yes: () => {
        then()
        if (!waits()) tell(quiet)
      },
      no: (refused) => {
        if (!waits()) tell({ isSaving: false, refused })
      },
      letGo: () => {
        if (!waits()) tell(quiet)
      },
    })
  }
  const saidNow = (now: Kept, ...all: ChatSaid[]): Kept => ({ ...now, page: { ...now.page, said: [...now.page.said, ...all] } })
  const one = (by: ChatSaid['by'], words: string, state: ChatSaid['state']): ChatSaid => ({ id: ++next.current, by, words, files: [], state, model: null, at: Date.now() })
  const answers = (now: Kept): Kept => ({
    ...saidNow(now, one('model', '', 'coming')),
    piece: 0,
    saving: { ...now.saving, stop: quiet, go_on: quiet, ask_again: quiet },
    ...{ page: { ...now.page, chat: { ...now.page.chat, state: 'writes' }, said: [...now.page.said.map((it) => (it.state === 'waits' ? { ...it, state: 'whole' as const } : it)), one('model', '', 'coming')] } },
  })

  const show = (id: number, isSecond = false): ReactNode => {
    const now = chats[id]
    if (!now) return null
    const { sample } = now
    // A second window can know less for a while.
    const page = isSecond && now.known ? { ...now.page, tuning: now.known.tuning, instructions: now.known.instructions } : now.page
    const sends = (of: number, place: ChatPlaceOfNo, then: () => void) => { sendsIn(isSecond ? 'second' : 'saving', of, place, then) }
    const name = page.chat.name
    const tune = (tuning: Tuning, instructions: string | null) => {
      thenFresh(() => {
        change(id, (it) => {
          const all = { ...it.page, tuning: changed(it.page.tuning, tuning), instructions: instructions ?? it.page.instructions }
          return { ...it, page: all, ...(isSecond && { known: all }) }
        })
      })
    }
    const does: ChatDoes = {
      onSay: (words, then) => {
        const files = now.files.map(({ name: called, size }, i) => ({ id: 500 + i, name: called, size }))
        did('say', { words, files: files.map((file) => file.name) })
        sends(id, 'say', () => {
          then()
          change(id, (it) => answers({ ...it, files: it.files.filter((file) => !now.files.includes(file)), page: { ...it.page, said: [...it.page.said, { ...one('owner', words, 'whole'), files }] } }))
        })
      },
      onStop: () => { did('stop'); sends(id, 'stop', () => { change(id, (it) => ended(it, 'stopped')) }) },
      onGoOn: () => { did('go on'); sends(id, 'go_on', () => { change(id, answers) }) },
      onAskAgain: () => { did('ask again'); sends(id, 'ask_again', () => { change(id, answers) }) },
      onOlder: () => {
        did('older')
        sends(id, 'older', () => {
          change(id, (it) => ({
            ...it,
            page: { ...it.page, more: false, said: [...Array.from({ length: 6 }, (_, i) => ({ ...one(i % 2 ? 'model' : 'owner', `Older words ${String(i + 1)}`, 'whole'), id: i - 100 })), ...it.page.said] },
          }))
        })
      },
      onAddFiles: (files) => {
        did('files', files.map((file) => file.name))
        change(id, (it) => ({
          ...it,
          files: [...it.files, ...files.map((file, i): GoingAlong => ({ key: `${file.name} ${String(it.files.length + i)}`, name: file.name, size: file.size, isPicture: file.type.startsWith('image/'), state: 'here' }))],
        }))
      },
      onLeaveOut: (key) => { change(id, (it) => ({ ...it, files: it.files.filter((file) => file.key !== key) })) },
      onRename: (to, then) => {
        did('rename', to)
        sends(id, 'rename', () => { change(id, (it) => ({ ...it, page: { ...it.page, chat: { ...it.page.chat, name: to } } })); then() })
      },
      onTune: (tuning, instructions, then) => { did('tune', { tuning, instructions }); sends(id, 'tune', () => { tune(tuning, instructions); then() }) },
      onUsual: (tuning, then) => { did('usual', tuning); sends(id, 'usual', then) },
      onMoney: (setting, isOn) => {
        did('money', { setting, isOn })
        sends(id, 'money', () => { thenFresh(() => { change(id, (it) => ({ ...it, page: { ...it.page, tuning: { ...it.page.tuning, [setting]: isOn } } })) }) })
      },
      onOtherModel: (model, then) => {
        did('model', model.id)
        sends(id, 'model', () => { then(); thenFresh(() => { change(id, (it) => ({ ...it, page: { ...it.page, tuning: {}, chat: { ...it.page.chat, model: model.name, place: model.place, state: 'quiet' } } })) }) })
      },
      onAskToo: (model, along, then) => {
        const files = now.files.filter(({ key }) => along?.files.includes(key))
        did('ask too', { model: model.id, ...(along && { words: along.words, files: files.map((file) => file.name) }) })
        sends(id, 'ask_too', () => {
          then()
          change(id, (it) => ({ ...it, files: it.files.filter((file) => !files.includes(file)) }))
          say(`This would ask ${model.name} too`)
        })
      },
      onMakeIssue: (issue) => { did('issue', issue); say('This would open a new issue') },
      onTrash: () => {
        did('trash', id)
        sends(id, 'trash', () => {
          const before = open
          setTrash((all) => [...all, id])
          setOpen((all) => all.map((column) => column.filter((it) => it !== id)).filter((column) => column.length > 0))
          sayTrashed(name, () => {
            did('put back', id)
            setTrash((all) => all.filter((it) => it !== id))
            setOpen(before)
          })
        })
      },
      onSignIn: (at) => { did('sign in', at); say('This would open the sign-in') },
      onModelSettings: (model) => { did('settings', model.id); say(`This would open the settings of ${model.name}`) },
    }
    return (
      <Chat
        key={id}
        page={page}
        models={models}
        accounts={accounts}
        more={isPlain ? undefined : sample.isAway ? away : more}
        moreOfChat={isPlain ? undefined : sample.moreOfChat}
        writing={draftsOf(now.drafts, (to) => { change(id, (it) => ({ ...it, drafts: to(it.drafts) })) })}
        files={now.files}
        saving={isSecond ? now.second : now.saving}
        does={does}
        off={off}
        pictureOf={({ name: called }) => (called === 'chart.png' && !isPlain ? picture : undefined)}
        isNow={open.length > 1 && open[0]?.[0] === id}
        {...(asked.has('tabs') && {
          putAway: <IconButton icon="close" iconSize={14} label="Put away, it stays in the tabs" size={28} onPress={() => { say('This would put it away') }} />,
          moves: <MenuItem>Fill the page</MenuItem>,
        })}
      />
    )
  }

  if (screen === 'mac') return <OneMac off={off} />
  if (screen === 'big') {
    return (
      <main className="chats-window" tabIndex={-1}>
        <h1 className="unseen">Before a big start</h1>
        <BeforeBigStart big={big} saving={starts.saving} unloading={unloads.saving} off={off} onStart={() => { did('start'); starts.send() }} onUseOther={() => { did('other') }} onUnload={() => { did('unload'); unloads.send() }} onClose={() => { did('close') }} />
      </main>
    )
  }
  const columns = open.filter((column) => column.length > 0)
  const all = columns.map((column) => <div key={column.join()} className="chats-column">{column.map((id) => show(id))}</div>)
  if (screen === 'alone') {
    return (
      <main className="chats-alone" tabIndex={-1}>
        <h1 className="unseen">A chat in a window of its own</h1>
        {all}
      </main>
    )
  }
  const rows: ChatRow[] = Object.values(chats).filter(({ page }) => !trash.includes(page.chat.id)).map(({ page }) => page.chat).sort((a, b) => b.used_at - a.used_at)
  const list = { chats: rows, in_trash: trash.length }
  return (
    <div className="chats-window">
      <main tabIndex={-1}>
        <Chats
          list={list}
          models={asked.has('none') ? [] : models}
          accounts={asked.has('none') ? [] : accounts}
          more={isPlain ? undefined : more}
          starting={starting}
          found={{ words: found, list: { chats: search(rows, chats, found), in_trash: found === '' ? trash.length : 1 } }}
          onSearch={(words) => {
            setNoSearch(undefined)
            // What it has found already it doesn't look for again.
            if (words !== found) ask({ yes: () => { setFound(words) }, no: (says) => { setNoSearch({ words, says }) } })
          }}
          noSearch={noSearch}
          open={new Set(columns.flat())}
          onOpen={({ id }, isTab) => { did(isTab ? 'open as a tab' : 'open', id); setOpen([[id]]) }}
          onNew={(model: ModelView, tuning, isTab, then) => {
            did('new', { model: model.id, tuning, isTab })
            setStarting({ isSaving: true, refused: undefined })
            ask({
              yes: () => {
                setStarting(quiet)
                then()
                const id = ++next.current
                const page: ChatPage = {
                  chat: { id, name: '', place: model.place, model: model.name, used_at: Date.now(), state: 'quiet', found: null },
                  tuning: changed(model.usual, tuning ?? {}), instructions: '', said: [], more: false, limit: null,
                }
                setChats((now) => ({ ...now, [id]: keep({ page }) }))
                setOpen([[id]])
              },
              no: (refused) => { setStarting({ isSaving: false, refused }) },
            })
          }}
          onSignIn={(at) => { did('sign in', at); say('This would open the sign-in') }}
          trash="#trash"
          off={off}
          {...(asked.has('tabs') && { tabs: <span>Tabs come here</span> })}
        >
          {all}
          {asked.has('two') && <section className="chats-column" aria-label="Second window">{columns.flat().map((id) => show(id, true))}</section>}
        </Chats>
      </main>
    </div>
  )
}

/** One thing that is sent, and nothing comes of it here. */
function useOneSend() {
  const [saving, setSaving] = useState(quiet)
  return {
    saving,
    send: (then?: () => void) => {
      setSaving({ isSaving: true, refused: undefined })
      ask({ yes: () => { setSaving(quiet); then?.() }, no: (refused) => { setSaving({ isSaving: false, refused }) } })
    },
  }
}

function OneMac({ off }: { off: string | undefined }) {
  const [changed, setChanged] = useState<Tuning>({})
  /** With `&takes=1` it has what was saved, so nothing is left to save. */
  const [values, setValues] = useState(setup.values)
  const saves = useOneSend()
  return (
    <div className="chats-window">
      <main tabIndex={-1}>
        <MacModel model={{ ...setup, values }} changed={changed} onChanged={setChanged} saving={saves.saving} back="#models" off={off} onSave={(again) => { 
            did('save', { again, changed })
            saves.send(() => {
              if (!asked.has('takes')) return
              setValues((now) => ({ ...now, ...changed }))
              setChanged({})
            })
          }} />
      </main>
    </div>
  )
}

/** An answer that is over, one way or the other. */
function ended(now: Kept, how: 'whole' | 'stopped'): Kept {
  const said = now.page.said.map((one) => (one.state === 'coming' ? { ...one, state: how } : one))
  return { ...now, page: { ...now.page, said, chat: { ...now.page.chat, state: 'quiet' } } }
}

/** Drafts as the store of the window keeps them, for as long as the page is open. */
function draftsOf(drafts: Record<string, Draft>, change: (to: (now: Record<string, Draft>) => Record<string, Draft>) => void): ChatWriting {
  const set = (name: string, to: (now: Draft | undefined) => Draft | null) => {
    change((now) => {
      const next = to(now[name])
      return { ...Object.fromEntries(Object.entries(now).filter(([key]) => key !== name)), ...(next && { [name]: next }) }
    })
  }
  return {
    drafts,
    write: (name, text) => { set(name, (now) => ({ from: now?.from ?? '', text })) },
    putAway: (name, sent) => { set(name, (now) => draftAfter(now, sent)) },
    takeOut: (name, sent) => { set(name, (now) => restAfter(now, sent)) },
    throwAway: (name) => { set(name, () => null) },
  }
}

/** The made-up server finds a chat by its name, or by the words of one message. */
function search(rows: ChatRow[], chats: Record<number, Kept>, words: string): ChatRow[] {
  if (words.trim() === '') return rows
  return rows.flatMap((row) => {
    const has = chats[row.id]?.page.said.find((one) => hasWords(one.words, words))
    if (has) return [{ ...row, found: has.words.replace(/\s+/g, ' ').slice(0, 90) }]
    return hasWords(row.name, words) ? [row] : []
  })
}
