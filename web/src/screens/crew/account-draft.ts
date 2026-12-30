import type { WhichAccount } from '../../wire/WhichAccount.ts'

// What somebody writes as another name for an account is a draft of the page, like the name of a
// new one in `account-add.tsx`. It goes by the program and the number, because the name of an
// account can change while somebody writes.

const RENAME = 'rename '

export const accountDraft = ({ program, id }: WhichAccount) => `${RENAME}${program} ${id === null ? 'usual' : String(id)}`
export const isAccountDraft = (name: string) => name.startsWith(RENAME)
