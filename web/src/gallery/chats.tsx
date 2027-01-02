import { useEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { MenuItem } from '../parts/menu.tsx'
import { IconButton } from '../parts/button.tsx'
import { draftFrom, leftOf, type Draft, type Sending } from '../parts/drafts.ts'
import { LinksProvider } from '../parts/link.tsx'
import { useLocalSidebarState } from '../parts/side-tabs/state.ts'
import { toast, Toasts } from '../parts/toast.tsx'
import { messageAfter } from '../screens/chats/message.tsx'
import { BeforeBigStart } from '../screens/chats/big-start.tsx'
import { Chat } from '../screens/chats/chat.tsx'
import { Chats, sayTrashed } from '../screens/chats/chats.tsx'
import { MacModel } from '../screens/chats/mac-model.tsx'
import { CommandMenu } from '../screens/command/command-menu.tsx'
import type { CommandGroup } from '../screens/command/commands.tsx'
import type { KeptPage } from '../screens/chats/keeping.ts'
import { asTab, beside, bringUp, empty, putAt, saves, type Page } from '../parts/panes/layout.ts'
import { ManyChats, type ManyChatsRef, type Standing } from '../screens/chats/many.tsx'
import { OwnWindow } from '../screens/chats/own-window.tsx'
import type { ChatDoes, ChatPlaceOfNo, ChatWriting, GoingAlong } from '../screens/chats/props.ts'
import { WORDS } from '../screens/chats/props.ts'
import { changed } from '../screens/chats/wish.ts'
import { withNews } from '../screens/chats/words.ts'
import { hasWords } from '../parts/plain.ts'
import { useLook } from '../theme/look.ts'
import type { ChatPage } from '../wire/ChatPage.ts'
import type { ChatRow } from '../wire/ChatRow.ts'
import type { JsonValue } from '../wire/serde_json/JsonValue.ts'
import type { ChatSaid } from '../wire/ChatSaid.ts'
import type { ModelView } from '../wire/ModelView.ts'
import type { TurnFile } from '../wire/TurnFile.ts'
import type { Tuning } from '../wire/Tuning.ts'
import { asked as look } from './asked.ts'
import { accounts, away, big, models as allModels, more, picture, samples, setup, type Sample } from './chats-samples.ts'
import { buildGallerySidebar, initialGallerySidebarState, isSidebarShow } from './side-tabs-samples.tsx'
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
const turnFiles: TurnFile[] = asked.has('changed') ? Array.from({ length: 405 }, (_, i) => ({
  path: `file-${String(i + 1)}.ts`, how: 'new', lines: [1, 0],
})) : []
function withFiles(page: ChatPage): ChatPage {
  if (!turnFiles.length || page.chat.id !== 1) return page
  const { place, model } = page.chat
  const said = page.said.map((one) => one !== page.said.at(-1) ? one : { ...one, turn_use: {
    place, project: null, agent: null, requested: model, tokens: null, instructions: 0, project_text: 0, earlier: 0, files: 0, file_text: 0,
    changed: { before: 1, after: 2, count: turnFiles.length, added: turnFiles.length, removed: 0, by_command: false, at_least: false, files: turnFiles.slice(0, 300) },
  } })
  return { ...page, said }
}
const keep = (sample: Sample): Kept => ({
  page: asked.has('may')
    ? { ...sample.page, chat: { ...sample.page.chat, work: { project: 1, path: '/worktree', branch: 'main', own_copy: true, folder: 'worktree', asking: true, expired: false, mode: 'Ask me before anything' } } }
    : withFiles(sample.page),
  drafts: sample.typed === undefined ? {} : { [WORDS]: { from: '', text: sample.typed } },
  files: sample.files ?? [], saving: {}, second: {}, known: asked.has('two') ? sample.page : undefined, sample, piece: 0,
})

const NOT_NOW = 'Unavailable while Nonlinear isn’t responding'

/** Chats with made-up models: `gallery.html?only=chats`. After the # stands what is open:
    `#chats` nothing yet, `#chats/second` one chat by its name in `chats-samples.ts`,
    `#chats/runs+phone,letter+stuck` two beside each other and two below them, `#alone/second` a
    window of its own, `#mac` the settings of a model on this Mac, `#big` the question before a big
    one starts. More: `&none=1` (no models), `&off=1`, `&plain=1` (only what the server says
    today), `&tabs=1` (as where chats have tabs), and `&wait=1`. While an answer is written, `gallery-words`
    brings more of it and `gallery-end` ends it. `gallery-comes` brings an answer that is whole
    already, and `gallery-off` is the moment in which Nonlinear stops answering,
     and `gallery-on` the one in which it is back. With
    `gallery-chat-goes` and `gallery-model-goes` another window takes one away, by its number, and
    `gallery-chat-comes` puts a chat back. What was asked is in `window.did`. `&two=1` shows the chat
     in a second window, too. That one knows how the chat was set at first, with `gallery-knows` how
     it is at that moment, and with `gallery-hears` all that comes. With `&late=1` a yes is here
     before the chat as it is then.

    Many of them: `#many/runs,second+wool/letter` two beside each other, one below the second, and
    one more in the tabs. `#two/…` shows that page in two windows at once, one above the other, and
    `#window/second` one chat in a window of its own. The page that is kept is in `window.kept`, and
    `&kept=` gives another one to begin with. With `&slow=1` the made-up server takes a page
    only when it is told to: `gallery-take`. `gallery-kept` is a page that another window kept. ⌘K shows what the command menu can do. */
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
  const showParam = asked.get('show')
  const sidebarShow = isSidebarShow(showParam) ? showParam : null
  const taskParam = asked.get('task') ?? undefined
  const sidebarController = useLocalSidebarState(
    initialGallerySidebarState(sidebarShow, false, 420, taskParam),
  )
  const [screen, rawNames = ''] = place.split('/')
  const names = rawNames === '' && sidebarShow !== null ? 'second' : rawNames
  const [chats, setChats] = useState<Record<number, Kept>>(() =>
    asked.has('empty') ? {} : Object.fromEntries(Object.entries(samples).filter(([name]) => name !== 'basics' || place.includes('basics')).map(([, sample]) => [sample.page.chat.id, keep(sample)])),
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
    window.addEventListener('gallery-chat-comes', (event) => { setTrash((all) => all.filter((id) => id !== Number((event as CustomEvent<string>).detail))) }, listening)
    window.addEventListener('gallery-model-goes', (event) => { setGoneModels((all) => [...all, Number((event as CustomEvent<string>).detail)]) }, listening)
    window.addEventListener('gallery-knows', () => { setChats((now) => Object.fromEntries(Object.entries(now).map(([id, it]) => [id, { ...it, known: it.page }]))) }, listening)
    window.addEventListener('gallery-hears', () => { setChats((now) => Object.fromEntries(Object.entries(now).map(([id, it]) => [id, { ...it, known: undefined }]))) }, listening)
    window.addEventListener('gallery-off', () => { flushSync(() => { setOff(true) }) }, listening)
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

  const show = (id: number, standing?: Partial<Standing>, isSecond = false): ReactNode => {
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
      onMoreFiles: (_, from) => {
        did('turn files', from)
        return Promise.resolve(turnFiles.slice(from, from + 100))
      },
      onWork: (project) => {
        did('work pane', project)
        change(id, (it) => {
          const { work, ...chat } = it.page.chat
          return { ...it, page: { ...it.page, chat: work?.asking ? { ...chat, work: { ...work, asking: false } } : chat } }
        })
      },
      onSaveMarkdown: (words) => { did('save Markdown', words); toast({ text: 'This would save the chat as Markdown.' }) },
      onChatsKey: (action) => { did('open Chats', action) },
      onSay: (words, then) => {
        const files = now.files.map(({ name: called, size }, i) => ({ id: 500 + i, name: called, size }))
        did('say', { words, files: files.map((file) => file.name) })
        sends(id, 'say', () => {
          then()
          change(id, (it) => answers({ ...it, files: it.files.filter((file) => !now.files.includes(file)), page: { ...it.page, said: [...it.page.said, { ...one('owner', words, 'whole'), files }] } }))
        })
      },
      onStop: () => { did('stop'); sends(id, 'stop', () => { change(id, (it) => ended(it, 'stopped')) }) },
      onGoOn: () => { did('continue'); sends(id, 'go_on', () => { change(id, answers) }) },
      onAskAgain: () => { did('ask again'); sends(id, 'ask_again', () => { change(id, answers) }) },
      onOlder: () => {
        did('older')
        sends(id, 'older', () => {
          change(id, (it) => ({
            ...it,
            page: {
              ...it.page, more: false,
              said: [...Array.from({ length: 6 }, (_, i) => ({
                ...one(i % 2 ? 'model' : 'owner', `Older words ${String(i + 1)}`, 'whole'),
                id: i - 100, at: it.page.said[0]?.at ?? Date.now(),
              })), ...it.page.said],
            },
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
        sidebar={buildGallerySidebar({
          controller: sidebarController,
          isEmpty: sidebarShow === 'empty',
          agentName: 'agent-a',
          defaultWidth: 420,
          highlightInChanges: sidebarShow === 'changes' ? { from: 41, to: 46 } : undefined,
        })}
        {...standing}
        {...(asked.has('tabs') && {
          putAway: <IconButton icon="close" iconSize={14} label="Hide pane, keep tab" size={28} onPress={() => { say('This would hide the pane and keep its tab open.') }} />,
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
  const asks = new Set((asked.get('asks') ?? '').split(',').flatMap((name) => samples[name]?.page.chat.id ?? []))
  const rows: ChatRow[] = Object.values(chats)
    .filter(({ page }) => !trash.includes(page.chat.id))
    .map(({ page }) => asks.has(page.chat.id) ? { ...page.chat, has_open_ask: true } : page.chat)
    .sort((a, b) => b.used_at - a.used_at)
  const matches = search(rows, chats, found)
  const list = { total: rows.length, chats: rows, in_trash: trash.length }
  if (screen === 'many' || screen === 'two' || screen === 'window') {
    const inPage = {
      list,
      models: asked.has('none') ? [] : models,
      accounts,
      more: isPlain ? undefined : more,
      found: { words: found, list: { total: matches.length, chats: matches, in_trash: 0 } },
      onSearch: (words: string) => { setFound(words) },
      onSignIn: () => { say('This would open the sign-in') },
      trash: '#trash',
      off,
      draw: show,
      begin: (model: ModelView, tuning: Tuning | null, then: (id: number) => void) => {
        const id = ++next.current
        const page: ChatPage = {
          chat: { id, name: '', place: model.place, model: model.name, used_at: Date.now(), state: 'quiet', found: null, has_open_ask: false },
          tuning: tuning ?? model.usual, instructions: '', said: [], more: false, limit: null,
        }
        setChats((now) => ({ ...now, [id]: keep({ page }) }))
        then(id)
      },
    }
    if (screen === 'window') return <AloneInItsWindow {...inPage} chat={samples[names]?.page.chat.id ?? 0} />
    return <Many key={place} {...inPage} isTwice={screen === 'two'} first={firstPage(place)} />
  }
  return (
    <div className="chats-window">
      <main tabIndex={-1}>
        <Chats
          list={list}
          models={asked.has('none') ? [] : models}
          accounts={asked.has('none') ? [] : accounts}
          more={isPlain ? undefined : more}
          starting={starting}
          found={{ words: found, list: { total: matches.length, chats: matches, in_trash: found === '' ? trash.length : 1 } }}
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
                  chat: { id, name: '', place: model.place, model: model.name, used_at: Date.now(), state: 'quiet', found: null, has_open_ask: false },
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
          {asked.has('two') && <section className="chats-column" aria-label="Second window">{columns.flat().map((id) => show(id, undefined, true))}</section>}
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
  return { ...now, page: { ...now.page, said, chat: { ...now.page.chat, state: 'quiet', used_at: Date.now() } } }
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
    write: (name, text, from, kind) => { set(name, (now) => ({ from: draftFrom(now, from, kind), text })) },
    putAway: (name, sent) => { set(name, (now) => leftOf(name, now, sent)) },
    takeOut: (name, sent) => { set(name, (now) => messageAfter(now, sent)) },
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

/** The page that the address asks for: `runs,second+wool/letter`. */
function firstPage(place: string): JsonValue {
  const given = asked.get('kept')
  if (given !== null) return JSON.parse(given) as JsonValue
  const [, shown = '', tabs = ''] = place.split('/')
  const numbers = (from: string, sign: string) => from.split(sign).flatMap((name) => samples[name]?.page.chat.id ?? [])
  let page: Page = empty
  shown.split(',').forEach((column) => {
    const [first, ...below] = numbers(column, '+')
    if (first === undefined) return
    page = page.places === null ? bringUp(first, null)(page) : putAt(first, { side: 'right', of: [] })(page)
    below.reduce((over, chat) => {
      page = beside(chat, { side: 'below', of: [over] })(page)
      return chat
    }, first)
  })
  for (const chat of numbers(tabs, ',')) page = asTab(chat)(page)
  return saves({ ...page, now: page.tabs[0] ?? null })
}

/** The preference of a made-up server, as the store has it: a window sees its own change at
    once, and the others see it once the server has taken it. */
function useKept(first: JsonValue): (window: number) => KeptPage {
  const [kept, setKept] = useState<{ is: JsonValue; waits: readonly { from: number; page: JsonValue }[] }>({ is: first, waits: [] })
  useEffect(() => {
    Object.assign(window, { kept: kept.is })
  }, [kept.is])
  useEffect(() => {
    const take = () => { setKept(({ is, waits: [next, ...waits] }) => ({ is: next ? next.page : is, waits })) }
    const other = (event: Event) => { setKept({ is: JSON.parse((event as CustomEvent<string>).detail) as JsonValue, waits: [] }) }
    window.addEventListener('gallery-take', take)
    window.addEventListener('gallery-kept', other)
    return () => {
      window.removeEventListener('gallery-take', take)
      window.removeEventListener('gallery-kept', other)
    }
  }, [])
  return (from) => ({
    page: kept.waits.findLast((one) => one.from === from)?.page ?? kept.is,
    isWaiting: kept.waits.some((one) => one.from === from),
    onKeep: (page) => {
      did('keep', from)
      setKept((now) => (asked.has('slow') ? { ...now, waits: [...now.waits, { from, page }] } : { is: page, waits: [] }))
    },
    onSetAside: (page) => { did('set aside', page) },
  })
}

type InPage = Omit<Parameters<typeof ManyChats>[0], 'kept' | 'onNew' | 'onOwnWindow' | 'opening' | 'children' | 'starting' | 'ref'> & {
  draw: (chat: number, standing?: Partial<Standing>) => ReactNode
  begin: (model: ModelView, tuning: Tuning | null, then: (chat: number) => void) => void
}

function Many({ first, isTwice, draw, begin, ...page }: InPage & { first: JsonValue; isTwice: boolean }) {
  const kept = useKept(first)
  const starting = useOneSend()
  const opening = useOneSend()
  const many = useRef<ManyChatsRef>(null)
  const [groups, setGroups] = useState<readonly CommandGroup[] | null>(null)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'k' || !event.metaKey) return
      event.preventDefault()
      const commands = many.current?.commands()
      setGroups(commands ? [commands] : [])
    }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey) }
  }, [])
  const one = (window: number) => (
    <div key={window} className="chats-window" data-window={window}>
      <main tabIndex={-1} aria-label={isTwice ? `Window ${String(window)}` : undefined}>
        <ManyChats
          {...page}
          ref={window === 1 ? many : null}
          kept={kept(window)}
          starting={starting.saving}
          onNew={(model, tuning, then) => {
            did('new', { model: model.id, tuning })
            starting.send(() => { begin(model, tuning, then) })
          }}
          opening={opening.saving}
          onOwnWindow={(chat, then) => {
            did('window', `/chat/${String(chat)}`)
            opening.send(then)
          }}
        >
          {draw}
        </ManyChats>
      </main>
    </div>
  )
  return (
    <div className={isTwice ? 'chats-twice' : undefined}>
      {one(1)}
      {isTwice && one(2)}
      <CommandMenu
        isOpen={groups !== null}
        onClose={() => { setGroups(null) }}
        groups={groups ?? []}
        onSearch={() => undefined}
        found={{ words: '', issues: [] }}
        crew={[]}
        onOpenIssue={() => undefined}
        onSearchEverything={() => undefined}
        onNewIssue={() => undefined}
        onShortcuts={() => undefined}
      />
    </div>
  )
}

function AloneInItsWindow({ chat, draw, off }: InPage & { chat: number }) {
  const kept = useKept(firstPage(''))
  return (
    <main className="chats-alone" tabIndex={-1}>
      <h1 className="unseen">A chat in a window of its own</h1>
      <OwnWindow chat={chat} kept={kept(1)} off={off}>
        {(panes) => draw(chat, { panes, isNow: false })}
      </OwnWindow>
    </main>
  )
}
