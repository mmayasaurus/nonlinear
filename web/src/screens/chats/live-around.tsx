import { useMemo } from 'react'
import { usePref, usePrefValue } from '../../store/hooks.tsx'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { useIsBuilt } from '../shell/around.ts'
import { addressOf } from '../shell/screen.ts'
import { AROUND_PREF, aroundOf, AT_ONCE_PREF, hiddenIn, NEVER_PREF, OWN_PREF, readAround, SHOW_PERMISSIONS } from './around.ts'
import { AroundSettings } from './around-settings.tsx'
import type { Around } from './around-field.tsx'
import { ownSuggestions } from './suggestions.ts'

const isList = (value: JsonValue): value is string[] => Array.isArray(value) && value.every((one) => typeof one === 'string')

/** What the owner chose for the pieces around the field of this chat. Its own choice goes first. */
export function useLiveAround(chat: number, running: number): Around {
  const isBuilt = useIsBuilt()
  const all = usePrefValue(AROUND_PREF) ?? null
  const here = usePrefValue(aroundOf(chat)) ?? null
  const own = usePrefValue(OWN_PREF) ?? null
  const [never, setNever] = usePref<string[]>(NEVER_PREF, [], isList)
  const [hidden, setHidden] = usePref<string[]>(hiddenIn(chat), [], isList)
  const [sendsAtOnce] = usePref(AT_ONCE_PREF, false)
  const show = usePrefValue(SHOW_PERMISSIONS) !== false
  const set = useMemo(() => readAround(here ?? all, show), [here, all, show])
  const mine = useMemo(() => ownSuggestions(own), [own])
  return {
    set,
    own: mine,
    hidden: [...never, ...hidden],
    sendsAtOnce,
    running,
    onHide: (id, where) => {
      if (where === 'here') setHidden([...hidden, id])
      else setNever([...never, id])
    },
    settingsHref: isBuilt('/preferences/:page?', 'chats') ? addressOf('/preferences/:page?', { page: 'chats' }) : undefined,
    settings: <AroundSettings chat={chat} />,
  }
}
