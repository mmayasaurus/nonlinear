import type { IconName } from '../../icons/icons.ts'
import { inNumbers, readNumber } from '../../parts/number.ts'
import { hasWords } from '../../parts/plain.ts'
import type { AccountView } from '../../wire/AccountView.ts'
import type { ChatNews } from '../../wire/ChatNews.ts'
import type { ChatPage } from '../../wire/ChatPage.ts'
import type { ChatPlace } from '../../wire/ChatPlace.ts'
import type { ChatRow } from '../../wire/ChatRow.ts'
import type { ChatSaid } from '../../wire/ChatSaid.ts'
import type { ChatSetting } from '../../wire/ChatSetting.ts'
import type { KnownLimits } from '../../wire/KnownLimits.ts'
import type { KeyRow } from '../../wire/KeyRow.ts'
import type { ModelView } from '../../wire/ModelView.ts'
import type { Tuning } from '../../wire/Tuning.ts'
import { programs } from '../crew/words.ts'
import { keyLabelOf } from '../keys/chat-keys.ts'
import { plainWords } from './heard.ts'
import type { MoreOfModel, MoreOfModels, RunsAt } from './not-in-wire.ts'

/** An AI account, and what its program said last about its plan. `null`: nothing yet. */
export interface ChatAccount {
  account: AccountView
  limits: KnownLimits | null
}

// ---------------------------------------------------------------- Models and where they run

export const ownerInCopy = (source: string) => `You, in ${source && source !== 'File or text' ? source : 'the copy'}`

export const isSamePlace = (one: ChatPlace, two: ChatPlace) =>
  'mac' in one
    ? 'mac' in two && one.mac.model === two.mac.model
    : 'key' in one
      ? 'key' in two && one.key.id === two.key.id
      : 'account' in one && 'account' in two && one.account.program === two.account.program && one.account.account === two.account.account

/** The model of a chat in the server's list. Nothing if it isn't there any more. */
export function modelOf({ place, model }: Pick<ChatRow, 'place' | 'model'>, models: readonly ModelView[]): ModelView | undefined {
  // A Mac model keeps its number when renamed. A key or account can have many models.
  return models.find((one) => ('mac' in place || one.name === model) && isSamePlace(one.place, place))
}

export function accountOf(place: ChatPlace, accounts: readonly ChatAccount[]): ChatAccount | undefined {
  if (!('account' in place)) return undefined
  const { program, account } = place.account
  return accounts.find((one) => one.account.program === program && one.account.id === account)
}

/** "Claude, account 1", "On this Mac", an API key's name, or the name of a computer. */
export function placeName(place: ChatPlace, accounts: readonly ChatAccount[], runs?: RunsAt, keys?: readonly KeyRow[]): string {
  if (runs?.is === 'on_computer') return runs.computer
  if (runs?.is === 'at_company') return runs.company
  if ('brought' in place) return 'Read-only copy'
  if ('mac' in place) return 'On this Mac'
  if ('key' in place) return keyLabelOf(place, keys)
  return accountOf(place, accounts)?.account.label ?? programs[place.account.program].name
}

/** A cloud for a model at a company, a key for an API key, a Mac for one that runs here, a link for another computer. */
export function placeIcon(place: ChatPlace, runs?: RunsAt): { name: IconName; color: 'acc' | 'mut' } {
  if ('brought' in place) return { name: 'folder', color: 'mut' }
  if (runs?.is === 'on_computer') return { name: 'link', color: 'acc' }
  if ('key' in place) return { name: 'key', color: 'acc' }
  if (runs?.is === 'at_company' || !('mac' in place)) return { name: 'cloud', color: 'mut' }
  return { name: 'mac', color: 'acc' }
}

export interface WhereItRuns {
  /** Where the words go. It stands in bold. Nothing for an AI account: its name says it. */
  runs?: string
  /** What it costs. */
  costs: string
  /** It costs money, or may. */
  isMoney: boolean
}

export const FREE = 'Costs nothing.'
const MAY_COST = 'May cost money.'

/** Where the words go and what that costs. It never says that they stay on this Mac if nobody
    said so: a program that runs here can pass them on. Then it may cost money as well. An account
    is always on a plan: the server starts no chat on another one. */
export function whereItRuns(place: ChatPlace, runs?: RunsAt): WhereItRuns {
  if ('key' in place) return { runs: 'Uses an API key.', costs: 'Costs real money.', isMoney: true }
  if (!runs) return 'mac' in place ? { runs: 'Runs on this Mac.', costs: MAY_COST, isMoney: true } : { costs: 'Counts toward your plan.', isMoney: false }
  switch (runs.is) {
    case 'shut_in':
      return { runs: 'Stays on this Mac.', costs: FREE, isMoney: false }
    case 'in_program':
      return { runs: `Runs on this Mac, in ${runs.program}.`, costs: FREE, isMoney: false }
    case 'maybe_elsewhere':
      return { runs: 'May run on another computer of yours.', costs: MAY_COST, isMoney: true }
    case 'on_computer':
      return { runs: `Runs on ${runs.computer}. What you write goes there.`, costs: '', isMoney: false }
    case 'at_company':
      return { runs: `Runs at ${runs.company}. What you write goes there, and it counts toward your account there.`, costs: 'Costs money by use.', isMoney: true }
  }
}

export const WORK_NOTICE = 'Choose a linked Git worktree on your Mac. Nonlinear can only check steps the program reports.'
/** Without a Mac that can ask first, no model can work in a project. */
export const noWork = (models: readonly ModelView[]) =>
  models.some((model) => model.can_work) ? 'Unavailable for this model here' : 'Available only in the trial app'
export const WITHOUT_TOOLS = 'Nonlinear asks the program to answer without tools.'
export const JUST_TALKS = 'Just talks. It can’t open files or run anything.'

// ---------------------------------------------------------------- What is left of a plan

export interface Left {
  name: string
  /** In percent, from 0 on. */
  left: number
}

/** What is left of each limit of an account, the tightest first. It is never one number for all
    of them. Nothing if nobody knows: a limit that has begun again since isn't known either. */
export function whatIsLeft(limits: KnownLimits | null, now: number): Left[] {
  return (limits?.limits ?? [])
    .filter(({ used, full_again: again }) => Number.isFinite(used) && used >= 0 && (again === null || again > now))
    .map(({ name, used }) => ({ name, left: used > 99 && used < 100 ? 1 : Math.max(0, 100 - Math.round(used)) }))
    .sort((a, b) => a.left - b.left)
}

/** From here on little is left, and the number stands out. */
export const LITTLE = 10

// ---------------------------------------------------------------- The picker

/** Models with the same one run at the same place and cost the same. Two accounts of one company
    have the same models. */
export function whereKey({ id, place }: ModelView, accounts: readonly ChatAccount[], more: MoreOfModels): string {
  if ('account' in place) return place.account.program
  if ('key' in place) return `key ${String(place.key.id)}`
  const runs = more[id]?.runs
  return ownKey(placeName(place, accounts, runs), whereItRuns(place, runs).costs)
}

/** Why nobody can talk on an account now. */
export type NoTalk = 'sign_in' | 'paid_key' | 'no_program' | 'own_key' | 'folder' | 'unknown' | 'unavailable'

export interface ModelGroup {
  id: string
  name: string
  account?: ChatAccount
  costs?: string
  isMoney?: boolean
  models: ModelView[]
}
export interface OffAccount {
  id: string
  account: ChatAccount
  why: NoTalk
}

const ownKey = (name: string, costs: string) => `own ${costs} ${name}`
const accountKey = (program: string, id: number | null) => `account ${program} ${id === null ? 'usual' : String(id)}`

function whyNot({ signed_in: how, installed, own_key: ownKey, folder_problem: folderProblem }: AccountView): NoTalk | undefined {
  if (!installed) return 'no_program'
  if (ownKey) return 'own_key'
  if (folderProblem) return 'folder'
  if (typeof how === 'object') return 'unknown'
  return how === 'no' ? 'sign_in' : how === 'paid_key' ? 'paid_key' : undefined
}

/** The models as the picker shows them: by account, then this Mac, then each other computer.
    What doesn't fit what was typed isn't there. Whoever isn't signed in stands last. */
export function inPicker(
  models: readonly ModelView[],
  accounts: readonly ChatAccount[],
  more: MoreOfModels,
  typed: string,
  isLoading = false,
): { groups: ModelGroup[]; off: OffAccount[] } {
  const byAccount: ModelGroup[] = []
  const own = new Map<string, ModelGroup>()
  const off: OffAccount[] = []
  for (const one of accounts) {
    const { account } = one
    const id = accountKey(account.program, account.id)
    if (!programs[account.program].chat) continue
    const why = whyNot(account)
    if (why) off.push({ id, account: one, why })
    else byAccount.push({ id, name: account.label, account: one, models: [] })
  }
  for (const model of models) {
    const { place } = model
    if ('key' in place) continue
    if ('account' in place) {
      if (!programs[place.account.program].chat) continue
      const id = accountKey(place.account.program, place.account.account)
      if (off.some((one) => one.id === id)) continue
      let group = byAccount.find((one) => one.id === id)
      // The list of the accounts can come a moment later than that of the models.
      if (!group) byAccount.push((group = { id, name: placeName(place, accounts), models: [] }))
      group.models.push(model)
      continue
    }
    const runs = more[model.id]?.runs
    const name = placeName(place, accounts, runs)
    const { costs, isMoney } = whereItRuns(place, runs)
    // A computer can be called like a company, and what costs money isn't among what doesn't.
    const key = ownKey(name, costs)
    const group = own.get(key) ?? { id: key, name, costs: costs.replace(/\.$/, ''), isMoney, models: [] }
    group.models.push(model)
    own.set(key, group)
  }
  for (const group of byAccount) {
    if (!isLoading && group.account && group.models.length === 0) {
      off.push({ id: group.id, account: group.account, why: 'unavailable' })
    }
  }
  const here = [...own.values()].sort((a, b) => Number(b.name === 'On this Mac') - Number(a.name === 'On this Mac'))
  const maker = ({ account: { program, family } }: ChatAccount) => `${programs[program].name} ${programs[program].maker} ${family}`
  const fits = (group: ModelGroup) => ({
    ...group,
    models: group.models.filter(({ name }) => hasWords(`${name} ${group.name} ${group.account ? maker(group.account) : ''}`, typed)),
  })
  return {
    groups: [...byAccount, ...here].map(fits).filter((group) => group.models.length > 0),
    off: off.filter(({ account }) => hasWords(`${account.account.label} ${maker(account)}`, typed)),
  }
}

// ---------------------------------------------------------------- How a model is set

type Kind = 'steps' | 'switch' | 'pick' | 'number' | 'words'
type In<K extends Kind> = Extract<ChatSetting, Record<K, unknown>> extends Record<K, infer Inside> ? Inside : never
export type Setting = { [K in Kind]: { kind: K } & In<K> }[Kind]

/** A setting with its kind beside its name, as a page goes through them. */
export function plainSetting(setting: ChatSetting): Setting {
  if ('steps' in setting) return { kind: 'steps', ...setting.steps }
  if ('switch' in setting) return { kind: 'switch', ...setting.switch }
  if ('pick' in setting) return { kind: 'pick', ...setting.pick }
  if ('number' in setting) return { kind: 'number', ...setting.number }
  return { kind: 'words', ...setting.words }
}

/** Whether a setting costs real money, or may: a switch of which nobody said what it costs, and one
    that isn't on the list any more. `value`: what tells a switch then. */
export function costsMoney(name: string, value: unknown, model: ModelView | undefined, more: MoreOfModel | undefined): boolean {
  if (more?.money?.includes(name)) return true
  const kind = model?.can.map(plainSetting).find((one) => one.name === name)?.kind
  if (kind === undefined) return typeof value === 'boolean'
  return kind === 'switch' && !saysMoney(model, more)
}

/** Whether somebody said which switches of a model cost money. What runs on a computer of the
    owner's own has none. */
export const saysMoney = (model: ModelView | undefined, more: MoreOfModel | undefined): boolean =>
  model !== undefined && (more?.money !== undefined || ('mac' in model.place && more?.runs !== undefined && !whereItRuns(model.place, more.runs).isMoney))

/** The settings of a tuning that cost real money, or may, and all others. */
export const onlyMoney = (tuning: Tuning, model: ModelView | undefined, more: MoreOfModel | undefined): Tuning =>
  Object.fromEntries(Object.entries(tuning).filter(([name, value]) => costsMoney(name, value, model, more)))
export const besidesMoney = (tuning: Tuning, model: ModelView | undefined, more: MoreOfModel | undefined): Tuning =>
  Object.fromEntries(Object.entries(tuning).filter(([name, value]) => model?.can.some((one) => plainSetting(one).name === name) && !costsMoney(name, value, model, more)))

/** What a setting is without anybody's doing. */
export const usualValue = (setting: Setting) => (setting.kind === 'switch' ? setting.on : setting.usual)

/** What a setting is now. A value that isn't one of its own counts as none. */
export function valueOf(setting: Setting, tuning: Tuning): string | number | boolean {
  const set = tuning[setting.name]
  switch (setting.kind) {
    case 'steps':
      return setting.steps.find(({ value }) => value === set)?.value ?? setting.usual
    case 'pick':
      return setting.choices.find(({ value }) => value === set)?.value ?? setting.usual
    case 'switch':
      return typeof set === 'boolean' ? set : setting.on
    case 'number':
      return typeof set === 'number' ? set : setting.usual
    case 'words':
      return typeof set === 'string' ? set : setting.usual
  }
}

/** How a model is set, in a few words for the button beside the text box: "High", "Medium, Fast".
    Each step is there, and of the others only what somebody changed. Numbers have a set's name. */
export function tuningWords(settings: readonly ChatSetting[], tuning: Tuning, sets: MoreOfModel['sets'] = []): string {
  const words = settings.map(plainSetting).flatMap((setting) => {
    const value = valueOf(setting, tuning)
    if (setting.kind === 'steps') return setting.steps.find((step) => step.value === value)?.label ?? []
    if (setting.kind === 'switch') return value === true ? setting.label : []
    if (setting.kind === 'pick') return value === setting.usual ? [] : (setting.choices.find((one) => one.value === value)?.label ?? [])
    return []
  })
  const set = setOf(settings, tuning, sets)
  return [...words, ...(set ? [set.name] : [])].join(', ')
}

/** The set of numbers that is on now, if all of it is as the set says. */
export function setOf(settings: readonly ChatSetting[], tuning: Tuning, sets: NonNullable<MoreOfModel['sets']>) {
  const all = settings.map(plainSetting)
  return sets.find(({ tuning: of }) =>
    Object.entries(of).every(([name, value]) => all.some((setting) => setting.name === name && valueOf(setting, tuning) === value)),
  )
}

/** Those for the small window, and how many more there are in the big one: of the numbers only
    the first is in the small one, and no words. */
export function inSmallWindow(settings: readonly ChatSetting[]): { small: Setting[]; more: number } {
  const all = settings.map(plainSetting)
  const first = all.find(({ kind }) => kind === 'number')
  const small = all.filter((setting) => (setting.kind === 'number' ? setting === first : setting.kind !== 'words'))
  return { small, more: all.length - small.length }
}

/** What is wrong with a number that was typed. Nothing if it can be used. */
export function numberTrouble(typed: string, { from, to }: { from: number; to: number }): string | undefined {
  const number = asNumber(typed)
  return number !== undefined && number >= from && number <= to ? undefined : `A number from ${inNumbers(from)} to ${inNumbers(to)}.`
}

/** "48,000" and "0.95" as numbers. */
export function asNumber(typed: string): number | undefined {
  const number = readNumber(typed)
  return 'value' in number ? number.value : undefined
}

/** How far one press of an arrow key goes: a hundredth of the way, as 1, 2 or 5 of something. */
export function stepOf({ from, to, usual }: { from: number; to: number; usual: number }): number {
  const isWhole = [from, to, usual].every(Number.isInteger)
  const about = (to - from) / 100
  const ten = 10 ** Math.floor(Math.log10(about))
  const step = [1, 2, 5, 10].map((one) => one * ten).find((one) => one >= about * 0.999) ?? ten
  // 0 to 1 goes by hundredths. A few whole numbers go one by one, but 0 to 2 is no such thing.
  return isWhole && to - from > 10 ? Math.max(1, Math.round(step)) : Number(step.toPrecision(1))
}

// ---------------------------------------------------------------- A chat, and what comes in it

export const chatName = ({ name }: Pick<ChatRow, 'name'>) => (name.trim() === '' ? 'New chat' : name)

/** Whether a state is that of a chat with an answer on its way. */
export const isBusy = ({ state }: Pick<ChatRow, 'state'>) => state === 'writes' || state === 'starts'

/** The last page moves as replies come in. Keep the part already read up to the overlap.
    Without an overlap, let the owner load back from the new end instead of hiding a gap. */
export function withEarlier(earlier: ChatPage, latest: ChatPage): ChatPage {
  const first = latest.said[0]
  if (!latest.more || !first) return latest
  const at = earlier.said.findIndex(({ id }) => id === first.id)
  if (at <= 0) return latest
  return { ...latest, said: [...earlier.said.slice(0, at), ...latest.said], more: earlier.more }
}

/** A chat with what has just come. `null`: something is missing in between, so the chat has to be
    asked for again. An answer goes on only where it ended. `last`: the number of the last piece of
    this answer that came. The first one is always whole. */
export function withNews(page: ChatPage, news: ChatNews, last: number | undefined): ChatPage | null {
  if (news.chat !== page.chat.id) return page
  if ('state' in news) return { ...page, chat: { ...page.chat, state: news.state } }
  const at = page.said.findLastIndex(({ id }) => id === news.said)
  const one = page.said[at]
  if (!one || (!news.whole && (last === undefined || news.piece !== last + 1))) return null
  const words = news.whole ? news.words : one.words + news.words
  return { ...page, said: page.said.with(at, { ...one, words }) }
}

/** What a new issue begins with that is made from a chat: its name, and the last question with
    its answer. Nothing is saved by it. */
export function issueFrom({ chat, said }: ChatPage): { title: string; description: string } {
  const answer = said.findLast(({ by }) => by === 'model')
  const question = said.findLast(({ by, state, id }) => by === 'owner' && (!answer || (state === 'whole' && id < answer.id)))
  const parts = [
    question && question.words.trim().replace(/^/gm, '> '),
    answer?.words.trim() && `${answer.model ?? chat.model}:\n\n${answer.words.trim()}`,
  ]
  return { title: chat.name, description: parts.filter(Boolean).join('\n\n') }
}

/** What an issue or a page begins with that is made from one message: who wrote it stands below
    the words, with the way back to it. */
export function madeFrom({ chat }: ChatPage, one: ChatSaid, href: string): { title: string; text: string } {
  const words = one.words.trim()
  const first = plainWords(words).split('\n').find((line) => line.trim() !== '')?.trim() ?? ''
  const title = first.length > 80 ? `${first.slice(0, first.lastIndexOf(' ', 79) > 0 ? first.lastIndexOf(' ', 79) : 79)}…` : first
  const who = one.by === 'owner' ? ('brought' in chat.place ? 'From' : 'You wrote this in') : `${one.model ?? chat.model} wrote this in`
  return { title, text: `${words}\n\n${who} [a chat](${href}).` }
}

/** A mode can end with a full sentence about saving memories. */
export function workMode(mode: string) {
  return mode.endsWith('.') ? mode : `${mode}…`
}

/** A link can ask for an older page only while there is a first message to ask from. */
export function canLoadEarlier({ said, more }: Pick<ChatPage, 'said' | 'more'>, id: number, refused?: string) {
  const first = said[0]?.id
  return more && first !== undefined && first > id && refused === undefined
}

/** An unread page doesn't mean a draft's message moved. */
export function isGoneFrom(page: Pick<ChatPage, 'said' | 'more'>, id: number) {
  if (page.more && !page.said.length) return false
  return !canLoadEarlier(page, id) && !page.said.some((one) => one.id === id)
}
