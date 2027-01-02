import { useState } from 'react'
import { StatusMark } from '../../icons/marks.tsx'
import { Ago, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Field } from '../../parts/field.tsx'
import { PageRows } from '../../parts/long-list.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { Settings, SettingsLine } from '../../parts/settings.tsx'
import { Tick } from '../../parts/tick.tsx'
import type { GitHubAllowance } from '../../wire/GitHubAllowance.ts'
import type { GitHubNow } from '../../wire/GitHubNow.ts'
import type { RepoChoice } from '../../wire/RepoChoice.ts'
import type { RepoNow } from '../../wire/RepoNow.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { counted } from '../said/said.ts'

export interface TeamGitHubProps {
  team: TeamView
  /** How the link is doing. Nothing until the server has said it. */
  now: GitHubNow | undefined
  /** What can be chosen. Nothing while GitHub is asked. */
  choices: readonly RepoChoice[] | undefined
  /** Why GitHub couldn't be asked for them. */
  problem?: string | undefined
  isChoosing: boolean
  onChoosing: (isChoosing: boolean) => void
  onSignIn: () => void
  /** The Mac is being asked to open the sign-in. */
  isSigningIn?: boolean
  onLookAgain: () => void
  /** The repositories that the team has from now on. */
  onRepos: (repos: string[]) => void
  /** One step behind this page, for the team and for each repository. */
  settingHref?: (name: string) => string
  off?: string | undefined
}

const PROGRAM = 'https://cli.github.com'
const isSame = (one: string, other: string) => one.toLowerCase() === other.toLowerCase()

/** The repositories that a team's pull requests are in, and what is missing for that. */
export function TeamGitHub(props: TeamGitHubProps) {
  const { team, now, isChoosing, onChoosing, onSignIn, isSigningIn = false, onLookAgain, onRepos, off, settingHref } = props
  const list = useNextLine()
  if (!now) return <p className="team-looking" role="status" aria-busy="true">Checking GitHub…</p>
  if (now.gh === 'not_there') {
    return (
      <div className="team-quiet">
        <Empty
          icon="pr"
          title="GitHub CLI not found"
          actions={
            <>
              <Button look="primary" href={PROGRAM}>Open cli.github.com</Button>
              <Button onPress={onLookAgain}>Check again</Button>
            </>
          }
          note="Install it from there, and then come back here."
        >
          Nonlinear uses GitHub’s free command-line tool, gh. It isn’t installed on this Mac.
        </Empty>
      </div>
    )
  }
  if (now.gh === 'not_signed_in') {
    return (
      <div className="team-quiet">
        <Empty
          icon="pr"
          title="Sign in to GitHub first"
          actions={<Button look="primary" off={off} isPending={isSigningIn} onPress={onSignIn}>Sign in…</Button>}
          note="Sign in through GitHub in Terminal. Nonlinear never sees your password. This page updates automatically when you finish."
        >
          Nonlinear uses GitHub’s command-line tool, gh. It’s installed on this Mac, but you’re not signed in.
        </Empty>
      </div>
    )
  }
  const { gh } = now
  return (
    <div ref={list} className="team-repos">
      <Settings
        label={`Repositories of ${team.name}`}
        place="team-github"
        intro={gh !== 'off' && <>{team.repos.length > 0 && counted(team.repos.length, 'repository', 'repositories') + '. '}Nonlinear normally checks these repositories once a minute. A pull request that finishes an issue can move it to In review. Merging into the default branch can move it to Done or Needs a check.</>}
        foot={`An issue is found by its ID, such as ${team.prefix}-21: in the name of the branch, in the title, or after “Fixes” in the text.`}
      >
        {gh === 'off' && <SettingsLine name="GitHub is unavailable in this copy" state="This copy of Nonlinear doesn’t connect to GitHub." />}
        {typeof gh === 'object' && 'away' in gh && <SettingsLine name="GitHub isn’t responding" tone="prog" state={<>Not since <When at={gh.away.since} form="at" />. It is tried again by itself.</>} />}
        {typeof gh === 'object' && 'waits' in gh && <SettingsLine name="GitHub paused requests" tone="prog" state={<>It answers again <When at={gh.waits.until} form="at" />. Nothing is lost.</>} />}
        {now.allowance && <Allowance budget={now.allowance} />}
        {settingHref && (
          <SettingsLine name="Merging" setting="team-merging" state="Choose who can merge, how changes are merged, and what happens if there are no checks."
            action={<Button href={settingHref('merging')}>Merging</Button>} />
        )}
        <PageRows rows={team.repos} root=".settings">{(name) => (
          <Repo
            key={name}
            name={name}
            settings={settingHref?.(name)}
            now={now.repos.find((one) => isSame(one.name, name))}
            off={off}
            onChoose={() => { onChoosing(true) }}
            onUnlink={() => { onRepos(team.repos.filter((one) => one !== name)) }}
          />
        )}</PageRows>
        <li className="team-list-more" data-setting="team-repositories">
          <Button look="quiet" size="medium" icon="plus" off={off ?? (gh === 'off' ? 'This copy of Nonlinear doesn’t connect to GitHub' : undefined)} onPress={() => { onChoosing(true) }}>Add a repository</Button>
        </li>
      </Settings>
      {isChoosing && <Choosing {...props} />}
    </div>
  )
}

function Repo({ name, now, off, settings, onChoose, onUnlink }: { name: string; now: RepoNow | undefined; off: string | undefined; settings: string | undefined; onChoose: () => void; onUnlink: () => void }) {
  if (now?.gone) {
    return (
      <SettingsLine
        mark={<StatusMark kind="todo" silent />}
        id={name}
        name={name}
        tone="prog"
        state="Repository unavailable"
        action={<Button off={off} onPress={onChoose}>Choose again…</Button>}
      >
        <p>The repository may have been renamed or deleted. Your issues are unchanged.</p>
        <p><Button look="text" size="small" off={off} label={`Unlink ${name}`} onPress={onUnlink}>Unlink</Button></p>
      </SettingsLine>
    )
  }
  return (
    <SettingsLine
      mark={<StatusMark kind={now?.looked_at ? 'done' : 'todo'} silent />}
      id={name}
      name={name}
      state={now?.trouble ?? (now?.looked_at ? <>Looked <Ago at={now.looked_at} /></> : 'Not checked yet')}
      {...(now?.trouble != null && { tone: 'prog' as const })}
      action={<>
        {settings && <Button href={settings} label={`Settings for ${name}`}>Settings</Button>}
        <Button look="quiet" off={off} label={`Unlink ${name}`} onPress={onUnlink}>Unlink</Button>
      </>}
    />
  )
}

function Choosing({ team, choices, problem, onChoosing, onRepos, off }: TeamGitHubProps) {
  const [typed, setTyped] = useState('')
  const [more, setMore] = useState<readonly string[]>([])
  const has = (name: string) => team.repos.some((one) => isSame(one, name))
  const found = choices?.filter(({ name }) => name.toLowerCase().includes(typed.trim().toLowerCase())) ?? []
  const close = () => { onChoosing(false) }
  return (
    <Dialog
      title={`Which repositories belong to ${team.name}?`}
      width={560}
      isOpen
      onClose={close}
      note="Pull requests that are closed already don’t count."
      actions={
        <>
          <Button onPress={close}>Cancel</Button>
          <Button
            look="primary"
            isDisabled={more.length === 0}
            off={off}
            onPress={() => {
              onRepos([...team.repos, ...more.filter((name) => !has(name))])
              close()
            }}
          >
            {more.length === 0
              ? 'Link them'
              : team.repos.length > 0
                ? `Link ${String(more.length)} more`
                : `Link ${counted(more.length, 'repository', 'repositories')}`}
          </Button>
        </>
      }
    >
      <div className="team-new">
        {choices && <Field label="Find a repository" hideLabel icon="search" autoFocus placeholder={`Find one of your ${counted(choices.length, 'repository', 'repositories')}`} value={typed} onChange={setTyped} />}
        {!choices && <p role="status"><Words>{problem ?? 'Loading repositories from GitHub…'}</Words></p>}
        {choices && found.length === 0 && <p>No matching repositories.</p>}
        {found.length > 0 && (
          <ul className="team-repos">
            {found.map(({ name, pushed_at: at }) => (
              <li key={name}>
                <Tick
                  label={name}
                  isSelected={has(name) || more.includes(name)}
                  isDisabled={has(name)}
                  onChange={(isOn) => { setMore(isOn ? [...more, name] : more.filter((one) => one !== name)) }}
                />
                <span className="team-line-count">{has(name) ? 'Already linked' : at === null ? 'Never changed' : <>Changed <When at={at} form="on" /></>}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  )
}

function Allowance({ budget }: { budget: GitHubAllowance }) {
  const { used_here, remaining, limit, share, reset_at } = budget
  const others = Math.max(0, limit - remaining - used_here)
  const points = (n: number) => n.toLocaleString('en-US')
  return (
    <SettingsLine name="GitHub’s hourly allowance" state={<>Resets <When at={reset_at} form="at" /></>}>
      <span className="github-allowance" aria-hidden="true">
        <span style={{ flex: used_here }} />
        <span style={{ flex: others }} />
        <span style={{ flex: remaining }} />
      </span>
      Nonlinear used {points(used_here)} of its {points(share)} points. Other tools used {points(others)}.
      {' '}{points(remaining)} of {points(limit)} points left.
    </SettingsLine>
  )
}
