import { flagKind, flagName } from '../icons/marks.tsx'
import type { Flag } from '../wire/Flag.ts'

/** The other issues that a flag is about: those that block this one, or that change the same
    files. None for any other flag. */
export function flagOthers(flag: Flag): readonly string[] {
  if (typeof flag === 'string') return []
  return 'blocked' in flag ? flag.blocked.by : flag.same_files.with
}

/** What a flag says in a few words, on a row, a card or a line: its name, and for the two
    that are about other issues, which one: "Blocked by TST-21", "Same files as 3 issues".
    One other issue is named, and more of them are counted. */
export function flagWords(flag: Flag): string {
  const name = flagName(flagKind(flag))
  if (typeof flag === 'string') return name
  const others = flagOthers(flag)
  const [only] = others
  const first = 'blocked' in flag ? 'Blocked by' : 'Same files as'
  if (others.length === 1 && only !== undefined) return `${first} ${only}`
  return others.length === 0 ? name : `${first} ${String(others.length)} issues`
}
