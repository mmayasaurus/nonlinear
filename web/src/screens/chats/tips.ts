// Tips above the chat message box. Every rule runs on this Mac over the owner's own sent words
// and facts the window already has: no model is asked, nothing is sent, and it costs nothing.

import { articles, type ArticleTip } from '../../guide/articles.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'

export const TIP_RULES = [
  'long-chat',
  'rules',
  'opinions',
  'schedules',
  'reviewers',
  'canvas',
  'message-to-issue',
] as const

export type TipRule = (typeof TIP_RULES)[number]

export const TIP_ACTIONS = ['opinions', 'canvas', 'issue'] as const
export type TipAction = (typeof TIP_ACTIONS)[number]

export interface ChatTip {
  rule: TipRule
  article: string
  says: string
  setting?: string | undefined
  screen?: string | undefined
  action?: TipAction | undefined
}

export interface SentMessage {
  text: string
  /** Texts pasted into the message box before sending. */
  pasted?: readonly string[]
  /** Nobody knows who wrote all of it: a draft from before, or words that came in one go. */
  unsure?: boolean
  /** The pasted text is a reply from another chat. */
  pastedFromOtherChat?: boolean
  /** The owner's first message in the chat. */
  isFirstOwnerMessage?: boolean
  /** A model has replied in this chat before this message. */
  hasPriorReply?: boolean
}

export interface TipContext {
  chatId: number
  /** Local calendar day YYYY-MM-DD. */
  today: string
  /** Tip rules closed by the owner (gone everywhere until "Show closed tips again"). */
  closed: readonly string[]
  /** Rules whose feature is already switched on, already used, or unavailable here. */
  unavailable: readonly TipRule[]
  /** Last tip shown in this chat, if any. */
  lastInChat?: ChatTipState | undefined
  /** Opening-message fingerprints seen across chats: [fingerprint, chatIds]. */
  starts?: readonly (readonly [string, readonly number[]])[]
  /** Quiet conditions: agent waiting for a yes, plan running low, or sending blocked. */
  quiet?: boolean
}

export interface ChatTipState {
  day: string
  rule: TipRule
  said: number
  done?: boolean
}

/** Built-in catalog read straight from the guide articles' heads, in rule priority order. */
export function tipCatalog(source: readonly { id: string; tip?: ArticleTip }[] = articles): readonly ChatTip[] {
  const byRule = new Map<string, ChatTip>()
  for (const article of source) {
    const tip = article.tip
    if (!tip) continue
    if (!isTipRule(tip.rule)) continue
    byRule.set(tip.rule, {
      rule: tip.rule,
      article: article.id,
      says: tip.says,
      ...(tip.setting !== undefined && { setting: tip.setting }),
      ...(tip.screen !== undefined && { screen: tip.screen }),
      ...(tip.action !== undefined && isTipAction(tip.action) && { action: tip.action }),
    })
  }
  return TIP_RULES.flatMap((rule) => {
    const entry = byRule.get(rule)
    return entry ? [entry] : []
  })
}

export const isTipRule = (value: string): value is TipRule =>
  (TIP_RULES as readonly string[]).includes(value)

export const isTipAction = (value: string): value is TipAction =>
  (TIP_ACTIONS as readonly string[]).includes(value)

// ---------------------------------------------------------------- Text preparation

/** Stands for what the owner didn't write. No rule has it, so a request with a hole in it fits none. */
const HOLE = '§'

/** The sentences that the owner wrote themselves, in small letters and without their end. Code,
    quotes, pasted text, lists and headings are left out, and so is what comes below a line that
    ends with a colon: that is mostly the text that the message is about. Nothing if a pasted text
    isn't there as it was pasted: then nobody knows which words are whose. */
export function ownSentences(text: string, pasted: readonly string[] = []): string[] | undefined {
  let clean = text.replace(/\r\n?/g, '\n')
  for (const one of pasted) {
    const piece = one.replace(/\r\n?/g, '\n').trim()
    if (piece.length < 3) continue
    if (!clean.includes(piece)) return undefined
    clean = clean.split(piece).join(piece.includes('\n') || piece.length > 80 ? `\n${HOLE}\n` : ` ${HOLE} `)
  }
  clean = clean
    .replace(/(^|\n)[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:\n[ \t]*\2[ \t]*(?=\n|$)|$)/g, `\n${HOLE}\n`)
    .replace(/(^|\n)(?:[ \t]*>| {4}|\t)[^\n]*/g, `\n${HOLE}`)
    .replace(/`[^`\n]+`/g, ` ${HOLE} `)
    .replace(/"[^"]+"|“[^”]+”|«[^»]+»|„[^“”]+[“”]/g, ` ${HOLE} `)
    .replace(/’/g, "'")
    .replace(/(^|[\s(:])['‘][^'‘\n]*(?:\w'\w[^'‘\n]*)*'(?=[\s.,;:!?)]|$)/g, `$1 ${HOLE} `)
    .toLowerCase()
  const lines = clean.split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter((line) => line !== '')
  const own: string[] = []
  for (const [i, line] of lines.entries()) {
    if (/^(?:[-*+•|]|\d+[.)]|#{1,6}) ?/.test(line)) continue
    own.push(...line.split(/(?<=[.!?;]) /).map((one) => one.replace(/[.!?;:…\s]+$/, '').trim()).filter((one) => one !== '' && one !== HOLE))
    const next = lines[i + 1]
    if (line.endsWith(':') && next !== undefined && next !== HOLE) break
  }
  return own
}

/** Normalizes text for equality/substring comparisons (repeated openings, cross-chat pastes). */
export function normalizeForCompare(text: string): string {
  return text.replace(/\r\n?/g, '\n').replace(/\s+/g, ' ').trim().toLowerCase()
}

/** Fast deterministic 64-bit FNV-1a hex fingerprint so prefs never store user prose. */
export function fingerprint(text: string): string {
  let h1 = 0x811c9dc5
  let h2 = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    h1 ^= c
    h1 = Math.imul(h1, 0x01000193)
    h2 ^= c ^ (i & 0xff)
    h2 = Math.imul(h2, 0x01000193)
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')
}

const PURE_CODE = /^\s*(`{3,}|~{3,})[\s\S]*\1\s*$/
const PURE_URL = /^\s*https?:\/\/\S+\s*$/i
const TRIVIAL_START = /^(?:hi|hello|hey|thanks|thank you|ok|okay|yes|no|continue|go on|keep going|please continue|can you help(?: me)?|help me(?: with this)?)[.!?\s]*$/i

/** Returns a fingerprint if an opening message is substantive enough to track across chats. */
export function openingFingerprint(raw: string): string | undefined {
  if (PURE_CODE.test(raw) || PURE_URL.test(raw)) return undefined
  const norm = normalizeForCompare(raw)
  if (norm.length < 24) return undefined
  if (norm.split(' ').length < 4) return undefined
  if (TRIVIAL_START.test(norm)) return undefined
  return fingerprint(norm)
}

/** A wish for every time, as "always" or "ask me before". The same task given to three chats is none. */
const STANDING = /\b(?:always|never|don['’]t|do not|avoid|prefer|whenever|(?:each|every) time|make sure|unless|without asking|ask me (?:first|before)|(?:respond|answer|reply|write) (?:only )?in|be (?:brief|concise|short)|keep (?:it|your|every|all|answers|code))\b/i

const MAX_STARTS = 30

/** Records a chat's opening message fingerprint and returns the updated list plus distinct chat count. */
export function recordOpening(
  existing: readonly (readonly [string, readonly number[]])[],
  chatId: number,
  raw: string,
): { next: [string, number[]][]; count: number } {
  const fp = openingFingerprint(raw)
  const list: [string, number[]][] = existing.map(([k, ids]) => [k, [...ids]])
  if (!fp) return { next: list, count: 0 }
  const at = list.findIndex(([k]) => k === fp)
  const entry = at >= 0 ? list[at] : undefined
  if (entry) {
    if (!entry[1].includes(chatId)) entry[1].push(chatId)
    // Keep most recent entries at the end.
    list.splice(at, 1)
    list.push([fp, entry[1].slice(-5)])
    return { next: list.slice(-MAX_STARTS), count: entry[1].length }
  }
  list.push([fp, [chatId]])
  return { next: list.slice(-MAX_STARTS), count: 1 }
}

/** Checks whether a pasted text (>= 40 chars) came from a model reply in a different chat. */
export function isPastedFromOtherChat(
  pasted: readonly string[],
  currentChatId: number,
  otherReplies: readonly { chatId: number; text: string }[],
): boolean {
  const chunks = pasted.map(normalizeForCompare).filter((one) => one.length >= 40)
  if (chunks.length === 0) return false
  for (const reply of otherReplies) {
    if (reply.chatId === currentChatId) continue
    const norm = normalizeForCompare(reply.text)
    if (norm.length < 40) continue
    for (const chunk of chunks) {
      if (norm.includes(chunk) || chunk.includes(norm)) return true
    }
  }
  return false
}

// ---------------------------------------------------------------- Individual rules
// Each one goes by a whole request, from the beginning of a sentence to the end of what is asked
// for. Single words say nothing: in "make the handoff dialog wider" and "write a test for every
// day of the week" all of them are there. A tip that comes wrongly is worse than none, so a way
// of asking that nobody thought of brings none.

const some = (own: readonly string[], all: readonly RegExp[]) => own.some((one) => all.some((way) => way.test(one)))
const way = (...parts: readonly string[]) => new RegExp(`^${OPENING}${ASKING}${parts.join('')}`)

const OPENING = String.raw`(?:(?:ok|okay|alright|all right|great|perfect|thanks|thank you|cool|nice|good|hey|hi|hello|yes|yeah|yep|sure|now|so|and|also|then|next|finally|lastly|actually|well|right|one more thing|last thing)\b[\s,:–—-]*)*`
const ASKING = String.raw`(?:(?:please|kindly|just|quickly|now|then|also|maybe) |(?:can|could|would|will) you |i(?:'d| would) like you to |i (?:want|need) you to |let's )*`
/** What was asked for ends here. Another noun would make it a name: "the handoff dialog". */
const END = String.raw`(?= ?(?:$|[,(–—]|- |(?:so|to|with|without|and|before|please|now|because|since|including|covering|first|then|today|tonight|tomorrow|again|instead|later|too|as|in case)\b))`

// ---- A handoff, or a summary to go on with in a new chat

const HANDOFF = String.raw`(?:(?:short|quick|brief|detailed|full|good|complete|concise|final|clean|new|proper|thorough|session|context|chat) )*hand-?off(?: (?:notes?|summary|prompt|doc|document|message|brief|report))?`
const WRITE = String.raw`(?:write|make|draft|prepare|create|give|generate|put together|do|leave|produce)(?: up)? (?:me |us )?`
const FOR_THE_NEXT = String.raw` (?:for|to) (?:(?:the|a|an|my|our) )?(?:next|new|fresh|other|another|following) (?:agent|chat|session|conversation|model|one)(?! to (?!give|pass|paste|hand|continue|start|pick|use))${END}`
const TO_TAKE_ALONG = String.raw`(?: (?:that |which )?i can (?:paste|give|use|hand|pass|take|copy|put|send)\b| so (?:that )?(?:i|we|you|the next|another|a new)\b| before (?:i|we|you)\b| to (?:give|pass|paste|hand)\b)`
/** "When you're done," and "We're running out of context,", but not "When a user signs in,". */
const AT_THE_END = String.raw`(?:(?:(?:when|once|after|before|since|as|because) )?(?:you|we|i|you're|we're|i'm|(?:this|the|our) (?:chat|conversation|session|context))\b[^,]*\b(?:done|finish|finished|stop|ready|switch|chat|conversation|session|context|tokens|limit|long|full)\b[^,]*, ?(?:so )?)?`

const NEW_CHAT = String.raw`(?:(?:a|an|the|my) )?(?:brand[ -]new|new|fresh|next|clean|another|separate|different|second) (?:chat|session|conversation|context(?: window)?|agent)(?= ?(?:$|[,(–—]|- |(?:with|and|so|to|please|without|later|tomorrow|now|because|there)\b))`
const SO_FAR = String.raw`(?:where we (?:are|stand|left off|got to)|what we(?:'ve| have)? (?:did|done|decided|discussed|built|learned|tried|found|have|covered|agreed|talked|changed|worked)\b(?: (?:on|about|out|so far|here|today|until now))*|everything(?: (?:so far|important|relevant|we\b[^,]{0,30}?))?|(?:this|our|the) (?:whole |entire )?(?:chat|conversation|session|discussion|progress|notes|context|decisions|state|work)(?: so far)?|all (?:of )?this|it all|this|it|the (?:key|main|important) (?:points|decisions))`
const SUMMARY = String.raw`(?:(?:summari[sz]e|sum up|recap|condense|compress|compact|write up|write down|wrap up) (?:for me )?${SO_FAR}|${WRITE}(?:a|an) (?:(?:short|quick|brief|detailed|full|good|complete|concise|final) )*(?:summary|recap|overview|rundown)(?: of ${SO_FAR})?)`
const FOR_A_NEW_CHAT = String.raw`,? (?:so (?:that )?(?:i|we) can (?:[\w']+ ){1,6}?|(?:that )?i can (?:[\w']+ ){1,6}?|to (?:give|pass|paste|hand|take|feed|start|continue|carry|use|bring) (?:[\w']+ ){0,5}?|for |before (?:i|we) (?:start|switch|move|open|go|begin) (?:[\w']+ ){0,3}?)${NEW_CHAT}`

const LONG_CHAT = [
  way(AT_THE_END, ASKING, WRITE, String.raw`(?:a|an|another|one|your) `, HANDOFF, String.raw`(?=,? ?(?:$|first$|(?:please|now|again|covering|including|and (?:stop|then stop|finish))\b))`),
  way(AT_THE_END, ASKING, WRITE, String.raw`(?:(?:a|an|the|another|one|your) )?`, HANDOFF, `(?:${FOR_THE_NEXT}|${TO_TAKE_ALONG})`),
  new RegExp(`^${OPENING}i (?:want|need) (?:a|an) ${HANDOFF}(?:${FOR_THE_NEXT}|${TO_TAKE_ALONG})`),
  way(AT_THE_END, ASKING, SUMMARY, FOR_A_NEW_CHAT),
  way(WRITE, String.raw`(?:a|the) (?:(?:short|quick|good) )*prompt (?:to|so (?:that )?i can) (?:continue|carry on|pick up|resume|go on) (?:[\w']+ ){0,6}?(?:in|with) `, NEW_CHAT),
]
const GETS_LONG = new RegExp(`^${OPENING}(?:${[
  String.raw`(?:this|our|the) (?:chat|conversation|context|session)(?: window)?(?:'s| is| has gotten| got) (?:(?:getting|becoming|almost|nearly|really|very|too|pretty|quite|a bit) )*(?:long|full|bloated|crowded|noisy)\b`,
  String.raw`(?:we're|we are|i'm|i am|you're|you are) running (?:out of|low on) (?:context|tokens)\b`,
  String.raw`(?:let me|i'll|i will|i want to|i'd like to|i'm going to|i need to|we should|let's) (?:start|open|switch to|move to|begin|continue in) ${NEW_CHAT}`,
].join('|')})`)
const SUMMARY_NOW = way(SUMMARY, END)

function matchesLongChat(own: readonly string[]): boolean {
  if (some(own, LONG_CHAT)) return true
  const clauses = own.flatMap((one) => one.split(/, | [–—-] /))
  return clauses.some((one) => GETS_LONG.test(one)) && clauses.some((one) => SUMMARY_NOW.test(one))
}

// ---- The answer of another chat, and what this one thinks of it

const JUDGE = /\b(?:what do you (?:think|say)|do you agree|is (?:this|that|it) (?:right|correct|true|accurate|better)|(?:any )?thoughts|second opinion|compare|which (?:one )?is better|who(?:'s| is) right|critique|weigh in|sanity[- ]?check|poke holes|what would you (?:change|do differently))\b/
const OTHER_MODEL = /\b(?:another|other|second|different) (?:model|ai|chat|assistant|llm)(?:'s)?\b/

/** Text from another chat can also be the handoff to go on with, or code to put in. Only who asks
    for a judgment wants to compare. */
function matchesOpinions(message: SentMessage, own: readonly string[]): boolean {
  if (!own.some((one) => JUDGE.test(one))) return false
  if (message.pastedFromOtherChat) return true
  return (message.pasted ?? []).some((one) => normalizeForCompare(one).length >= 40) && own.some((one) => OTHER_MODEL.test(one))
}

// ---- Every day, every week

const DAYS = '(?:mon|tues|wednes|thurs|fri|satur|sun)day'
const TIME = String.raw`(?: at (?:\d{1,2}(?::\d{2})? ?(?:am|pm)?|noon|midnight))?`
const EVERY_DAY = String.raw`(?:(?:every|each) (?:single )?(?:${DAYS}|morning|evening|night|afternoon|day|weekday|workday|weekend|week|month|other (?:day|week)|(?:\d+|two|three|four) (?:days|weeks|months))(?: (?:morning|evening|night|afternoon))?|on ${DAYS}s)${TIME}`
/** At the beginning, "weekly" is part of a name: "weekly check". */
const HOW_OFTEN = String.raw`(?:${EVERY_DAY}|(?:once (?:a|per) (?:day|week|month)|daily|weekly|monthly)${TIME})`
const REGULARLY = String.raw`(?:check|review|run|rerun|scan|audit|summari[sz]e|triage|look (?:at|for|through|over)|go (?:through|over)|report|(?:send|give|tell|ping) me|clean up|monitor|back up|do (?:this|that|it|the same)|(?:create|file|open|write) an? (?:new )?(?:issue|task|report|summary))`
const AFTER_OFTEN = String.raw`(?= ?(?:$|[,(–—]|- |(?:and (?!(?:daily|weekly|monthly|every|each)\b)|(?:before|so|starting|from now on|please|until|without|for me)\b)))`
/** What is checked every day is done by somebody. What a program does every day is a feature. */
const A_FEATURE = /\b(?:that|which|why|when|how|where|because|if|whether|should|must|jobs?|cron|buttons?|pages?|component|function|class|method|chart|graph|calendar|table|columns?|rows?|fields?|endpoint|api|feature|template|users?|customers?|fake|dummy|i|we|you|they|runs|fails?|breaks?|shows?|says|label|menu|picker|view|filter|options?|settings?|labell?ed|called|named)\b|\b(?:for|of|in|on|with|to|from|by|per|at|since|until|over|than|or|and|the|a)$/
const A_SPEC = /\b(?:implement|features?|requirements?|acceptance|user story|as an? (?:user|admin|customer)|cron|(?:app|site|server|system|service|user|users|button|job|script|screen|page) (?:should|must|will|needs? to))\b/

const SCHEDULES = [
  way(EVERY_DAY, ',? ', ASKING, REGULARLY, String.raw` (?:the|my|our|all|any|for|if|that|whether|this|these|open|new|stale|old|failed|a|an|everything|what|how|which)\b`),
  way(String.raw`remind me (?:${HOW_OFTEN} (?:to|about)\b|(?:to|about) [^,]{2,80}? ${HOW_OFTEN}${AFTER_OFTEN})`),
]
const OFTEN_AFTER = way(`(?:${REGULARLY}|schedule|automate)(?<what>(?: [^,]{2,80}?)?) ${HOW_OFTEN}${AFTER_OFTEN}`)

function matchesSchedules(own: readonly string[]): boolean {
  if (own.some((one) => A_SPEC.test(one))) return false
  return some(own, SCHEDULES) || own.some((one) => {
    const found = OFTEN_AFTER.exec(one)
    // "Check every day in the list" has nothing in between: there the days are what is checked.
    if (!found || (found.groups?.['what'] === '' && !/ do (?:this|that|it|the same) /.test(` ${one}`))) return false
    return !A_FEATURE.test((found.groups?.['what'] ?? '').trim())
  })
}

// ---- A review before something goes to GitHub

const MY_WORK = String.raw`(?:this|it|that|everything|all (?:of )?(?:this|it)|(?:my|the|these|those|our|this|all|your)(?: (?:my|the|our))? (?:(?:latest|new|whole|last|recent|code|staged|uncommitted|local) )*(?:code|changes?|branch|work|commits?|diff|patch|files|implementation|fix|refactor))`
const CAREFULLY = String.raw`(?: (?:again|carefully|once more|closely|thoroughly|first|over|one (?:last|more) time|for (?:bugs|mistakes|problems|issues|errors)|with fresh eyes))*`
const TO_GITHUB = String.raw`before (?:(?:i|we|you|it|this|they) (?:push|open|create|submit|send|put|raise|publish|goes|go|make)|opening|creating|submitting|pushing|sending|raising|making) (?:(?:it|this|that|a|an|the|my|our|up|on|to|new|draft|changes|branch|code) ){0,5}(?:github|prs?|pull requests?)${END}`
const LOOK_AT_IT = String.raw`(?:(?:(?:code[ -])?review|check|audit|look over|go over|double[ -]?check) ${MY_WORK}|(?:look|check|read) (?:this|it|everything) over)`
const REVIEW_A_PART = String.raw`review (?:the|my|our|this) (?!\w+ (?:page|button|screen|form|dialog|comments?|component)\b)[\w-]+(?: [\w-]+)?`
const A_LOOK = String.raw`(?:a|another|one more) (?:(?:quick|final|last|code|second|thorough|proper|full|independent|fresh|pre-?pr) )*(?:review|check|pair of eyes|look|opinion|audit)(?: (?:of|on|at|over) ${MY_WORK})?`
const GET = String.raw`(?:i(?:'d| would) like|i (?:want|need)|(?:can|could) (?:i|we) (?:get|have)|(?:get|do|run|give (?:me|this|it)))`
const SOMEBODY_ELSE = String.raw`(?:another|a different|a second|some other) (?:model|agent|ai|person)|someone else|somebody else`

const REVIEWERS = [
  way(LOOK_AT_IT, CAREFULLY, ',? ', TO_GITHUB),
  way(TO_GITHUB, ',? ', ASKING, LOOK_AT_IT, CAREFULLY, END),
  way(REVIEW_A_PART, ',? (?=before (?:i|we) )', TO_GITHUB),
  way('(?=before (?:i|we) )', TO_GITHUB, ',? ', ASKING, REVIEW_A_PART, END),
  way(GET, ' ', A_LOOK, CAREFULLY, ' ', TO_GITHUB),
  way(String.raw`(?:(?:have|get|let|ask|can|could) )(?:${SOMEBODY_ELSE}) (?:to )?`, LOOK_AT_IT, CAREFULLY, ' ', TO_GITHUB),
  way(GET, String.raw` an? (?:(?:quick|final|thorough|full) )*pre-?pr review(?: (?:of|on) ${MY_WORK})?`, END),
]
const matchesReviewers = (own: readonly string[]) => some(own, REVIEWERS)

// ---- How a screen could look

const NAMES = String.raw`(?:(?!(?:over|on|in|behind|under|of|for|to|and|with|when|api)\b)[\w'-]+ ){0,3}`
const SCREEN = String.raw`(?:screen|page|dialog|modal|pop-?up|panel|sidebar(?: navigation)?|form|card|layout|ui|dashboard|view|window|homepage|website|empty state)`
const OF_IT = String.raw`(?:${END}| (?:of|for|showing)\b)`
const COULD = '(?:could|should|might|would)'
const WHICH = '(?:this|the|a|our|that|my)'

const CANVAS = [
  way(String.raw`(?:make|create|draw|sketch|design|draft|build|show|give|do|put together|prepare|come up with) (?:me |us )?(?:an?|another|some|one|two|three|\d|a few|a couple(?: of)?|several) (?:(?:quick|rough|simple|new|different|small|ui|visual|clickable|first|design|basic|better) )*(?:mock-?ups?|wireframes?|(?:screen|ui|layout) sketch(?:es)?|screen designs?)`, OF_IT),
  way(String.raw`(?:show|give|sketch|draw|make|come up with) (?:me |us )?(?:some|two|three|\d|a few|a couple(?: of)?|several) (?:layout|design) (?:ideas|options)(?: (?:of|for) ${WHICH} ${NAMES}${SCREEN})?`, END),
  way(String.raw`(?:sketch(?: out)?|wireframe|mock ?up) ${WHICH} ${NAMES}${SCREEN}(?: for (?:me|us)| (?:of|for) ${WHICH} [\w' -]+)?`, END),
  way(String.raw`draw ${WHICH} ${NAMES}(?:screen|page|dialog|layout|ui|dashboard|homepage)`, OF_IT),
  way(String.raw`(?:(?:show me|sketch|draw|explore|try out|give me an idea of) )?how (?:${WHICH} ${NAMES}${SCREEN} ${COULD}|${COULD} ${WHICH} ${NAMES}${SCREEN}) look(?: like)?`, END),
  way(String.raw`(?:show me )?what (?:${WHICH} ${NAMES}${SCREEN} ${COULD}|${COULD} ${WHICH} ${NAMES}${SCREEN}) look like`, END),
]
const IN_CODE = /\b(?:api|database|db|server|endpoint|response|requests?|json|tests?|jest|vitest|playwright|stubs?|fixtures?|css|svg|webgl|shader|schema|class|function|algorithm|object|props?)\b/
const matchesCanvas = (own: readonly string[]) => own.some((one) => !IN_CODE.test(one) && some([one], CANVAS))

// ---- An issue from an answer

const THE_ANSWER = String.raw`(?:that|this|it|all (?:of )?(?:this|that)|(?:your|the|that|this) (?:(?:last|previous|latest) )?(?:answer|reply|response|message|summary|plan|list|suggestion|explanation)|what you (?:just )?(?:said|wrote|answered|replied|suggested))`
const AN_ISSUE_END = String.raw`(?= ?(?:$|[,(–—]|- |(?:please|so|and|now|too|for (?:the team|later|me|us)|in (?:triage|nonlinear))\b))`
const TO_ISSUE = [
  way(String.raw`(?:turn|convert|make) ${THE_ANSWER} into (?:an? )?(?:new )?(?:issue|ticket)`, AN_ISSUE_END),
  way(String.raw`(?:make|create|file|open|log|write|add) (?:me )?an? (?:new )?(?:issue|ticket) (?:from|out of|based on|for) ${THE_ANSWER}`, AN_ISSUE_END),
  way(String.raw`(?:save|put|file|log|keep) ${THE_ANSWER} (?:as|into) an? (?:new )?(?:issue|ticket)`, AN_ISSUE_END),
]
const ELSEWHERE = /\b(?:github|gitlab|bitbucket|jira|linear|trello|asana|repo|repository|upstream)\b/

function matchesMessageToIssue(message: SentMessage, own: readonly string[]): boolean {
  return message.hasPriorReply === true && !own.some((one) => ELSEWHERE.test(one)) && some(own, TO_ISSUE)
}

// ---------------------------------------------------------------- Matcher & selector

/** The rule that a sent message fits, or nothing.
    `openingCount`: how many chats, with this one, began with the same text. */
export function matchTipRule(message: SentMessage, openingCount = 0): TipRule | undefined {
  if (message.isFirstOwnerMessage && openingCount >= 3 && STANDING.test(message.text)) return 'rules'
  const own = message.unsure ? undefined : ownSentences(message.text, message.pasted)
  if (!own || own.length === 0) return undefined
  if (matchesOpinions(message, own)) return 'opinions'
  if (matchesLongChat(own)) return 'long-chat'
  if (matchesSchedules(own)) return 'schedules'
  if (matchesReviewers(own)) return 'reviewers'
  if (matchesCanvas(own)) return 'canvas'
  if (matchesMessageToIssue(message, own)) return 'message-to-issue'
  return undefined
}

/** Picks the tip to show for a newly sent message, enforcing every quiet rule:
    one at a time, at most one new tip per chat per day, never closed, never unavailable/on,
    never while quiet (waiting for a yes, plan low, or blocked). */
export function tipForSentMessage(
  message: SentMessage,
  context: TipContext,
  catalog: readonly ChatTip[] = tipCatalog(),
): ChatTip | undefined {
  if (context.quiet) return undefined
  // Also if the Mac's clock went back since: the day of the last one is still to come then.
  if (context.lastInChat && context.lastInChat.day >= context.today) return undefined
  const openingCount = message.isFirstOwnerMessage
    ? recordOpening(context.starts ?? [], context.chatId, message.text).count
    : 0
  const rule = matchTipRule(message, openingCount)
  if (!rule) return undefined
  if (context.closed.includes(rule) || context.unavailable.includes(rule)) return undefined
  return catalog.find((one) => one.rule === rule)
}

/** Reads `chats.tip.<id>` safely from a pref value. */
export function readChatTipState(raw: JsonValue): ChatTipState | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const { day, rule, said, done } = raw
  if (typeof day !== 'string' || typeof rule !== 'string' || !isTipRule(rule) || typeof said !== 'number') return undefined
  return { day, rule, said, ...(done === true && { done: true }) }
}

/** Reads `chats.tips.starts` safely from a pref value. */
export function readTipStarts(raw: JsonValue): [string, number[]][] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((entry) => {
    if (!Array.isArray(entry) || entry.length !== 2) return []
    const [fp, ids] = entry
    if (typeof fp !== 'string' || !Array.isArray(ids) || !ids.every((n) => typeof n === 'number')) return []
    return [[fp, ids]]
  })
}

/** Local calendar day YYYY-MM-DD for the "at most one new tip per chat per day" check. */
export function localDay(at: number): string {
  const date = new Date(at)
  const y = String(date.getFullYear())
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}
