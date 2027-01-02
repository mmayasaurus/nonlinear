import { use, useMemo, useState } from 'react'
import { useAnswer, useBasics, useNotNow, usePref, usePrefValue, useStore } from '../../store/hooks.tsx'
import type { ChatPage } from '../../wire/ChatPage.ts'
import type { ChatSaid } from '../../wire/ChatSaid.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { useAddCanvas } from '../canvas/new-canvas.tsx'
import { useAskOpinions } from '../opinions/asking.ts'
import { Around as ScreenAround } from '../shell/around.ts'
import { useGo } from '../shell/router.tsx'
import { SETTINGS, settingHref, TEAM_SETTINGS, teamSettingsHref } from '../settings/table.ts'
import {
  AROUND_PREF, aroundOf, AT_ONCE_PREF, hiddenIn, keepAround, NEVER_PREF, OWN_PREF, readAround, SHOW_PERMISSIONS,
  tipIn, TIPS_CLOSED_PREF, TIPS_HIDDEN, TIPS_STARTS_PREF, TIPS_USED_PREF,
} from './around.ts'
import { AroundSettings } from './around-settings.tsx'
import type { Around } from './around-field.tsx'
import { useLayers } from './context.tsx'
import { isAutomaticLongChat } from './fill.tsx'
import { ownSuggestions } from './suggestions.ts'
import { actionLabelFor, tipCame, type ShownTip } from './tip.tsx'
import {
  isPastedFromOtherChat, isTipRule, localDay, openingFingerprint, readChatTipState, readTipStarts,
  recordOpening, tipCatalog, tipForSentMessage, type ChatTipState, type TipRule,
} from './tips.ts'

const isList = (value: JsonValue): value is string[] => Array.isArray(value) && value.every((one) => typeof one === 'string')

// Recent model replies seen or copied in this window, for cross-chat paste detection.
// Kept strictly in memory (never written to prefs or disk).
const MAX_REPLIES = 40
const recentReplies: { chatId: number; id: number; text: string }[] = []

export function rememberChatReplies(chatId: number, said: readonly ChatSaid[]) {
  for (const one of said) {
    if (one.by !== 'model' || one.state === 'coming' || one.words.length < 40) continue
    const at = recentReplies.findIndex((entry) => entry.chatId === chatId && entry.id === one.id)
    if (at >= 0) {
      if (recentReplies[at]?.text !== one.words) recentReplies[at] = { chatId, id: one.id, text: one.words }
    } else {
      recentReplies.push({ chatId, id: one.id, text: one.words })
    }
  }
  if (recentReplies.length > MAX_REPLIES) recentReplies.splice(0, recentReplies.length - MAX_REPLIES)
}

export function rememberCopiedReply(chatId: number, id: number, text: string) {
  if (text.length < 40) return
  const at = recentReplies.findIndex((entry) => entry.chatId === chatId && entry.id === id)
  if (at >= 0) recentReplies.splice(at, 1)
  recentReplies.push({ chatId, id, text })
  if (recentReplies.length > MAX_REPLIES) recentReplies.splice(0, recentReplies.length - MAX_REPLIES)
}

const neverBuilt = () => false

const catalog = tipCatalog()
/** That one waits for the day on which a chat gets the rules, too (stage 12, Task 13e). Until then
    nobody counts how chats begin. */
const hasRulesTip = catalog.some(({ rule }) => rule === 'rules')
/** One line in one chat: VoiceOver says each of them once. */
const stampOf = (chat: number, { rule, said }: Pick<ChatTipState, 'rule' | 'said'>) => `${String(chat)}:${rule}:${String(said)}`

/** What the owner chose for the pieces around the field of this chat. Its own choice goes first. */
export function useLiveAround(chat: number, running: number, page?: ChatPage, hasLinkedCanvas = false): Around {
  const store = useStore()
  const go = useGo()
  const off = useNotNow()
  const basics = useBasics()
  const screenAround = use(ScreenAround)
  const isBuilt = screenAround?.isBuilt ?? neverBuilt
  const askOpinions = useAskOpinions()
  const addCanvas = useAddCanvas()

  const all = usePrefValue(AROUND_PREF) ?? null
  const here = usePrefValue(aroundOf(chat)) ?? null
  const own = usePrefValue(OWN_PREF) ?? null
  const [never, setNever] = usePref<string[]>(NEVER_PREF, [], isList)
  const [hidden, setHidden] = usePref<string[]>(hiddenIn(chat), [], isList)
  const [sendsAtOnce] = usePref(AT_ONCE_PREF, false)
  const show = usePrefValue(SHOW_PERMISSIONS) !== false
  const set = useMemo(() => readAround(here ?? all, show), [here, all, show])
  const mine = useMemo(() => ownSuggestions(own), [own])

  // Tips state and feature availability checks.
  const [closedTips, setClosedTips] = usePref<string[]>(TIPS_CLOSED_PREF, [], isList)
  const [used, setUsed] = usePref<string[]>(TIPS_USED_PREF, [], isList)
  const startsRaw = usePrefValue(TIPS_STARTS_PREF) ?? null
  const tipStarts = useMemo(() => readTipStarts(startsRaw), [startsRaw])
  const chatTipRaw = usePrefValue(tipIn(chat)) ?? null
  const savedTip = useMemo(() => readChatTipState(chatTipRaw), [chatTipRaw])

  const projectId = page?.chat.work?.project ?? page?.chat.lead_project
  const teamPrefix = (projectId !== undefined ? basics.projects.find((p) => p.id === projectId)?.team : undefined)
    ?? screenAround?.team
    ?? basics.teams[0]?.prefix
  const team = teamPrefix !== undefined ? basics.teams.find((t) => t.prefix === teamPrefix) : undefined

  const agentRaw = usePrefValue(`chat-context.agent.${String(chat)}`) ?? null
  const agentId = typeof agentRaw === 'number' && agentRaw !== 0 ? agentRaw : page?.chat.lead_crew
  const longLayer = useLayers({ project: projectId, agent: agentId, chat }, 'chat-context.long.at.', 'all agents')
  const isAutoLong = isAutomaticLongChat(longLayer.raw, longLayer.parent?.raw)

  const { answer: houseRules } = useAnswer(
    hasRulesTip && isBuilt(SETTINGS, 'rules') ? { window: 'house_rules' } : undefined,
    { parts: ['rules', 'trash'] },
  )
  // As long as the answer isn't here, nobody knows whether it is in use. Then no tip.
  const hasHouseRules = houseRules?.rules.some((rule) => rule.on) ?? true

  const { answer: automations } = useAnswer(
    teamPrefix !== undefined && isBuilt(TEAM_SETTINGS, 'automations') ? { automations: { team: teamPrefix } } : undefined,
    { parts: ['teams', 'trash'] },
  )
  const hasSchedule = automations?.some((one) => one.on && typeof one.when === 'object' && 'clock' in one.when) ?? true

  const reviewRules = team?.reviewers?.rules ?? []
  const reviewRule = (projectId !== undefined ? reviewRules.find((one) => one.project === projectId) : undefined)
    ?? reviewRules.find((one) => one.project === null)
  const hasReviewFirst = reviewRule?.on === true

  const hasTriageProject = basics.projects.some((p) =>
    basics.teams.find((t) => t.prefix === p.team)?.statuses.some((s) => s.kind === 'triage' && !s.hidden),
  )
  const canAskOpinions = askOpinions !== null && basics.crew.length >= 2 && hasTriageProject

  const unavailable = useMemo<TipRule[]>(() => {
    const out: TipRule[] = used.filter(isTipRule)
    if (!isBuilt(SETTINGS, 'chats') || isAutoLong || page?.boundary != null || page?.refresh != null) out.push('long-chat')
    if (!isBuilt(SETTINGS, 'rules') || hasHouseRules) out.push('rules')
    if (!canAskOpinions) out.push('opinions')
    if (teamPrefix === undefined || !isBuilt(TEAM_SETTINGS, 'automations') || hasSchedule) out.push('schedules')
    if (!team || !isBuilt(TEAM_SETTINGS, 'reviews') || hasReviewFirst) out.push('reviewers')
    if (!isBuilt('/canvas/:canvas') || basics.projects.length === 0 || hasLinkedCanvas) out.push('canvas')
    if (!isBuilt('/new')) out.push('message-to-issue')
    return out
  }, [used, isBuilt, isAutoLong, page?.boundary, page?.refresh, hasHouseRules, canAskOpinions, teamPrefix, hasSchedule, team, hasReviewFirst, basics.projects.length, hasLinkedCanvas])

  const tipsOn = set.above.find((one) => one.id === 'tips')?.on !== false && !hidden.includes(TIPS_HIDDEN)
  // The message that brought the tip, and the reply that it was about. By now there can be newer ones.
  const asked = savedTip && page?.said.find((one) => one.by === 'owner' && one.id >= savedTip.said && one.words !== '')
  const reply = savedTip && page?.said.findLast((one) => one.by === 'model' && one.id < savedTip.said && one.state !== 'coming' && one.words !== '')
  const hasReply = reply !== undefined
  const shown = useMemo<ShownTip | undefined>(() => {
    if (!tipsOn || !savedTip || savedTip.done) return undefined
    if (closedTips.includes(savedTip.rule) || unavailable.includes(savedTip.rule)) return undefined
    const tip = catalog.find((one) => one.rule === savedTip.rule)
    if (!tip || (tip.action === 'issue' && !hasReply)) return undefined
    return { tip, stamp: stampOf(chat, savedTip), actionLabel: actionLabelFor(tip) }
  }, [chat, tipsOn, savedTip, closedTips, unavailable, hasReply])

  const [canvasOpen, setCanvasOpen] = useState(false)

  // So it doesn't come back either when closed tips are shown again, or tips are turned on again.
  const settle = () => {
    if (!savedTip || savedTip.done) return
    store.setPref(tipIn(chat), { ...savedTip, done: true })
  }

  const onUsed = (rule: TipRule) => { if (!used.includes(rule)) setUsed([...used, rule]) }

  const turnOffTipsIn = (targetKey: string, current: ReturnType<typeof readAround>) => {
    store.setPref(targetKey, keepAround({
      ...current,
      above: current.above.map((one) => (one.id === 'tips' ? { ...one, on: false } : one)),
    }))
  }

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
    settingsHref: isBuilt(SETTINGS, 'chats') ? settingHref('around') : undefined,
    settings: <AroundSettings chat={chat} />,
    tip: {
      shown,
      onSent: ({ text, pasted, unsure, quiet }) => {
        if (!tipsOn || !page) return
        const isFirstOwnerMessage = !page.more && !page.said.some((one) => one.by === 'owner')
        const hasPriorReply = page.said.some((one) => one.by === 'model' && one.words !== '')
        let currentStarts = tipStarts
        if (hasRulesTip && isFirstOwnerMessage && openingFingerprint(text) !== undefined) {
          const recorded = recordOpening(tipStarts, chat, text)
          currentStarts = recorded.next
          store.setPref(TIPS_STARTS_PREF, recorded.next)
        }
        const today = localDay(Date.now())
        const pastedFromOtherChat = isPastedFromOtherChat(pasted, chat, recentReplies)
        const matched = tipForSentMessage(
          { text, pasted, pastedFromOtherChat, isFirstOwnerMessage, hasPriorReply, unsure },
          { chatId: chat, today, closed: closedTips, unavailable, lastInChat: savedTip, starts: currentStarts, quiet },
          catalog,
        )
        if (!matched) return
        const came = { day: today, rule: matched.rule, said: (page.said.at(-1)?.id ?? 0) + 1 }
        tipCame(stampOf(chat, came))
        store.setPref(tipIn(chat), came)
      },
      onAction: (tip, makeIssue) => {
        settle()
        if (tip.setting !== undefined) {
          if (tip.setting === 'team-review-first' && teamPrefix !== undefined) {
            go.to(teamSettingsHref(teamPrefix, 'reviews', {
              setting: 'team-review-first',
              ...(projectId !== undefined && { project: String(projectId) }),
            }))
          } else {
            go.to(settingHref(tip.setting))
          }
        } else if (tip.screen === '/team/:team/settings/automations' && teamPrefix !== undefined) {
          go.to(teamSettingsHref(teamPrefix, 'automations'))
        } else if (tip.action === 'opinions' && askOpinions) {
          onUsed('opinions')
          askOpinions({
            idea: asked?.words ?? '',
            project: projectId,
            ...(asked && { source: { chat: { chat, said: asked.id } } }),
          })
        } else if (tip.action === 'canvas') {
          setCanvasOpen(true)
        } else if (tip.action === 'issue' && reply) {
          makeIssue(reply)
        }
      },
      onLearnMore: screenAround?.guide?.open && (({ article }) => { screenAround.guide?.open?.(article) }),
      onClose: ({ rule }) => {
        settle()
        if (!closedTips.includes(rule)) setClosedTips([...closedTips, rule])
      },
      // Not with settings of its own for this chat: those would keep everything else as it is today.
      onHideHere: () => {
        settle()
        setHidden([...hidden, TIPS_HIDDEN])
      },
      onTurnOff: () => {
        settle()
        const globalSet = readAround(all, show)
        turnOffTipsIn(AROUND_PREF, globalSet)
        if (here !== null) turnOffTipsIn(aroundOf(chat), set)
      },
      onUsed,
      canvas: canvasOpen ? {
        projects: basics.projects,
        project: projectId,
        off,
        onClose: () => { setCanvasOpen(false) },
        onCreate: async (project, title) => {
          await addCanvas({ project }, title)
          onUsed('canvas')
        },
      } : undefined,
    },
  }
}
