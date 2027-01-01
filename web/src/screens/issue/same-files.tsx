import { useRef, useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { Choices } from '../../parts/choices.tsx'
import { LongList } from '../../parts/long-list.tsx'
import { Title } from '../../parts/title.tsx'
import { Ask } from '../../parts/popup.tsx'
import { useAnswer, useIssue } from '../../store/hooks.tsx'
import type { IssueView } from '../../wire/IssueView.ts'
import type { SharedWork } from '../../wire/SharedWork.ts'
import { Problem } from '../panes/sending.tsx'
import { FolderPath } from '../said/folder-name.tsx'
import { useGitChange } from '../team/git-work.ts'

export function SameFiles({ issue }: { issue: IssueView }) {
  const { answer, problem } = useAnswer({ window: { shared_work: { issue: issue.id } } },
    { issues: [issue.id], parts: ['teams', 'pulls', 'crew'] })
  return (
    <>
      <Problem>{problem}</Problem>
      {answer?.map((shared) => (
        <Compare key={JSON.stringify([issue.id, shared.issue, shared.repo])} issue={issue} shared={shared} />
      ))}
    </>
  )
}

function Compare({ issue, shared }: { issue: IssueView; shared: SharedWork }) {
  const anchor = useRef<HTMLSpanElement>(null)
  const [open, setOpen] = useState(false)
  return (
    <div className="pull-decision">
      <strong>{shared.issue} touches the same files.</strong>
      <span ref={anchor}>
        <Button size="small" onPress={() => { setOpen(true) }}>Who goes first?</Button>
      </span>
      {open && <Order issue={issue} shared={shared} anchor={anchor} close={() => { setOpen(false) }} />}
    </div>
  )
}

function Order({ issue, shared, anchor, close }: {
  issue: IssueView
  shared: SharedWork
  anchor: React.RefObject<HTMLSpanElement | null>
  close: () => void
}) {
  const { issue: other, problem } = useIssue(shared.issue)
  const { change, off, refused } = useGitChange(issue.id)
  const [chosen, setChosen] = useState<string>()
  const name = (one: IssueView) => one.claim?.crew ?? one.id
  const pulls = (first: IssueView, then: IssueView) => first.pulls.flatMap((pull) => {
    const { work, state, number, repo } = pull
    if (repo !== shared.repo || !work?.counts || (work.kind !== 'finishes' && work.kind !== 'part') ||
      (state !== 'draft' && state !== 'open')) return []
    return [{
      id: String(work.id), first: first.id, then: then.id, pull: work.id,
      name: name(first) + ' goes first', state,
      note: then.id + ' waits until pull request ' + String(number) + (state === 'draft' ? ' (draft)' : '') + ' is merged, closed or unlinked.',
    }]
  })
  const options = other ? [...pulls(issue, other), ...pulls(other, issue)] : []
  const current = options.find((item) => item.pull === shared.waiting_for)
  const blocked = other && (issue.blocked_by.includes(other.id) || other.blocked_by.includes(issue.id)) && !current
  const suggestion = options.find((item) => item.state === 'open') ?? options[0]
  const selection = chosen ?? current?.id ?? suggestion?.id ?? null
  const choice = options.find((item) => item.id === selection)
  const decide = () => {
    const order = choice ?? current
    if (!order) {
      close()
      return
    }
    change({ goes_first: { first: order.first, then: order.then, pull: choice?.pull ?? null } }, close)
  }
  return (
    <Ask title="Two issues touch the same files" about={shared.repo} anchor={anchor} width={720} isOpen onClose={close}
      answers={<>
        <Button onPress={close}>Decide later</Button>
        <Button look="primary" off={off ?? (!other || blocked || (!choice && selection !== 'both') ? 'Check both issues first.' : undefined)}
          onPress={decide}>Tell them</Button>
      </>}>
      <Problem>{problem ?? refused}</Problem>
      {!other && !problem && <p role="status">Looking up the other issue…</p>}
      {other && (
        <div className="same-files">
          <p>If both changes touch the same lines, the second one may have a conflict.</p>
          <div className="same-issues">
            {[issue, other].map((one) => (
              <div key={one.id}>
                <strong>{one.claim?.crew ?? 'Unassigned'}</strong>
                <span>{one.id}</span>
                <Title>{one.title}</Title>
              </div>
            ))}
          </div>
          <LongList label="Shared files" rows={shared.files} active={(file) => file.here || file.there}>
            {(shown) => (
              <table>
                <thead><tr><th>Both touch</th><th>{name(issue)}</th><th>{name(other)}</th></tr></thead>
                <tbody>{shown.map((file) => (
                  <tr key={file.path} data-key={file.path}>
                    <th scope="row"><FolderPath>{file.path}</FolderPath></th>
                    {[file.here, file.there].map((changed, index) => (
                      <td key={index === 0 ? issue.id : other.id}>{changed ? <strong>Has changed it</strong> : 'Plans to'}</td>
                    ))}
                  </tr>
                ))}</tbody>
              </table>
            )}
          </LongList>
          {blocked ? <p>One issue already blocks the other. You can change that link on the issue.</p> : (
            <Choices label="Who goes first?" look="steps" value={selection} onChange={setChosen} off={off}
              choices={[...(current ? [current] : options),
                { id: 'both', name: 'Let both go on', note: 'Whoever comes last has to fit the changes together.' }]} />
          )}
        </div>
      )}
    </Ask>
  )
}
