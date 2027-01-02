import { Fragment, useId, useRef, useState, type ReactNode } from 'react'
import { Ago } from '../../parts/ago.tsx'
import { offToWrite } from '../../parts/away.ts'
import { Button, IconButton, MayBeOff } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { textOf, type Drafting, type Sending } from '../../parts/drafts.ts'
import type { ReturnTo } from '../../parts/hanging.ts'
import { useNextLine } from '../../parts/lines.ts'
import { Leads } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuRule } from '../../parts/menu.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Switch } from '../../parts/tick.tsx'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import { Icon } from '../../icons/icon.tsx'
import type { HouseRule } from '../../wire/HouseRule.ts'
import type { HouseRuleVersion } from '../../wire/HouseRuleVersion.ts'
import { CrewScreen } from '../crew/head.tsx'
import { useStillSays } from '../panes/still-says.ts'
import type { FromStore } from '../panes/store.ts'
import { About } from '../said/about.tsx'
import { useRestsForNewWords } from '../crew/rests.ts'
import { Composer, countWords, CustomInstructions, WORDS, type ComposerProps } from './composer.tsx'
import { choicesOf, countOf, EVERY, isSameFor, keyOf, namedOf, rulesFor, ruleScope, WHOM, whomOf, type RulesKnown } from './who.tsx'
import './house-rules.css'

/** The drafts of a rule: `rule-new` for one that isn't there yet. */
export const draftOf = (id: number) => `rule-${id === 0 ? 'new' : String(id)}`

/** How a rule is saved: one sender for each form. */
export interface SavesRule {
  sending: Sending
  /** `then` once it is saved. If something in it looks like a password, that is said in `looksLike` instead. */
  save: (from: HouseRule | null, to: HouseRule, notAKey: boolean, then: (continued: boolean) => void) => void
  looksLike: string | undefined
  /** Lets go of what was refused, when somebody gives up saving. */
  letGo: () => void
}

/** What the line of a rule sends: a sender for each line, so that no line waits for another. */
export interface ActsOnRule {
  turn: (rule: HouseRule, on: boolean) => void
  trash: (rule: HouseRule) => void
  /** Why it couldn't be turned on or off. */
  notTurned: string | undefined
  notTrashed: string | undefined
}

export interface HouseRulesProps extends Pick<FromStore, 'useDrafts' | 'useAllDrafts'> {
  useSaving: () => SavesRule
  useActs: () => ActsOnRule
  /** Writes any draft. Nothing puts it away. */
  write: (about: string, name: string, text: string | null, from?: string) => void
  rules: readonly HouseRule[]
  known: RulesKnown
  /** Which of "For some agents" shows, or '' for none. */
  chosen: string
  onChoose: (key: string) => void
  /** Under an agent: what else it hears, in a sentence, and where all of that stands. */
  alsoHears?: string | undefined
  getsHref?: string | undefined
  useVersions: (id: number) => { versions: readonly HouseRuleVersion[] | undefined; problem: string | undefined }
  saved: ReactNode
  off: string | undefined
}

const EXAMPLES = ['Explain new words the first time you use them', 'Ask me before you add a package', 'At most 400 changed lines in a pull request']

/** "Rules": what agents have to follow, in the owner's own words. */
export function HouseRulesPage(props: HouseRulesProps) {
  const { rules, known, chosen, onChoose, alsoHears, getsHref, saved, off } = props
  const [isWriting, setWriting] = useState(false)
  const [open, setOpen] = useState<number>()
  const [versionsOf, setVersionsOf] = useState<HouseRule>()
  const box = useRef<HTMLTextAreaElement>(null)
  const page = useRef<HTMLDivElement>(null)
  const writing = props.useDrafts(draftOf(0))
  const saving = props.useSaving()
  const scope = ruleScope(writing, ['everybody'], saving.sending.isSaving)
  const choices = choicesOf(known, rules)
  const every = rulesFor(EVERY, rules)
  const some = chosen === '' ? [] : rulesFor(chosen, rules)
  const target = chosen === '' ? undefined : namedOf(chosen, known)
  const write = (words: string | undefined, to?: readonly string[]) => {
    // Opening an existing draft from an example mustn't make its words apply to everyone.
    if (textOf(writing, WORDS).trim() === '') {
      if (words !== undefined) writing.write(WORDS, words)
      if (to) scope.onWhom(to)
    }
    setWriting(true)
    box.current?.focus()
  }
  const line = (rule: HouseRule, under: string) => (
    <Rule
      key={rule.id}
      {...props}
      {...{ rule, under, choices }}
      open={open === rule.id}
      // An answer that comes late closes only its own rule.
      onOpen={(to) => { setOpen((now) => to ?? (now === rule.id ? undefined : now)) }}
      onVersions={() => { setVersionsOf(rule) }}
    />
  )
  return (
    <CrewScreen page="rules" action={saved}>
      <Scroller label="Rules" className="house" place="house-rules">
        <div ref={page} className="house-inside">
          <NewRule {...{ props, choices, scope, saving, writing, isWriting, setWriting, box }} />
          <Lost {...props} />
          <section className="house-part" aria-label="For every agent">
            <div className="house-head">
              <h2>For every agent {every.length > 0 && <small>{every.filter(({ on }) => on).length} on</small>}</h2>
              {every.length > 0 ? <HowKept /> : <span>No rules yet</span>}
            </div>
            {every.length > 0 ? <Lines label="Rules for every agent">{every.map((rule) => line(rule, EVERY))}</Lines> : (
              <div className="house-card">
                <p className="house-try">Write a rule above, or start with one of these examples.</p>
                <ul>
                  {EXAMPLES.map((text) => (
                    <li key={text}>
                      <MayBeOff className="house-example" off={offToWrite(off)} onPress={() => { write(text, [EVERY]) }}>
                        <Icon name="plus" size={15} color="acc" />
                        <span>{text}</span>
                        <small>Try this</small>
                      </MayBeOff>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
          <section className="house-part" aria-label="For some agents" data-setting="some-agents">
            <div className="house-head">
              <h2>For some agents</h2>
              <Picker
                label="For some agents"
                none="Choose an agent, model, project or team"
                icon="crew"
                caret
                choices={choices}
                {...(target && { says: some.length > 0 ? `${target.name} · ${countOf(some.length)}` : target.name })}
                value={chosen === '' ? null : chosen}
                onChange={onChoose}
                search="Find an agent, model, project or team"
                nothing="Nothing found."
                width={396}
              />
              {rules.length > every.length && <span className="house-nearest">If rules conflict, the more specific rule takes priority.</span>}
            </div>
            {target ? (
              <div className="house-card">
                {some.length > 0 ? <Lines label={`Rules for ${target.name}`} bare>{some.map((rule) => line(rule, chosen))}</Lines> : (
                  <p className="house-none">
                    <span>No rules for <Words>{target.name}</Words> yet.</span>
                    <Button size="small" off={offToWrite(off)} onPress={() => { write(undefined, [chosen]) }}>Write a rule</Button>
                  </p>
                )}
                {(alsoHears ?? getsHref) !== undefined && (
                  <p className="house-also">
                    <span>{alsoHears}</span>
                    {getsHref !== undefined && <Leads href={getsHref} className="house-gets">What <Words>{target.name}</Words> gets</Leads>}
                  </p>
                )}
              </div>
            ) : (
              <div className="house-card house-none">
                {rules.length > every.length ? 'Choose an agent, model, project or team to see its rules.' : 'Rules for specific agents, types, models, projects or teams appear here.'}
              </div>
            )}
          </section>
        </div>
      </Scroller>
      {versionsOf && (
        <Versions
          key={versionsOf.id} {...props} rule={rules.find(({ id }) => id === versionsOf.id) ?? versionsOf}
          onClose={() => { setVersionsOf(undefined) }}
          returnTo={() => page.current?.querySelector<HTMLElement>(`[data-key="${String(versionsOf.id)}"] [aria-haspopup]`)}
        />
      )}
    </CrewScreen>
  )
}

/** New words for a rule that isn't there any more. Without this nobody could read them again. */
function Lost({ rules, useAllDrafts, write }: HouseRulesProps) {
  const there = new Set(rules.map(({ id }) => draftOf(id)))
  const drafts = useAllDrafts().filter(({ about, name }) => /^rule-\d+$/.test(about) && name === WORDS && !there.has(about))
  return (
    <YouWereWriting
      drafts={Object.fromEntries(drafts.map(({ about, from, text }) => [about, { from, text }]))}
      gone={() => 'This rule is in Trash or was removed.'}
      write={(about, text, from) => { write(about, WORDS, text, from) }}
      throwAway={(about) => { write(about, WORDS, null) }}
    />
  )
}

const HowKept = () => (
  <span className="house-how">
    How rules reach agents
    <About what="How rules reach agents">
      Agents get rules when they start and in each issue brief. If you change a rule while an agent works, it gets the update with its next command. Agents usually follow rules, but there’s no guarantee.
    </About>
  </span>
)

function Lines({ label, bare = false, children }: { label: string; bare?: boolean; children: ReactNode }) {
  return <ul ref={useNextLine()} aria-label={label} className={bare ? 'house-lines' : 'house-lines house-card'}>{children}</ul>
}

interface NewRuleProps {
  props: HouseRulesProps
  choices: ComposerProps['choices']
  scope: ReturnType<typeof ruleScope>
  saving: SavesRule
  writing: Drafting
  isWriting: boolean
  setWriting: (is: boolean) => void
  box: ComposerProps['fieldRef'] & object
}

/** The box on top. It is one line until somebody goes into it. */
function NewRule({ props, choices, scope, saving, writing, isWriting, setWriting, box }: NewRuleProps) {
  const { known, off } = props
  const { sending, save, looksLike, letGo } = saving
  const { whom, onWhom } = scope
  const [isLarge, setLarge] = useState(false)
  const isHere = useStillSays(JSON.stringify([isWriting, isLarge, props.chosen]))
  const has = textOf(writing, WORDS).trim() !== '' || !!writing.drafts[WHOM]
  const part = useRef<HTMLElement>(null)
  const shared: ComposerProps = {
    label: 'What should be different?', placeholder: 'For example: Ask me before you add a package',
    whom, onWhom, choices, known, writing, sending, looksLike, off, save: 'Add rule', fieldRef: box,
    returnTo: () => part.current?.querySelector<HTMLElement>('.house-begin, .house-composer textarea'),
    onSave: (words, notAKey) => {
      const { text } = writing.drafts[WORDS] ?? { text: words }
      save(null, { id: 0, words, is_for: whom.map(whomOf), on: true }, notAKey, (continued) => {
        const canClose = isHere()
        writing.putAway(WORDS, text)
        // The next draft still has its recipients, even when only its words changed.
        if (continued) return
        scope.saved()
        if (!canClose) return
        // It shows right away, also if it is for one agent.
        const [first = EVERY] = whom
        if (first !== EVERY && !whom.includes(props.chosen)) props.onChoose(first)
        setWriting(false)
        setLarge(false)
      })
    },
    onCancel: () => {
      letGo()
      setLarge(false)
      setWriting(false)
    },
  }
  return (
    <section ref={part} className="house-part" aria-label="What should be different?">
      <div className="house-head">
        <h2>What should be different?</h2>
        <Button compactIcon="write" look="text" size="small" off={offToWrite(off)} onPress={() => { setLarge(true) }}>Custom instructions…</Button>
      </div>
      <div data-setting="new-rule">
        {isWriting ? <Composer {...shared} onLarger={() => { setLarge(true) }} autoFocus /> : (
          <MayBeOff className="house-begin" off={offToWrite(off)} onPress={() => { setWriting(true) }}>
            <span>{has ? 'Resume draft' : 'For example: Ask me before you add a package'}</span>
            <small title="Open the editor to change who gets this rule">
              <span>For: <b>{whom.length === 1 ? <Words>{namedOf(whom[0] ?? EVERY, known).name}</Words> : `${String(whom.length)} choices`}</b></span>
              <span className="picker-caret"><Icon name="chevron" size={13} color="mut" /></span>
            </small>
          </MayBeOff>
        )}
      </div>
      <CustomInstructions {...shared} fieldRef={undefined} isOpen={isLarge} />
    </section>
  )
}

interface RuleProps extends HouseRulesProps {
  rule: HouseRule
  /** Under what it stands here. */
  under: string
  choices: ComposerProps['choices']
  /** Only while it is being changed. */
  open: boolean
  onOpen: (open: number | undefined) => void
  onVersions: () => void
}

function Rule({ rule, under, choices, open, onOpen, onVersions, known, off, ...of }: RuleProps) {
  const writing = of.useDrafts(draftOf(rule.id))
  const { sending, save, looksLike, letGo } = of.useSaving()
  const { turn, trash, notTurned, notTrashed } = of.useActs()
  const line = useRef<HTMLLIElement>(null)
  const more = useId()
  const first = rule.words.split('\n').find((line) => line.trim() !== '') ?? rule.words
  const others = rule.is_for.map(keyOf).filter((key) => !isSameFor(key, under)).map((key) => namedOf(key, known).name)
  const draft = writing.drafts[WORDS]
  const refused = (
    <>
      <Refused what="Not saved.">{notTurned}</Refused>
      <Refused what="Not moved to Trash.">{notTrashed}</Refused>
    </>
  )
  if (open) {
    const scope = ruleScope(writing, rule.is_for, sending.isSaving)
    // Another window can change it meanwhile. What was changed here says what stood there
    // before, and the server refuses it if that isn't so any more. All else is as it is now.
    const before: HouseRule = {
      ...rule,
      words: draft && draft.text.trim() !== rule.words ? draft.from : rule.words,
      is_for: scope.from,
    }
    const its = JSON.stringify([rule.words, rule.is_for])
    // Its own words can be here before the answer is.
    const hasConflict = !sending.isSaving && JSON.stringify([before.words, before.is_for]) !== its
    return (
      <li ref={line} data-key={rule.id} className="house-open">
        <Composer
          label="Edit rule" from={rule.words} whom={scope.whom} onWhom={scope.onWhom}
          {...{ choices, known, writing, sending, looksLike, off }} conflict={hasConflict ? its : undefined} save="Save" autoFocus
          returnTo={() => line.current?.querySelector<HTMLElement>('.house-rule-words')}
          onSave={(words, notAKey, replaces) => {
            const { text } = draft ?? { text: words }
            save(replaces ? rule : before, { ...rule, words, is_for: scope.whom.map(whomOf) }, notAKey, (continued) => {
              writing.putAway(WORDS, text, words.trim())
              scope.saved()
              if (!continued) onOpen(undefined)
            })
          }}
          onCancel={() => {
            letGo()
            onOpen(undefined)
          }}
        />
        {refused}
      </li>
    )
  }
  const hasDraft = draft ?? writing.drafts[WHOM]
  const about: ReactNode[] = [
    hasDraft && 'Unsaved draft',
    first !== rule.words && `${countWords(rule.words).toLocaleString('en-US')} words`,
    others.length > 0 && <>Also for <Words>{others.join(', ')}</Words></>,
  ].filter(Boolean)
  return (
    <li ref={line} data-key={rule.id} className="house-rule" data-off={!rule.on || undefined}>
      <MayBeOff
        className="house-rule-words" off={offToWrite(off)} aria-label={`Edit rule: ${first}`} {...(about.length > 0 && { 'aria-describedby': more })}
        onPress={() => { onOpen(rule.id) }}
      >
        <span className="house-first"><Words>{first}</Words></span>
        {about.length > 0 && <small id={more}>{about.map((one, at) => <Fragment key={at}>{at > 0 && ' · '}{one}</Fragment>)}</small>}
      </MayBeOff>
      <span className="house-kept"><Icon name="comment" size={15} /> {rule.on ? 'On' : 'Off'}</span>
      <Menu label={`More about this rule: ${first}`} width={210} button={<IconButton icon="more" label={`More about this rule: ${first}`} iconSize={18} />}>
        <MenuItem icon="write" off={offToWrite(off)} onAction={() => { onOpen(rule.id) }}>{hasDraft ? 'Resume draft' : 'Edit'}</MenuItem>
        <MenuItem icon="undo" onAction={onVersions}>Earlier versions…</MenuItem>
        <MenuRule />
        <MenuItem icon="trash" off={off} onAction={() => { trash(rule) }}>Move to Trash</MenuItem>
      </Menu>
      <Switch label={`On: ${first}`} isSelected={rule.on} off={off} onChange={(on) => { turn(rule, on) }}>{''}</Switch>
      {refused}
    </li>
  )
}

/** What a rule said before. Going back makes a new version, so nothing is lost by it. */
function Versions({ rule, useVersions, onClose, returnTo, off, known, ...of }: HouseRulesProps & { rule: HouseRule; onClose: () => void; returnTo: ReturnTo }) {
  const { versions, problem } = useVersions(rule.id)
  const { sending, save, letGo } = of.useSaving()
  // What stands on top is what the owner sees being replaced, also if this window is behind.
  const now = versions?.[0]
  const { begins, isStill } = useRestsForNewWords(String(now?.version))
  const stillHere = useStillSays(String(rule.id))
  const close = () => {
    letGo()
    onClose()
  }
  return (
    <Dialog title="Earlier versions" sub="Restoring the text adds a version and keeps all earlier versions." isOpen onClose={close} returnTo={returnTo} close="Close" width={600}>
      <div className="house-versions">
        <Refused what="Not saved.">{sending.refused ?? problem}</Refused>
        {versions === undefined ? problem === undefined && <p role="status">Loading versions…</p> : (
          <ul>
            {versions.map((one) => (
              <li key={one.version}>
                <div className="house-version">
                  <span>
                    <Ago at={one.at} />{one === now ? ' · Current' : ''}{one.rule.on ? '' : ' · Off'} · <Words>{one.rule.is_for.map((whom) => namedOf(keyOf(whom), known).name).join(', ')}</Words>
                  </span>
                  {now && one.rule.words !== now.rule.words && (
                    <Button
                      size="small" off={off} isPending={sending.isSaving} onPressStart={begins}
                      onPress={() => { if (isStill()) save(now.rule, { ...now.rule, words: one.rule.words }, true, () => { if (stillHere()) onClose() }) }}
                    >
                      Restore text
                    </Button>
                  )}
                </div>
                <p className="house-said"><Words>{one.rule.words}</Words></p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  )
}
