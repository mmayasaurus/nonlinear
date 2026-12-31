import { useMemo } from 'react'
import { asLook, type On } from '../screens/appearance/wear.ts'
import { usePref } from '../store/hooks.tsx'
import type { JsonValue } from '../wire/serde_json/JsonValue.ts'
import { lookPref } from './look.ts'

const mayBe = (one: JsonValue): one is JsonValue => typeof one === 'object'

/** What the owner chose for the whole window, and the saved look that it comes from. `ChosenLook` in
    screens/appearance/chosen.tsx wears it. */
export function useChosenLook(): On {
  const [kept] = usePref<JsonValue>(lookPref, null, mayBe)
  return useMemo(() => asLook(kept), [kept])
}
