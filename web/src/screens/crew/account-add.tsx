import { useId, useState } from 'react'
import { whileAway } from '../../parts/away.ts'
import type { AiProgram } from '../../wire/AiProgram.ts'
import type { Company } from '../../wire/Company.ts'
import { Button } from '../../parts/button.tsx'
import { Choices } from '../../parts/choices.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import type { Draft, Drafting } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import type { NewAccount } from '../../wire/NewAccount.ts'
import { isListed } from './account-state.tsx'
import { No } from './no.tsx'
import type { AccountView } from '../../wire/AccountView.ts'
import type { UsualSignIn } from '../../wire/UsualSignIn.ts'
import { programIds, programs, untried } from './words.ts'
import './settings.css'

export interface AccountAddProps {
  accounts: readonly AccountView[]
  companies?: readonly Company[] | undefined
  found?: readonly AiProgram[] | undefined
  startWith?: AiProgram | undefined
  /** It is open during the first start, where the button to look again has another name. */
  isSettingUp?: boolean
  onKey?: (company: string, done: () => void) => void
  /** Each program's usual sign-in. One that was taken out of the list comes back before the
      program gets another account. */
  usual: readonly UsualSignIn[]
  /** The drafts of the page. The name and the program that somebody chose are kept in them,
      also after "Cancel". */
  writing: Drafting
  /** Set it in the same moment as `onAdd` is called. */
  isSaving?: boolean
  off?: string | undefined
  /** What the server said against it, in its own words. It may be about anything. Drop it when
      this closes and when it sends again. */
  refused?: string | undefined
  /** Makes its folder. For one with a sign-in, the program's own then opens in Terminal. With
      `usual` the sign-in that is there already comes back, and nothing has to be opened. Call
      `then` after the server's yes: it puts away what was written. */
  onAdd: (account: NewAccount, then: () => void) => void
  onClose: () => void
}

/** The names of its two drafts. */
const NAME = 'account name'
export const ACCOUNT_KIND = 'account kind'

/** Whether somebody began to add an account and didn't finish. */
export function isWritingAnAccount(drafts: Readonly<Record<string, Draft>>): boolean {
  return drafts[NAME] !== undefined || drafts[ACCOUNT_KIND] !== undefined
}

const glmPrograms = programIds.filter((id) => programs[id].glm_guide !== null).sort((a, b) => Number(b === 'codex') - Number(a === 'codex'))

export function AccountAdd({ accounts, usual, writing, startWith, companies = [], found, isSettingUp = false, onKey, isSaving = false, off, refused, onAdd, onClose }: AccountAddProps) {
  const [seed, setSeed] = useState(startWith)
  const kind = writing.drafts[ACCOUNT_KIND]?.text
  const choice = kind?.endsWith(':shared') ? kind.slice(0, -7) : kind
  const picked = choice?.startsWith('glm:') ? 'glm' : choice ?? seed
  const typed = writing.drafts[NAME]?.text
  const form = useId()
  const [next, setNext] = useState(typed !== undefined || startWith !== undefined)
  const [way, setWay] = useState(kind?.endsWith(':shared') ? 'shared' : 'plan')
  // An older GLM draft always meant Claude Code.
  const host = glmPrograms.find((one) => kind === `glm:${one}`) ?? (kind === 'glm' ? 'claude' : 'codex')
  const ownKey = picked === 'glm'
  const id = ownKey ? host : programIds.find((one) => one === (picked ?? 'claude'))
  const company = ownKey ? 'zai' : id ? programs[id].company : picked?.slice(4)
  const key = companies.find((one) => one.id === company)
  const listed = accounts.filter(isListed)
  const isHere = (one: AiProgram) => found?.includes(one) === true || accounts.some((item) => item.program === one && item.installed)
  const option = (id: string, name: string, count: number, installed: boolean) => ({
    id, name, count, installed,
    note: count ? `${String(count)} ${count === 1 ? 'account' : 'accounts'}` : installed ? 'On this Mac' : 'Not on this Mac',
  })
  const choices = programIds.filter((one) => one !== 'other').map((one) =>
    option(one, programs[one].family, listed.filter((item) => item.program === one && !item.own_key).length,
      isHere(one)))
  choices.push(option('glm', 'GLM', listed.filter((one) => one.own_key).length, glmPrograms.some((id) => found?.includes(id))))
  choices.sort((a, b) => b.count - a.count || Number(b.installed) - Number(a.installed))
  for (const one of companies) {
    if (!one.custom && one.id !== 'zai' && !programIds.some((program) => programs[program].company === one.id)) {
      choices.push({ id: `key:${one.id}`, name: one.name, note: 'API key', count: 0, installed: false })
    }
  }
  const service = companies.find((one) => one.custom)
  const choose = (value: string) => {
    setSeed(undefined)
    if (value === 'claude') writing.throwAway(ACCOUNT_KIND)
    else writing.write(ACCOUNT_KIND, value === 'glm' ? 'glm:codex' : value, undefined, 'choice')
    setWay('plan')
  }
  const sent = [[NAME, typed], [ACCOUNT_KIND, kind]] as const
  const done = () => {
    for (const [name, text] of sent) if (text !== undefined) writing.putAway(name, text)
  }
  const close = () => {
    if (!isSaving || off !== undefined) onClose()
  }
  if (!next || !id) {
    return (
      <Dialog key="company" isOpen stays width={720} onClose={close} title="Add an account" sub="Whose AI do you want to use?"
        actions={
          <>
            <Button onPress={close}>Cancel</Button>
            <Button look="primary" isDisabled={!id && !key} onPress={() => {
              if (!id && key) onKey?.(key.id, done)
              else setNext(true)
            }}>Next</Button>
          </>
        }
      >
        <div className="account-add account-companies">
          <Choices label="Company" hideLabel value={picked ?? 'claude'} choices={choices} onChange={choose} />
          <div className="account-other">
            {service && <Button look="text" onPress={() => { onKey?.(service.id, done) }}>Another service…</Button>}
            <Button look="text" onPress={() => { choose('other'); setNext(true) }}>Another program…</Button>
          </div>
        </div>
      </Dialog>
    )
  }
  const program = programs[id]
  const command = id === 'other'
  const shared = !ownKey && program.sign_in !== null && usual.find((one) => one.program === id && !one.is_listed)
  const sharedOnly = Boolean(shared && (program.usual || program.folder === null))
  const back = sharedOnly || Boolean(shared && way === 'shared')
  const count = listed.filter((one) => ownKey ? one.own_key : one.program === id && !one.own_key).length
  // Its sign-in would only open Terminal to say that the program isn't there.
  const missing = !ownKey && !command && found !== undefined && !isHere(id)
  const full = missing || (!ownKey && !command && program.folder === null && accounts.some((one) => one.program === id))
  const free = command ? '' : shared && back ? shared.label : freeLabel(ownKey ? 'GLM' : program.name, count, accounts)
  const label = typed ?? free
  const wanted = label.trim()
  const taken = accounts.some((one) => one.label.toLowerCase() === wanted.toLowerCase())
  const trouble = taken && !isSaving ? 'That account name is taken. Choose another.' : undefined
  const unavailable = missing || (full && count === 0)
  const useKey = key && (way === 'key' || full)
  const waits = !useKey && (full || wanted === '' || trouble !== undefined)
  const signingIn = !ownKey && (!back || !program.usual && program.folder === null) && program.sign_in !== null
  const save = () => {
    if (waits || isSaving || off !== undefined) return
    if (useKey) onKey?.(key.id, done)
    else onAdd({ label: wanted, program: id, own_key: ownKey, usual: back }, done)
  }
  const ways = [
    { id: 'plan', name: ownKey ? 'Coding Plan key' : sharedOnly && program.usual ? 'Use this Mac’s sign-in' : program.sign_in ? 'Sign in' : 'Use the program',
      note: unavailable ? `Install ${program.title} to sign in.` : full ? 'This Mac uses one shared sign-in.' : ownKey ? 'For agents' : program.title, isDisabled: full },
    ...(shared && !program.usual && program.folder !== null ? [{ id: 'shared', name: 'Use this Mac’s sign-in', note: program.title }] : []),
    ...(key ? [{ id: 'key', name: 'API key', note: 'For chats. You pay for usage.' }] : []),
  ]
  return (
    <Dialog key="way" isOpen stays width={620} onClose={close} title={ownKey ? 'Add GLM' : command ? 'Add another program' : `Add ${program.family}`}
      sub={ownKey && host !== 'claude' || !program.tried ? untried : undefined}
      note={refused !== undefined && !isSaving ? <No>{refused}</No>
        : full && !key ? undefined
        : useKey ? 'You’ll enter the key in a Mac password window.'
        : command ? 'Use the command name only, without a path or options.'
        : ownKey ? 'Put your Coding Plan key in this account’s settings. A Standard key can charge your balance.'
        : id === 'dsh' ? 'Set up DeepSeek Harness in this account’s folder. Requests may cost money.'
        : id === 'muse' ? 'Muse shares one sign-in on this Mac. Check for a saved paid key in Muse before starting work.'
        : back ? 'This uses the sign-in you share with other sessions on this Mac.'
        : 'This account has a separate folder. Your backups won’t include it.'}
      actions={
        <>
          <Button isDisabled={isSaving} onPress={() => { setNext(false) }}>Back</Button>
          <Button onPress={close}>Cancel</Button>
          <Button autoFocus={Boolean(useKey)} look="primary" isDisabled={waits} isPending={isSaving} off={off} type="submit" form={form}>
            {useKey ? 'Set up API key…' : signingIn ? 'Add and sign in…' : 'Add account'}
          </Button>
        </>
      }
    >
      <form id={form} className="account-add" onSubmit={(event) => { event.preventDefault(); save() }}>
        {full && !key && <p>{unavailable ? `Install ${program.title}, then choose ${isSettingUp ? '“Check again”' : '“Refresh” in AI accounts'}.` : `${program.title} uses one sign-in on this Mac. To switch accounts, sign in again in ${program.title}.`}</p>}
        {ways.length > 1 && <Choices look="beside" label="How do you want to connect?" choices={ways} value={useKey ? 'key' : way} onChange={(value) => {
            setWay(value)
            if (shared && !sharedOnly && value !== 'key') {
              writing.write(ACCOUNT_KIND, value === 'shared' ? `${id}:shared` : id, undefined, 'choice')
            }
          }} />}
        {ownKey && !useKey && (
          <Choices look="beside" label="Run GLM in" choices={glmPrograms.map((one) => ({ id: one, name: programs[one].title }))} value={host} onChange={(one) => { writing.write(ACCOUNT_KIND, `glm:${one}`, undefined, 'choice') }} />
        )}
        {!useKey && id === 'grok' && <p>Check your credit and Auto Top-up settings in Grok before using your plan.</p>}
        {!useKey && !full && <Field autoFocus label={command ? 'Command' : 'Account name'} width={300} value={label}
          onChange={(text) => {
            if (text === free) writing.throwAway(NAME)
            else {
              if (seed && !kind) writing.write(ACCOUNT_KIND, seed, undefined, 'choice')
              writing.write(NAME, text)
            }
          }}
          error={trouble} off={whileAway(off)} autoComplete="off"
        />}
      </form>
    </Dialog>
  )
}

/** "Codex" for the first, "Claude, account 3" for the third, and never one that is there. */
function freeLabel(name: string, count: number, accounts: readonly AccountView[]): string {
  const isFree = (label: string) => !accounts.some((one) => one.label.toLowerCase() === label.toLowerCase())
  if (count === 0 && isFree(name)) return name
  let next = Math.max(2, count + 1)
  while (!isFree(`${name}, account ${String(next)}`)) next++
  return `${name}, account ${String(next)}`
}
