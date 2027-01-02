import { useCallback, useEffect, useMemo, useState } from 'react'
import { Dialog } from '../../parts/dialog.tsx'
import { Refused } from '../../parts/refused.tsx'
import { toast } from '../../parts/toast.tsx'
import { useAnswer, useDrafts, useNotNow, usePref, useStore } from '../../store/hooks.tsx'
import type { Company } from '../../wire/Company.ts'
import type { CompanyKeys } from '../../wire/CompanyKeys.ts'
import type { KeyLimit } from '../../wire/KeyLimit.ts'
import type { KeyModels } from '../../wire/KeyModels.ts'
import type { KeyRow } from '../../wire/KeyRow.ts'
import type { KeySettings } from '../../wire/KeySettings.ts'
import type { ModelView } from '../../wire/ModelView.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { BY_CHATS, LIST_OP } from '../chats/props.ts'
import { chatName } from '../chats/words.ts'
import { useChatsPage } from '../chats/kept-page.ts'
import { useAskedEachDay } from '../crew/live-asks.ts'
import { bringUp } from '../../parts/panes/layout.ts'
import { useIsBuilt } from '../shell/around.ts'
import { useGo } from '../shell/router.tsx'
import { addressOf } from '../shell/screen.ts'
import { AllKeysLimitDialog, KeyRemoveDialog, KeyReplaceDialog } from './key-dialogs.tsx'
import { KeyFormDialog } from './key-form.tsx'
import { KEY_FORM } from './kept-form.ts'
import { KeyModelsDialog } from './key-models.tsx'
import { KeysSection } from './keys-section.tsx'

export const COMPANY_KEYS_OP = { window: 'company_keys' } as const
export const BY_KEYS = { parts: ['chats'] as const }
const STARRED_PREF = 'keys.starred'

const isStringArray = (value: JsonValue): value is string[] =>
  Array.isArray(value) && value.every((one) => typeof one === 'string')

const errorOf = (why: unknown) => (why instanceof Error ? why.message : String(why))

/** Reads the live company keys table and active/removed keys, updating whenever `chats` changes, and when
    the day does: what was spent "today" and "this month" begins anew then. */
export function useCompanyKeys() {
  useAskedEachDay(COMPANY_KEYS_OP)
  return useAnswer(COMPANY_KEYS_OP, BY_KEYS)
}

/** Starred model IDs per key, kept with the other settings (`keys.starred` as `"<keyId>:<modelName>"`). */
export function useStarredKeyModels(keyId: number) {
  const [all, setAll] = usePref<string[]>(STARRED_PREF, [], isStringArray)
  const prefix = `${String(keyId)}:`
  const starred = useMemo(
    () => all.filter((one) => one.startsWith(prefix)).map((one) => one.slice(prefix.length)),
    [all, prefix],
  )
  const toggle = useCallback(
    (modelName: string) => {
      const entry = `${prefix}${modelName}`
      const next = all.includes(entry) ? all.filter((one) => one !== entry) : [...all, entry]
      setAll(next)
    },
    [all, prefix, setAll],
  )
  return { starred, toggle }
}

/** Reusable Add Key dialog connected to the store (used on AI accounts, Chats, and Welcome). */
export function LiveAddKeyDialog({
  data: given,
  company,
  resumes = false,
  onAdded,
  onClose,
}: {
  /** Goes on with a key that was begun and never entered. For where nothing else lists it. */
  resumes?: boolean
  data?: CompanyKeys | undefined
  company?: string
  onAdded?: ((keyId: number) => void) | undefined
  onClose: () => void
}) {
  const store = useStore()
  const off = useNotNow()
  const { answer: fetched, problem } = useCompanyKeys()
  const data = given ?? fetched
  const [isSaving, setSaving] = useState(false)
  const [isAskingKey, setAskingKey] = useState(false)
  const [refused, setRefused] = useState<string>()
  const [waitingForKey, setWaitingForKey] = useState<{ cancelled: boolean; rowId: number }>()
  // Once, with the first answer: the list of keys can still be on its way when this opens.
  const [looksForOne, setLooksForOne] = useState(resumes)
  if (looksForOne && data) {
    setLooksForOne(false)
    const row = data.keys.find(({ state }) => state === 'waiting')
    if (row) setWaitingForKey({ cancelled: false, rowId: row.id })
  }
  const [changing, setChanging] = useState<'edit' | 'remove'>()
  const { drafts, write, putAway } = useDrafts('crew')
  const draft = company === undefined ? KEY_FORM : `${KEY_FORM} ${company}`

  const waiting = data?.keys.find((one) => one.id === waitingForKey?.rowId)
  useEffect(() => {
    if (waiting && waiting.state !== 'waiting') onClose()
  }, [waiting, onClose])

  const askKeyFor = useCallback(
    async (rowId: number) => {
      setAskingKey(true)
      setRefused(undefined)
      try {
        const fresh = await store.call(COMPANY_KEYS_OP)
        const row = fresh.keys.find((one) => one.id === rowId)
        if (row?.state !== 'waiting') {
          toast({ text: 'This key changed in another window. Check AI accounts.' })
          onClose()
          return
        }
        const said = await store.call({ window: { ask_company_key: { id: rowId, seen: row.changed_at } } })
        store.askAgain(COMPANY_KEYS_OP).catch(() => undefined)
        if (said === null) {
          setWaitingForKey({ cancelled: true, rowId })
          return
        }
        toast({ text: said, icon: 'check' })
        onAdded?.(rowId)
        onClose()
      } catch (why) {
        setWaitingForKey({ cancelled: false, rowId })
        setRefused(errorOf(why))
        store.askAgain(COMPANY_KEYS_OP).catch(() => undefined)
      } finally {
        setAskingKey(false)
      }
    },
    [store, onAdded, onClose],
  )

  const handleSave = (settings: KeySettings, fields: string) => {
    setSaving(true)
    setRefused(undefined)
    store
      .call({ window: { save_company_key: { id: null, settings, seen: null } } })
      .then(
        async (rowId) => {
          setSaving(false)
          putAway(draft, fields)
          const needsKey = settings.service === null || settings.service.needs_key
          if (!needsKey) {
            store.askAgain(COMPANY_KEYS_OP).catch(() => undefined)
            toast({ text: `Added “${settings.name}”.`, icon: 'check' })
            onAdded?.(rowId)
            onClose()
            return
          }
          await askKeyFor(rowId)
        },
        (why: unknown) => {
          setSaving(false)
          setRefused(errorOf(why))
          store.askAgain(COMPANY_KEYS_OP).catch(() => undefined)
        },
      )
      .catch(() => undefined)
  }

  if (!data) {
    return (
      <Dialog isOpen title="Add an API key" close="Close" onClose={onClose}>
        {problem === undefined
          ? <p role="status">Loading API keys…</p>
          : <Refused what="Couldn’t load API keys.">{problem}</Refused>}
      </Dialog>
    )
  }
  if (waiting && changing) {
    const Change = changing === 'edit' ? LiveEditKeyDialog : LiveRemoveKeyDialog
    return <Change data={data} row={waiting} off={off} onClose={() => { setChanging(undefined) }} />
  }
  return (
    <KeyFormDialog
      mode="add"
      kept={drafts[draft]?.text}
      onKeep={(fields) => { write(draft, fields, undefined, 'choice') }}
      companies={company ? data.companies.filter((one) => one.id === company) : data.companies}
      existingKeys={data.keys}
      waitingForKey={waitingForKey}
      waitingName={waiting?.settings.name}
      onEditWaiting={waiting && (() => { setChanging('edit') })}
      onDiscardWaiting={waiting && (() => { setChanging('remove') })}
      isSaving={isSaving}
      isAskingKey={isAskingKey}
      refused={refused}
      off={off}
      onSave={handleSave}
      onRetryAsk={
        waitingForKey
          ? () => {
              askKeyFor(waitingForKey.rowId).catch(() => undefined)
            }
          : undefined
      }
      onClose={onClose}
    />
  )
}

/** Reusable Models dialog connected to the store (used on AI accounts and Chats model picker). */
export function LiveKeyModelsDialog({
  row,
  company,
  pickVerb = 'Start chat',
  onPicked,
  onClose,
}: {
  row: KeyRow
  company: Company | undefined
  pickVerb?: string
  onPicked: (model: ModelView) => void | Promise<void>
  onClose: () => void
}) {
  const store = useStore()
  const off = useNotNow()
  const { answer: keys } = useCompanyKeys()
  const current = keys?.keys.find((one) => one.id === row.id) ?? row
  const removed = current.state === 'removed'
  useEffect(() => {
    if (removed) onClose()
  }, [removed, onClose])
  const cachedOp = useMemo(() => ({ window: { key_models: { id: row.id, refresh: false } } }), [row.id])
  const { answer: cached, problem: cachedProblem } = useAnswer(cachedOp, BY_KEYS)
  const { starred, toggle } = useStarredKeyModels(row.id)
  const [fresh, setFresh] = useState<{ id: number; data: KeyModels }>()
  const listsModels = company?.lists_models ?? false
  const [isRefreshing, setRefreshing] = useState(listsModels)
  const [refreshError, setRefreshError] = useState<string>()
  const [isPicking, setPicking] = useState(false)
  const [pickRefused, setPickRefused] = useState<string>()

  const refresh = useCallback(
    (keyId: number, signal: { cancelled: boolean }) => {
      store
        .call({ window: { key_models: { id: keyId, refresh: true } } })
        .then(
          (result) => {
            if (signal.cancelled) return
            setFresh({ id: keyId, data: result })
            setRefreshing(false)
            store.askAgain(cachedOp).catch(() => undefined)
            // The picker matches each price to the date on the key's list.
            store.askAgain(COMPANY_KEYS_OP).catch(() => undefined)
          },
          (why: unknown) => {
            if (signal.cancelled) return
            setRefreshing(false)
            setRefreshError(errorOf(why))
          },
        )
        .catch(() => undefined)
    },
    [store, cachedOp],
  )

  // Send refresh:true once on opening this key's model list when the company supports listing models.
  useEffect(() => {
    if (!listsModels || removed) return
    const signal = { cancelled: false }
    refresh(row.id, signal)
    return () => {
      signal.cancelled = true
    }
  }, [row.id, listsModels, removed, refresh])

  // A refresh in another window can supersede the one we asked for here.
  const baseData = fresh?.id === row.id && (fresh.data.as_of ?? 0) >= (cached?.as_of ?? 0) ? fresh.data : cached
  const problem = refreshError ?? baseData?.problem ?? cachedProblem ?? null
  const mergedData: KeyModels | undefined = baseData
    ? { ...baseData, problem }
    : problem !== null
      ? { models: [], as_of: null, problem }
      : undefined

  const handlePick = (modelName: string) => {
    if (isPicking || off !== undefined) return
    setPicking(true)
    setPickRefused(undefined)
    store
      .call({ window: { pick_key_model: { id: row.id, name: modelName } } })
      .then((modelView) => {
        store.askAgain({ window: { chats: 'models' } }).catch(() => undefined)
        return onPicked(modelView)
      })
      .catch((why: unknown) => { setPickRefused(errorOf(why)) })
      .finally(() => { setPicking(false) })
  }

  return (
    <KeyModelsDialog
      row={current}
      company={company}
      data={mergedData}
      isLoading={mergedData === undefined}
      isRefreshing={isRefreshing}
      isPicking={isPicking}
      pickRefused={pickRefused}
      starred={starred}
      onToggleStar={toggle}
      onRefresh={listsModels ? () => {
        setRefreshing(true)
        setRefreshError(undefined)
        refresh(row.id, { cancelled: false })
      } : undefined}
      onPick={handlePick}
      pickVerb={pickVerb}
      off={off}
      onClose={onClose}
    />
  )
}

type OpenDialog =
  | { what: 'add' }
  | { what: 'edit'; id: number }
  | { what: 'replace'; id: number }
  | { what: 'remove'; id: number }
  | { what: 'models'; id: number }
  | { what: 'all-limit' }

/** The live "API keys" section on the AI accounts page, with all its dialogs. */
export function LiveKeysSection() {
  const store = useStore()
  const go = useGo()
  const isBuilt = useIsBuilt()
  const off = useNotNow()
  const { answer: data, problem } = useCompanyKeys()
  const chats = useChatsPage()
  const [open, setOpen] = useState<OpenDialog | null>(null)
  const [pendingKeyId, setPendingKeyId] = useState<number | null>(null)
  const [inlineNote, setInlineNote] = useState<{ keyId: number; text: string; isError?: boolean }>()

  const target = open && 'id' in open ? data?.keys.find((one) => one.id === open.id && one.state !== 'removed') : undefined
  const targetCompany = target ? data?.companies.find((one) => one.id === target.settings.company) : undefined

  // Close a row-scoped dialog if that row was removed elsewhere.
  if (open && 'id' in open && data !== undefined && !target) setOpen(null)

  const close = () => { setOpen(null) }

  const handleEnterKey = (row: KeyRow) => {
    if (pendingKeyId !== null || off !== undefined) return
    setPendingKeyId(row.id)
    setInlineNote(undefined)
    store
      .call({ window: { ask_company_key: { id: row.id, seen: row.changed_at } } })
      .then(
        (said) => {
          setPendingKeyId(null)
          store.askAgain(COMPANY_KEYS_OP).catch(() => undefined)
          if (said === null) {
            setInlineNote({ keyId: row.id, text: 'Canceled. Nothing changed.' })
          } else {
            toast({ text: said, icon: 'check' })
          }
        },
        (why: unknown) => {
          setPendingKeyId(null)
          setInlineNote({ keyId: row.id, text: errorOf(why), isError: true })
          store.askAgain(COMPANY_KEYS_OP).catch(() => undefined)
        },
      )
      .catch(() => undefined)
  }

  const handleConfirmNoKey = (row: KeyRow) => {
    if (pendingKeyId !== null || off !== undefined) return
    setPendingKeyId(row.id)
    setInlineNote(undefined)
    store
      .call({ window: { save_company_key: { id: row.id, settings: row.settings, seen: row.changed_at } } })
      .then(
        () => {
          setPendingKeyId(null)
          store.askAgain(COMPANY_KEYS_OP).catch(() => undefined)
          toast({ text: `“${row.settings.name}” is ready to use again.`, icon: 'check' })
        },
        (why: unknown) => {
          setPendingKeyId(null)
          setInlineNote({ keyId: row.id, text: errorOf(why), isError: true })
          store.askAgain(COMPANY_KEYS_OP).catch(() => undefined)
        },
      )
      .catch(() => undefined)
  }

  const startChatWithModel = (model: ModelView) => {
    return store
      .call({ window: { chats: { new: { model: model.id } } } })
      .then(
        (chatId) => {
          chats.change((page) => bringUp(chatId, page.now)(page))
          close()
          if (isBuilt('/chats')) go.to(addressOf('/chats'))
        },
        (why: unknown) => {
          toast({ text: errorOf(why), wrong: true })
        },
      )
      .catch(() => undefined)
  }

  return (
    <>
      <KeysSection
        data={data}
        isLoading={data === undefined && problem === undefined}
        problem={problem}
        off={off}
        pendingKeyId={pendingKeyId}
        inlineNote={inlineNote}
        onAdd={() => { setOpen({ what: 'add' }) }}
        onEdit={(row) => { setOpen({ what: 'edit', id: row.id }) }}
        onReplace={(row) => { setOpen({ what: 'replace', id: row.id }) }}
        onModels={(row) => { setOpen({ what: 'models', id: row.id }) }}
        onRemove={(row) => { setOpen({ what: 'remove', id: row.id }) }}
        onEnterKey={handleEnterKey}
        onConfirmNoKey={handleConfirmNoKey}
        onAllLimit={() => { setOpen({ what: 'all-limit' }) }}
      />

      {open?.what === 'add' && <LiveAddKeyDialog data={data} onClose={close} />}

      {open?.what === 'edit' && data && target && (
        <LiveEditKeyDialog key={target.id} data={data} row={target} off={off} onClose={close} />
      )}

      {open?.what === 'replace' && data && target && (
        <LiveReplaceKeyDialog key={target.id} data={data} row={target} off={off} onClose={close} />
      )}

      {open?.what === 'remove' && data && target && (
        <LiveRemoveKeyDialog key={target.id} data={data} row={target} off={off} onClose={close} />
      )}

      {open?.what === 'models' && target && (
        <LiveKeyModelsDialog
          key={target.id}
          row={target}
          company={targetCompany}
          pickVerb="Start chat"
          onPicked={startChatWithModel}
          onClose={close}
        />
      )}

      {open?.what === 'all-limit' && data && (
        <LiveAllKeysLimitDialog data={data} off={off} onClose={close} />
      )}
    </>
  )
}

function LiveEditKeyDialog({ data, row, off, onClose }: { data: CompanyKeys; row: KeyRow; off: string | undefined; onClose: () => void }) {
  const store = useStore()
  const [seen] = useState(row.changed_at)
  const [isSaving, setSaving] = useState(false)
  const [refused, setRefused] = useState<string>()

  const handleSave = (settings: KeySettings) => {
    setSaving(true)
    setRefused(undefined)
    store
      .call({ window: { save_company_key: { id: row.id, settings, seen } } })
      .then(
        () => {
          setSaving(false)
          store.askAgain(COMPANY_KEYS_OP).catch(() => undefined)
          toast({ text: `Saved “${settings.name}”.`, icon: 'check' })
          onClose()
        },
        (why: unknown) => {
          setSaving(false)
          setRefused(errorOf(why))
          store.askAgain(COMPANY_KEYS_OP).catch(() => undefined)
        },
      )
      .catch(() => undefined)
  }

  return (
    <KeyFormDialog
      mode="edit"
      companies={data.companies}
      existingKeys={data.keys}
      row={row}
      isSaving={isSaving}
      refused={refused}
      off={off}
      onSave={handleSave}
      onClose={onClose}
    />
  )
}

function LiveReplaceKeyDialog({ data, row, off, onClose }: { data: CompanyKeys; row: KeyRow; off: string | undefined; onClose: () => void }) {
  const store = useStore()
  const [seen] = useState(row.changed_at)
  const [isPending, setPending] = useState(false)
  const [cancelled, setCancelled] = useState(false)
  const [refused, setRefused] = useState<string>()

  const handleReplace = () => {
    setPending(true)
    setCancelled(false)
    setRefused(undefined)
    store
      .call({ window: { ask_company_key: { id: row.id, seen } } })
      .then(
        (said) => {
          setPending(false)
          store.askAgain(COMPANY_KEYS_OP).catch(() => undefined)
          if (said === null) {
            setCancelled(true)
            return
          }
          toast({ text: said, icon: 'check' })
          onClose()
        },
        (why: unknown) => {
          setPending(false)
          setRefused(errorOf(why))
          store.askAgain(COMPANY_KEYS_OP).catch(() => undefined)
        },
      )
      .catch(() => undefined)
  }

  return (
    <KeyReplaceDialog
      row={row}
      companies={data.companies}
      isPending={isPending}
      cancelled={cancelled}
      refused={refused}
      off={off}
      onReplace={handleReplace}
      onClose={onClose}
    />
  )
}

function LiveRemoveKeyDialog({ data, row, off, onClose }: { data: CompanyKeys; row: KeyRow; off: string | undefined; onClose: () => void }) {
  const store = useStore()
  const [seen] = useState(row.changed_at)
  const [isPending, setPending] = useState(false)
  const [refused, setRefused] = useState<string>()

  const { answer } = useAnswer(LIST_OP, BY_CHATS)
  const affected = answer?.chats.filter(({ place }) => 'key' in place && place.key.id === row.id).map(chatName)
  const handleRemove = () => {
    setPending(true)
    setRefused(undefined)
    store
      .call({ window: { forget_company_key: { id: row.id, seen } } })
      .then(
        () => {
          setPending(false)
          store.askAgain(COMPANY_KEYS_OP).catch(() => undefined)
          toast({ text: `Removed “${row.settings.name}”.` })
          onClose()
        },
        (why: unknown) => {
          setPending(false)
          setRefused(errorOf(why))
          store.askAgain(COMPANY_KEYS_OP).catch(() => undefined)
        },
      )
      .catch(() => undefined)
  }

  return (
    <KeyRemoveDialog
      chats={affected}
      row={row}
      companies={data.companies}
      isPending={isPending}
      refused={refused}
      off={off}
      onRemove={handleRemove}
      onClose={onClose}
    />
  )
}

function LiveAllKeysLimitDialog({ data, off, onClose }: { data: CompanyKeys; off: string | undefined; onClose: () => void }) {
  const store = useStore()
  const [seen] = useState(data.changed_at)
  const [isSaving, setSaving] = useState(false)
  const [refused, setRefused] = useState<string>()

  const handleSave = (month: KeyLimit) => {
    setSaving(true)
    setRefused(undefined)
    store
      .call({ window: { all_keys_limit: { month, seen } } })
      .then(
        () => {
          setSaving(false)
          store.askAgain(COMPANY_KEYS_OP).catch(() => undefined)
          toast({ text: 'Updated the monthly limit for all API keys.', icon: 'check' })
          onClose()
        },
        (why: unknown) => {
          setSaving(false)
          setRefused(errorOf(why))
          store.askAgain(COMPANY_KEYS_OP).catch(() => undefined)
        },
      )
      .catch(() => undefined)
  }

  return (
    <AllKeysLimitDialog
      data={data}
      isSaving={isSaving}
      refused={refused}
      off={off}
      onSave={handleSave}
      onClose={onClose}
    />
  )
}
