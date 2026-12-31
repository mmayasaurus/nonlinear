import { useId, useState, type ReactNode } from 'react'
import { faceName, faceNames, Portrait } from '../../icons/portraits.tsx'
import { Icon } from '../../icons/icon.tsx'
import { useClock } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Choices, Swatches } from '../../parts/choices.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { textOf, type Drafting, type Sending } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Segments } from '../../parts/segments.tsx'
import type { ChatPlace } from '../../wire/ChatPlace.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { ModelView } from '../../wire/ModelView.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { RetiredView } from '../../wire/RetiredView.ts'
import type { Tuning } from '../../wire/Tuning.ts'
import { isLimited } from '../crew/agent-draft.ts'
import { nameTrouble } from '../crew/words.ts'
import { keyPickerSection } from '../keys/chat-keys.ts'
import type { ChatProps } from './from-chats.ts'
import { besidesMoney, inPicker, modelOf, plainSetting, valueOf, whatIsLeft, type ChatAccount, type MoreOfModels } from './from-chats.ts'
import './plan.css'

/** What an orchestrator is, for a project that has none. */
export function NobodyLeads({ onChoose, off }: { onChoose: () => void; off?: string | undefined }) {
  const steps: [string, string][] = [
    ['Choose an agent', 'Add one or choose a crew member.'],
    ['Ask a question', 'Discuss open issues or paste your notes.'],
    ['Review suggestions', 'Check the details and edit proposed titles.'],
    ['Decide what changes', 'Accept or decline each suggestion.'],
  ]
  return (
    <div className="lead-none">
      <div>
        <h2 tabIndex={-1}>No orchestrator for this project yet</h2>
        <p>
          An orchestrator helps you plan this project in a chat. It can suggest changes and turn your notes into issues.
          It can’t start agents or make changes on its own.
        </p>
        <ol>
          {steps.map(([name, says], i) => (
            <li key={name}>
              <span aria-hidden="true">{i + 1}</span>
              <strong>{name}</strong>
              <p>{says}</p>
            </li>
          ))}
        </ol>
        <div className="lead-none-choose">
          <Button look="primary" off={off} onPress={onChoose}>Choose orchestrator…</Button>
          <small>Nothing goes to the model until you send a message.</small>
        </div>
      </div>
    </div>
  )
}

/** Who gets the lead, and on what. */
export interface NewLead {
  who: { new: { name: string; face: string | null } } | { crew: { id: number; shown_name: string | null; face: string | null } }
  place: ChatPlace
  model: string
  tuning: Tuning
}

interface LeadSetProps extends Pick<ChatProps, 'companyKeys' | 'keyPrices' | 'onBrowseKeyModels' | 'isLoading'> {
  current?: ProjectView
  currentChat?: ChatProps['page'] | undefined
  problem?: string | undefined
  chatRefused?: string | undefined
  project: string
  crew: readonly CrewView[]
  retired: readonly Pick<RetiredView, 'id' | 'name' | 'portrait'>[]
  models: readonly ModelView[]
  accounts: readonly ChatAccount[]
  more?: MoreOfModels | undefined
  /** The page AI accounts. */
  accountsHref: string
  /** Drafts of the project: everything in here is one, so the window can be closed at any time. */
  writing: Drafting
  sending: Sending | undefined
  off: string | undefined
  onGive: (lead: NewLead, then: () => void, model: ModelView) => void
  onClose: () => void
  returnTo: ReturnTo
}

/** A shared project can also be led by a member of a partner team. */
export function canLead(member: CrewView, project: ProjectView) {
  return !isLimited(member) || member.teams.includes(project.team) || project.partner_teams?.some((team) => member.teams.includes(team)) === true
}

export function activeLead(project: ProjectView, crew: readonly CrewView[]) {
  return crew.find((one) => one.name === project.orchestrator && canLead(one, project))
}

const parts = ['kind', 'name', 'who', 'face', 'place', 'model', 'effort'] as const
const draft = (part: (typeof parts)[number]) => `lead ${part}`

/** Gives a project an orchestrator: somebody new or one of the crew, a name for this project only,
    a face that nobody else has, and what it runs on. */
export function LeadSet({ project, current, currentChat, crew, retired, models, accounts, more = {}, companyKeys, keyPrices, onBrowseKeyModels, isLoading, problem, chatRefused, accountsHref, writing, sending, off, onGive, onClose, returnTo }: LeadSetProps) {
  const form = useId()
  const has = (part: (typeof parts)[number], usual = '') => textOf(writing, draft(part), usual)
  const set = (part: (typeof parts)[number], to: string) => {
    sending?.changed?.()
    writing.write(draft(part), to, '', part === 'name' ? 'words' : 'choice')
  }
  const eligible = current ? crew.filter((one) => canLead(one, current)) : crew
  const was = eligible.find((one) => one.name === current?.orchestrator)
  const isNew = has('kind', was ? 'crew' : 'new') === 'new'
  const member = isNew ? undefined : eligible.find(({ id }) => String(id) === has('who', String(was?.id)))
  const name = has('name', member && member === was ? current?.shown_name ?? '' : '')

  const taken = [...crew, ...retired].filter((one) => one.id !== member?.id).map(({ portrait }) => portrait)
  const faces = faceNames.filter((one) => !taken.includes(one))
  const own = faces.find((one) => one === member?.portrait)
  const face = faces.find((one) => one === has('face', member && member === was ? current?.orchestrator_face : undefined)) ?? own ?? faces[0] ?? null

  const { groups, off: offs } = inPicker(models, accounts, more, '')
  // A key requires a fresh choice, even when the owner resumes a draft.
  const [keyModel, setKeyModel] = useState<ModelView>()
  const keys = keyPickerSection(models, companyKeys, keyPrices, '')
  const paid = keyModel && keys.browse.some(({ row }) => 'key' in keyModel.place && row.id === keyModel.place.key.id)
    ? modelOf({ place: keyModel.place, model: keyModel.name }, models) ?? keyModel
    : undefined
  const same = member && member === was
  const kept = member && currentChat?.chat.lead_crew === member.id ? modelOf(currentChat.chat, models) : undefined
  const group = groups.find(({ id }) => id === has('place'))
    ?? groups.find((one) => one.models.some(({ id }) => id === kept?.id))
    ?? groups.find(({ account }) => account && account.account.label === member?.account)
    ?? groups[0]
  const model = paid ?? group?.models.find(({ id }) => String(id) === has('model'))
    ?? group?.models.find(({ id }) => id === kept?.id)
    ?? group?.models.find((one) => same && one.name === current?.orchestrator_model)
    ?? group?.models[0]
  const settings = model && model === kept && currentChat ? currentChat.tuning
    : model && same && model.name === current?.orchestrator_model ? { ...model.usual, ...current.orchestrator_tuning } : model?.usual ?? {}
  const steps = model?.can.map(plainSetting).find((one) => one.kind === 'steps')
  const effort = steps && (steps.steps.find(({ value }) => value === has('effort'))?.value ?? String(valueOf(steps, settings)))
  // One text for all of them, because that is what the clock takes.
  const left = useClock((now) => groups.map(({ account, costs }) => (account ? whatIsLeft(account.limits, now).map((one) => `${one.name}: ${String(one.left)}% left`).join(', ') || 'Remaining usage unknown' : (costs ?? ''))).join('\n')).split('\n')

  const isBusy = sending?.isSaving ?? false
  // While it is being saved nobody would hear whether it worked. All that was chosen is kept.
  const canClose = !isBusy || off !== undefined
  const trouble = isBusy || !isNew ? undefined : nameTrouble(name, { crew, retired, own: undefined })
  const waits = isNew ? name.trim() === '' || trouble !== undefined : member === undefined
  const give = () => {
    if (waits || isBusy || isLoading || off !== undefined || !model) return
    const typed = parts.flatMap((part) => { const one = writing.drafts[draft(part)]; return one ? [[draft(part), one.text] as const] : [] })
    const shown = name.trim() === '' ? null : name.trim()
    onGive(
      {
        who: member ? { crew: { id: member.id, shown_name: shown, face } } : { new: { name: name.trim(), face } },
        // What costs real money is turned on in the chat, where the Mac asks for it.
        place: model.place, model: model.name, tuning: { ...besidesMoney(settings, model, more[model.id]), ...(steps && effort !== undefined && { [steps.name]: effort }) },
      },
      () => { for (const [one, text] of typed) writing.putAway(one, text) },
      model,
    )
  }
  const field = (children: ReactNode) => <div className="lead-set-part">{children}</div>
  return (
    <Dialog
      isOpen
      stays
      title={`Who will orchestrate ${project}?`}
      sub="The model sees this chat, the project name and goal, eligible crew names, open issue summaries and details of project issues you mention, even closed ones."
      width={620}
      onClose={() => { if (canClose) onClose() }}
      returnTo={returnTo}
      note="Nothing goes to the model until you send a message."
      actions={
        <>
          <Button isDisabled={!canClose} onPress={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form={form} isDisabled={waits || !model || isLoading === true} isPending={isBusy} off={off}>Assign orchestrator</Button>
        </>
      }
    >
      <form id={form} className="lead-set" onSubmit={(event) => { event.preventDefault(); give() }}>
        <Segments label="Choose an orchestrator" value={isNew ? 'new' : 'crew'} onChange={(kind) => { set('kind', kind) }} choices={[{ id: 'new', name: 'New agent' }, { id: 'crew', name: 'Crew member' }]} />
        {!isNew && field(
          <Picker
            label="Who is it?"
            showLabel
            look="field"
            none="Choose an agent"
            search={eligible.length > 8 ? 'Find an agent' : undefined}
            choices={eligible.map((one) => ({ id: String(one.id), name: one.name, icon: <Portrait name={one.name} face={one.portrait} size={22} silent /> }))}
            value={member ? String(member.id) : null}
            onChange={(id) => { set('who', id) }}
          />,
        )}
        <Field
          key={isNew ? 'new' : 'crew'}
          label={isNew ? 'Agent name' : 'Name in this project'}
          hint={isNew ? 'Any name you like. You can change it at any time.' : 'This name applies only to this project. Leave it blank to use “your orchestrator.”'}
          error={trouble}
          width={320}
          autoComplete="off"
          autoFocus={isNew}
          value={name}
          onChange={(text) => { set('name', text) }}
        />
        {faces.length > 0 && (
          <Swatches
            label="Portrait"
            choices={faces.map((one) => ({ id: one, name: faceName(one), show: <Portrait name={faceName(one)} face={one} size={42} silent /> }))}
            value={face}
            onChange={(one) => { set('face', one) }}
          />
        )}
        {model && field(
          <>
            <div className="lead-set-model">
              <h3>AI program</h3>
              {!paid && group && <Picker label="Model" look="field" size="medium" none="Choose a model" choices={group.models.map((one) => ({ id: String(one.id), name: one.name }))} value={String(model.id)} onChange={(id) => { set('model', id) }} />}
              {steps && effort !== undefined && (
                <Picker label={steps.label} look="field" size="medium" none="As usual" choices={steps.steps.map(({ value, label }) => ({ id: value, name: label }))} value={effort} onChange={(value) => { set('effort', value) }} />
              )}
            </div>
            {group && <Choices
              label="AI program"
              hideLabel
              choices={[
                ...groups.map(({ id, name: called, account }, i) => ({ id, name: called, note: left[i], icon: <Icon name={account ? 'cloud' : 'mac'} size={22} color={id === group.id ? 'acc' : 'mut'} /> })),
                ...offs.map(({ id, account, why }) => ({ id, name: account.account.label, note: { sign_in: 'Not signed in', paid_key: 'Uses a paid key', own_key: 'Uses a plan key in the program', folder: 'Can’t open the account folder', no_program: 'Its program isn’t on this Mac', unknown: 'Couldn’t verify your plan', unavailable: 'No compatible models' }[why], icon: 'cloud' as const, isDisabled: true })),
              ]}
              value={paid ? null : group.id}
              onChange={(id) => { setKeyModel(undefined); set('place', id) }}
            />}
          </>,
        )}
        {same && currentChat && 'key' in currentChat.chat.place && !paid && <p>This chat uses an API key. Choose its model again to keep using the key.</p>}
        {onBrowseKeyModels && keys.browse.map(({ id, row }) => (
          <Button key={id} icon="key" off={off} onPress={() => { onBrowseKeyModels(row, (one) => { sending?.changed?.(); setKeyModel(one) }) }}>Choose a model with <Words>{row.settings.name}</Words>…</Button>
        ))}
        {paid && <p className="costs-money"><strong><Words>{paid.name}</Words></strong> uses an API key. Messages can cost money.</p>}
        {problem !== undefined ? <Refused>{problem}</Refused> : isLoading ? <p role="status">Looking for your models…</p> : !model && (
          <p>Sign in to an AI account with a plan or choose a model. <TextLink href={accountsHref} look="words">View AI accounts</TextLink></p>
        )}
        <Refused what="Orchestrator assigned, but the chat didn’t open." isKept>{chatRefused}</Refused>
        <Refused what="Orchestrator not assigned." isKept>{sending?.refused}</Refused>
      </form>
    </Dialog>
  )
}
