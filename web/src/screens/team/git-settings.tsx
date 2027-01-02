import { useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { whileAway } from '../../parts/away.ts'
import { Button } from '../../parts/button.tsx'
import { Choices } from '../../parts/choices.tsx'
import { Field } from '../../parts/field.tsx'
import { LongList } from '../../parts/long-list.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Segments } from '../../parts/segments.tsx'
import { SettingsLine } from '../../parts/settings.tsx'
import { useThrowAway } from '../../parts/thrown-away.ts'
import { WhileHere } from '../../parts/while-here.tsx'
import { useDrafts, useStore, useWhichData } from '../../store/hooks.tsx'
import type { MergeRules } from '../../wire/MergeRules.ts'
import type { WorkRepo } from '../../wire/WorkRepo.ts'
import { Problem } from '../panes/sending.tsx'
import { useStillSays } from '../panes/still-says.ts'
import { aboutOf } from '../panes/store.ts'
import { AsNamed, FolderPath } from '../said/folder-name.tsx'
import { gitSettingsHref, setWorkRepo, useGitChange, useGitWork } from './git-work.ts'
import { MoreOptions } from './step.tsx'
import { WaitHours } from './wait-hours.tsx'

export function GitSettings({ team, section }: { team: string; section: string }) {
  const { answer, problem } = useGitWork(team)
  const repo = answer?.repos.find(({ name }) => name.toLowerCase() === section.toLowerCase())
  return (
    <div className="settings" data-place="git-settings" aria-busy={!answer && !problem}>
      <div>
        <div className="team-step-way">
          <TextLink href={gitSettingsHref(team)}>GitHub</TextLink>
          <Icon name="chevron" size={14} color="mut" />
          <h2><Words>{section === 'merging' ? 'Merging' : section}</Words></h2>
        </div>
        {problem ? <Problem>{problem}</Problem> : !answer ? <p role="status">Loading settings…</p>
          : section === 'merging' ? <Merging team={team} rules={answer.rules} />
            : repo ? <Repository team={team} repo={repo} /> : <p role="status">Waiting for GitHub to check this repository.</p>}
      </div>
    </div>
  )
}

function Merging({ team, rules }: { team: string; rules: MergeRules }) {
  const { off, change, refused } = useGitChange()
  return (
    <MergeChoices rules={rules} off={off} refused={refused}
      choose={(patch, then) => { change({ merge_rules: { team, from: rules, rules: { ...rules, ...patch } } }, then) }} />
  )
}

export function MergeChoices({ rules, off, refused, choose }: {
  rules: MergeRules
  off: string | undefined
  refused?: string | undefined
  choose: (patch: Partial<MergeRules>, then?: () => void) => void
}) {
  return (
    <div className="git-rules">
      <Choices<MergeRules['who']>
        label="Who may merge?" look="lines" value={rules.who} off={off} onChange={(who) => { choose({ who }) }}
        choices={[
          { id: 'agent', name: 'The agent working on the issue', note: 'As soon as the pull request is ready to merge' },
          { id: 'after_yes', name: 'That agent, after I approve', note: 'You approve the latest commit on the issue' },
          { id: 'owner', name: 'Only me', note: 'You merge it on GitHub' },
        ]}
      />
      <Choices<MergeRules['how']>
        label="How to merge changes" look="lines" value={rules.how} off={off} onChange={(how) => { choose({ how }) }}
        choices={[
          { id: 'merge', name: 'Keep every commit (merge commit)', note: 'The history of the branch stays' },
          { id: 'squash', name: 'Combine changes into one commit (squash)', note: 'One commit for the whole change' },
        ]}
      />
      <Choices
        label="If a repository has no checks" look="lines" value={rules.no_checks ? 'fine' : 'wait'} off={off}
        onChange={(to) => { choose({ no_checks: to === 'fine' }) }}
        choices={[
          { id: 'wait', name: 'Wait for a review', note: 'No program has tried the work' },
          { id: 'fine', name: 'Treat as passed after five minutes', note: 'Checks get that long to start' },
        ]}
      />
      <MoreOptions count={4} about="When issues move and how long to wait for checks">
        <div className="git-rules">
          <strong>How pull requests change issue status</strong>
          <ul className="settings-list">
            {(['draft', 'open'] as const).map((stage) => {
              const label = stage === 'draft' ? 'In draft' : 'Open for review'
              return (
                <SettingsLine key={stage} name={label} action={
                  <Segments<MergeRules['on_pull']['open']> label={label} off={off} value={rules.on_pull[stage]}
                    choices={[{ id: 'leave', name: 'Leave it' }, { id: 'progress', name: 'In progress' }, { id: 'review', name: 'In review' }]}
                    onChange={(value) => { choose({ on_pull: { ...rules.on_pull, [stage]: value } }) }} />
                } />
              )
            })}
            <SettingsLine name="Merged" action={
              <Segments<MergeRules['on_pull']['merged']> label="Merged" off={off} value={rules.on_pull.merged}
                choices={[{ id: 'leave', name: 'Leave it' }, { id: 'needs_check', name: 'Needs a check' }, { id: 'done', name: 'Done if requirements are met' }]}
                onChange={(merged) => { choose({ on_pull: { ...rules.on_pull, merged } }) }} />
            }>
              Done still requires the checks and proof your team asks for.
            </SettingsLine>
          </ul>
          <WaitHours hours={rules.wait_hours} off={off}
            onChoose={(wait_hours, then) => { choose({ wait_hours }, then) }} />
        </div>
      </MoreOptions>
      <Problem>{refused}</Problem>
      <p className="settings-foot">
        These rules apply to agents using <code>non merge</code>. They can’t stop someone from merging on GitHub.
        When agents use your sign-in, GitHub can’t tell you apart.
      </p>
    </div>
  )
}

function Repository({ repo, team }: { repo: WorkRepo; team: string }) {
  const { off, change, refused } = useGitChange()
  const list = useNextLine()
  const { public_title, trust_push } = repo
  return (
    <div className="git-repository">
      <ul ref={list} className="settings-list">
        <SettingsLine name="People you trust" state={repo.trusted.length ? undefined : 'Nobody yet'}>
          You can trust an author on a linked pull request. Their pull requests can move issues. Anyone who takes over their account can do that too.
        </SettingsLine>
        {repo.trusted.length > 0 && <li>
          <LongList label="People you trust" rows={repo.trusted}>
            {(shown) => <ul className="settings-list">
              {shown.map(({ author_id, login }) => (
                <li key={author_id} data-key={author_id} className="settings-line">
                  <div className="settings-words"><AsNamed>{login}</AsNamed></div>
                  <Button label={`Stop trusting ${login}`} off={off}
                    onPress={() => { change({ trust_author: { repo: repo.name, author_id, pull: null } }) }}>Stop trusting</Button>
                </li>
              ))}
            </ul>}
          </LongList>
        </li>}
        <SettingsLine name="Whose pull requests can move issues" action={
          <Segments
            label="Whose pull requests can move issues" off={off} value={trust_push ? 'push' : 'mine'}
            choices={[{ id: 'mine', name: 'Mine and trusted authors’' }, { id: 'push', name: 'Everyone who can push' }]}
            onChange={(to) => { change(setWorkRepo(repo, { trust_push: to === 'push' })) }}
          />
        }>
          If everyone who can push counts, another board with the same issue ID prefix could finish your issues.
        </SettingsLine>
        <SettingsLine name="What appears publicly on GitHub" action={
          <Segments
            label="What appears publicly on GitHub" off={off} value={public_title ? 'title' : 'number'}
            choices={[{ id: 'number', name: 'Only the number' }, { id: 'title', name: 'Also the title' }]}
            onChange={(to) => { change(setWorkRepo(repo, { public_title: to === 'title' })) }}
          />
        }>
          Anyone on the internet can read branch names and pull request titles. Choose “Also the title” to include the issue title.
        </SettingsLine>
      </ul>
      <Problem>{refused}</Problem>
      <Folders repo={repo} />
      <IgnoredNames team={team} repo={repo} />
    </div>
  )
}

function Folders({ repo }: { repo: WorkRepo }) {
  const store = useStore()
  const data = useWhichData()
  const isStill = useStillSays(repo.name)
  const [picking, setPicking] = useState(false)
  const [problem, setProblem] = useState<string>()
  const { change, off: saving, refused } = useGitChange()
  const off = saving ?? (picking ? 'Waiting for the folder…' : undefined)
  const list = useNextLine()
  const setFolder = (folder: string, add: boolean) => {
    change({ work_folder: { repo: repo.name, folder, add } })
  }
  const pick = () => {
    setPicking(true)
    setProblem(undefined)
    store.call({ window: { pick_folder: { why: 'Choose the repository folder on this Mac' } } }).then((folder) => {
      if (folder !== null && isStill() && data === store.whichData()) setFolder(folder, true)
    }).catch((why: unknown) => {
      setProblem(why instanceof Error ? why.message : String(why))
    }).finally(() => { setPicking(false) })
  }
  return (
    <div>
      <ul ref={list} className="settings-list">
        <SettingsLine name="Folders on this Mac" action={<Button off={off} onPress={pick}>Add a folder…</Button>}>
          Nonlinear checks <TextLink href={'/worktrees'}>Worktrees</TextLink> here. If you stop checking a folder, its files stay on this Mac.
        </SettingsLine>
        {(repo.folders.length > 0 || repo.suggestions.length > 0) && <li>
          <LongList label="Folders on this Mac" rows={[...repo.folders, ...repo.suggestions]}>
            {(shown) => <ul className="settings-list">
              {shown.map((folder) => {
                const add = !repo.folders.includes(folder)
                return (
                  <li key={folder} data-key={folder} className="settings-line">
                    <div className="settings-words">{add && 'Used by an agent'}<FolderPath>{folder}</FolderPath></div>
                    <Button look={add ? 'secondary' : 'quiet'} label={add ? `Check ${folder}` : `Stop checking ${folder}`} off={off}
                      onPress={() => { setFolder(folder, add) }}>{add ? 'Check this folder' : 'Stop checking'}</Button>
                  </li>
                )
              })}
            </ul>}
          </LongList>
        </li>}
        <li className="settings-line"><div className="settings-words git-quiet">
          <WaitHours quiet hours={repo.quiet_hours} off={off} onChoose={(hours, then) => { change(setWorkRepo(repo, { quiet_hours: hours }), then) }} />
        </div></li>
      </ul>
      <Problem>{problem ?? refused}</Problem>
    </div>
  )
}

const nameLists = [
  {
    field: 'disposable', label: 'Files and folders your tools can recreate',
    hint: 'Only list names that Git ignores. A match anywhere in this repository won’t keep a worktree.',
  },
  {
    field: 'lock_files', label: 'Files to skip in overlap warnings',
    hint: 'Add files your tools write. If two issues share only these files, Nonlinear won’t warn you.',
  },
] as const

/** Keep spaces in a name. Trimming it could let a different file go. */
const namesIn = (text: string) => [...new Set(text.split('\n').filter((name) => name.trim() !== ''))]

function SavedNames({ saved, from }: { saved: string; from: string }) {
  const previous = new Set(namesIn(from))
  return (
    <LongList label="Saved names" rows={namesIn(saved)} active={(name) => !previous.has(name)}>
      {(shown) => shown.map((one) => <div key={one} data-key={one}><FolderPath>{one}</FolderPath></div>)}
    </LongList>
  )
}

function IgnoredNames({ repo, team }: { repo: WorkRepo; team: string }) {
  const writing = useDrafts(aboutOf({ team }))
  const discard = useThrowAway(writing)
  const { off, refused, change, changed } = useGitChange()
  const first = useRef<HTMLTextAreaElement>(null)
  const actions = useRef<HTMLDivElement>(null)
  const back = () => {
    if (actions.current?.contains(document.activeElement)) first.current?.focus()
  }
  const lists = nameLists.map((list) => {
    const name = `${repo.name.toLowerCase()} ${list.field}`
    return { ...list, name, draft: writing.drafts[name], saved: repo[list.field].join('\n') }
  })
  const begun = lists.some(({ draft }) => draft)
  const conflict = lists.some(({ draft, saved }) => draft && draft.from !== saved)
  const save = () => {
    const next = { disposable: repo.disposable, lock_files: repo.lock_files }
    for (const { field, draft } of lists) {
      if (!draft) continue
      next[field] = namesIn(draft.text)
    }
    change(setWorkRepo(repo, next), () => {
      back()
      for (const { name, field, draft } of lists) {
        if (draft) writing.putAway(name, draft.text, next[field].join('\n'))
      }
    })
  }
  return (
    <MoreOptions count={lists.length} isBegun={begun} about="Names to ignore">
      <div className="git-rules">
        <p>Enter one name per line, without a path.</p>
        {lists.map(({ name, label, hint, draft, saved }, index) => (
          <div key={name}>
            {draft && draft.from !== saved && (
              <WhileHere role="status" returnTo={(area) => area.querySelector('textarea')}>
                <p>The saved names changed while you were writing. Copy any you still need into your draft.</p>
                {saved ? <SavedNames saved={saved} from={draft.from} /> : <p>No names are saved.</p>}
              </WhileHere>
            )}
            <Field label={label} hint={hint} lines={2} look="medium" spellCheck="false" off={whileAway(off)}
              inputRef={index === 0 ? first : undefined} value={draft?.text ?? saved} onChange={(text) => {
                writing.write(name, text, saved)
                changed()
              }} />
          </div>
        ))}
        <div ref={actions}>
          <Button off={off} isDisabled={!begun} onPress={save}>{conflict ? 'Replace saved names' : 'Save names'}</Button>
          <Button look="quiet" off={off} isDisabled={!begun} onPress={() => {
            back()
            discard(lists.map(({ name }) => name))
            changed()
          }}>Discard my draft</Button>
        </div>
        <Problem>{refused}</Problem>
      </div>
    </MoreOptions>
  )
}
