import { useState, type ReactNode } from 'react'
import { Portrait } from '../../icons/portraits.tsx'
import { useClock } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { clockNow } from '../../parts/clock.ts'
import { OwnTime, readOwnTime } from '../crew/own-time.tsx'
import '../crew/there.css'
import { Dialog } from '../../parts/dialog.tsx'
import { textOf } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuSection } from '../../parts/menu.tsx'
import { number } from '../../parts/number.ts'
import { Refused } from '../../parts/refused.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Tick } from '../../parts/tick.tsx'
import { useBasics, useDrafts, useIssue, useNotNow, useSend } from '../../store/hooks.tsx'
import type { IssueView } from '../../wire/IssueView.ts'
import type { OpinionOptions } from '../../wire/OpinionOptions.ts'
import { useToday } from '../brain/today.ts'
import { Fold } from '../folders/fold.tsx'
import '../folders/folders.css'
import { useGo } from '../shell/router.tsx'
import { addressOf } from '../shell/screen.ts'
import { endOf, suggested, votersOf, type VoteUntil } from '../votes/asking.ts'
import { Asking, type About } from './asking.ts'
import './opinions.css'

export function OpinionWindows({ children }: { children: ReactNode }) {
  const [about, open] = useState<About>()
  const close = () => { open(undefined) }
  return <Asking value={open}>
    {children}
    {about && ('id' in about ? <AtIssue about={about} close={close} /> : <Ask about={about} close={close} />)}
  </Asking>
}

function AtIssue({ about, close }: { about: Extract<About, { id: string }>; close: () => void }) {
  const { issue, isGone, problem } = useIssue(about.id)
  if (issue) return <Ask about={about} issue={issue} close={close} />
  return <Dialog title="Ask for opinions" isOpen onClose={close} close="Close">
    <Words>{problem ?? (isGone ? 'This issue is no longer here. Check Trash.' : 'Reading the issue…')}</Words>
  </Dialog>
}

type Wait = 'hour' | 'today' | 'none' | 'other'

function Ask({ about, issue, close }: { about: About; issue?: IssueView; close: () => void }) {
  const { projects, crew, teams } = useBasics()
  const off = useNotNow()
  const go = useGo()
  const { send, isSaving, refused, changed } = useSend()
  const again = 'id' in about ? about.again : undefined
  const source = 'id' in about ? again?.options.source : about.source
  const writing = useDrafts(issue?.id ?? 'opinions')
  const draft = 'opinion ' + (source ? JSON.stringify(source) : String(again?.round ?? 'idea'))
  const idea = textOf(writing, draft, 'idea' in about ? about.idea : again?.options.question ?? issue?.description ?? '')
  const [chosen, setChosen] = useState('idea' in about ? about.project ?? (projects.length === 1 ? projects[0]?.id : undefined) : issue?.project)
  const project = projects.find((one) => one.id === chosen)
  const triage = !issue && project && !teams.find((team) => team.prefix === project.team)?.statuses.some((one) => one.kind === 'triage' && !one.hidden)
    ? 'Show Triage in this team’s statuses first.' : undefined
  const agents = votersOf(crew, issue?.team ?? project?.team)
  const first = suggested(agents)
  const [selected, select] = useState(again?.asked.map((one) => one.crew))
  const picked = agents.filter(({ name }) => (selected ?? first).includes(name))
  const who = picked.map(({ name }) => name)
  const many = number(who.length) + (who.length === 1 ? ' agent' : ' agents')
  const [options, setOptions] = useState<OpinionOptions>(() => ({
    code: true, docs: true, brain: true, second: false, ...again?.options, ...(source && { source }),
  }))
  const today = useToday()
  const [wait, setWait] = useState<Wait>('none')
  const now = useClock((time) => time)
  const [day, setDay] = useState(today)
  const own = { day, text: textOf(writing, draft + ' time') }
  const read = readOwnTime(own, 'ahead', now)
  const times: Record<Wait, VoteUntil> = { hour: { hours: 1 }, today: { day: today }, none: null, other: null }
  const custom = wait === 'other'
  const ask = () => {
    const until = !custom ? endOf(times[wait], clockNow()) : 'at' in read ? read.at : undefined
    if (until === undefined) return
    const done = () => {
      writing.putAway(draft, idea)
      if (wait === 'other') writing.putAway(draft + ' time', own.text)
      close()
    }
    if (issue) {
      send({ owner: { request_opinions: { id: issue.id, who, until, options: { ...options, question: idea } } } }, done)
    } else if (project) {
      send({ owner: { ask_about_idea: { team: project.team, project: project.id, idea, who, until, options } } }, (id) => {
        done()
        if (id) go.to(addressOf('/issue/:issue', { issue: id }))
      })
    }
  }
  const button = who.length === 0 ? 'Choose agents' : selected === undefined && who.length > 1 ? many + ', from different AIs' : many
  return <Dialog isOpen width={580} title={issue ? 'Ask for opinions' : 'Ask for opinions on an idea'} onClose={close}
    note={who.length ? many + (options.code ? (who.length === 1 ? ' will read the project.' : ' will each read the project.') : ' will review the idea.') : 'Choose who to ask.'}
    actions={<>
      <Button onPress={close}>Cancel</Button>
      <Button look="primary" off={off ?? triage} isPending={isSaving} isDisabled={(custom && !('at' in read)) || !who.length || (!issue && (!project || !idea.trim()))} onPress={ask}>Ask for opinions</Button>
    </>}>
    <div className="opinion-ask">
      {issue && <>
        <p className="plan-quiet"><Words>{[issue.id, project?.name].filter(Boolean).join(' · ')}</Words></p>
        <h3><Words>{issue.title}</Words></h3>
      </>}
      <Field label="Idea" hideLabel autoFocus lines={1} placeholder="Write your idea…" value={idea} onChange={(text) => { changed(); writing.write(draft, text) }} />
      {!issue && <div className="opinion-project">
        <Menu label="Project" button={<Button icon="folder"><Words>{project?.name ?? 'Choose project'}</Words></Button>} nothing="Add a project first.">
          {projects.map((one) => <MenuItem key={one.id} text={one.name} onAction={() => { setChosen(one.id); select(undefined) }}><Words>{one.name}</Words></MenuItem>)}
        </Menu>
        <span className="plan-quiet">{triage ?? 'Goes to Triage'}</span>
      </div>}
      <div className="opinion-option">
        <strong>Who</strong>
        <div>
          <div className="opinion-pick">
            <Menu label="Who" width={330} button={<Button label={'Who, ' + button}><Words>{button}</Words></Button>}>
              {first.length > 0 && <MenuItem onAction={() => { select(undefined) }}>Use suggested agents</MenuItem>}
              <MenuItem isDisabled={!agents.length} onAction={() => { select(agents.map((one) => one.name)) }}>Everyone</MenuItem>
              <MenuSection label="Agents" several value={who} onChange={select}>
                {agents.map(({ name, portrait, on_shift }) => <MenuItem id={name} key={name} text={name} icon={<Portrait name={name} face={portrait} size={20} silent />}
                  note={on_shift ? undefined : 'Answers once it works again.'}><Words>{name}</Words></MenuItem>)}
              </MenuSection>
            </Menu>
            {picked.map(({ name, portrait }) => <Portrait key={name} name={name} face={portrait} size={22} />)}
          </div>
          {picked.filter((one) => !one.on_shift).map(({ name }) => <p key={name} className="plan-quiet"><Words>{name}</Words> answers once it works again.</p>)}
        </div>
      </div>
      <div className="opinion-option">
        <strong>They look at</strong>
        <div>
          {([['code', 'This project’s code'], ['docs', 'Docs'], ['brain', 'The shared brain']] as const).map(([key, label]) =>
            <Tick key={key} label={label} isSelected={options[key]} onChange={(on) => { setOptions({ ...options, [key]: on }) }} />)}
        </div>
      </div>
      <Fold name="More options" count={2} about="How long to wait, second round">
        <div className="opinion-option">
          <strong>Wait for answers</strong>
          <div className="vote-until">
            <Segments<Wait> label="Wait for answers" value={wait}
              choices={[{ id: 'hour', name: '1 hour' }, { id: 'today', name: 'Until tonight' }, { id: 'none', name: 'Until all are in' }, { id: 'other', name: 'Other…' }]}
              onChange={setWait} />
            {wait === 'other' && <OwnTime value={own} onChange={(to) => {
              changed()
              setDay(to.day)
              writing.write(draft + ' time', to.text)
            }} read={read} />}
          </div>
        </div>
        <Tick label="Add a second round" isSelected={options.second} onChange={(second) => { setOptions({ ...options, second }) }} />
        <p className="plan-quiet">After all answers are in, each agent reads the others and can change its mind.</p>
      </Fold>
      <Refused what="Couldn’t ask for opinions." isKept>{refused}</Refused>
    </div>
  </Dialog>
}
