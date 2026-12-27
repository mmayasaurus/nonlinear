import { useId, useState } from 'react'
import { faceName, faceNames, Portrait, type FaceName } from '../../icons/portraits.tsx'
import { Button } from '../../parts/button.tsx'
import { Swatches } from '../../parts/choices.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Field } from '../../parts/field.tsx'
import { TextLink } from '../../parts/link.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Segments } from '../../parts/segments.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { NewCrew } from '../../wire/NewCrew.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { PaidWords, stateOf } from './account-state.tsx'
import type { Account } from './types.ts'
import { nameTrouble } from './words.ts'
import './agent.css'

export interface AgentFormProps {
  /** The agent that is changed. Without one, one is added. */
  was?: CrewView
  crew: readonly CrewView[]
  retired: readonly CrewView[]
  accounts: readonly Account[]
  teams: readonly Pick<TeamView, 'prefix' | 'name'>[]
  /** The page "AI accounts". */
  accountsHref: string
  /** What the server said against it, in its own words. */
  refused?: string | undefined
  /** It is on its way to the server. */
  isSaving?: boolean
  off?: string | undefined
  onSave: (agent: NewCrew) => void
  onClose: () => void
}

/** Adding an agent, or changing one: its face, its name, what it runs on, what it is good at,
    and where it may work. Show it only while it is open, so that it begins anew each time. */
export function AgentForm({
  was, crew, retired, accounts, teams, accountsHref, refused, isSaving = false, off, onSave, onClose,
}: AgentFormProps) {
  const taken = [...crew, ...retired].filter(({ id }) => id !== was?.id).map(({ portrait }) => portrait)
  const faces = faceNames.filter((face) => !taken.includes(face))
  const [face, setFace] = useState<FaceName | null>(() =>
    (was ? faces.find((one) => one === was.portrait) : faces[0]) ?? null)
  const [name, setName] = useState(was?.name ?? '')
  const [label, setLabel] = useState(was ? was.account : (accounts[0]?.label ?? null))
  const [strengths, setStrengths] = useState(was?.strengths ?? '')
  const [only, setOnly] = useState<readonly string[]>(was?.teams ?? [])
  const [isLimited, setIsLimited] = useState(only.length > 0)
  /** The name that the server said no to. Another one may be fine. */
  const [sent, setSent] = useState<string | null>(null)
  const form = useId()

  const account = accounts.find((one) => one.label === label)
  const wanted = name.trim()
  const trouble = nameTrouble(name, { crew, retired, own: was?.id }) ?? (sent === name ? refused : undefined)
  const lacksAccount = !was && account === undefined
  const waits = wanted === '' || trouble !== undefined || lacksAccount || (isLimited && only.length === 0)
  const save = () => {
    if (waits || isSaving || off !== undefined) return
    setSent(name)
    onSave({
      name: wanted,
      // Whoever runs on an account is of its family. One without an account stays what it was.
      family: account?.family ?? was?.family ?? '',
      // One that isn't known here stays as it is, until another is picked.
      portrait: face ?? was?.portrait ?? null,
      strengths: strengths.trim(),
      account_label: label,
      teams: isLimited ? [...only] : [],
    })
  }
  return (
    <Dialog
      isOpen
      stays
      onClose={onClose}
      title={was ? `Change ${was.name}` : 'Add an agent'}
      note={was ? undefined : 'You can change all of this later.'}
      actions={
        <>
          <Button onPress={onClose}>Cancel</Button>
          <Button look="primary" isDisabled={waits} isPending={isSaving} off={off} type="submit" form={form}>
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
            choices={faces.map((id) => ({ id, name: faceName(id), show: <Portrait name={faceName(id)} face={id} size={46} silent /> }))}
            value={face}
            onChange={setFace}
          />
        ) : (
          <p className="agent-faceless">Every face is taken. The first letter of the name stands in.</p>
        )}
        <div className="agent-two">
          <Field label="Name" value={name} onChange={setName} error={trouble} autoFocus autoComplete="off" />
          <Picker
            label="Runs on"
            showLabel
            look="field"
            none="No account yet"
            choices={accounts.map((one) => ({ id: one.label, name: one.label }))}
            value={label}
            onChange={setLabel}
            hint={account
              ? <HowItRuns account={account} href={accountsHref} />
              : accounts.length === 0 && <TextLink href={accountsHref} look="words">Add an account first</TextLink>}
          />
        </div>
        <Field
          label="Good at"
          value={strengths}
          onChange={setStrengths}
          hint="Helps you to choose who gets an issue. You can leave it empty."
        />
        <div className="agent-where">
          <div>
            <strong>May work in</strong>
            <Segments
              label="May work in"
              choices={[{ id: 'every', name: 'Every team' }, { id: 'some', name: 'Only some' }]}
              value={isLimited ? 'some' : 'every'}
              onChange={(value) => { setIsLimited(value === 'some') }}
            />
          </div>
          {isLimited && (
            <Picker
              several
              label="Teams"
              look="field"
              none="Choose at least one"
              choices={teams.map(({ prefix, name: team }) => ({ id: prefix, name: team, right: prefix }))}
              value={only}
              onChange={setOnly}
            />
          )}
        </div>
      </form>
    </Dialog>
  )
}

function HowItRuns({ account, href }: { account: Account; href: string }) {
  const { is, words } = stateOf(account)
  if (is === 'paid') {
    return (
      <>
        <PaidWords />
        <span className="agent-costs">Each request costs money.</span>
        <TextLink href={href} look="words">Sign in with your plan</TextLink>
      </>
    )
  }
  if (is === 'plan' || is === 'own') return words
  return (
    <>
      {is === 'unknown' ? 'Nobody knows whether it is signed in.' : `${words}. It can’t start before that.`}{' '}
      <TextLink href={href} look="words">Look at AI accounts</TextLink>
    </>
  )
}
