import { useMemo, useState, type ComponentProps, type ReactNode } from 'react'
import { letGoOfNo } from '../../parts/drafts.ts'
import { Empty } from '../../parts/empty.tsx'
import { useAllDrafts, useAnswer, useBasics, useDrafts, useNotNow, useSend, useStore, useUnsaved } from '../../store/hooks.tsx'
import type { HouseRule } from '../../wire/HouseRule.ts'
import type { Op } from '../../wire/Op.ts'
import type { RulesTold } from '../../wire/RulesTold.ts'
import { copyLater } from '../copying.ts'
import { CrewScreen } from '../crew/head.tsx'
import { WhatIsSaved } from '../preferences/head.tsx'
import { useChoice } from '../shell/router.tsx'
import { addressOf } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { Gets } from './gets.tsx'
import { WORDS } from './composer.tsx'
import { draftOf, HouseRulesPage, type ActsOnRule, type SavesRule } from './house-rules.tsx'
import { choicesOf, countOf, EVERY, keyOf, rulesFor, WHOM, type RulesKnown } from './who.tsx'

// The page "Rules" with what the store has.

const RULES = { window: 'house_rules' } as const
/** Which rules count also goes by the crew, by the projects and teams that they name, and by who has
    which issue. */
export const byRules = { anyIssue: true, parts: ['rules', 'trash', 'crew', 'names', 'projects', 'teams'] } as const
/** The page "Rules" with something chosen, such as `for` and `project-4`. */
export const rulesPageOf = (choice: string, value: string) => `${addressOf('/crew/:page?', { page: 'rules' })}?${new URLSearchParams({ [choice]: value }).toString()}`

export function LiveHouseRules() {
  const basics = useBasics()
  const { answer, problem } = useAnswer(RULES, byRules)
  const known: RulesKnown = { ...basics, models: answer?.models ?? [] }
  const saved = <WhatIsSaved {...useRulesSaving()} />
  const agents = useMemo(() => basics.crew.map(({ id }) => String(id)), [basics.crew])
  const [gets, setGets] = useChoice('gets', '', agents)
  const projects = useMemo(() => basics.projects.map(({ id }) => String(id)), [basics.projects])
  const [at, setAt] = useChoice('at', '', projects)
  if (!answer) {
    return (
      <CrewScreen page="rules" isLoading={problem === undefined}>
        {problem !== undefined && <div className="crew-empty"><Empty icon="blocked" title="Can’t show rules right now">{problem}</Empty></div>}
      </CrewScreen>
    )
  }
  if (gets !== '') {
    return <LiveGets crew={Number(gets)} project={at === '' ? null : Number(at)} {...{ known, saved }} onCrew={(id) => { setGets(String(id)) }} onProject={(id) => { setAt(id === null ? '' : String(id)) }} />
  }
  return <LivePage rules={answer.rules} {...{ known, saved }} />
}

function LiveGets({ crew, project, ...of }: { crew: number; project: number | null; known: RulesKnown; saved: ReactNode; onCrew: (id: number) => void; onProject: (id: number | null) => void }) {
  const { answer, problem } = useAnswer({ window: { rules_of: { crew, project } } }, byRules)
  return (
    <Gets
      {...{ crew, project, problem }} {...of} told={answer}
      hrefOf={(key) => key === EVERY ? addressOf('/crew/:page?', { page: 'rules' }) : rulesPageOf('for', key)}
      onCopy={(text) => { copyLater('the rules', Promise.resolve(text)) }}
    />
  )
}

function LivePage({ rules, known, saved }: { rules: readonly HouseRule[]; known: RulesKnown; saved: ReactNode }) {
  const store = useStore()
  const off = useNotNow()
  const keys = useMemo(() => choicesOf(known, rules).map(({ id }) => id), [known, rules])
  const [chosen, choose] = useChoice('for', '', keys)
  const agent = chosen.startsWith('crew-') ? Number(chosen.slice(5)) : undefined
  const isThere = known.crew.some(({ id }) => id === agent)
  const { answer: told } = useAnswer(agent !== undefined && isThere ? { window: { rules_of: { crew: agent, project: null } } } : undefined, byRules)
  return (
    <HouseRulesPage
      {...{ rules, known, chosen, saved, off, useDrafts, useAllDrafts, useSaving, useActs, useVersions }}
      write={store.write}
      onChoose={choose}
      alsoHears={agent === undefined ? forEvery(rules) : told && alsoHears(told, chosen)}
      getsHref={isThere ? rulesPageOf('gets', String(agent)) : undefined}
      key={store.whichData()}
    />
  )
}

/** What the line of a rule sends. */
function useActs(): ActsOnRule {
  const undoing = useUndoing()
  const switching = useSend(undoing.sent)
  const trashing = useSend(undoing.sent)
  return {
    turn: (rule, on) => {
      switching.send({ owner: { save_house_rule: { from: rule, to: { ...rule, on }, not_a_key: true } } }, (answer) => {
        if (answer) undoing.noted(answer.events, [], on ? 'A rule was turned on.' : 'A rule was turned off.')
      })
    },
    trash: (rule) => {
      trashing.send({ owner: { trash: [{ kind: 'house_rule', id: String(rule.id) }] } }, (events) => {
        if (events) undoing.changed('Moved the rule to Trash.', events, [])
      })
    },
    notTurned: switching.refused,
    notTrashed: trashing.refused,
  }
}

/** Sends a rule. One that seems to have a password in it comes back with a question. */
function useSaving(): SavesRule {
  const store = useStore()
  const undoing = useUndoing()
  const sending = useSend(undoing.sent)
  const [looksLike, setLooksLike] = useState<string>()
  const save: SavesRule['save'] = (from, to, notAKey, then) => {
    const about = draftOf(to.id)
    const whom = store.drafts(about).drafts[WHOM]?.text
    sending.send({ owner: { save_house_rule: { from, to, not_a_key: notAKey } } }, (saved) => {
      const drafts = store.drafts(about).drafts
      const draft = drafts[WORDS]
      const continued = (draft !== undefined && draft.text !== to.words) || drafts[WHOM]?.text !== whom
      // Nothing if the answer has gone by now. It was saved then.
      // A warning and its “Save anyway” belong only to the version that was checked.
      setLooksLike(continued ? undefined : saved?.looks_like)
      if (saved?.looks_like !== undefined) return
      if (saved) undoing.changed(from ? 'Rule saved.' : 'Rule added.', saved.events, [])
      then(continued)
    })
  }
  const letGo = () => {
    setLooksLike(undefined)
    letGoOfNo(sending)
  }
  const changed = () => {
    setLooksLike(undefined)
    sending.changed()
  }
  return { sending: { ...sending, changed }, save, looksLike, letGo }
}

function useVersions(id: number) {
  const { answer, problem } = useAnswer({ window: { house_rule_versions: { id } } }, { parts: ['rules'] })
  return { versions: answer, problem }
}

const isOfARule = (op: Op) => typeof op === 'object' && 'owner' in op && typeof op.owner === 'object' &&
  ('save_house_rule' in op.owner || ('trash' in op.owner && op.owner.trash.some(({ kind }) => kind === 'house_rule')))

/** Whether all that was changed here has arrived, and whether words are waiting. It says as little as
    the head of Preferences while something else waits: "Everything is saved" wouldn't be true. */
function useRulesSaving(): ComponentProps<typeof WhatIsSaved> {
  const unsaved = useUnsaved().filter(({ state }) => state !== 'said')
  const isWritten = useAllDrafts().some(({ about, from, text }) => /^rule-(new|\d+)$/.test(about) && text.trim() !== '' && text !== from)
  const its = unsaved.filter(({ op }) => isOfARule(op))
  const written = isWritten ? { what: 'A rule', wasRefused: false } : undefined
  if (its.some(({ needsYou }) => needsYou)) return { saving: 'failed' }
  if (its.some(({ state }) => state !== 'saving')) return { written }
  if (its.length > 0) return { saving: 'saving' }
  return { written, saving: unsaved.length > 0 ? undefined : 'saved' }
}

/** What comes with the rules for a model, a project and all else that is no agent. */
function forEvery(rules: readonly HouseRule[]): string | undefined {
  const count = rulesFor(EVERY, rules).filter(({ on }) => on).length
  return count === 0 ? undefined : `${countOf(count)} ${count === 1 ? 'applies' : 'apply'} to every agent.`
}

/** What an agent hears besides the rules for itself: "Also gets 4 rules for every agent and 1 rule
    for its project." */
export function alsoHears(told: RulesTold, own: string): string {
  const words: Record<string, string> = { every: 'for every agent', family: 'for its type', model: 'for its model', team: 'for its team', project: 'for its project' }
  const counts = new Map<string, number>()
  for (const { because } of told.rules) {
    const key = keyOf(because)
    if (key === own) continue
    const [kind = ''] = key.split('-')
    counts.set(kind, (counts.get(kind) ?? 0) + 1)
  }
  if (counts.size === 0) return 'No other rules apply to this agent right now.'
  const each = [...counts].map(([kind, count]) => `${countOf(count)} ${words[kind] ?? ''}`)
  const last = each.pop() ?? ''
  return `Also gets ${each.length > 0 ? `${each.join(', ')} and ${last}` : last}.`
}
