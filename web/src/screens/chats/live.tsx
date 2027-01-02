import { SETTINGS, settingsHref } from '../settings/table.ts'
import { usePaneActive } from '../../parts/panes/active.ts'
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { StartModel } from './big-start.tsx'
import { Button } from '../../parts/button.tsx'
import type { Sending } from '../../parts/drafts.ts'
import { CODE_QUOTES_DRAFT } from '../../parts/side-tabs/code-quote.ts'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import { Empty } from '../../parts/empty.tsx'
import { OUTSIDE } from '../../parts/markdown.tsx'
import { toast } from '../../parts/toast.tsx'
import { messageHref } from './at-message.tsx'
import type { ChatDrawing } from '../../wire/ChatDrawing.ts'
import { goesAlong } from '../canvas/along.ts'
import { useSending } from '../panes/sending.tsx'
import { useLiveChatSidebar } from '../../parts/side-tabs/live-chat-sidebar.tsx'
import { ChatContext } from './context.tsx'
import { useLiveAround } from './live-around.tsx'
import { useAnswer, useBasics, useDrafts, useLast, useNotNow, useSend, useStore, useUnsaved, useWhichData } from '../../store/hooks.tsx'
import { same } from '../../store/shown.ts'
import type { Store } from '../../store/store.ts'
import type { ChatList } from '../../wire/ChatList.ts'
import type { ChatNews } from '../../wire/ChatNews.ts'
import type { ChatPage } from '../../wire/ChatPage.ts'
import type { ChatPlace } from '../../wire/ChatPlace.ts'
import type { ChatRow } from '../../wire/ChatRow.ts'
import type { ChatSaid } from '../../wire/ChatSaid.ts'
import type { CompanyKeys } from '../../wire/CompanyKeys.ts'
import type { EngineView } from '../../wire/EngineView.ts'
import type { KeyRow } from '../../wire/KeyRow.ts'
import type { KnownAllowances } from '../../wire/KnownAllowances.ts'
import type { KnownLimits } from '../../wire/KnownLimits.ts'
import type { MacModelView } from '../../wire/MacModelView.ts'
import type { ModelView } from '../../wire/ModelView.ts'
import type { Op } from '../../wire/Op.ts'
import { ChatPermissionDialog } from '../preferences/permissions.tsx'
import type { CommandGroup } from '../command/commands.tsx'
import { programs } from '../crew/words.ts'
import { useLiveAccounts } from '../crew/live-accounts.tsx'
import { askAgain } from '../crew/live-asks.ts'
import { BY_LIST, openChat, useChatList } from './list.ts'
import { useSettled } from '../find/look.ts'
import { priceLookupKey, type KeyModelPriceInfo, type KeyModelPrices } from '../keys/chat-keys.ts'
import { LiveAddKeyDialog, LiveKeyModelsDialog, useCompanyKeys } from '../keys/live-keys.tsx'
import { fileLine } from '../new/kept.ts'
import { useNewIssues } from '../new/live.tsx'
import { askOfDraft } from '../../parts/question.tsx'
import { ABOUT } from '../plan/talk.tsx'
import { ProjectConversation } from '../plan/conversation.tsx'
import { useIsBuilt, useScreenKeys } from '../shell/around.ts'
import { useGo, useWords } from '../shell/router.tsx'
import { addressOf, type ScreenProps } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { pageHref } from '../find/leads.ts'
import { limitOf } from '../usage/from-server.ts'
import { Chat } from './chat.tsx'
import { saveMarkdown } from './transcript.tsx'
import { useKeptChatsPage } from './kept-page.ts'
import { NewChat } from './pick.tsx'
import { useBringIn } from './bring-in.tsx'
import { sizeInWords } from '../said/said.ts'
import { ManyChats, type ManyChatsRef, type Standing } from './many.tsx'
import type { MoreOfChat, MoreOfModel, MoreOfModels, RunsAt } from './not-in-wire.ts'
import { OwnWindow } from './own-window.tsx'
import { readPage } from '../../parts/panes/layout.ts'
import { messageAfter } from './message.tsx'
import { BY_CHATS, LIST_OP, WORDS, type ChatDoes, type ChatProps, type ChatSaving, type ChatWriting, type GoingAlong } from './props.ts'
import { chatName, modelOf, withEarlier, type ChatAccount } from './words.ts'

// Live Chats screens connected to the Nonlinear store:
// - `ChatsScreen` (`/chats`): side-by-side panes, tabs, floating chats, picker, search, and empty state.
// - `OwnChatScreen` (`/chat/:chat`): one chat in its own 620x640 window.

/** Draft name for files waiting to go with the next message. Ends in `.picks` so core keeps their blobs. */
const PICKS = 'picks'

const MODELS_OP = { window: { chats: 'models' } } as const
const LIMITS_OP = { window: 'limits' } as const
const MAC_MODELS_OP = { window: { chats: 'mac_models' } } as const
const MAC_ENGINES_OP = { window: { chats: 'mac_engines' } } as const

const BY_MODELS = { parts: ['chats', 'crew'] as const }
const BY_LIMITS = { parts: ['usage', 'crew'] as const }
const BY_MAC = { parts: ['chats'] as const }

const EMPTY_LIST: ChatList = { chats: [], in_trash: 0, total: 0 }
const EMPTY_MODELS: readonly ModelView[] = []

/** Commands for the currently active chat pane, read by `LiveCommandMenu` when ⌘K opens. */
let activeCommands: (() => CommandGroup | undefined) | undefined
let permissionCommand: (() => void) | undefined
export function chatCommandsNow(): CommandGroup | undefined {
  const group = activeCommands?.()
  if (!permissionCommand) return group
  return { title: group?.title ?? 'This chat', commands: [
    { id: 'chat-permissions', words: 'Go ahead · Bypass permissions · Full Access…', icon: 'folder', onDo: permissionCommand },
    ...group?.commands ?? [],
  ] }
}

// ---------------------------------------------------------------- Shared live data

function runsAtOf(mac: MacModelView, engine: EngineView | undefined): RunsAt | undefined {
  if (mac.runs === 'maybe_elsewhere') return { is: 'maybe_elsewhere' }
  if (mac.runs === 'ollamas_cloud') return { is: 'at_company', company: 'Ollama' }
  if (typeof mac.runs === 'object' && 'computer' in mac.runs) {
    return { is: 'on_computer', computer: mac.runs.computer.name }
  }
  if (!engine) return undefined
  if (engine.is_ours) return mac.opened.length === 0 ? { is: 'shut_in' } : undefined
  return { is: 'in_program', program: engine.name }
}

function macStateNote(mac: MacModelView, engine: EngineView | undefined): string | undefined {
  const state =
    typeof mac.state === 'object' && 'running' in mac.state
      ? mac.state.running.asleep === true
        ? 'Asleep'
        : 'Running'
      : typeof mac.state === 'object' && 'starting' in mac.state
        ? 'Starting'
        : undefined
  const text = [engine?.name, mac.loaded ? 'Loaded' : state].filter(Boolean).join(' · ')
  return text === '' ? undefined : text
}

function knownLimitsOf(known: KnownAllowances | null): KnownLimits | null {
  if (!known) return null
  const limits = known.allowances.flatMap((allowance) => {
    const { name, used, full_again, runs_out } = limitOf(allowance)
    return used === null ? [] : [{ name, used, full_again, runs_out }]
  })
  return { at: known.at, limits }
}

export function useKeyModels(companyKeys: CompanyKeys | undefined) {
  const [browsingKey, setBrowsingKey] = useState<{ row: KeyRow; onPicked: (model: ModelView) => void } | null>(null)
  const browseKeyModels = useCallback((row: KeyRow, onPicked: (model: ModelView) => void) => {
    setBrowsingKey({ row, onPicked })
  }, [])

  const keyDialog = browsingKey && (
    <LiveKeyModelsDialog
      key={browsingKey.row.id}
      row={browsingKey.row}
      company={companyKeys?.companies.find((one) => one.id === browsingKey.row.settings.company)}
      pickVerb="Use model"
      onPicked={(picked) => {
        const done = browsingKey.onPicked
        setBrowsingKey(null)
        done(picked)
      }}
      onClose={() => { setBrowsingKey(null) }}
    />
  )
  return { browseKeyModels, keyDialog }
}

export function useSharedChatsData() {
  const active = usePaneActive()
  const store = useStore()
  const go = useGo()
  const isBuilt = useIsBuilt()
  const { answer: modelsAnswer, problem: modelsProblem } = useAnswer(MODELS_OP, BY_MODELS)
  const { answer: accountsAnswer, problem: accountsProblem, signIn, signingIn } = useLiveAccounts()
  const { answer: limitsAnswer } = useAnswer(LIMITS_OP, BY_LIMITS)
  const { answer: macModelsAnswer } = useAnswer(MAC_MODELS_OP, BY_MAC)
  const { answer: macEnginesAnswer } = useAnswer(MAC_ENGINES_OP, BY_MAC)
  const { answer: companyKeys } = useCompanyKeys()
  // Follow the same checks as AI accounts, including the return from Terminal.
  useEffect(() => {
    if (active && signingIn.length > 0) askAgain(store, MODELS_OP)
  }, [store, signingIn, active])

  // Read cached model prices (local only, no network) for saved keys so the picker shows prices.
  const [keyPrices, setKeyPrices] = useState<KeyModelPrices>(() => new Map())
  const savedKeys = useMemo(
    () => (companyKeys?.keys ?? []).filter(({ state }) => state === 'saved'),
    [companyKeys],
  )
  const savedKeyStamp = JSON.stringify(savedKeys.map(({ id, models_at }) => [id, models_at]))
  const loaded = useRef<string>(undefined)
  useEffect(() => {
    if (!active || loaded.current === savedKeyStamp) return
    let cancelled = false
    Promise.all(
      savedKeys.map(({ id }) =>
        store
          .call({ window: { key_models: { id, refresh: false } } })
          .then(({ models, as_of }) => ({ id, models, as_of }))
          .catch(() => ({ id, models: [], as_of: null })),
      ),
    )
      .then((results) => {
        if (cancelled) return
        const next = new Map<string, KeyModelPriceInfo>()
        for (const { id, models: list, as_of } of results) {
          for (const one of list) next.set(priceLookupKey(id, one.name), { ...one, as_of })
        }
        loaded.current = savedKeyStamp
        setKeyPrices(next)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, savedKeyStamp, active])

  const models = modelsAnswer ?? EMPTY_MODELS
  const accounts = useMemo<ChatAccount[]>(() => {
    const byKey = new Map((limitsAnswer ?? []).map((one) => [`${one.program}:${String(one.account)}`, one.known]))
    return (accountsAnswer?.accounts ?? []).map((account) => {
      const known = byKey.get(`${account.program}:${String(account.id)}`) ?? account.allowances ?? null
      return { account: known ? { ...account, allowances: known } : account, limits: knownLimitsOf(known) }
    })
  }, [accountsAnswer, limitsAnswer])

  const { more, startTookByModel } = useMemo(() => {
    const macById = new Map((macModelsAnswer?.models ?? []).map((one) => [one.id, one]))
    const engineById = new Map((macEnginesAnswer ?? []).map((one) => [one.id, one]))
    const built: Record<number, MoreOfModel> = {}
    const took = new Map<number, number>()
    for (const model of models) {
      if ('account' in model.place) {
        built[model.id] = { money: programs[model.place.account.program].chat === 'codex' ? ['ultrafast'] : [] }
        continue
      }
      if (!('mac' in model.place)) continue
      const mac = macById.get(model.place.mac.model)
      if (!mac) continue
      const engine = engineById.get(mac.engine)
      const runs = runsAtOf(mac, engine)
      const note = macStateNote(mac, engine)
      const free = macModelsAnswer?.free
      const size = mac.size
      const mightLoad = runs?.is === 'maybe_elsewhere' && mac.loaded !== true
      const large = mightLoad && free !== undefined && size !== null && size > free
      built[model.id] = {
        ...(runs !== undefined && { runs }),
        ...(note !== undefined && { note }),
        ...(mac.pictures !== undefined && { pictures: mac.pictures }),
        ...(mightLoad && size === null && { memoryWarning: 'Its size isn’t known. Check the available memory if it loads here.' }),
        ...(large && { memoryWarning: `If it loads here, there may not be enough memory. The files take ${sizeInWords(size)}. This Mac has ${sizeInWords(free)} free.` }),
      }
      if (mac.last_start_secs !== null) took.set(mac.id, mac.last_start_secs)
    }
    return { more: built, startTookByModel: took }
  }, [models, macModelsAnswer, macEnginesAnswer])

  const accountsHref = isBuilt(SETTINGS, 'accounts') ? settingsHref('accounts') : undefined
  const onSignIn = useCallback(
    (place: ChatPlace) => {
      if ('account' in place) {
        const found = accountsAnswer?.accounts.find(
          (one) => one.program === place.account.program && one.id === place.account.account,
        )
        if (found) {
          signIn(found)
          return
        }
      }
      if (accountsHref !== undefined) go.to(accountsHref)
    },
    [accountsAnswer, signIn, accountsHref, go],
  )

  const onManageKeys = useCallback(() => {
    if (accountsHref !== undefined) go.to(accountsHref)
  }, [accountsHref, go])

  return {
    models,
    accounts,
    companyKeys,
    keyPrices,
    more,
    startTookByModel,
    accountsHref,
    isLoading: (modelsAnswer === undefined && !modelsProblem) || (accountsAnswer === undefined && !accountsProblem),
    modelProblem: modelsProblem ?? accountsProblem,
    onSignIn,
    onManageKeys,
  }
}

// ---------------------------------------------------------------- Draft files (`picks`)

interface ReadyFile {
  sha: string
  name: string
  size: number
}

const PICTURE_EXT = /\.(?:png|jpe?g|gif|webp|avif|heic|heif|bmp|svg)$/i
const isPictureName = (name: string) => PICTURE_EXT.test(name)

export function parseChatFiles(text: string): ReadyFile[] {
  const sizes = new Map<string, number>()
  const raw: { sha: string; name: string }[] = []
  for (const line of text.split('\n')) {
    const trimmed = line.trim()
    const sizeMatch = /^size ([0-9a-f]{64}) (\d+)$/i.exec(trimmed)
    if (sizeMatch?.[1] !== undefined && sizeMatch[2] !== undefined) {
      sizes.set(sizeMatch[1].toLowerCase(), Number(sizeMatch[2]))
      continue
    }
    const fileMatch = /^file ([0-9a-f]{64}) (.+)$/i.exec(trimmed)
    if (fileMatch?.[1] !== undefined && fileMatch[2] !== undefined) {
      raw.push({ sha: fileMatch[1].toLowerCase(), name: fileMatch[2] })
    }
  }
  const seen = new Set<string>()
  return raw.flatMap(({ sha, name }) => {
    const id = `${sha}\0${name}`
    if (seen.has(id)) return []
    seen.add(id)
    return [{ sha, name, size: sizes.get(sha) ?? 0 }]
  })
}

export function formatChatFiles(files: readonly ReadyFile[]): string | null {
  if (files.length === 0) return null
  return files
    .flatMap(({ sha, name, size }) => [fileLine({ sha, name }), ...(size > 0 ? [`size ${sha} ${String(size)}`] : [])])
    .join('\n')
}

const readyKey = ({ sha, name }: Pick<ReadyFile, 'sha' | 'name'>) => `ready:${sha}:${name}`

// ---------------------------------------------------------------- Queued sender for tune & model

function useQueuedSend() {
  const store = useStore()
  const [keys, setKeys] = useState<readonly number[]>([])
  const [pending, setPending] = useState(0)
  const [refused, setRefused] = useState<string>()

  useLayoutEffect(
    () => (keys.length === 0 ? undefined : store.showsItself((one) => keys.includes(one.key) && one.needsYou && one.state !== 'changed')),
    [store, keys],
  )

  const send = useCallback(
    (op: Op, then?: () => void) => {
      setRefused(undefined)
      const { key, answer } = store.send(op, () => { then?.() })
      setPending((count) => count + 1)
      if (key !== undefined) setKeys((now) => [...now, key])
      answer.then(
        () => {
          setPending((count) => Math.max(0, count - 1))
          if (key !== undefined) setKeys((now) => now.filter((one) => one !== key))
        },
        (why: unknown) => {
          setPending((count) => Math.max(0, count - 1))
          if (key !== undefined) setKeys((now) => now.filter((one) => one !== key))
          setRefused(why instanceof Error ? why.message : String(why))
        },
      )
    },
    [store],
  )

  const sending: Sending = useMemo(() => ({ isSaving: pending > 0, refused }), [pending, refused])
  return { send, sending }
}

// ---------------------------------------------------------------- Streaming words overlay

interface StreamOverlay {
  chat: number
  data: number
  state?: ChatRow['state'] | undefined
  words?: { said: number; piece: number; text: string } | undefined
}

function useLiveChatPage(chat: number, created: ChatRow | undefined, models: readonly ModelView[]) {
  const store = useStore()
  const data = useWhichData()
  // The list can catch up before Open. Keep the new chat's field mounted meanwhile.
  const fallback = useLast(created, `${String(data)}:${String(chat)}`)
  const openOp = useMemo(() => openChat(chat), [chat])
  const { answer: serverPage, isGone, problem } = useAnswer(openOp, BY_CHATS)

  const [older, setOlder] = useState<{ data: number; latest: ChatPage; full: ChatPage }>()
  if (older && (older.latest.chat.id !== chat || older.data !== data || isGone)) {
    setOlder(undefined)
  } else if (older && serverPage && older.latest !== serverPage) {
    const full = withEarlier(older.full, serverPage)
    setOlder(full === serverPage ? undefined : { data, latest: serverPage, full })
  } else if (older && !older.full.chat.work && older.full.said.some((one) => one.memory !== undefined)) {
    // Drop private previews from retained pages, even if the folder is opened again.
    const said = older.full.said.map((one) => {
      if (one.memory === undefined) return one
      const copy = { ...one }
      delete copy.memory
      return copy
    })
    setOlder({ ...older, full: { ...older.full, said } })
  }
  const opened = older?.full ?? serverPage

  const [overlay, setOverlay] = useState<StreamOverlay>({ chat, data })
  if (overlay.chat !== chat || overlay.data !== data) {
    setOverlay({ chat, data })
  }

  // Clear SSE state override only when `serverPage.chat.state` itself advances to a new state.
  const [seenState, setSeenState] = useState<{ chat: number; data: number; state: string | undefined }>({
    chat,
    data,
    state: undefined,
  })
  const serverStateKey = serverPage ? JSON.stringify(serverPage.chat.state) : undefined
  if (seenState.chat !== chat || seenState.data !== data) {
    setSeenState({ chat, data, state: serverStateKey })
  } else if (serverStateKey !== undefined && serverStateKey !== seenState.state) {
    setSeenState({ chat, data, state: serverStateKey })
    if (overlay.state !== undefined) setOverlay((now) => ({ ...now, state: undefined }))
  }

  const askedSaid = useRef<Set<number>>(new Set())
  const wordsRef = useRef<{ chat: number; data: number; said: number; piece: number; text: string } | undefined>(undefined)
  useEffect(() => {
    askedSaid.current.clear()
    wordsRef.current = undefined
  }, [chat, data])

  const knownSaidIds = useMemo(() => new Set((serverPage?.said ?? []).map(({ id }) => id)), [serverPage])
  const knownSaidRef = useRef(knownSaidIds)
  useLayoutEffect(() => { knownSaidRef.current = knownSaidIds })

  const askOpen = useCallback(() => {
    store.askAgain(openOp).catch(() => undefined)
  }, [store, openOp])

  const working = usePaneActive() && !!serverPage?.chat.work
  useEffect(() => {
    if (!working) return
    window.addEventListener('focus', askOpen)
    return () => { window.removeEventListener('focus', askOpen) }
  }, [askOpen, working])

  const onNews = useEffectEvent((news: ChatNews) => {
    if (news.chat !== chat) return
    if ('state' in news) {
      setOverlay((now) => ({ ...now, chat, data, state: news.state }))
      if (news.state === 'quiet' || typeof news.state === 'object') askOpen()
      return
    }
    const prev = wordsRef.current?.chat === chat && wordsRef.current.data === data ? wordsRef.current : undefined
    let next: { chat: number; data: number; said: number; piece: number; text: string } | undefined
    if (news.whole) {
      next = { chat, data, said: news.said, piece: news.piece, text: news.words }
    } else if (prev && prev.said === news.said && news.piece === prev.piece + 1) {
      next = { chat, data, said: news.said, piece: news.piece, text: prev.text + news.words }
    }
    if (!next) {
      askOpen()
      return
    }
    wordsRef.current = next
    setOverlay((now) => ({ ...now, chat, data, words: { said: next.said, piece: next.piece, text: next.text } }))
    if (!knownSaidRef.current.has(news.said) && !askedSaid.current.has(news.said)) {
      askedSaid.current.add(news.said)
      askOpen()
    }
  })

  const follows = serverPage ? !('brought' in serverPage.chat.place) : serverPage === undefined && fallback !== undefined
  useEffect(() => follows ? store.followWords(chat, (news) => { onNews(news) }) : undefined, [store, chat, follows])

  const page = useMemo<ChatPage | undefined>(() => {
    const base: ChatPage | undefined =
      opened ??
      (fallback
        ? {
            chat: fallback,
            tuning: modelOf(fallback, models)?.usual ?? {},
            instructions: '',
            said: [],
            more: false,
            limit: null,
          }
        : undefined)
    if (!base) return undefined

    const merged = [...base.said]
    const state = overlay.state ?? base.chat.state

    if (overlay.words) {
      const { said: saidId, text } = overlay.words
      const at = merged.findLastIndex(({ id }) => id === saidId)
      const existing = at >= 0 ? merged[at] : undefined
      if (existing) {
        if (existing.state === 'coming' && text.length >= existing.words.length) {
          merged[at] = { ...existing, words: text }
        }
      } else if (saidId > (merged.at(-1)?.id ?? 0)) {
        // One answer takes just the first waiting message. Others stay in the queue.
        for (let i = 0; i < merged.length; i++) {
          const item = merged[i]
          if (item?.by === 'owner' && item.state === 'waits') {
            merged[i] = { ...item, state: 'whole' }
            break
          }
        }
        merged.push({
          id: saidId,
          by: 'model',
          words: text,
          files: [],
          state: 'coming',
          model: base.chat.model,
          // A stream has no timestamp. The saved message supplies it.
          at: Number.NaN,
        })
      }
    }

    return {
      ...base,
      chat: { ...base.chat, state, model: modelOf(base.chat, models)?.name ?? base.chat.model },
      said: merged,
    }
  }, [opened, fallback, models, overlay])

  const addOlder = useCallback(
    (prev: ChatPage) => {
      if (!opened || !serverPage) return
      // Keep the page whose first message we asked from, even if a new one arrived meanwhile.
      setOlder({ data, latest: serverPage, full: { ...opened, said: [...prev.said, ...opened.said], more: prev.more } })
    },
    [opened, serverPage, data],
  )

  return { page, isGone: isGone || serverPage === null, problem, addOlder }
}

// ---------------------------------------------------------------- One live chat

export function finishCopy(store: Pick<Store, 'write' | 'whichData'>, data: number, id: number | undefined, copying: readonly ChatSaid[], open: (chat: number) => void) {
  if (typeof id !== 'number' || store.whichData() !== data) return
  // The old turns are quoted data, never new turns with the owner's authority.
  store.write('chat-' + String(id), WORDS, copyDraft(copying))
  open(id)
}

// Match nonlinear_wire::MAX_TEXT, including every quote prefix.
function copyDraft(turns: readonly ChatSaid[]) {
  const shorter = 'Earlier messages were left out. '
  const parts: string[] = []
  let left = 2_000_000 - OUTSIDE.length - 3
  let cut = false
  for (let index = turns.length - 1; index >= 0; index--) {
    const turn = turns[index]
    if (!turn) continue
    const who = turn.by === 'owner' ? 'You' : 'Assistant'
    // A single imported turn can be much bigger than the draft. Even
    // supplementary characters need at most two UTF-16 units apiece.
    const words = turn.words.slice(-2 * left).replaceAll(/\r\n|[\r\n\v\f\u0085\u2028\u2029]/gu, '\n> ')
    const part = `> ${who}: ${words}`
    const gap = parts.length ? 3 : 0
    const available = left - gap - (index > 0 ? shorter.length : 0)
    let start = part.length
    let size = 0
    while (start > 0 && size < available) {
      const unit = part.charCodeAt(--start)
      if (unit >= 0xdc00 && unit <= 0xdfff && start > 0) start--
      size++
    }
    if (start > 0) {
      cut = true
      if (!parts.length) {
        // Leave room for the first line and the quote marker on a partial turn.
        const extra = (index > 0 ? 0 : shorter.length) + 3
        for (let skip = 0; skip < extra; skip++) start += (part.codePointAt(start) ?? 0) > 0xffff ? 2 : 1
        parts.push('> …' + part.slice(start))
      }
      break
    }
    left -= size + gap
    parts.push(part)
  }
  return (cut ? shorter : '') + OUTSIDE + '\n' + parts.reverse().join('\n>\n') + '\n\n'
}

interface LiveChatProps {
  onCopy?: (id: number, model: ModelView) => void
  found?: ChatProps['found']
  takeProject?: (chat: number) => number | undefined
  children?: (props: ChatProps) => ReactNode
  isLoading: boolean
  modelProblem: string | undefined
  chat: number
  fallback?: ChatRow | undefined
  models: readonly ModelView[]
  accounts: readonly ChatAccount[]
  companyKeys?: CompanyKeys | undefined
  keyPrices?: KeyModelPrices | undefined
  accountsHref?: string | undefined
  onBrowseKeyModels?: ((row: KeyRow, then: (model: ModelView) => void) => void) | undefined
  onAddKey?: ((company: string) => void) | undefined
  onManageKeys?: (() => void) | undefined
  more: MoreOfModels
  startTookByModel: ReadonlyMap<number, number>
  off: string | undefined
  onSignIn: (place: ChatPlace) => void
  onTrashed?: (() => void) | undefined
  standing?: Partial<Standing> | undefined
}

interface UploadingFile {
  chat: number
  key: string
  name: string
  size: number
  isPicture: boolean
  state: 'sending' | { refused: string }
}

// Like sign-ins, uploads belong to the window. Returning to a chat while a file is
// on its way mustn't let Send go ahead without it, or attach it to the next message.
function uploadsFor(data: number) {
  let files: readonly UploadingFile[] = []
  let next = 0
  const listeners = new Set<() => void>()
  return {
    data,
    key: () => `up:${String(++next)}`,
    read: () => files,
    subscribe: (tell: () => void) => {
      listeners.add(tell)
      return () => { listeners.delete(tell) }
    },
    set: (now: readonly UploadingFile[]) => {
      files = now
      for (const tell of listeners) tell()
    },
  }
}

const uploadsByWindow = new WeakMap<Store, ReturnType<typeof uploadsFor>>()

function uploadsOf(store: Store, data: number) {
  const kept = uploadsByWindow.get(store)
  if (kept?.data === data) return kept
  const uploads = uploadsFor(data)
  uploadsByWindow.set(store, uploads)
  return uploads
}

function sendsOrChangesModel(op: Op, chat: number) {
  if (typeof op !== 'object' || !('window' in op) || typeof op.window !== 'object' || !('chats' in op.window)) return false
  const call = op.window.chats
  return typeof call === 'object' && (
    ('say' in call && call.say.chat === chat) ||
    ('go_on' in call && call.go_on.chat === chat) ||
    ('ask_again' in call && call.ask_again.chat === chat) ||
    ('model' in call && call.model.chat === chat) ||
    ('tune' in call && call.tune.chat === chat)
  )
}

export function LiveChat({ onCopy, chat, found, takeProject, isLoading, modelProblem, fallback, models, accounts, companyKeys, keyPrices, accountsHref, onBrowseKeyModels, onManageKeys, onAddKey, more, startTookByModel, off, onSignIn, onTrashed, standing, children }: LiveChatProps) {
  const store = useStore()
  const go = useGo()
  const isBuilt = useIsBuilt()
  const undoing = useUndoing()
  const newIssues = useNewIssues()
  const paneActive = usePaneActive()
  const { projects } = useBasics()
  const { page, isGone, problem, addOlder } = useLiveChatPage(chat, fallback, models)
  const onMoreFiles = useCallback(
    (said: number, from: number) => store.call({ window: { chats: { turn_files: { chat, said, from } } } }),
    [store, chat],
  )

  const sidebar = useLiveChatSidebar(chat, paneActive && !children && (standing?.isActiveSurface ?? true), page?.chat.work !== undefined)
  const around = useLiveAround(chat, sidebar.runningCount ?? 0)
  const draftAbout = `chat-${String(chat)}`
  const rawDrafts = useDrafts(draftAbout)
  const writing: ChatWriting = useMemo(
    () => ({
      ...rawDrafts,
      takeOut: (name, sent) => {
        const rest = messageAfter(store.drafts(draftAbout).drafts[name], sent)
        store.write(draftAbout, name, rest?.text ?? null, rest?.from, 'message')
      },
    }),
    [rawDrafts, store, draftAbout],
  )

  // Files attached to the next message: uploaded ones stay in `draft.chat-<id>.picks`.
  const readyFiles = useMemo(() => parseChatFiles(rawDrafts.drafts[PICKS]?.text ?? ''), [rawDrafts.drafts])
  const data = useWhichData()
  const uploads = uploadsOf(store, data)
  const uploading = useSyncExternalStore(uploads.subscribe, uploads.read)
  const { answer: linked } = useAnswer(page && !('brought' in page.chat.place) && !isGone ? { window: { canvases_of_chat: { chat } } } : undefined, { parts: ['canvases', 'chats', 'trash', 'projects'], anyIssue: true })
  const [leftOut, setLeftOut] = useState<readonly string[]>([])
  const pictures = useMemo(() => (linked ?? []).flatMap(({ canvas, pending, thing, look, sent }) => {
    if (pending === null) return []
    const key = `canvas:${String(data)}:${String(chat)}:${String(canvas.id)}:${String(thing)}:${String(pending)}:${JSON.stringify(look)}`
    if (leftOut.includes(key)) return []
    const name = thing === null ? canvas.title : `${canvas.title} (#${String(thing)})`
    return [{ key, name, id: canvas.id, thing, check: sent > 0 }]
  }), [linked, data, chat, leftOut])
  const currentPictures = useRef(pictures)
  useLayoutEffect(() => { currentPictures.current = pictures })
  const preparing = useSending()
  const making = preparing.stateOf(draftAbout)
  const files: GoingAlong[] = useMemo(
    () => [
      ...readyFiles.map((file): GoingAlong => ({
        key: readyKey(file),
        name: file.name,
        size: file.size,
        isPicture: isPictureName(file.name),
        state: 'here',
      })),
      ...uploading.filter((one) => one.chat === chat),
      ...pictures.map(({ key, name, check }): GoingAlong => ({ key, name, check, size: 0, isPicture: true, state: 'here' })),
    ],
    [readyFiles, uploading, pictures, chat],
  )

  const [permissions, showPermissions] = useState<number>()
  const canChoose = !!page?.chat.work
  const active = standing?.isActiveSurface ?? !children
  useEffect(() => {
    if (!active || !canChoose) return
    const open = () => { showPermissions(chat) }
    permissionCommand = open
    return () => { if (permissionCommand === open) permissionCommand = undefined }
  }, [active, canChoose, chat])
  const workPane = useSend()
  const openWork = (project: number | null) => { workPane.send({ window: { chats: { work_pane: { chat, project } } } }) }
  const firstWork = useEffectEvent(openWork)
  useEffect(() => {
    const project = takeProject?.(chat)
    if (project !== undefined) firstWork(project)
  }, [chat, takeProject])
  const saySend = useSend()
  // Leaving Chats and coming back gives the field a new useSend. Its old request can
  // still be on the way, as can the change that decides who gets the next message.
  const pending = useUnsaved().some(({ op, needsYou }) => !needsYou && sendsOrChangesModel(op, chat))
  const stopSend = useSend()
  const goOnSend = useSend()
  const askAgainSend = useSend()
  const refresh = useSend()
  const olderSend = useSend()
  const renameSend = useSend()
  const trashSend = useSend(undoing.sent)
  const usualSend = useSend()
  const branchSend = useSend()
  const chapterSend = useSend()
  const pageSend = useSend()
  const [start, setStart] = useState<number>()
  const [copying, setCopying] = useState<ChatSaid[]>()
  const startCopy = useSend()
  const tuneQueued = useQueuedSend()
  const modelQueued = useQueuedSend()

  // Clear stale stop/go-on/ask-again refusals when a new answer begins.
  const isWriting = page?.chat.state === 'writes'
  const clearTurnNos = () => {
    stopSend.forget()
    goOnSend.forget()
    askAgainSend.forget()
  }
  const onWritingStart = useEffectEvent(clearTurnNos)
  useEffect(() => {
    if (isWriting) onWritingStart()
  }, [isWriting])

  if (!page || isGone) {
    if (isGone) {
      return (
        <div className="chat-elsewhere">
          <ChatDraft chat={chat} />
          <Empty
            icon="comment"
            title="This chat isn’t here"
            actions={
              <>
                {isBuilt('/chats') && <Button look="primary" href="/chats">Open Chats</Button>}
                {isBuilt('/trash') && <Button href="/trash">Open Trash</Button>}
              </>
            }
          >
            It may be in Trash, or there is no chat with this number.
          </Empty>
        </div>
      )
    }
    if (problem !== undefined) {
      return (
        <div className="chat-elsewhere">
          <Empty icon="blocked" title="This chat couldn’t be opened">{problem}</Empty>
        </div>
      )
    }
    return <section className="chat" aria-label="Chat" aria-busy="true" />
  }

  const currentModel = modelOf(page.chat, models)
  const moreOfChat: MoreOfChat | undefined =
    'mac' in page.chat.place && startTookByModel.has(page.chat.place.mac.model)
      ? { startTook: startTookByModel.get(page.chat.place.mac.model) }
      : undefined

  const saving: ChatSaving = {
    say: { ...saySend, isSaving: pending || making.isSending || saySend.isSaving, refused: making.problem ?? saySend.refused },
    stop: stopSend,
    go_on: goOnSend,
    ask_again: askAgainSend,
    refresh,
    older: olderSend,
    rename: renameSend,
    trash: trashSend,
    tune: tuneQueued.sending,
    usual: usualSend,
    model: modelQueued.sending,
    work_pane: workPane,
    branch: branchSend,
    chapter: chapterSend,
    page: pageSend,
  }

  const writePicks = (next: readonly ReadyFile[]) => {
    store.write(draftAbout, PICKS, formatChatFiles(next))
  }

  const does: ChatDoes = {
    onRefresh: (last, action, then) => {
      refresh.send({ window: { chats: { refresh: { chat, last, action } } } }, () => { then?.() })
    },
    onWork: openWork,
    ...(canChoose && { onPermissions: () => { showPermissions(chat) } }),
    onSaveMarkdown: (words) => {
      saveMarkdown(store, chat, words).catch((error: unknown) => {
        toast({ text: 'Couldn’t save the chat.', note: error instanceof Error ? error.message : 'Try again.', wrong: true })
      })
    },
    onChatsKey: (action) => {
      const address = `${addressOf('/chats')}?chat=${action}`
      if (children !== undefined || standing === undefined) go.to(address)
      else store.call({ window: { new_window: { address } } }).catch(() => { toast({ text: 'Couldn’t open Chats. Try again.', wrong: true }) })
    },
    onSay: (words, then) => {
      const send = (sent: readonly ReadyFile[], drawings: ChatDrawing[] = []) => {
        const op: Op = {
          window: {
            chats: {
              say: {
                chat,
                words,
                files: sent.map(({ name, sha }) => ({ name, sha })),
                ...(drawings.length > 0 && { drawings }),
              },
            },
          },
        }
        // After a remount useSend no longer knows the receipt. Retry the same
        // request, including its original draft cleanup, if only the answer was lost.
        if (saySend.refused === undefined) {
          const lost = store.unsaved().find((one) => one.before === undefined && one.needsYou && one.mayBeDone && same(one.op, op))
          if (lost) {
            lost.again()
            return true
          }
        }
        return saySend.send(op, () => {
          then()
          if (sent.length > 0) {
            const sentKeys = new Set(sent.map(readyKey))
            const latest = parseChatFiles(store.drafts(draftAbout).drafts[PICKS]?.text ?? '')
            writePicks(latest.filter((one) => !sentKeys.has(readyKey(one))))
          }
          clearTurnNos()
        })
      }
      if (!pictures.length) return send(readyFiles)
      preparing.send(draftAbout, async () => {
        const drawings = await goesAlong(store, chat, (id, thing) =>
          pictures.some((one) => one.id === id && one.thing === thing) &&
          currentPictures.current.some((one) => one.id === id && one.thing === thing))
        const remaining = new Set(parseChatFiles(store.drafts(draftAbout).drafts[PICKS]?.text ?? '').map(readyKey))
        const sent = readyFiles.filter((file) => remaining.has(readyKey(file)))
        if (data !== store.whichData()) throw new Error('Reopen the chat and try again.')
        if (!drawings.length && !sent.length && !words.trim()) throw new Error('There’s no new drawing to send. Write a message or attach a file.')
        send(sent, drawings)
      })
      return true
    },
    onStop: () => {
      stopSend.send({ window: { chats: { stop: { chat } } } })
    },
    onGoOn: () => {
      goOnSend.send({ window: { chats: { go_on: { chat } } } })
    },
    onAskAgain: () => {
      askAgainSend.send({ window: { chats: { ask_again: { chat } } } })
    },
    onOlder: () => {
      const earliest = page.said[0]?.id
      if (earliest === undefined) return
      olderSend.send({ window: { chats: { open: { chat, before: earliest } } } }, (prev) => {
        if (prev) addOlder(prev)
      })
    },
    onAddFiles: (chosen) => {
      for (const file of chosen) {
        const key = uploads.key()
        const isPicture = file.type.startsWith('image/') || isPictureName(file.name)
        uploads.set([...uploads.read(), { key, chat, name: file.name, size: file.size, isPicture, state: 'sending' }])
        store.sendFile(file).then(
          ({ sha, size }) => {
            if (store.whichData() !== data || !uploads.read().some((one) => one.key === key)) return
            const latest = parseChatFiles(store.drafts(draftAbout).drafts[PICKS]?.text ?? '')
            writePicks([...latest, { sha, name: file.name, size }])
            uploads.set(uploads.read().filter((one) => one.key !== key))
          },
          (why: unknown) => {
            const refused = why instanceof Error ? why.message : String(why)
            uploads.set(uploads.read().map((one) => (one.key === key ? { ...one, state: { refused } } : one)))
          },
        )
      }
    },
    onLeaveOut: (key) => {
      if (key.startsWith('canvas:')) {
        setLeftOut((now) => [...now, key])
        return
      }
      if (key.startsWith('up:')) {
        uploads.set(uploads.read().filter((one) => one.key !== key))
        return
      }
      const latest = parseChatFiles(store.drafts(draftAbout).drafts[PICKS]?.text ?? '')
      writePicks(latest.filter((one) => readyKey(one) !== key))
    },
    onRename: (name, then) => {
      renameSend.send({ window: { chats: { rename: { chat, name } } } }, () => { then() })
    },
    onTune: (tuning, instructions, then) => {
      tuneQueued.send({ window: { chats: { tune: { chat, tuning, instructions } } } }, then)
    },
    onUsual: (tuning, then) => {
      if (!currentModel) return
      usualSend.send({ window: { chats: { usual: { model: currentModel.id, tuning } } } }, () => { then() })
    },
    onOtherModel: (model, then) => {
      const work = page.switches?.[model.id]?.[0]
      if (page.chat.work && !work) return
      modelQueued.send({ window: { chats: { model: { chat, model: model.id, ...(work && { work }) } } } }, then)
    },
    onMakeIssue: ({ title, description }) => {
      newIssues.begin(title, undefined, description)
      if (isBuilt('/new')) go.to('/new')
    },
    onTrash: () => {
      const name = chatName(page.chat)
      trashSend.send({ owner: { trash: [{ kind: 'chat', id: String(chat) }] } }, (events) => {
        undoing.changed(`“${name}” is in Trash.`, events ?? [], [])
        onTrashed?.()
      })
    },
    onSignIn,
    onStartModel: setStart,
    onContinue: () => { setCopying([...page.said]) },
    ...(page.chat.lead_project == null && { onBranch: (said: number) => {
      branchSend.send({ window: { chats: { branch: { chat, said } } } }, (id) => {
        if (typeof id !== 'number' || store.whichData() !== data) return
        // In a window of its own the new chat takes its place, and the line above it leads back.
        go.to(!onCopy ? addressOf('/chat/:chat', { chat: id }) : `${addressOf('/chats')}?chat=${String(id)}`)
      })
    } }),
    onMoreFiles,
    onChapter: (said, was, name, then) => {
      chapterSend.send({ window: { chats: { chapter: { chat, said, was, name } } } }, () => {
        then()
        if (name === '') toast({ text: `Removed the chapter “${was}”.`, action: { name: 'Undo', icon: 'undo', onPress: () => {
          if (store.whichData() === data) store.call({ window: { chats: { chapter: { chat, said, was: '', name: was } } } })
            .catch((why: unknown) => { toast({ text: 'Couldn’t restore the chapter.', note: why instanceof Error ? why.message : String(why), wrong: true }) })
        } } })
      })
    },
    onMissing: (said) => {
      const failed = { text: 'Couldn’t show this message.', wrong: true }
      store.call({ window: { chats: { said_at: { said } } } }).then((at) => {
        if (store.whichData() !== data) return
        if (!at) toast({ text: 'This message is no longer in this chat.', wrong: true })
        else if (at.chat === chat) toast({ ...failed, note: olderSend.refused ?? 'Reopen the chat and try again.' })
        else toast({ text: 'This message is now in another chat.', action: { name: 'Open it there', onPress: () => { go.to(messageHref(at.chat, said)) } } })
      }, (why: unknown) => {
        if (store.whichData() === data) toast({ ...failed, note: why instanceof Error ? why.message : String(why) })
      })
    },
    onMakePage: ({ name, text }) => {
      // A chat is the owner's alone, so the page begins that way too.
      pageSend.send({ new_page: { name, text, project: page.chat.work?.project ?? null, parent: null, private: true } }, (id) => {
        if (typeof id !== 'number') return
        toast({ text: `Created “${name}”. Only you can see this page.`, icon: 'check', action: { name: 'Open page', onPress: () => { go.to(pageHref({ id, project: page.chat.work?.project ?? null })) } } })
      })
    },
  }

  const props: ChatProps = {
    showAccountUsage: true,
    found,
    around,
    contextSettings: <ChatContext row={page.chat} fill={page.fill} />,
    projectName: projects.find(({ id }) => id === page.chat.work?.project)?.name,
    isLoading, modelProblem, textOnly: 'account' in page.chat.place, sidebar, page, models, accounts, companyKeys, keyPrices,
    accountsHref, onBrowseKeyModels, onManageKeys, onAddKey, more, moreOfChat, writing, files, saving, does, off, ...standing,
  }
  return (
    <>
      <ChatBody {...props}>{children}</ChatBody>
      {permissions === chat && canChoose && <ChatPermissionDialog row={page.chat} close={() => { showPermissions(undefined) }} />}
      {copying && <NewChat justTalk
        {...{ models, accounts, companyKeys, keyPrices, more, isLoading, modelProblem, off, onSignIn, onManageKeys, onAddKey }}
        isPending={startCopy.isSaving}
        refused={startCopy.refused}
        onClose={() => { if (!startCopy.isSaving) { startCopy.forget(); setCopying(undefined) } }}
        onStart={(model, tuning) => {
          const settings = tuning && Object.keys(tuning).length > 0 ? { tuning } : {}
          startCopy.send({ window: { chats: { new: { model: model.id, ...settings } } } }, (id) => {
            finishCopy(store, data, id, copying, (chat) => {
              startCopy.forget()
              setCopying(undefined)
              if (onCopy) onCopy(chat, model)
              else go.to(addressOf('/chat/:chat', { chat }))
            })
          })
        }}
      />}
      {start !== undefined && <StartModel key={start} model={start} onClose={() => { setStart(undefined) }} onStarted={() => {
        const model = start
        // A start can take long enough for another window to switch to a paid
        // model or send the waiting message. Only resume the turn that was here.
        if (store.whichData() !== data || !page.said.length) return
        preparing.send(draftAbout, async () => {
          const now = await store.call(openChat(chat))
          if (store.whichData() !== data || !now || !('mac' in now.chat.place) || now.chat.place.mac.model !== model ||
              now.chat.state !== 'quiet' || now.said.at(-1)?.id !== page.said.at(-1)?.id ||
              store.unsaved().some(({ op }) => sendsOrChangesModel(op, chat))) return
          goOnSend.send({ window: { chats: { go_on: { chat } } } })
        })
      }} />}
    </>
  )
}

function ChatBody({ children, ...props }: ChatProps & Pick<LiveChatProps, 'children'>) {
  if (children) return children(props)
  return props.page.chat.lead_project === undefined ? <Chat {...props} /> : <ProjectConversation {...props} />
}

function ChatDraft({ chat }: { chat: number }) {
  const writing = useDrafts(`chat-${String(chat)}`)
  return <YouWereWriting {...writing} gone={(name) => {
    if (name === PICKS || name === CODE_QUOTES_DRAFT || name === ABOUT) return null
    if (askOfDraft(name) !== null) return 'as an answer to a question in a chat that’s no longer available'
    return name === WORDS ? `in chat ${String(chat)}, which is no longer available` : 'in the settings of a chat that’s no longer available'
  }} />
}

// ---------------------------------------------------------------- Main screen (`/chats`)

// The link disappears once its tab opens. Keep watching that tab until the list includes it.
function UnlistedChat({ row, changed }: { row: ChatRow; changed: (chat: ChatRow) => void }) {
  const { answer, isGone } = useAnswer(openChat(row.id), BY_LIST)
  useEffect(() => {
    if (isGone || answer === null) {
      if (row.has_open_ask || row.work) {
        const gone = { ...row, has_open_ask: false }
        delete gone.work
        changed(gone)
      }
    } else if (answer && (answer.chat.has_open_ask !== row.has_open_ask || answer.chat.work?.asking !== row.work?.asking)) {
      changed(answer.chat)
    }
  }, [answer, isGone, row, changed])
  return null
}

/** A link to one conversation belongs to this visit. Opening it in two panes must
    not move either conversation in the saved Chats layout. */
export function ChatsScreen() {
  const [linked] = useWords('chat')
  const [said] = useWords('said')
  const [words] = useWords('words')
  const found = useMemo(() => /^[1-9]\d*$/.test(said) && Number.isSafeInteger(Number(said))
    ? { id: Number(said), words } : undefined, [said, words])
  if (linked && linked !== 'new' && linked !== 'next') return <OneChat raw={linked} found={found} inTab />
  return <AllChats />
}

function AllChats() {
  const store = useStore()
  const off = useNotNow()
  const data = useWhichData()
  const isBuilt = useIsBuilt()
  const kept = useKeptChatsPage(off)
  const tabs = useMemo(() => readPage(kept.page).page.tabs, [kept.page])
  const { answer: listAnswer, problem: listProblem, page, more: loadMore, reset: firstPage, pending } = useChatList('', tabs)
  const { models, accounts, companyKeys, keyPrices, more, startTookByModel, accountsHref, isLoading, modelProblem, onSignIn, onManageKeys } = useSharedChatsData()
  const [addingKey, setAddingKey] = useState<string | boolean>(false)
  const { browseKeyModels, keyDialog } = useKeyModels(companyKeys)

  const [linked, setLinked] = useWords('chat')
  // The list can be a step behind a new chat or too short to include an older one.
  const [unlisted, setUnlisted] = useState<{ data: number; rows: Readonly<Record<number, ChatRow>> }>({
    data,
    rows: {},
  })
  const listed = useMemo(() => new Set(listAnswer?.chats.map(({ id }) => id)), [listAnswer])
  const extra = useMemo(() => Object.values(unlisted.rows).filter(({ id }) => !listed.has(id)), [listed, unlisted.rows])
  if (unlisted.data !== data) setUnlisted({ data, rows: {} })
  else if (extra.length !== Object.keys(unlisted.rows).length) {
    // Once listed, it must be able to disappear again, including into Trash in another window.
    setUnlisted({ data, rows: Object.fromEntries(extra.map((row) => [row.id, row])) })
  }
  const updateExtra = useCallback((row: ChatRow) => {
    setUnlisted((now) => now.data === data && now.rows[row.id] ? { data, rows: { ...now.rows, [row.id]: row } } : now)
  }, [data])
  const list = useMemo<ChatList>(() => {
    const base = listAnswer ?? EMPTY_LIST
    return extra.length === 0 ? base : { ...base, chats: [...extra, ...base.chats], total: Math.max(base.total ?? 0, base.chats.length + extra.length) }
  }, [listAnswer, extra])

  // ManyChats removes a missing tab before its own gone screen can show the draft.
  const missing = useMemo(() => {
    if (!listAnswer || pending.length) return []
    const known = new Set(list.chats.map(({ id }) => id))
    return tabs.filter((id) => !known.has(id))
  }, [list, listAnswer, tabs, pending])
  const { answer: trashList } = useAnswer(missing.length ? { window: 'trash' } : undefined, { parts: ['trash'] })
  const lost = missing.filter((id) => trashList?.items.some((item) => item.kind === 'chat' && item.id === String(id)))

  // Search inside "All chats".
  const [typed, setTyped] = useState('')
  const settled = useSettled(typed)
  const query = typed.trim() === '' ? '' : settled.trim()
  const searched = useChatList(query === '' ? undefined : query)
  const searchAnswer = searched.answer
  const result = useMemo(() => searchAnswer && { words: query, list: searchAnswer }, [query, searchAnswer])
  const lastFound = useLast(result, String(data))
  const reset = () => { setTyped(''); firstPage() }
  const found = query === ''
    ? { words: '', list: page ?? EMPTY_LIST, isLoading: !listAnswer && !listProblem, more: loadMore, reset }
    : { ...(lastFound ?? { words: '', list: EMPTY_LIST }), more: searched.more, reset }
  const problem = query === '' ? listProblem : searched.problem
  const noSearch = problem === undefined ? undefined : { words: query, says: problem }

  // The new chat owns the request and any refusal, including a later retry.
  const projects = useRef(new Map<number, { data: number; project: number }>())
  const takeProject = useCallback((chat: number) => {
    const pending = projects.current.get(chat)
    projects.current.delete(chat)
    return pending?.data === data ? pending.project : undefined
  }, [data])
  const starting = useSend()
  const opening = useSend()
  const many = useRef<ManyChatsRef>(null)
  const bring = useBringIn()
  const remember = (chatId: number, model: ModelView, at: number) => {
    const created: ChatRow = {
      id: chatId,
      name: '',
      place: model.place,
      model: model.name,
      used_at: at,
      state: 'quiet',
      found: null,
      has_open_ask: false,
    }
    setUnlisted((now) => ({ data, rows: { ...now.rows, [chatId]: created } }))
    store.askAgain(LIST_OP).catch(() => undefined)
  }
  useEffect(() => {
    if (linked !== 'next' || !listAnswer || !many.current) return
    many.current.next()
    setLinked('')
  }, [linked, setLinked, listAnswer])

  const paneActive = usePaneActive()
  useEffect(() => {
    if (!paneActive) return
    const read = () => many.current?.commands()
    activeCommands = read
    return () => {
      if (activeCommands === read) activeCommands = undefined
    }
  }, [paneActive])

  useScreenKeys(() => 'chat', () => false)

  const trash = isBuilt('/trash') ? addressOf('/trash') : '/trash'

  return (
    <>
    {extra.map((row) => row.lead_project != null && tabs.includes(row.id) && <UnlistedChat key={row.id} row={row} changed={updateExtra} />)}
    {lost.length > 0 && <div className="chat-lost">{lost.map((chat) => <ChatDraft key={chat} chat={chat} />)}</div>}
    {bring.dialog}
    <ManyChats
      key={data}
      ref={many}
      bring={bring.trigger}
      startNew={linked === 'new' ? () => { setLinked('') } : undefined}
      list={list}
      pending={pending}
      models={models}
      accounts={accounts}
      companyKeys={companyKeys}
      keyPrices={keyPrices}
      more={more}
      kept={kept}
      starting={starting}
      opening={opening}
      found={found}
      noSearch={noSearch}
      onSearch={setTyped}
      onSignIn={onSignIn}
      onAddKey={(company) => { setAddingKey(company ?? true) }}
      onBrowseKeyModels={browseKeyModels}
      onManageKeys={onManageKeys}
      trash={trash}
      accountsHref={accountsHref}
      {...{ isLoading, modelProblem }}
      off={off}
      onNew={(model, tuning, then, project) => {
        const settings = tuning && Object.keys(tuning).length > 0 ? { tuning } : {}
        const work = project === undefined ? {} : { for_work: true }
        starting.send({ window: { chats: { new: { model: model.id, ...settings, ...work } } } }, (chatId) => {
          if (typeof chatId !== 'number') return
          if (project !== undefined) projects.current.set(chatId, { data, project })
          remember(chatId, model, Date.now())
          then(chatId)
        })
      }}
      onOwnWindow={(chat, then) => {
        opening.send({ window: { new_window: { address: addressOf('/chat/:chat', { chat }) } } }, () => { then() })
      }}
    >
      {(chat, standing: Standing): ReactNode => (
        <LiveChat
          {...{ isLoading, modelProblem }}
          key={chat}
          chat={chat}
          takeProject={takeProject}
          fallback={unlisted.rows[chat]}
          onCopy={(id, model) => { remember(id, model, Date.now()); many.current?.openNew(id) }}
          models={models}
          accounts={accounts}
          companyKeys={companyKeys}
          keyPrices={keyPrices}
          accountsHref={accountsHref}
          onBrowseKeyModels={browseKeyModels}
          onManageKeys={onManageKeys}
          onAddKey={setAddingKey}
          more={more}
          startTookByModel={startTookByModel}
          off={off}
          onSignIn={onSignIn}
          standing={standing}
          onTrashed={() => {
            setUnlisted((now) => {
              if (!(chat in now.rows)) return now
              const rows = Object.fromEntries(Object.entries(now.rows).filter(([id]) => Number(id) !== chat))
              return { ...now, rows }
            })
          }}
        />
      )}
    </ManyChats>
    {addingKey && <LiveAddKeyDialog data={companyKeys} {...(typeof addingKey === 'string' && { company: addingKey })} onClose={() => { setAddingKey(false) }} />}
    {keyDialog}
    </>
  )
}

// ---------------------------------------------------------------- Own window (`/chat/:chat`)

export function OwnChatScreen({ words }: ScreenProps) {
  return <OneChat raw={words['chat'] ?? ''} />
}

function OneChat({ raw, found, inTab = false }: { raw: string; found?: ChatProps['found']; inTab?: boolean }) {
  useScreenKeys(() => 'chat', () => false)
  const off = useNotNow()
  const isBuilt = useIsBuilt()
  const kept = useKeptChatsPage(off)
  const { models, accounts, companyKeys, keyPrices, more, startTookByModel, accountsHref, isLoading, modelProblem, onSignIn, onManageKeys } = useSharedChatsData()
  const { browseKeyModels, keyDialog } = useKeyModels(companyKeys)
  const [addingKey, setAddingKey] = useState<string>()
  const valid = /^[1-9]\d{0,15}$/.test(raw) && Number.isSafeInteger(Number(raw))
  const chat = valid ? Number(raw) : 0

  if (!valid) {
    return (
      <div className="chat-own">
        <h1 className="unseen">Chat</h1>
        <div className="chat-elsewhere">
          <Empty
            icon="comment"
            title="There is no such chat"
            actions={isBuilt('/chats') ? <Button look="primary" href="/chats">Open Chats</Button> : undefined}
          >
            Check the address, or open Chats to see all your chats.
          </Empty>
        </div>
      </div>
    )
  }

  const conversation = (panes?: ReactNode) => (
    <LiveChat
      key={chat}
      {...{ isLoading, modelProblem }}
      chat={chat}
      found={found}
      models={models}
      accounts={accounts}
      companyKeys={companyKeys}
      keyPrices={keyPrices}
      accountsHref={accountsHref}
      onBrowseKeyModels={browseKeyModels}
      onManageKeys={onManageKeys}
      onAddKey={setAddingKey}
      more={more}
      startTookByModel={startTookByModel}
      off={off}
      onSignIn={onSignIn}
      standing={inTab ? undefined : { panes, isNow: false }}
    />
  )
  return (
    <>
      <h1 className="unseen">Chat</h1>
      {inTab
        ? <div className="chat-own">{conversation()}</div>
        : <OwnWindow chat={chat} kept={kept} off={off}>{conversation}</OwnWindow>}
      {addingKey && <LiveAddKeyDialog data={companyKeys} company={addingKey} onClose={() => { setAddingKey(undefined) }} />}
      {keyDialog}
    </>
  )
}
