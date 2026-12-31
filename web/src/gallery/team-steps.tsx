import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '../parts/button.tsx'
import { dayAt } from '../parts/days.ts'
import { toast } from '../parts/toast.tsx'
import type { Effect, RuleDraft, RuleView, Tried } from '../screens/rules/made-of.ts'
import { NEW, textOf, textOfDraft, wordsOf } from '../screens/rules/draft.ts'
import { Rules } from '../screens/rules/rules.tsx'
import { FormFill } from '../screens/templates/fill.tsx'
import type { Answers, Ask, FormDraft, IssueShape, TemplateView } from '../screens/templates/made-of.ts'
import { Templates } from '../screens/templates/templates.tsx'
import { draftLeft, emptyShape } from '../screens/templates/words.ts'
import type { TeamView } from '../wire/TeamView.ts'
import { known as all, madeUp as issues } from './made-up.ts'
import { elsewhere, useAgent, useMade } from './screens-waiting.tsx'

// The pages one step behind "General" in the settings of a team, with made-up things: its rules for
// Triage, its templates, and a form that is filled in. `gallery.html?only=TriageRules`, with
// `&mode=dark`, `&slow` or `&fails`. A test says what somebody else does meanwhile with the event
// `gallery-do`.

const DAY = 24 * 60 * 60_000
const today = dayAt(Date.now())
const asked = new URLSearchParams(window.location.search)
const [first] = all.teams
if (!first) throw new Error('The made-up things have no team.')
const team: TeamView = first
const web: TeamView = { ...team, id: 2, prefix: 'WEB', name: 'Website' }
const known = { ...all, teams: [team, web] }
const tabs = ['General', 'Statuses', 'Labels', 'Proof', 'GitHub'].map((name) => ({ id: name.toLowerCase(), name, href: `#${name.toLowerCase()}` }))
const types = ['bug', 'chore', 'docs', 'feature']

const goes = (to: string): Effect => ({ leave_triage: { to } })
const priority = (to: number): Effect => ({ set: { field: 'priority', to } })
const rules: RuleView[] = [
  { id: 1, name: 'Chores go straight on', only_if: [{ by: 'type', is: true, any: ['chore'] }, { by: 'filed_by', is: true, any: ['agents'] }], then: [goes('To do')], on: true, times: 21, switched_off: null },
  { id: 2, name: 'Database work', only_if: [{ by: 'label', is: true, any: [4] }], then: [{ set: { field: 'project', to: 1 } }, priority(2)], on: true, times: 9, switched_off: null },
  {
    id: 3, name: 'Website things', only_if: [{ by: 'area', is: true, any: ['web'] }], then: [{ to_team: 'WEB' }], on: false, times: 4,
    // The Monday before this week.
    switched_off: { at: Date.parse(`${today}T10:00:00`) - 2 * DAY, why: { circle: { issue: 'TST-46', team: 'Website', rule: 'Not ours', times: 3 } } },
  },
  { id: 4, name: 'Texts can wait', only_if: [{ by: 'type', is: true, any: ['docs'] }], then: [goes('Backlog')], on: true, times: 6, switched_off: null },
]
const bugs: RuleDraft = {
  id: null, name: 'Bugs in the database', before: null, from: null,
  only_if: [{ by: 'type', is: true, any: ['bug'] }, { by: 'label', is: true, any: [4] }],
  then: [priority(1), { set: { field: 'owners', to: { add: ['agent-c'], remove: [] } } }],
}

/** What is there, and for an answer that comes later what is there by then. */
function useThere<T>(from: T) {
  const [now, setNow] = useState(from)
  const latest = useRef(now)
  useLayoutEffect(() => {
    latest.current = now
  })
  return { now, latest, setNow }
}

function RulesNow({ from, begun }: { from: RuleView[]; begun?: RuleDraft }) {
  const { now, latest, setNow } = useThere(from)
  const server = useRef(from)
  const lag = useRef(false)
  useLayoutEffect(() => {
    if (!lag.current) server.current = now
  })
  const [tried, setTried] = useState<Tried | null>(null)
  const { now: handOns, latest: handOnsNow, setNow: setHandOns } = useThere(3)
  const { store, isElsewhere, off } = useMade(() => undefined)
  // As if somebody had begun it before.
  const { write } = store
  useLayoutEffect(() => {
    if (begun) write(`rules-${String(team.id)}`, NEW, textOfDraft(begun))
  }, [begun, write])
  const put = (rule: RuleView, before: number | null) => {
    setNow((all) => {
      const others = all.filter(({ id }) => id !== rule.id)
      const at = before === null ? others.length : others.findIndex(({ id }) => id === before)
      return [...others.slice(0, at), rule, ...others.slice(at)]
    })
  }
  useAgent({
    'rule-gone': () => {
      setNow((all) => all.filter(({ id }) => id !== 2))
    },
    'rule-moved': () => {
      const its = latest.current.find(({ id }) => id === 3)
      if (its) put(its, 2)
    },
    'last-rule-gone': () => {
      setNow((all) => all.filter(({ id }) => id !== 4))
    },
    'all-rules-gone': () => {
      setNow([])
    },
    'rule-off': () => {
      setNow((all) => all.map((one) => (one.id === 2 ? { ...one, on: false } : one)))
    },
    // As the store joins what two windows wrote at once.
    'two-windows': () => {
      const its = now.find(({ id }) => id === 2)
      if (its) write(`rules-${String(team.id)}`, '2', ['Theirs', 'Mine'].map((name) => textOf({ ...wordsOf(its), name, on: true })).join('\n\n'), textOf(wordsOf(its)))
    },
    'two-windows-again': () => {
      const its = now.find(({ id }) => id === 2)
      if (its) write(`rules-${String(team.id)}`, '2', ['Another window', 'Mine again'].map((name) => textOf({ ...wordsOf(its), name, on: true })).join('\n\n'), textOf(wordsOf(its)))
    },
    'hand-ons-change': () => {
      setHandOns(7)
    },
    'rule-renamed': () => {
      setNow((all) => all.map((one) => (one.id === 2 ? { ...one, name: 'All of the database' } : one)))
    },
    'lag-rules': () => {
      lag.current = true
    },
    'sync-rules': () => {
      lag.current = false
      setNow(server.current)
    },
  })
  if (isElsewhere) return elsewhere
  return (
    <Rules
      {...{ known, team, types, tabs, tried, handOns, off, write }}
      useDrafts={store.useDrafts}
      areas={['core', 'web']}
      rules={now}
      timesHref={({ id }) => `#rule-${String(id)}`}
      onSave={async ({ from, ...draft }) => {
        let saved = draft.id ?? 0
        await store.ask(JSON.stringify({ save_rule: draft, from }), () => {
          const { before, id, ...rest } = draft
          const current = lag.current ? server.current : latest.current
          const its = current.find((one) => one.id === id)
          if (id !== null && !its) return 'This rule is no longer available.'
          if (its && (!from || textOf(wordsOf(its)) !== textOf({ ...from, before: null }))) return 'The rule changed while you were editing. Nothing was overwritten.'
          saved = id ?? Math.max(0, ...current.map((one) => one.id)) + 1
          const next: RuleView = { times: 0, ...its, ...rest, id: saved, on: true, switched_off: null }
          const updated = its && before === null
            ? current.map((one) => (one.id === id ? next : one))
            : (() => {
              const others = current.filter((one) => one.id !== next.id)
              const at = before === null ? others.length : others.findIndex((one) => one.id === before)
              return [...others.slice(0, at), next, ...others.slice(at)]
            })()
          server.current = updated
          if (!lag.current) setNow(updated)
          return undefined
        })
        return saved
      }}
      onTurn={(id, on) =>
        store.ask(JSON.stringify({ turn: { id, on } }), () => {
          const its = latest.current.find((one) => one.id === id)
          if (!its) return 'This rule is no longer available.'
          setNow((all) => all.map((one) => (one.id === id ? { ...one, on, switched_off: null } : one)))
          return undefined
        })
      }
      onMove={(id, before) =>
        store.ask(JSON.stringify({ move: { id, before } }), () => {
          const its = latest.current.find((one) => one.id === id)
          if (!its) return 'This rule is no longer available.'
          put(its, before)
          return undefined
        })
      }
      onTry={({ only_if, then }) => {
        // Not every type is there among the made-up ones, so it only goes by whether something is asked.
        const changed = then.length === 0 ? [] : issues.slice(0, only_if.length === 0 ? 100 : 14).map(({ id, title }) => ({ id, title }))
        setTried(null)
        setTimeout(() => { setTried({ of: 100, changed }) }, 60)
      }}
      onHandOns={(count, was) =>
        store.ask(JSON.stringify({ hand_ons: count }), () => {
          if (handOnsNow.current !== was) return 'Somebody changed this meanwhile. Nothing was written over.'
          setHandOns(count)
          return undefined
        })
      }
    />
  )
}

const asks: Ask[] = [
  { name: 'What went wrong?', kind: 'text', needed: true, help: 'In one sentence', fills: 'title' },
  { name: 'What did you do just before?', kind: 'long_text', needed: true, help: 'Step by step, as you remember it', fills: 'text' },
  { name: 'Where was it?', kind: { one_of: ['Board', 'List', 'An issue', 'Somewhere else'] }, needed: true, help: '', fills: 'text' },
  { name: 'How often?', kind: { one_of: ['Every time', 'Sometimes', 'Only once'] }, needed: true, help: '', fills: 'text' },
  { name: 'Since when?', kind: 'date', needed: false, help: '', fills: 'text' },
]
const idea: Ask[] = [
  { name: 'Read this', kind: 'only_text', needed: false, help: 'One idea in each form, please.', fills: 'text' },
  { name: 'What went wrong?', kind: 'text', needed: false, help: 'In one sentence', fills: 'text' },
  { name: 'Who is it for?', kind: { some_of: ['Me', 'My agents', 'People outside'] }, needed: false, help: '', fills: 'text' },
]
/** It asks one thing that the first form asks too, with other choices. */
const phone: Ask[] = [
  { name: 'What went wrong?', kind: 'text', needed: true, help: 'In one sentence', fills: 'title' },
  { name: 'Where was it?', kind: { one_of: ['Phone', 'Mac'] }, needed: true, help: '', fills: 'text' },
  { name: 'What did you do just before?', kind: { one_of: ['Nothing', 'Something'] }, needed: false, help: '', fills: 'text' },
]
const shape = (more: Partial<IssueShape>): IssueShape => ({ ...emptyShape, ...more })
const templates: TemplateView[] = [
  {
    id: 1, name: 'Found on the way', default_for: 'agents', used: 23,
    body: {
      issue: shape({
        title: '[What is wrong or missing]', priority: 3,
        description: 'What I saw: [in one or two sentences]\nWhere: [the screen or the file]\nHow to see it: [step by step]',
        done_means: ['What I saw doesn’t happen any more', 'A test fails without the change'], parts: [shape({ title: 'Write the test first', priority: 2 })],
      }),
    },
  },
  { id: 2, name: 'Bug', default_for: 'nobody', used: 4, body: { issue: shape({ kind: 'bug' }) } },
  { id: 3, name: 'Feature', default_for: 'nobody', used: 1, body: { issue: shape({ kind: 'feature' }) } },
  { id: 4, name: 'Chore', default_for: 'nobody', used: 0, body: { issue: shape({ kind: 'chore' }) } },
  { id: 5, name: 'Report a bug', default_for: 'nobody', used: 7, body: { form: { asks } } },
  {
    id: 6, name: 'A new screen', default_for: 'nobody', used: 2,
    body: {
      project: {
        name: '[The screen]', goal: '', agreement: '', steps: [['Draw it', 0], ['Build it', 10], ['Try it', 21]],
        issues: ([['Draw the large window', 0], ['Draw the small one', 0], ['Ask for a yes', 0], ['Build the page', 1], ['Keys and VoiceOver', 1], ['Light and dark', 1], ['Fifty tries', 2], ['Write it down', 2]] as const)
          .map(([title, step]) => [shape({ title }), step] as const),
      },
    },
  },
]

function TemplatesNow({ from, open: opened = null }: { from: TemplateView[]; open?: number | null }) {
  const { now, latest, setNow } = useThere(from)
  const [open, setOpen] = useState(opened)
  const { store, isElsewhere, off } = useMade(() => undefined)
  const shapeOfFirst = (more: Partial<IssueShape>) => {
    setNow((all) => all.map((one) => (one.id === 1 && 'issue' in one.body ? { ...one, body: { issue: { ...one.body.issue, ...more } } } : one)))
  }
  useAgent({
    'title-changes': () => {
      shapeOfFirst({ title: 'Somebody else’s title' })
    },
    'priority-changes': () => {
      shapeOfFirst({ priority: 1 })
    },
    renamed: () => {
      setNow((all) => all.map((one) => (one.id === 1 ? { ...one, name: 'Somebody else’s name' } : one)))
    },
    'open-gone': () => {
      setNow((all) => all.filter(({ id }) => id !== (open ?? 1)))
    },
    'other-toast': () => {
      toast({ text: 'Something else' })
    },
  })
  if (isElsewhere) return elsewhere
  return (
    <Templates
      {...{ team, tabs, types, known, off, open }}
      estimates={asked.has('noscale') ? [] : [1, 2, 3, 5, 8].map((value) => ({ value, name: String(value) }))}
      templates={now}
      onOpen={setOpen}
      useDrafts={store.useDrafts}
      useAllDrafts={store.useAllDrafts}
      write={store.write}
      onSave={(template, seen) =>
        store.ask(JSON.stringify({ save_template: template }), () => {
          const its = latest.current.find(({ id }) => id === template.id)
          if (!its) return 'This template is no longer available.'
          if (JSON.stringify(its) !== JSON.stringify(seen)) return 'The template changed while you were editing. Nothing was overwritten.'
          setNow((all) => all.map((one) => (one.id === template.id ? template : one)))
          return undefined
        })
      }
      onNew={async (name) => {
        const id = Math.max(0, ...now.map((one) => one.id)) + 1
        await store.ask(JSON.stringify({ new_template: name }), () => {
          setNow((all) => [...all, { id, name, default_for: 'nobody', used: 0, body: { issue: emptyShape } }])
          return undefined
        })
        return id
      }}
      onTrash={(id) =>
        store.ask(JSON.stringify({ trash: { template: id } }), () => {
          setNow((all) => all.filter((one) => one.id !== id))
          return undefined
        })
      }
    />
  )
}

const forms = [{ id: 5, name: 'Report a bug', asks }, { id: 7, name: 'An idea', asks: idea }, { id: 8, name: 'From my phone', asks: phone }]

function FormNow({ answers }: { answers: Answers }) {
  const [draft, setDraft] = useState<FormDraft>({ id: 'one', template: 5, answers: [{ template: 5, answers }], files: [] })
  const [isOpen, setOpen] = useState(true)
  const [isCreating, setCreating] = useState(false)
  const [refused, setRefused] = useState<string>()
  const { store, isElsewhere, off } = useMade(() => undefined)
  /** How somebody else changed the open form meanwhile. */
  const [altered, setAltered] = useState<'question-gone' | 'some-of-gone' | 'some-of-fewer' | 'some-of-to-one' | 'one-of-fewer' | 'text-to-date'>()
  useAgent({
    'question-gone': () => {
      setAltered('question-gone')
    },
    'some-of-gone': () => {
      setAltered('some-of-gone')
    },
    'some-of-fewer': () => {
      setAltered('some-of-fewer')
    },
    'some-of-to-one': () => {
      setAltered('some-of-to-one')
    },
    'one-of-fewer': () => {
      setAltered('one-of-fewer')
    },
    'text-to-date': () => {
      setAltered('text-to-date')
    },
    'some-of-back': () => {
      setAltered(undefined)
    },
  })
  if (isElsewhere) return elsewhere
  const found = forms.find(({ id }) => id === draft.template)
  const form = found && {
    ...found,
    asks: found.asks.flatMap((one): Ask[] => {
      if (altered === 'question-gone' && one.name === 'What did you do just before?') return []
      if (altered === 'some-of-gone' && one.name === 'Who is it for?') return []
      if (altered === 'some-of-fewer' && one.name === 'Who is it for?') return [{ ...one, kind: { some_of: ['Me', 'My agents'] } }]
      if (altered === 'some-of-to-one' && one.name === 'Who is it for?') return [{ ...one, kind: { one_of: ['Me', 'My agents'] } }]
      if (altered === 'one-of-fewer' && one.name === 'Where was it?') return [{ ...one, kind: { one_of: ['List', 'An issue', 'Somewhere else'] } }]
      if (altered === 'text-to-date' && one.name === 'What did you do just before?') return [{ ...one, kind: 'date' }]
      return [one]
    }),
  }
  return (
    <div className="one-screen-alone">
      <Button onPress={() => { setOpen(true) }}>Open the form</Button>
      {form && (
        <FormFill
          {...{ isOpen, form, draft, isCreating, refused, off }}
          onClose={() => { setOpen(false) }}
          templates={forms}
          onTemplate={(template) => { setDraft((now) => ({ ...now, template })) }}
          onChange={setDraft}
          kept={off === undefined ? { state: 'saved' } : { state: 'only_here', says: off }}
          onAttach={() => { setDraft((now) => ({ ...now, files: [...now.files, { sha: String(now.files.length), name: `picture-${String(now.files.length + 1)}.png` }] })) }}
          onCreate={(template, its, files) => {
            setCreating(true)
            setRefused(undefined)
            store.ask(JSON.stringify({ create: { template, answers: its, files: files.length } }), () => undefined).then(
              () => {
                setCreating(false)
                setOpen(false)
                setDraft((now) => draftLeft(now, { template, answers: its, files }) ?? { ...now, answers: [], files: [] })
              },
              (why: unknown) => {
                setCreating(false)
                setRefused(why instanceof Error ? why.message : String(why))
              },
            )
          }}
        />
      )}
    </div>
  )
}

export const teamSteps: Record<string, () => ReactNode> = {
  TriageRules: () => <RulesNow from={rules} />,
  TriageRulesNone: () => <RulesNow from={[]} />,
  TriageRuleNew: () => <RulesNow from={rules} begun={bugs} />,
  Templates: () => <TemplatesNow from={templates} />,
  TemplatesForm: () => <TemplatesNow from={templates} open={5} />,
  TemplatesProject: () => <TemplatesNow from={templates} open={6} />,
  TemplatesNone: () => <TemplatesNow from={[]} />,
  FormFill: () => <FormNow answers={{ 'What went wrong?': 'The board jumps to the top when I drop a card.', 'Where was it?': 'Board', 'How often?': 'Every time' }} />,
}

