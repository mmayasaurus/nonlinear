import { useState } from 'react'
import { StatusMark } from '../../icons/marks.tsx'
import { Ago, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Field } from '../../parts/field.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { Settings, SettingsLine } from '../../parts/settings.tsx'
import { Tick } from '../../parts/tick.tsx'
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
  off?: string | undefined
}

const PROGRAM = 'https://cli.github.com'
const isSame = (one: string, other: string) => one.toLowerCase() === other.toLowerCase()

/** The repositories that a team's pull requests are in, and what is missing for that. */
export function TeamGitHub(props: TeamGitHubProps) {
  const { team, now, isChoosing, onChoosing, onSignIn, isSigningIn = false, onLookAgain, onRepos, off } = props
  const list = useNextLine()
  if (!now) return <p className="team-looking" role="status">Looking how GitHub is doing…</p>
  if (now.gh === 'not_there') {
    return (
      <div className="team-quiet">
        <Empty
          icon="pr"
          title="GitHub’s program is missing"
          actions={
            <>
              <Button look="primary" href={PROGRAM}>Open cli.github.com</Button>
              <Button onPress={onLookAgain}>Look again</Button>
            </>
          }
          note="Install it from there, and then come back here."
        >
          Nonlinear asks GitHub through GitHub’s own program, gh. It isn’t on this Mac yet. It is free.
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
          note="The sign-in is GitHub’s own and opens in Terminal. Nonlinear never sees your password. This page changes by itself when you are done."
        >
          Nonlinear asks GitHub through GitHub’s own program, gh. It is on this Mac, but nobody is signed in to it.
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
        intro="Nonlinear looks at these once a minute and moves your issues along. An open pull request means In review. A merged one means Done, or Needs a check."
        foot={`An issue is found by its ID, such as ${team.prefix}-21: in the name of the branch, in the title, or after “Fixes” in the text.`}
      >
        {gh === 'off' && <SettingsLine name="GitHub isn’t asked here" state="This copy of Nonlinear asks GitHub nothing." />}
        {typeof gh === 'object' && 'away' in gh && <SettingsLine name="GitHub doesn’t answer" tone="prog" state={<>Not since <When at={gh.away.since} form="at" />. It is tried again by itself.</>} />}
        {typeof gh === 'object' && 'waits' in gh && <SettingsLine name="GitHub wants a pause" tone="prog" state={<>It answers again <When at={gh.waits.until} form="at" />. Nothing is lost.</>} />}
        {team.repos.map((name) => (
          <Repo
            key={name}
            name={name}
            now={now.repos.find((one) => isSame(one.name, name))}
            off={off}
            onChoose={() => { onChoosing(true) }}
            onUnlink={() => { onRepos(team.repos.filter((one) => one !== name)) }}
          />
        ))}
        <li className="team-list-more">
          <Button look="quiet" size="medium" icon="plus" off={off ?? (gh === 'off' ? 'This copy of Nonlinear asks GitHub nothing' : undefined)} onPress={() => { onChoosing(true) }}>Add a repository</Button>
        </li>
      </Settings>
      {isChoosing && <Choosing {...props} />}
    </div>
  )
}

function Repo({ name, now, off, onChoose, onUnlink }: { name: string; now: RepoNow | undefined; off: string | undefined; onChoose: () => void; onUnlink: () => void }) {
  if (now?.gone) {
    return (
      <SettingsLine
        mark={<StatusMark kind="todo" silent />}
        id={name}
        name={name}
        tone="prog"
        state="GitHub doesn’t know it any more"
        action={<Button off={off} onPress={onChoose}>Choose again…</Button>}
      >
        <p>It may have a new name, or it was deleted. Your issues stay as they are.</p>
        <p><Button look="text" size="small" off={off} label={`Unlink ${name}`} onPress={onUnlink}>Unlink it</Button></p>
      </SettingsLine>
    )
  }
  return (
    <SettingsLine
      mark={<StatusMark kind={now?.looked_at ? 'done' : 'todo'} silent />}
      id={name}
      name={name}
      state={now?.trouble ?? (now?.looked_at ? <>Looked <Ago at={now.looked_at} /></> : 'Not looked at yet')}
      {...(now?.trouble != null && { tone: 'prog' as const })}
      action={<Button look="quiet" off={off} label={`Unlink ${name}`} onPress={onUnlink}>Unlink</Button>}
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
        {!choices && <p role="status"><Words>{problem ?? 'Asking GitHub which ones you have…'}</Words></p>}
        {choices && found.length === 0 && <p>None has that in its name.</p>}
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
                <span className="team-line-count">{has(name) ? 'Linked already' : at === null ? 'Never changed' : <>Changed <When at={at} form="on" /></>}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  )
}
