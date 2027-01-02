import { useId, useState, type ReactNode } from 'react'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { Button, IconButton } from '../../parts/button.tsx'
import { textOf } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { LongList } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Switch } from '../../parts/tick.tsx'
import { toast } from '../../parts/toast.tsx'
import { useDrafts, useNotNow, usePref, usePrefValue, useSend, useStore } from '../../store/hooks.tsx'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { MoveGrip, useMoving } from '../table/moving.tsx'
import {
  above, AROUND_PREF, aroundOf, AT_ONCE_PREF, below, hiddenIn, keepAround, moved, NEVER_PREF, OWN_PREF, readAround, SHOW_PERMISSIONS, TIPS_CLOSED_PREF, TIPS_HIDDEN, type Piece,
} from './around.ts'
import { AroundExample } from './around-field.tsx'
import { names, ownSuggestions, whens, type When } from './suggestions.ts'
import '../team/settings.css'

export const aroundLabel = 'Around the message box'
const isList = (value: JsonValue): value is string[] => Array.isArray(value) && value.every((one) => typeof one === 'string')

interface PiecesProps<K extends string> {
  label: string
  all: readonly { id: K; name: string; note?: string }[]
  set: readonly Piece<K>[]
  off: string | undefined
  onChange: (set: Piece<K>[]) => void
  /** Its heading, one below that of the section. */
  Part: 'h3' | 'h4'
  /** Optional control beside a row's switch. */
  beside?: (id: K) => ReactNode
}

/** The pieces of one side. Each can be off, and they stand in the order of this list. */
function Pieces<K extends string>({ Part, label, all, set, off, onChange, beside }: PiecesProps<K>) {
  const head = useId()
  const nameOf = (id: string) => all.find((one) => one.id === id)?.name ?? ''
  const moving = useMoving({
    isDisabled: off !== undefined,
    keys: set.map(({ id }) => id),
    nameOf,
    onMove: ([one], to, place) => { if (one !== undefined) onChange(moved(set, one, to, place)) },
  })
  return (
    <>
      <Part className="around-part" id={head}>{label}</Part>
      <div className="team-list">
        <GridList {...moving} aria-labelledby={head} items={set.map((one) => ({ ...one }))} dependencies={[off, set, beside]}>
          {({ id, on }) => (
            <GridListItem id={id} textValue={nameOf(id)} className="team-line around-line" data-key={id}>
              <MoveGrip name={nameOf(id)} className="team-grip" />
              <span>{nameOf(id)}{all.find((one) => one.id === id)?.note !== undefined && <small>{all.find((one) => one.id === id)?.note}</small>}</span>
              {beside?.(id)}
              <Switch label={nameOf(id)} isSelected={on} off={off} onChange={(now) => { onChange(set.map((one) => one.id === id ? { ...one, on: now } : one)) }}>{' '}</Switch>
            </GridListItem>
          )}
        </GridList>
      </div>
    </>
  )
}

/** For all chats, or with a number for one of them: then "Default" is the first choice. */
export function AroundSettings({ chat }: { chat?: number }) {
  const store = useStore()
  const off = useNotNow()
  const all = readAround(usePrefValue(AROUND_PREF) ?? null, usePrefValue(SHOW_PERMISSIONS) !== false)
  const here = usePrefValue(chat === undefined ? AROUND_PREF : aroundOf(chat)) ?? null
  const [closedTips, setClosedTips] = usePref<string[]>(TIPS_CLOSED_PREF, [], isList)
  const isOwn = chat === undefined || here !== null
  const set = isOwn && chat !== undefined ? readAround(here) : all
  const key = chat === undefined ? AROUND_PREF : aroundOf(chat)
  const save = (to: JsonValue) => { store.setPref(key, to) }
  // For all chats it is a section of its page. In a chat it stands under the chat's own heading.
  const [Heading, Part] = chat === undefined ? ['h2', 'h3'] as const : ['h3', 'h4'] as const
  const resetTips = chat === undefined && closedTips.length > 0
    ? (id: (typeof above)[number]['id']) => id === 'tips' ? (
      <Button size="small" look="text" off={off} onPress={() => { setClosedTips([]) }}>Show closed tips again</Button>
    ) : null
    : undefined
  return (
    <section className="around-settings">
      <Heading className="around-head" data-setting="around">{aroundLabel}</Heading>
      {chat !== undefined && (
        <Picker label="In this chat" off={off} caret none="Default" value={isOwn ? 'own' : 'default'}
          choices={[{ id: 'default', name: 'Use chat defaults' }, { id: 'own', name: 'Customize this chat' }]}
          onChange={(to) => { save(to === 'own' ? keepAround(all) : null) }} />
      )}
      <AroundExample set={set} />
      {isOwn && <>
        <Pieces Part={Part} label="Above the message box" all={above} set={set.above} off={off} onChange={(to) => { save(keepAround({ ...set, above: to })) }} beside={resetTips} />
        <Pieces Part={Part} label="Below the message box" all={below} set={set.below} off={off} onChange={(to) => { save(keepAround({ ...set, below: to })) }} />
      </>}
      {chat === undefined ? <OwnSuggestions off={off} /> : <HiddenHere chat={chat} off={off} />}
    </section>
  )
}

function HiddenHere({ chat, off }: { chat: number; off: string | undefined }) {
  const [hidden, setHidden] = usePref<string[]>(hiddenIn(chat), [], isList)
  const tips = hidden.includes(TIPS_HIDDEN)
  const what = !tips ? 'hidden suggestions' : hidden.length === 1 ? 'tips' : 'tips and hidden suggestions'
  return hidden.length > 0 && <Button size="small" off={off} onPress={() => { setHidden([]) }}>Show {what} again</Button>
}

const ABOUT = 'owner'
const TEXT = 'chat suggestion'

/** The owner's own suggestions, and those that were put away for good. */
function OwnSuggestions({ off }: { off: string | undefined }) {
  const store = useStore()
  const own = ownSuggestions(usePrefValue(OWN_PREF) ?? null)
  const [never, setNever] = usePref<string[]>(NEVER_PREF, [], isList)
  const [atOnce, setAtOnce] = usePref<boolean>(AT_ONCE_PREF, false)
  const [when, setWhen] = useState<When>('uncommitted')
  const writing = useDrafts(ABOUT)
  const words = textOf(writing, TEXT)
  const list = useNextLine()
  const adding = useSend()
  const nameOf = (id: string) => names[id] ?? own.find((one) => one.id === id)?.words
  const add = () => {
    if (words.trim() === '' || off !== undefined) return
    const suggestion = { id: `own-${crypto.randomUUID()}`, put: [when, words.trim()] as [string, string] }
    adding.send({ window: { chats: { suggestion } } }, () => { writing.putAway(TEXT, words) })
  }
  return (
    <>
      <h3 className="around-part">Your own suggestions</h3>
      {own.length > 0 && <LongList label="Your own suggestions" rows={own}>{(shown) => <ul ref={list} className="team-list" aria-label="Your own suggestions" tabIndex={-1}>
        {shown.map((one) => (
          <li key={one.id} data-key={one.id} className="team-line around-line">
            <span><Words>{one.words}</Words><small>{whens.find(({ id }) => id === one.when)?.name}</small></span>
            <IconButton icon="close" size={26} label={`Remove “${one.words}”`} off={off} onPress={() => {
              store.send({ window: { chats: { suggestion: { id: one.id, put: null } } } }, () => {
                toast({ text: 'Removed the suggestion.', action: { name: 'Undo', icon: 'undo', onPress: () => {
                  store.send({ window: { chats: { suggestion: { id: one.id, put: [one.when, one.words] } } } })
                } } })
              })
            }} />
          </li>
        ))}
      </ul>}</LongList>}
      <div className="around-new">
        <Picker label="When" choices={whens} value={when} none="Choose" caret off={off} onChange={setWhen} />
        <Field label="Suggested message" value={words} onChange={(text) => { writing.write(TEXT, text) }}
          onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); add() } }} />
        <Button isPending={adding.isSaving} off={off ?? (words.trim() === '' ? 'Enter a suggested message first' : undefined)} onPress={add}>Add</Button>
      </div>
      <Refused what="Suggestion not saved." isKept>{adding.refused}</Refused>
      <Switch label="Send suggested messages immediately" isSelected={atOnce} off={off} onChange={setAtOnce} />
      <p>If you’ve started a message, quoted something or attached a file, you can still edit it before sending. With this off, suggestions always go into your draft.</p>
      {never.some((id) => nameOf(id) !== undefined) && <>
        <h3 className="around-part">Hidden in all chats</h3>
        <LongList label="Hidden in all chats" rows={never.filter((id) => nameOf(id) !== undefined)}>
          {(shown) => shown.map((id) => (
            <div key={id} data-key={id} className="around-never"><Words>{nameOf(id) ?? ''}</Words>
              <Button size="small" look="text" off={off} onPress={() => { setNever(never.filter((one) => one !== id)) }}>Suggest again</Button>
            </div>
          ))}
        </LongList>
      </>}
    </>
  )
}
