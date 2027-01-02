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

export const TIP_ACTIONS = ['opinions', 'canvas', 'message-menu'] as const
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
  /** Substrings pasted into the message box before sending. */
  pasted?: readonly string[]
  /** True when the pasted text matches a reply from another chat. */
  pastedFromOtherChat?: boolean
  /** True when this is the owner's first message in the chat. */
  isFirstOwnerMessage?: boolean
  /** True when this chat already has a model reply before this message. */
  hasPriorReply?: boolean
  /** True when the message had attached files (never inspected for tips). */
  hasFiles?: boolean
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

/** Removes fenced code blocks, indented code blocks, inline code, blockquotes, quoted strings,
    and pasted substrings so only the owner's own plain words remain. */
export function ownWordsOnly(text: string, pasted: readonly string[] = []): string {
  let clean = text.replace(/\r\n?/g, '\n')
  for (const chunk of pasted) {
    if (!chunk) continue
    const normalized = chunk.replace(/\r\n?/g, '\n')
    clean = clean.split(normalized).join(' ')
  }
  // Fenced code blocks (``` or ~~~).
  clean = clean.replace(/(^|\n)[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:\n[ \t]*\2[ \t]*(?=\n|$)|$)/g, '\n')
  // Blockquotes (including quoted chat messages and outside copies).
  clean = clean.replace(/(^|\n)[ \t]*>[^\n]*/g, '\n')
  // Indented code lines (4+ spaces or tab).
  clean = clean.replace(/(^|\n)(?: {4}|\t)[^\n]*/g, '\n')
  // Inline code spans.
  clean = clean.replace(/`[^`\n]+`/g, ' ')
  // Double-quoted passages (straight or curly), so quoted phrases never trigger tips.
  clean = clean.replace(/"[^"\n]+"/g, ' ').replace(/“[^”\n]+”/g, ' ')
  return clean.replace(/\s+/g, ' ').trim()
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
// Every rule errs on the side of silence ("when in doubt: no tip").

const HANDOFF_CODE_TARGET = /\bhand[\s-]?off\s+(?:the\s+|this\s+|a\s+)?(?:file|data|request|response|socket|connection|packet|token|control|payload|buffer|stream|message|job|event|state|ownership|pointer)\s+to\s+(?:the\s+|a\s+)?(?:parser|lexer|compiler|worker|server|client|thread|process|queue|handler|service|router|kernel|renderer|consumer|pipeline|next\s+stage|next\s+layer)\b/i

function matchesLongChat(own: string): boolean {
  if (!own) return false
  if (HANDOFF_CODE_TARGET.test(own)) return false
  // Asking for a handoff note / summary / prompt.
  if (/\b(?:write|make|draft|prepare|create|give\s+me|generate|put\s+together|need|want|produce|do)\b[^.?!]{0,40}\b(?:handoff|hand-off)\b/i.test(own)) {
    return true
  }
  if (/\b(?:handoff|hand-off)\s+(?:note|summary|prompt|doc|document|brief|message)\b/i.test(own) &&
      /\b(?:for\s+(?:the\s+)?(?:next|another|a\s+new|a\s+fresh)|please|can\s+you|could\s+you|so\s+i\s+can|to\s+give|to\s+paste|before\s+(?:i|we)\s+(?:start|switch|open|clear|reset))\b/i.test(own)) {
    return true
  }
  // Asking for a summary / recap / prompt to start or continue in a new/fresh/next chat or agent.
  if (/\b(?:summariz\w*|summary|recap|wrap\s+up|condense|compact|capture|write\s+(?:up|down)|notes?)\b[^.?!]{0,70}\b(?:(?:new|fresh|next|another|clean|separate)\s+(?:chat|session|conversation|agent|thread|context|window)|start\s+(?:a\s+)?(?:new|fresh|clean)\s+(?:chat|session|conversation|thread)|continue\s+in\s+(?:a\s+)?(?:new|fresh|another)\s+(?:chat|session|conversation|thread))\b/i.test(own)) {
    return true
  }
  if (/\b(?:summariz\w*|summary|recap|prompt|notes?|context)\b[^.?!]{0,55}\bto\s+(?:give|pass|paste|feed|hand|take)\s+(?:to\s+)?(?:the\s+)?(?:next|another|a\s+new|a\s+fresh)\s+(?:agent|chat|session|model|conversation)\b/i.test(own)) {
    return true
  }
  if (/\b(?:context|chat|conversation|thread)\s+(?:is\s+)?(?:getting\s+)?(?:too\s+)?(?:long|full|bloated|crowded|noisy)\b[^.?!]{0,70}\b(?:summariz\w*|summary|recap|handoff|hand-off|start\s+(?:a\s+)?(?:new|fresh)|fresh\s+(?:chat|session|context))\b/i.test(own)) {
    return true
  }
  if (/\b(?:start|open|begin)\s+(?:a\s+)?(?:new|fresh|clean)\s+(?:chat|session|conversation)\b[^.?!]{0,55}\b(?:summariz\w*|summary|recap|handoff|hand-off|bring\s+(?:over|along)|carry\s+over)\b/i.test(own)) {
    return true
  }
  return false
}

function matchesOpinions(message: SentMessage, own: string): boolean {
  if (message.pastedFromOtherChat) return true
  const hasSubstantialPaste = (message.pasted ?? []).some((one) => normalizeForCompare(one).length >= 40)
  if (!hasSubstantialPaste) return false
  if (!own) return false
  // Owner pasted text and explicitly asks to compare or review what another model/AI/chat said.
  if (/\b(?:another|other|second|different)\s+(?:model|ai|chat|assistant|llm|agent)\b[^.?!]{0,50}\b(?:said|answered|replied|suggested|wrote|gave|thinks|recommends|proposed|answer|reply|response|take|opinion)\b/i.test(own)) {
    return true
  }
  if (/\b(?:compare|second\s+opinion|weigh\s+in|sanity[- ]check|what\s+do\s+you\s+think(?:\s+of)?|do\s+you\s+agree\s+with)\b[^.?!]{0,55}\b(?:another|the\s+other|this\s+other)\s+(?:model|ai|chat|assistant|llm|agent)\b/i.test(own)) {
    return true
  }
  if (/\b(?:here(?:'|’)s|this\s+is)\s+(?:what|the\s+(?:answer|reply|response)\s+from)\s+(?:another|the\s+other)\s+(?:model|ai|chat|assistant|llm|agent)\b/i.test(own)) {
    return true
  }
  return false
}

const CADENCE = /\b(?:every\s+(?:morning|evening|night|day|weekday|weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|month|other\s+(?:day|week)|(?:\d+|two|three|four)\s+(?:days|weeks))|each\s+(?:morning|evening|night|day|weekday|monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|month)|on\s+(?:mondays|tuesdays|wednesdays|thursdays|fridays|saturdays|sundays))\b/i
const SCHEDULE_TASK_VERB = /\b(?:check|run|review|scan|audit|send|post|create|file|make|open|generate|summarize|digest|clean(?:\s+up)?|triage|look\s+(?:at|for|through|over)|update|remind|ping|report|flag|verify|test|sweep|collect|list|pull|sync|back\s+up|watch|monitor)\b/i
const SCHEDULE_ASK_LEAD = /\b(?:can\s+you|could\s+you|would\s+you|please|i\s+want\s+you\s+to|i(?:'|’)d\s+like\s+you\s+to|set\s+up|schedule|automate|make\s+sure\s+you|remind\s+me\s+to)\b/i
const SCHEDULE_NOT_ASK = /\b(?:every\s+day\s+has|every\s+week\s+(?:has|we\s+ship|we\s+meet|we\s+release)|cron\s+job\s+runs|backup\s+runs|tests?\s+run|ci\s+runs|billing\s+cycle|resets?\s+every|users?\s+(?:get|receive)|customers?\s+(?:get|receive)|i\s+(?:check|run|review|read|walk|go|work|start)\b|we\s+(?:check|run|review|meet|ship|deploy|release)\b|days?\s+of\s+the\s+week|for\s+every\s+(?:day|monday|week|month)\s+in\s+(?:the\s+)?(?:calendar|range|list|array|table|year|quarter))\b/i

function matchesSchedules(own: string): boolean {
  if (!own) return false
  if (SCHEDULE_NOT_ASK.test(own)) return false
  // Explicit daily/weekly ask with an ask lead or leading cadence + imperative verb.
  if (CADENCE.test(own)) {
    if (SCHEDULE_ASK_LEAD.test(own) && SCHEDULE_TASK_VERB.test(own)) return true
    if (/(?:^|[.?!]\s+)(?:every\s+(?:morning|evening|night|day|weekday(?:\s+(?:morning|evening|night))?|weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|month|other\s+(?:day|week))|each\s+(?:morning|day|week|weekday(?:\s+(?:morning|evening|night))?|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|on\s+(?:mondays|tuesdays|wednesdays|thursdays|fridays|saturdays|sundays))(?:,?\s+at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)?,?\s+(?:please\s+)?(?:check|run|review|scan|audit|send|post|create|file|make|open|generate|summarize|clean|triage|look|update|remind|ping|report|flag|verify|test|sweep|collect|list|monitor)\b/i.test(own)) {
      return true
    }
    if (/(?:^|[.?!]\s+)(?:please\s+)?(?:check|run|review|scan|audit|send|post|create|file|open|generate|summarize|clean|triage|update|remind\s+me|report|flag|verify|test|sweep|collect|monitor)\b[^.?!]{0,65}\b(?:every\s+(?:morning|evening|night|day|weekday|weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|month|other\s+(?:day|week))|each\s+(?:morning|day|week|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|on\s+(?:mondays|tuesdays|wednesdays|thursdays|fridays|saturdays|sundays))\b/i.test(own)) {
      return true
    }
  }
  if (/\b(?:daily|weekly|monthly)\b/i.test(own) && SCHEDULE_ASK_LEAD.test(own) && SCHEDULE_TASK_VERB.test(own) &&
      /\b(?:on\s+a\s+(?:daily|weekly|monthly)\s+(?:basis|schedule)|(?:do|run|send|create|file|make|generate|check|audit|review|triage|clean)\b[^.?!]{0,35}\b(?:daily|weekly|monthly)|(?:daily|weekly|monthly)\s+(?:check|audit|review|report|digest|summary|triage|sweep|cleanup|clean\s+up|scan|issue|task|reminder))\b/i.test(own)) {
    return true
  }
  return false
}

const REVIEW_NOT_ASK = /\b(?:github\s+(?:requires?|runs?|shows?|blocks?|checks?)|how\s+(?:do|does)\s+(?:pull\s+request|pr)\s+reviews?|already\s+(?:pushed|opened|sent)|review\s+button|fetch\s+(?:the\s+)?(?:pr|pull\s+request)\s+review|write\s+(?:a\s+)?test\s+for\s+(?:the\s+)?(?:pr|pull\s+request)\s+review)\b/i

function matchesReviewers(own: string): boolean {
  if (!own) return false
  if (REVIEW_NOT_ASK.test(own)) return false
  const mentionsTarget = /\b(?:github|pull\s+requests?|prs?)\b/i.test(own)
  if (!mentionsTarget) return false
  // Asking for a review/check before pushing/opening/submitting to GitHub or a PR.
  if (/\b(?:review|check|audit|look\s+over|double[- ]check|second\s+(?:pair\s+of\s+)?eyes|get\s+(?:a\s+)?(?:code\s+)?review|have\s+(?:another|a\s+different|someone)\s+(?:model|agent|else)\s+review)\b[^.?!]{0,65}\b(?:before\s+(?:i|we|you|it|this)\s+(?:push|open|create|submit|send|put|raise|publish|go(?:es)?\s+to)|before\s+(?:opening|creating|submitting|pushing|sending|raising)\s+(?:a\s+|the\s+)?(?:pr|pull\s+request|to\s+github)|before\s+(?:it|this)\s+goes\s+(?:up\s+)?to\s+github|pre[- ]pr)\b/i.test(own)) {
    return true
  }
  if (/\bbefore\s+(?:(?:i|we|you)\s+(?:push|open|create|submit|send|put|raise)|(?:opening|creating|submitting|pushing)\s+(?:a\s+|the\s+)?(?:pr|pull\s+request)|(?:it|this)\s+goes\s+(?:up\s+)?to\s+github)\b[^.?!]{0,65}\b(?:review|check|audit|look\s+over|double[- ]check|second\s+(?:pair\s+of\s+)?eyes|another\s+(?:model|agent)\s+(?:review|check|look))\b/i.test(own)) {
    return true
  }
  if (/\b(?:can\s+you|could\s+you|please|want\s+(?:a|another|someone)|need\s+(?:a|someone\s+to)|do\s+a)\b[^.?!]{0,40}\b(?:pre[- ]pr\s+review|(?:review|audit|look\s+over)\b[^.?!]{0,40}\b(?:before\s+(?:pushing|opening|creating|submitting|github|the\s+pr|a\s+pr|a\s+pull\s+request|it\s+goes\s+to\s+github)|prior\s+to\s+(?:pushing|opening|a\s+pr|pull\s+request|github)))\b/i.test(own)) {
    return true
  }
  return false
}

const CANVAS_NOT_ASK = /\b(?:mock\s*up\s+(?:a\s+)?(?:fake|test|dummy|stub|db|database|server|api|client|response|fixture|data)|(?:html|svg|2d|webgl)\s+canvas|canvas\s+(?:element|api|context|tag|rendering|resizing)|docs\/mockups|wireframe\s+(?:css|class|mode|shader|mesh)|how\s+(?:the|this)\s+(?:screen|page|view)\s+looks?\s+(?:in\s+(?:safari|chrome|firefox|webkit|production|dark\s+mode)|right\s+now|on\s+mobile))\b/i

function matchesCanvas(own: string): boolean {
  if (!own) return false
  if (CANVAS_NOT_ASK.test(own)) return false
  // Asking for a mockup / wireframe / UI sketch.
  if (/\b(?:make|create|draw|sketch|design|mock\s*up|wireframe|prototype|draft|build|show\s+me|give\s+me|put\s+together|let(?:'|’)s\s+(?:design|sketch|draw|mock\s*up|wireframe|explore))\b[^.?!]{0,45}\b(?:mock-?ups?|wireframes?|ui\s+sketch(?:es)?|screen\s+sketch(?:es)?|screen\s+design(?:s)?|layout\s+(?:ideas?|options?|mock-?ups?))\b/i.test(own)) {
    return true
  }
  // Asking how a screen / page / dialog / layout could/should/might look.
  if (/\bhow\s+(?:this|the|a|our|that)\s+(?:[a-z-]+\s+){0,2}(?:screen|page|view|dialog|modal|panel|sidebar|form|card|layout|ui|interface|dashboard|empty\s+state)\s+(?:could|should|might|would)\s+look\b/i.test(own)) {
    return true
  }
  // Asking to sketch/draw/mock up a UI surface.
  if (/\b(?:sketch(?:\s+out)?|draw|mock\s*up|wireframe)\b[^.?!]{0,35}\b(?:a\s+|the\s+|this\s+|our\s+)?(?:new\s+)?(?:screen|page|dialog|modal|panel|sidebar|layout|ui|interface|view|card|form|settings\s+page)\b/i.test(own)) {
    return true
  }
  // "What could/would this screen look like?"
  if (/\bwhat\s+(?:(?:could|should|might|would)\s+)?(?:this|the|a|our)\s+(?:new\s+)?(?:screen|page|view|dialog|modal|panel|sidebar|layout|ui|interface|settings\s+page)\s+(?:(?:could|should|might|would)\s+)?look\s+like\b/i.test(own)) {
    return true
  }
  return false
}

const ISSUE_NOT_ASK = /\b(?:issue\s+(?:tracker|template|page|view|list|board|number|id|prefix|history|status)|(?:causes|caused|creates|created|has|had|there(?:'|’)s|there\s+is|with)\s+an?\s+issue\b|what\s+caused\s+this\s+issue|an?\s+issue\s+with\s+(?:your|the|this|that)|explain\s+this\s+issue|fix\s+this\s+issue|resolve\s+this\s+issue|github(?:'|’)s\s+repo)\b/i

function matchesMessageToIssue(message: SentMessage, own: string): boolean {
  if (!message.hasPriorReply) return false
  if (!own) return false
  if (ISSUE_NOT_ASK.test(own)) return false
  const ref = `(?:that|this|it|(?:your|the|that|this)\\s+(?:last\\s+|previous\\s+)?(?:answer|reply|response|message|summary|plan|list|suggestion|explanation|above)|what\\s+you\\s+(?:just\\s+)?(?:said|wrote|answered|replied|suggested))`
  if (new RegExp(`\\b(?:turn|convert)\\s+${ref}\\s+into\\s+(?:an?\\s+)?(?:issue|ticket)\\b`, 'i').test(own)) {
    return true
  }
  if (new RegExp(`\\b(?:make|create|file|open|log|write)\\s+(?:an?\\s+)?(?:issue|ticket)\\s+(?:from|out\\s+of|for|based\\s+on|using)\\s+${ref}\\b`, 'i').test(own)) {
    return true
  }
  if (new RegExp(`\\b(?:save|put|file|log)\\s+${ref}\\s+(?:as|into)\\s+(?:an?\\s+)?(?:issue|ticket)\\b`, 'i').test(own)) {
    return true
  }
  return false
}

// ---------------------------------------------------------------- Matcher & selector

/** Returns the first matching tip rule for a sent message, or undefined if none fits cleanly.
    `openingCount` is the number of distinct chats (including this one) that began with the same text. */
export function matchTipRule(message: SentMessage, openingCount = 0): TipRule | undefined {
  // Paste rules first when their specific structural signal fires.
  const own = ownWordsOnly(message.text, message.pasted)
  if (matchesOpinions(message, own)) return 'opinions'
  if (message.isFirstOwnerMessage && openingCount >= 3) return 'rules'
  // Non-paste rules look strictly at the owner's own non-code, non-quoted, non-pasted words.
  if (!own) return undefined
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
  if (context.lastInChat?.day === context.today) return undefined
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
