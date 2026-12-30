import { useEffect, useId, useState } from 'react'
import { whileAway } from '../../parts/away.ts'
import { faceName, faceNames, Portrait, type FaceName } from '../../icons/portraits.tsx'
import { BothValues } from '../../parts/both-values.tsx'
import { Button } from '../../parts/button.tsx'
import { Swatches } from '../../parts/choices.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { TextLink } from '../../parts/link.tsx'
import { listed } from '../../parts/listed.ts'
import { Picker } from '../../parts/picker.tsx'
import { Segments } from '../../parts/segments.tsx'
import type { Change } from '../../wire/Change.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { NewCrew } from '../../wire/NewCrew.ts'
import type { RetiredView } from '../../wire/RetiredView.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { No } from './no.tsx'
import { HowItRuns, stateOf } from './account-state.tsx'
import { agentDraft, asItWas, isLimited, kindOfPart, NO_ACCOUNT, shownOf, standsAs, teamsDraft, toSend, unwritten, WRITTEN, type FormPart } from './agent-draft.ts'
import type { AccountView } from '../../wire/AccountView.ts'
import { nameTrouble } from './words.ts'
import './agent.css'

/** Somebody else changed what this form was about to change: what stands there now, as the
    server says it. */
export interface ChangedMeanwhile {
  /** The number of the agent that this is about. The form about another one doesn't show it. */
  agent: number
  /** Another number for each answer, also if it says the same as the last one: whoever sends
      again and is told the same again has to see it again. */
  answer: number
  field: 'name' | 'family' | 'portrait' | 'strengths' | 'account' | 'teams'
  there: string | readonly string[] | null
}

interface Common {
  crew: readonly CrewView[]
  retired: readonly Pick<RetiredView, 'id' | 'name' | 'portrait'>[]
  /** Nothing while the programs are still being asked: that takes a few seconds. */
  accounts: readonly AccountView[] | undefined
  teams: readonly Pick<TeamView, 'prefix' | 'name'>[]
  /** The page "AI accounts". */
  accountsHref: string
  /** The drafts of the page. Everything that is written or chosen here is kept in them, under
      the names that `agentDraft` gives, also after "Cancel" and after a link in here. */
  writing: Drafting
  /** Throws written words away, by the name of their draft, with an Undo: what the page's
      `useThrowAway` gave. The Undo stays when this form is closed. */
  drop: (name: string) => void
  /** What the server said against it, in its own words. It may be about anything. It belongs to
      what this window sent: drop it when the window closes and when it sends again, or it stands
      in the next one. A sender for each window, which goes with it, does that by itself. */
  refused?: string | undefined
  /** The server found another value than the one that this form began with, and changed
      nothing. Both are shown, and neither goes without a word. Drop it like `refused`. If it
      comes when the form is closed already, keep it: the form about that agent shows it. */
  changed?: ChangedMeanwhile | undefined
  /** One of the two values was chosen, so that answer is over: forget it. What was chosen goes on
      in the form, and "Use mine" sends it at once. */
  onChosen?: () => void
  /** It is on its way to the server. Set it in the same moment as `onAdd` or `onChange` is
      called: a second press that comes before it would send it twice. */
  isSaving?: boolean
  off?: string | undefined
  onClose: () => void
}

export type AgentFormProps = Common &
  (
    | {
        was?: undefined
        /** Call `then` after the server's yes: it puts away what was written. */
        onAdd: (agent: NewCrew, then: () => void) => void
      }
    | {
        /** The agent that is changed, as it is now. */
        was: CrewView
        /** Only what was changed here, each with what stood there when that was begun. Call
            `then` after the server's yes. */
        onChange: (changes: Change[], then: () => void) => void
      }
  )

/** Adding an agent, or changing one: its face, its name, what it runs on, what it is good at,
    and where it may work. What is written in it is a draft, so it can be closed at any time. */
export function AgentForm(props: AgentFormProps) {
  // Another agent in the same place is another form: nothing is carried over.
  return <Form key={props.was?.id ?? 'new'} {...props} />
}

function Form(props: AgentFormProps) {
  const { crew, retired, accounts: known, teams, accountsHref, writing, drop, refused, changed: given, onChosen, isSaving = false, off, onClose } = props
  const accounts = known ?? []
  // As it is now. That goes on changing while the form is open, and what nobody has touched
  // here goes along with it.
  const now = props.was
  const id = now?.id
  // What the server found at another agent isn't said here.
  const changed = given?.agent === id ? given : undefined
  const draft = (part: FormPart) => agentDraft(id, part)
  // What goes to the server says what stood there when the writing began, so that the server
  // can tell if somebody changed it since.
  const was = now && asItWas(writing.drafts, now)
  const form = useId()

  const taken = [...crew, ...retired].filter((one) => one.id !== id).map(({ portrait }) => portrait)
  const faces = faceNames.filter((face) => !taken.includes(face))
  const usual = unwritten(now, { faces, accounts })
  const shown = shownOf(writing.drafts, was, { faces, accounts })
  const before = unwritten(was, { faces, accounts })
  const write = (part: FormPart, text: string) => {
    // Put back by hand to what is there: then nothing is written. While it is being saved, what
    // was sent shows as if it were there. That stays a draft until the yes: after a no it is
    // nowhere else.
    if (text === usual[part] && (!isSaving || text === before[part])) writing.throwAway(draft(part))
    else writing.write(draft(part), text, now && standsAs(now)[part], kindOfPart(part))
  }

  const isGone = was !== undefined && !crew.some((one) => one.id === was.id)
  const account = accounts.find((one) => one.label === shown.account)
  const wanted = shown.name.trim()
  // While it is on its way the new agent may arrive in the crew before the answer does.
  const trouble = isSaving ? undefined : nameTrouble(shown.name, { crew, retired, own: id })
  // All its teams are in the trash. It can stay so while something else about it is changed.
  const isNowhere = was !== undefined && was.teams.length === 0 && isLimited(was)
  const staysNowhere = isNowhere && shown.isLimited && shown.only.length === 0
  const waits = wanted === '' || trouble !== undefined || (shown.isLimited && shown.only.length === 0 && !staysNowhere)
  // One that isn't in the list is never sent. An agent that has it already can keep it.
  const isKnown = shown.account === NO_ACCOUNT || account !== undefined
  const hasIt = now !== undefined && shown.account === (now.account ?? NO_ACCOUNT)
  const lacks = !isKnown && !hasIt ? (known ? 'Choose what it runs on first' : 'Not before your AI programs have answered') : isGone ? 'Not while it is retired' : undefined
  const send = (from: CrewView | undefined) => {
    const { agent, changes } = toSend(shown, from, accounts, now)
    const sent = WRITTEN.map((part) => [part, writing.drafts[draft(part)]?.text] as const)
    // How the server has it after a yes. Whoever has written on goes on from there.
    const next = from && { ...from, ...Object.fromEntries((changes ?? []).map(({ field, to }) => [field, to])) }
    // Only choosing every team lets go of those in the trash too.
    if (next && changes?.some(({ field }) => field === 'teams') && next.teams.length === 0) next.teams_in_trash = []
    const saved = next && standsAs(next)
    const then = () => {
      for (const [part, text] of sent) if (text !== undefined) writing.putAway(draft(part), text, saved?.[part])
    }
    if (props.was === undefined) props.onAdd(agent, then)
    else if (changes === null || changes.length === 0) {
      then()
      onClose()
    } else props.onChange(changes, then)
  }
  const canSend = !waits && !isSaving && off === undefined && lacks === undefined
  /** Somebody chose one of two values while nothing could be sent. Until it goes, that is said. */
  const [isHeld, setIsHeld] = useState(false)
  const sendIfItCan = (from: CrewView | undefined) => {
    setIsHeld(!canSend)
    if (canSend) send(from)
  }
  const save = () => {
    if (canSend) sendIfItCan(was)
  }
  /** Of its teams, those that are in the trash by now. */
  const inTrashNow = props.was?.teams_in_trash ?? []
  /** From now on what is written here goes over what is there. */
  const goOnFrom = ({ field, there }: ChangedMeanwhile): CrewView | undefined => {
    if (!was) return undefined
    const next = { ...was, [field]: there, ...(field === 'teams' && { teams_in_trash: inTrashNow }) }
    const mine = field === 'family' ? undefined : writing.drafts[draft(field)]?.text
    if (field !== 'family' && mine !== undefined) {
      // Begun anew, so that it takes what is there as its `from`.
      writing.throwAway(draft(field))
      writing.write(draft(field), mine, standsAs(next)[field], kindOfPart(field))
    }
    return next
  }
  // While it is being saved nobody would hear whether it worked.
  const close = () => {
    if (!isSaving || off !== undefined) onClose()
  }
  const says = isGone ? (
    <No>{`${was.name} was retired meanwhile. What you wrote is kept.`}</No>
  ) : refused !== undefined && !isSaving ? (
    <No>{refused}</No>
  ) : isHeld && off !== undefined ? (
    <span role="status">Nothing was sent. What you chose is kept, so save it when Nonlinear answers again.</span>
  ) : staysNowhere ? (
    // Why stands at its teams, which can be below the edge of a small window.
    'It can’t work anywhere now.'
  ) : was ? undefined : (
    'You can change all of this later.'
  )
  const choices = accounts.map((one) => {
    const { is, words } = stateOf(one)
    const note = is === 'paid' ? 'Runs on a paid key. Each request costs money.' : is === 'plan' || is === 'own' ? undefined : words
    return { id: one.label, name: one.label, ...(note !== undefined && { note }) }
  })
  const unknown = shown.account !== null && shown.account !== NO_ACCOUNT && !account
    ? [{ id: shown.account, name: shown.account, ...(known && { note: 'Nonlinear doesn’t know this account' }) }]
    : []
  return (
    <Dialog
      isOpen
      stays
      onClose={close}
      title={was ? `Change ${was.name}` : 'Add an agent'}
      note={says}
      actions={
        <>
          <Button onPress={close}>Cancel</Button>
          <Button look="primary" isDisabled={waits} isPending={isSaving} off={off ?? lacks} type="submit" form={form}>
            {was ? 'Save' : waits ? 'Add' : `Add ${wanted}`}
          </Button>
        </>
      }
    >
      <form
        id={form}
        className="agent-form"
        onSubmit={(event) => {
          event.preventDefault()
          save()
        }}
      >
        {faces.length > 0 ? (
          <Swatches
            label="Face"
            choices={faces.map((face) => ({ id: face, name: faceName(face), show: <Portrait name={faceName(face)} face={face} size={46} silent /> }))}
            value={shown.face as FaceName | null}
            onChange={(face) => { write('portrait', face) }}
          />
        ) : (
          <p className="agent-faceless">Every face is taken. The first letter of the name stands in.</p>
        )}
        <div className="agent-two">
          <Field label="Name" value={shown.name} onChange={(text) => { write('name', text) }} error={trouble} off={whileAway(off)} autoFocus autoComplete="off" />
          <Picker
            label="Runs on"
            showLabel
            look="field"
            none="Choose an account"
            choices={[...choices, ...unknown, { id: NO_ACCOUNT, name: 'No account yet', note: 'It can’t start before it has one' }]}
            value={shown.account}
            onChange={(label) => { write('account', label) }}
            error={known && shown.account !== null && !isKnown && !hasIt && 'Nonlinear doesn’t know this account. Choose another.'}
            hint={account ? (
              <HowItRuns account={account} href={accountsHref} />
            ) : !known ? (
              'Asking your AI programs how they are signed in…'
            ) : accounts.length === 0 ? (
              <TextLink href={accountsHref} look="words">Add an account first</TextLink>
            ) : shown.account === null ? (
              <>
                None of your accounts is signed in with a plan.{' '}
                <TextLink href={accountsHref} look="words">Look at AI accounts</TextLink>
              </>
            ) : hasIt && !isKnown ? 'Nonlinear doesn’t know this account.' : undefined}
          />
        </div>
        <Field
          label="Good at"
          value={shown.strengths}
          onChange={(text) => { write('strengths', text) }}
          off={whileAway(off)}
          hint="Helps you to choose who gets an issue. You can leave it empty."
        />
        <div className="agent-where">
          <div>
            <strong>May work in</strong>
            <Segments
              label="May work in"
              choices={[{ id: 'every', name: 'Every team' }, { id: 'some', name: 'Only some' }]}
              value={shown.isLimited ? 'some' : 'every'}
              onChange={(value) => { write('teams', teamsDraft(value === 'some', shown.only)) }}
            />
          </div>
          {shown.isLimited && (
            <Picker
              several
              label="Teams"
              look="field"
              none="Choose at least one"
              choices={teams.map(({ prefix, name: team }) => ({ id: prefix, name: team, right: prefix }))}
              value={shown.only}
              onChange={(only) => { write('teams', teamsDraft(true, only)) }}
              // Without a tick, and with a team that is there: it lacks one because of that alone.
              hint={was && was.teams_in_trash.length > 0 && (isNowhere || shown.only.length > 0) ? inTheTrash(was.teams_in_trash, staysNowhere) : undefined}
            />
          )}
        </div>
      </form>
      {was && changed && (
        <Meanwhile
          key={changed.answer}
          was={was}
          changed={changed}
          inTrashNow={inTrashNow}
          mine={toSend(shown, was, accounts, now).changes?.find(({ field }) => field === changed.field)?.to as ChangedMeanwhile['there']}
          onTheirs={() => {
            onChosen?.()
            const { field } = changed
            if (field === 'name' || field === 'strengths') drop(draft(field))
            // What was only picked can be picked again.
            else if (field !== 'family') writing.throwAway(draft(field))
          }}
          onMine={() => {
            onChosen?.()
            sendIfItCan(goOnFrom(changed))
          }}
        />
      )}
    </Dialog>
  )
}

const called: Record<Exclude<ChangedMeanwhile['field'], 'strengths'>, string> = {
  name: 'the name', family: 'the family', portrait: 'the face', account: 'the account', teams: 'the teams',
}

/** What it means for an agent that some of its teams are in the trash. */
function inTheTrash(gone: readonly string[], isNowhere: boolean): string {
  const [are, back, there] = gone.length === 1 ? ['is', 'it comes back', 'there'] : ['are', 'they come back', 'in them']
  return isNowhere
    ? `It can’t work anywhere now, because ${listed(gone)} ${are} in the trash. Choose another team.`
    : `${listed(gone)} ${are} in the trash. When ${back}, it may work ${there} too.`
}

/** A value in words: a text, a list of teams, or none. `inTrash`: its teams that don't show. */
function say(field: ChangedMeanwhile['field'], value: ChangedMeanwhile['there'] | undefined, inTrash: readonly string[] = []): string {
  if (Array.isArray(value) && value.length === 0) return inTrash.length === 0 ? 'every team' : `only ${listed(inTrash)} (in the trash)`
  if (Array.isArray(value)) return value.join(', ')
  if (typeof value !== 'string' || value.trim() === '') return field === 'account' ? 'no account' : 'nothing'
  return field === 'portrait' ? faceName(value as FaceName) : `“${value.trim()}”`
}

interface MeanwhileProps {
  was: CrewView
  changed: ChangedMeanwhile
  /** Of its teams, those that are in the trash by now. */
  inTrashNow: readonly string[]
  /** What this form asks for there. */
  mine: ChangedMeanwhile['there'] | undefined
  onTheirs: () => void
  onMine: () => void
}

/** Two values for one thing. Neither goes without a word. It closes with an answer. */
function Meanwhile({ was, changed: { field, there }, inTrashNow, mine, onTheirs, onMine }: MeanwhileProps) {
  // It opens a moment after the form. Two dialogs that open at once shut each other off, and
  // nothing on the page could be used any more: that happens if the answer is there already
  // when the form opens.
  const [isOpen, setIsOpen] = useState(false)
  useEffect(() => { queueMicrotask(() => { setIsOpen(true) }) }, [])
  const answer = (then: () => void) => () => {
    setIsOpen(false)
    then()
  }
  return (
    <BothValues
      title={field === 'strengths'
        ? `Somebody changed what ${was.name} is good at`
        : `Somebody changed ${called[field]} of ${was.name} just before you`}
      sub={`It was ${say(field, was[field], was.teams_in_trash)} when you began. Nothing is changed until you choose.`}
      isOpen={isOpen}
      onClose={() => { setIsOpen(false) }}
      answers={[
        { press: `Keep ${say(field, there, inTrashNow)}`, note: 'What is there now', onPress: answer(onTheirs) },
        { press: `Use ${say(field, mine)}`, note: 'What you chose', onPress: answer(onMine) },
      ]}
    />
  )
}
