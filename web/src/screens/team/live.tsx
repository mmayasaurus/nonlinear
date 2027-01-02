import { activeScreen } from '../../parts/panes/active.ts'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReturnTo } from '../../parts/hanging.ts'
import { listed } from '../../parts/listed.ts'
import { PageHead } from '../../parts/page-head.tsx'
import { toast } from '../../parts/toast.tsx'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import { useAllDrafts, useAnswer, useBasics, useDrafts, useNotNow, useRows, useSend, useStore, useUnsaved } from '../../store/hooks.tsx'
import type { GitHubNow } from '../../wire/GitHubNow.ts'
import type { LabelView } from '../../wire/LabelView.ts'
import type { MadeLike } from '../../wire/MadeLike.ts'
import type { RepoChoice } from '../../wire/RepoChoice.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { useNeighbor } from '../issue/pieces.tsx'
import { useStillSays } from '../panes/still-says.ts'
import { useIsBuilt } from '../shell/around.ts'
import { useNotedEdit, useNotedField } from '../shell/noted.ts'
import { isAt, useChoice, useGo } from '../shell/router.tsx'
import { addressOf, type ScreenProps } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { PuttingInTrash } from '../trash/putting.tsx'
import { LiveAutomations } from '../rules/live.tsx'
import { LiveTemplates, useTemplates } from '../templates/live.tsx'
import { TriageSettings } from '../triage/live.tsx'
import { CyclesLine, EstimatesLine, More } from './planning.tsx'
import { Problem } from '../panes/sending.tsx'
import { General } from './general.tsx'
import { TeamGitHub } from './github.tsx'
import { GitSettings } from './git-settings.tsx'
import { gitSettingsHref } from './git-work.ts'
import { nameOfGone } from './gone.ts'
import { LabelJoin } from './join.tsx'
import { canJoin } from './label-groups.ts'
import { Labels, type LabelLines } from './labels.tsx'
import { TeamNew } from './new.tsx'
import { ReviewSettings } from './reviewers.tsx'
import { Proof } from './proof.tsx'
import { Statuses } from './statuses.tsx'
import '../panes/panes.css'
import { useFinished, withFinished } from '../issues/finished.ts'
import { IssuesBehind } from '../usage/behind.tsx'
import { LiveFields, openTeamTable } from '../yours/live-fields.tsx'
import './settings.css'

// The settings of a team, and adding one, with what the store has.

/** The pages, in the order of their tabs. The list of screens names them too. */
export const teamPages = { general: 'General', statuses: 'Statuses', labels: 'Labels', fields: 'Custom fields', templates: 'Templates', proof: 'Proof', github: 'GitHub', automations: 'Automations' } as const

export function SettingsOfTeam({ team, page = 'general' }: ScreenProps) {
  if (!team) return null
  const tabs = Object.entries(teamPages).filter(([id]) => id !== 'templates').map(([id, name]) => ({
    id,
    name,
    href: addressOf('/team/:team/settings/:page?', { team: team.prefix, ...(id !== 'general' && { page: id }) }),
  }))
  if (page === 'automations') return <LiveAutomations key={team.id} team={team} tabs={tabs} />
  if (page === 'templates') return <TemplatesPage key={team.prefix} team={team} tabs={tabs} />
  return (
    <div className="screen">
      <div className="screen-inside">
        <Lost team={team} />
        {page === 'fields' ? <LiveFields key={team.id} team={team} tabs={tabs} /> : <>
        <PageHead title={`${team.name} settings`} tabs={tabs} page={page} />
        <Page key={`${team.prefix} ${page}`} team={team} page={page} />
        </>}
      </div>
    </div>
  )
}

/** Names that somebody was writing for something that has gone since: a label in the trash, a
    group that is called something else by now. */
function Lost({ team }: { team: TeamView }) {
  const store = useStore()
  const { labels } = useBasics()
  const all = useAllDrafts()
  const drafts = Object.fromEntries(all.map(({ about, name, from, text }) => [JSON.stringify([about, name]), { from, text }]))
  const write = (key: string, text: string | null) => {
    const [about = '', name = ''] = JSON.parse(key) as string[]
    store.write(about, name, text)
  }
  return (
    <div className="pane-lost">
      <YouWereWriting
        drafts={drafts}
        gone={(key, { text }) => {
          const [about = '', name = ''] = JSON.parse(key) as string[]
          return nameOfGone({ about, name, text }, team.prefix, labels, team.repos)
        }}
        write={write}
        throwAway={(key) => {
          write(key, null)
        }}
      />
    </div>
  )
}

function Page({ team, page }: { team: TeamView; page: string }) {
  if (page === 'labels') return <LabelsPage team={team} />
  if (page === 'statuses') return <StatusesPage team={team} />
  if (page === 'proof') return <ProofPage team={team} />
  if (page === 'github') return <GitHubPage team={team} />
  return <GeneralPage team={team} />
}

function TemplatesPage({ team, tabs }: Pick<React.ComponentProps<typeof LiveTemplates>, 'team' | 'tabs'>) {
  return <LiveTemplates team={team} tabs={tabs} counts={useCounts(team.prefix)} />
}

function ProofPage({ team }: { team: TeamView }) {
  const edit = useNotedEdit()
  const off = useNotNow()
  const { projects } = useBasics()
  const rows = useRows({ team: team.prefix })
  // A type that an issue has can get a choice of its own, also if no rule names it yet.
  const types = useMemo(() => [...new Set(rows.flatMap(({ type }) => type ?? []))].sort(), [rows])
  // The basics name only the lead team. A shared project is listed once for each team.
  const { answer: listed } = useAnswer('projects', { parts: ['projects', 'teams'] })
  const ofTeam = useMemo(() => {
    if (!listed) return null
    const shared = new Set(listed.filter((line) => line.team === team.prefix).map((line) => line.id))
    return projects.filter((project) => project.team === team.prefix || shared.has(project.id))
  }, [listed, projects, team.prefix])
  return <Proof reviewers={(pulls) => <ReviewSettings pulls={pulls} {...{ team, ofTeam, off, edit }} />} triage={<TriageSettings team={team} counts={useCounts(team.prefix)} proof />} team={team} projects={projects} ofTeam={ofTeam} types={types} off={off} edit={edit} />
}

function useCounts(team: string) {
  return useAnswer({ window: { in_settings: { team } } }, { anyIssue: true, parts: ['teams', 'labels', 'trash'] })
}

function GeneralPage({ team }: { team: TeamView }) {
  const edit = useNotedEdit()
  const go = useGo()
  const off = useNotNow()
  const { answer, problem } = useTemplates(team.prefix)
  const counts = useCounts(team.prefix)
  const { answer: cycles } = useAnswer(team.cycles ? { cycles: { team: team.prefix, show: 0 } } : undefined, { team: team.prefix, parts: ['teams', 'trash'] })
  const [isAsking, setAsking] = useState(false)
  const close = () => {
    setAsking(false)
  }
  return (
    <>
      <General planning={<>
        <TriageSettings team={team} counts={counts} />
        <EstimatesLine off={off} value={team.estimates ?? { scale: 'off', longer: false, zero: false, split_above: null }}
          onChange={(to, from) => edit([{ what: { team: team.prefix }, changes: [{ field: 'estimates', from: { ...from }, to: { ...to } }] }])} />
        <CyclesLine off={off} planned={cycles} value={{ on: !!team.cycles, weeks: 2, weekday: 1, ahead: 2, carry: true, rest_weeks: 0, adds_begun: false, adds_done: false, ...team.cycles }}
          onChange={({ on, weeks, weekday, ahead, carry }, was) => edit([{ what: { team: team.prefix }, changes: [{
            field: 'cycles',
            from: was.on ? { weeks: was.weeks, weekday: was.weekday, ahead: was.ahead, carry: was.carry ?? true } : null,
            to: on ? { weeks, weekday, ahead, carry: carry ?? true } : null,
          }] }])} />
        {answer && <More templates={{
          href: addressOf('/team/:team/settings/:page?', { team: team.prefix, page: 'templates' }),
          count: answer.length,
          for_agents: answer.filter(({ shape }) => shape.default_for === 'agents' || shape.default_for === 'both').length,
        }} />}
        {problem && <li><Problem>{problem}</Problem></li>}
      </>} {...{ team, off, useUnsaved, edit }} useField={useNotedField} onTrash={() => { setAsking(true) }} />
      {isAsking && (
        <PuttingInTrash
          what={{ kind: 'team', id: team.prefix }}
          name={team.name}
          onClose={close}
          onGone={() => {
            if (isAt(`/team/${team.prefix}`)) go.to('/', { instead: true })
          }}
        />
      )}
    </>
  )
}

function StatusesPage({ team }: { team: TeamView }) {
  const edit = useNotedEdit()
  const off = useNotNow()
  const counts = useCounts(team.prefix).answer
  const store = useStore()
  const go = useGo()
  const [asking, ask] = useState<number | null>(null)
  const status = team.statuses.find(({ id }) => id === asking)
  // Else the question would come back by itself when the status does.
  if (asking !== null && !status) ask(null)
  const near = useNeighbor()
  const list = '[data-place="team-statuses"]'
  const onTrash = (id: number) => {
    // Its line can be gone before the question has closed.
    near.note(activeScreen().querySelector(`${list} [data-key="${String(id)}"]`))
    ask(id)
  }
  return <>
    <Statuses unused={counts?.unused_statuses} onTrash={onTrash} onIssues={({ id }) => { openTeamTable(go, team, { by: 'status', is: true, any: [id] }, store.whichData()) }} {...{ team, off, useSend, useUnsaved, useDrafts, edit }} useField={useNotedField} counts={counts?.statuses} />
    {status && <PuttingInTrash what={{ kind: 'status', id: String(status.id) }} name={status.name} onClose={() => { ask(null) }}
      returnTo={() => near.returnTo() ?? activeScreen().querySelector<HTMLElement>(`${list} .team-list-more button`)} />}
  </>
}

function LabelsPage({ team }: { team: TeamView }) {
  const edit = useNotedEdit()
  const off = useNotNow()
  const basics = useBasics()
  const counts = useCounts(team.prefix).answer
  const store = useStore()
  const go = useGo()
  const [sharedId, setShared] = useState<number | null>(null)
  const shared = basics.labels.find((one) => one.id === sharedId && one.team === null)
  const rows = useRows()
  const finished = useFinished(!!shared)
  if (sharedId !== null && !shared) setShared(null)
  const labels = useMemo(() => basics.labels.filter((one) => one.team === null || one.team === team.prefix), [basics.labels, team.prefix])
  /** By number: its name and its group can be others while the question is open. */
  const [asking, setAsking] = useState<{ what: 'join' | 'trash'; label: number } | null>(null)
  const label = labels.find(({ id }) => id === asking?.label)
  if (asking && !label) setAsking(null)
  const near = useNeighbor()
  const virtual = useRef<LabelLines>(null)
  // The last label of a group takes the head of it along. What was before it then, or if nothing is
  // left, the button for a new one.
  const returnTo = () => {
    if (virtual.current) return virtual.current.returnTo()
    const list = '[data-place="team-labels"]'
    return near.returnTo() ?? [...activeScreen().querySelectorAll<HTMLElement>(`${list} [data-key]`)].at(-1) ?? activeScreen().querySelector<HTMLElement>(`${list} .team-list-more button`)
  }
  const ask = (what: 'join' | 'trash', { id }: LabelView) => {
    // Its line can be gone before the question has closed.
    near.note(activeScreen().querySelector(`[data-place="team-labels"] [data-key="${String(id)}"]`))
    setAsking({ what, label: id })
  }
  const close = () => {
    setAsking(null)
  }
  return (
    <>
      <Labels virtual={virtual}
        {...{ team, labels, counts, off, useSend, useUnsaved, useDrafts, edit }}
        useField={useNotedField}
        onIssues={(one) => {
          if (one.team === null) setShared(one.id)
          else openTeamTable(go, team, { by: 'label', is: true, any: [one.id] }, store.whichData())
        }}
        onJoin={(one) => { ask('join', one) }}
        onTrash={(one) => { ask('trash', one) }}
      />
      {shared && <IssuesBehind
        finished={finished}
        behind={{ title: `Issues with ${shared.name}`, issues: withFinished(rows, finished, () => true).filter((row) => row.labels.includes(shared.id)).map((row) => row.id), isOpen: true }}
        issueHref={(issue) => addressOf('/issue/:issue', { issue })} onClose={() => { setShared(null) }} />}
      {label && asking?.what === 'trash' && <PuttingInTrash what={{ kind: 'label', id: String(label.id) }} name={label.name} onClose={close} returnTo={returnTo} />}
      {label && asking?.what === 'join' && (
        <Joining
          label={label}
          others={canJoin(label, labels, counts?.owner_checks ?? [])}
          issuesOf={(id) => counts?.labels.find((one) => one.id === id)?.issues ?? 0}
          onClose={close}
          returnTo={returnTo}
        />
      )}
    </>
  )
}

function Joining({ label, others, issuesOf, onClose, returnTo }: { label: LabelView; others: readonly LabelView[]; issuesOf: (label: number) => number; onClose: () => void; returnTo: ReturnTo }) {
  const [chosen, setChosen] = useState<number | null>(null)
  const off = useNotNow()
  const undoing = useUndoing()
  const { send, isSaving, refused, forget } = useSend(undoing.sent)
  const into = others.find(({ id }) => id === chosen)
  // Keep the same dialog and its focus when choosing another label. Any issue can change the preview.
  const { answer, problem } = useAnswer(into ? { window: { before_join: { from: label.id, into: into.id } } } : undefined, { anyIssue: true, parts: ['labels', 'projects'] })
  const isStill = useStillSays('')
  const all = {
    label, others, issuesOf, chosen, isSaving, refused, off, onClose, returnTo,
    onChoose: (id: number) => {
      if (refused !== undefined) forget()
      setChosen(id)
    },
  }
  return (
    <LabelJoin
      {...all}
      before={problem ? undefined : answer}
      problem={problem}
      onJoin={({ mark }) => {
        if (!into) return
        send({ owner: { join_labels: { from: label.id, into: into.id, seen: mark } } }, (events) => {
          if (isStill()) onClose()
          undoing.changed(`Merged ${label.name} into ${into.name}.`, events ?? [], [])
        })
      }}
    />
  )
}

function GitHubPage({ team }: { team: TeamView }) {
  const [section] = useChoice('git', '', ['merging', ...team.repos])
  return section ? <GitSettings key={section} team={team.prefix} section={section} /> : <Repositories team={team} />
}

function Repositories({ team }: { team: TeamView }) {
  const store = useStore()
  const edit = useNotedEdit()
  const off = useNotNow()
  const [now, setNow] = useState<GitHubNow>()
  const [looks, setLooks] = useState(0)
  const [isChoosing, setChoosing] = useState(false)
  const [repos, setRepos] = useState<readonly RepoChoice[]>()
  const [problem, setProblem] = useState<string>()
  const [isSigningIn, setSigningIn] = useState(false)
  // GitHub itself is asked for them, each time that somebody wants to choose.
  useEffect(() => {
    if (!isChoosing) return
    let isHere = true
    store.call({ window: 'repos_to_choose' }).then(
      (all) => {
        if (isHere) setRepos(all)
      },
      (why: unknown) => {
        if (isHere) setProblem(why instanceof Error ? why.message : String(why))
      },
    )
    return () => {
      isHere = false
      setRepos(undefined)
      setProblem(undefined)
    }
  }, [store, isChoosing])
  // Asked every 5 seconds as long as the page is there: by that the server knows that somebody
  // waits, and looks for a sign-in more often. No event tells when it last looked, so the store
  // can't follow this by itself.
  useEffect(() => {
    let isHere = true
    const look = () => {
      store.call({ window: 'github' }).then(
        (said) => {
          if (isHere) setNow(said)
        },
        () => {
          // The window says it if Nonlinear doesn't answer. It is asked again in a moment.
        },
      )
    }
    look()
    const timer = setInterval(look, 5_000)
    return () => {
      isHere = false
      clearInterval(timer)
    }
  }, [store, looks])
  return (
    <TeamGitHub
      {...{ team, now, off, isChoosing }}
      settingHref={(name) => gitSettingsHref(team.prefix, name)}
      {...(isChoosing ? { choices: repos, problem } : { choices: undefined })}
      onChoosing={setChoosing}
      onLookAgain={() => { setLooks(looks + 1) }}
      isSigningIn={isSigningIn}
      onSignIn={() => {
        setSigningIn(true)
        store
          .call({ window: { sign_in: { to: 'github' } } })
          .catch((why: unknown) => {
            toast({ text: 'The sign-in wasn’t opened.', note: why instanceof Error ? why.message : String(why), wrong: true })
          })
          .finally(() => {
            setSigningIn(false)
          })
      }}
      onRepos={(repos) => {
        edit([{ what: { team: team.prefix }, changes: [{ field: 'repos', from: team.repos, to: repos }] }]).catch(() => {
          // The window says what was refused, and the page shows what is there.
        })
      }}
    />
  )
}

/** Sends with ⌘Z waiting for the answer (`add_team_like` can go back). */
function useNotedSend() {
  const undoing = useUndoing()
  return useSend(undoing.sent)
}

/** Over whatever screen was there. Once it is made, the window goes to the new team. */
export function NewTeam({ close }: ScreenProps) {
  const { teams } = useBasics()
  const off = useNotNow()
  const go = useGo()
  const isBuilt = useIsBuilt()
  const undoing = useUndoing()
  const [made, setMade] = useState<string>()
  const isHere = made !== undefined && teams.some(({ prefix }) => prefix === made)
  useEffect(() => {
    // The server has it a moment before the window knows it.
    if (!isHere) return
    go.to(isBuilt('/team/:team/issues') ? addressOf('/team/:team/issues', { team: made }) : addressOf('/team/:team/settings/:page?', { team: made }), { instead: true })
  }, [isHere, made, go, isBuilt])
  const onMade = (prefix: string, name: string, like: MadeLike | undefined, visit: boolean, event?: number) => {
    if (visit) setMade(prefix)
    if (!like) return
    const text = `${name} added.`
    const note = like.took.length > 0
      ? `${listed(like.took.map((one, i) => (i === 0 ? one : one.toLowerCase())))} came along.`
      : undefined
    if (event !== undefined) undoing.changed(text, [event], [], note)
    else toast({ text, ...(note !== undefined && { note }) })
  }
  return <TeamNew {...{ off, useUnsaved, useDrafts }} useSend={useNotedSend} teams={teams} isMade={made !== undefined} onMade={onMade} onClose={close} />
}
