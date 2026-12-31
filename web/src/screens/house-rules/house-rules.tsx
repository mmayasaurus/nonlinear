import { useRef, useState, type ReactNode } from 'react'
import { Ago } from '../../parts/ago.tsx'
import { offToWrite } from '../../parts/away.ts'
import { Button, IconButton, MayBeOff } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import type { Drafting, Sending } from '../../parts/drafts.ts'
import { useNextLine } from '../../parts/lines.ts'
import { Leads } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuRule } from '../../parts/menu.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Switch } from '../../parts/tick.tsx'
import { Icon } from '../../icons/icon.tsx'
import type { HouseRule } from '../../wire/HouseRule.ts'
import type { HouseRuleVersion } from '../../wire/HouseRuleVersion.ts'
import { CrewScreen } from '../crew/head.tsx'
import type { FromStore } from '../panes/store.ts'
import { About } from '../said/about.tsx'
import { useKept } from '../shell/around.ts'
import { Composer, countWords, CustomInstructions, WORDS, type ComposerProps } from './composer.tsx'
import { choicesOf, countOf, EVERY, keyOf, namedOf, rulesFor, whomOf, type RulesKnown } from './who.tsx'
import './house-rules.css'

/** The drafts of a rule: `rule-new` for one that isn't there yet. */
export const draftOf = (id: number) => `rule-${id === 0 ? 'new' : String(id)}`

/** How a rule is saved: one sender for each form. */
export interface SavesRule {
  sending: Sending
  /** `then` once it is saved. If something in it looks like a password, that is said in `looksLike` instead. */
  save: (from: HouseRule | null, to: HouseRule, notAKey: boolean, then: () => void) => void
  looksLike: string | undefined
  letGo: () => void
}

export interface HouseRulesProps extends Pick<FromStore, 'useDrafts'> {
  useSaving: () => SavesRule
  rules: readonly HouseRule[]
  known: RulesKnown
  /** Which of "For some agents" shows, or '' for none. */
  chosen: string
  onChoose: (key: string) => void
  /** Under an agent: what else it hears, in a sentence, and where all of that stands. */
  alsoHears?: string | undefined
  getsHref?: string | undefined
  onSwitch: (rule: HouseRule, on: boolean) => void
  onTrash: (rule: HouseRule) => void
  useVersions: (id: number) => { versions: readonly HouseRuleVersion[] | undefined; problem: string | undefined }
  saved: ReactNode
  /** Why a rule couldn't be turned on or off, or put in the trash. */
  refused?: string | undefined
  off: string | undefined
}

const EXAMPLES = ['Explain new words the first time you use them', 'Ask me before you add a package', 'At most 400 changed lines in a pull request']

/** "Rules": what agents have to follow, in the owner's own words. */
export function HouseRulesPage(props: HouseRulesProps) {
  const { rules, known, chosen, onChoose, alsoHears, getsHref, saved, off, refused } = props
  // The words are a draft. Whom they are for is kept beside them.
  const [whom, setWhom] = useKept<readonly string[]>('whom', [EVERY])
  const [isWriting, setWriting] = useState(false)
  const [open, setOpen] = useState<number>()
  const [versionsOf, setVersionsOf] = useState<HouseRule>()
  const box = useRef<HTMLTextAreaElement>(null)
  const writing = props.useDrafts(draftOf(0))
  const choices = choicesOf(known, rules)
  const every = rulesFor(EVERY, rules)
  const some = chosen === '' ? [] : rulesFor(chosen, rules)
  const target = chosen === '' ? undefined : namedOf(chosen, known)
  const write = (words: string | undefined, to?: readonly string[]) => {
    if (words !== undefined && !writing.drafts[WORDS]) writing.write(WORDS, words)
    if (to) setWhom(to)
    setWriting(true)
    box.current?.focus()
  }
  const line = (rule: HouseRule, under: string) => (
    <Rule
      key={rule.id}
      {...props}
      {...{ rule, under, choices }}
      isOpen={open === rule.id}
      onOpen={(isOpen) => { setOpen(isOpen ? rule.id : undefined) }}
      onVersions={() => { setVersionsOf(rule) }}
    />
  )
  return (
    <CrewScreen page="rules" action={saved}>
      <Scroller label="Rules" className="house" place="house-rules">
        <div className="house-inside">
          <NewRule {...{ props, choices, whom, setWhom, writing, isWriting, setWriting, box }} />
          <Refused what="Not saved.">{refused}</Refused>
          <section className="house-part" aria-label="For every agent">
            <div className="house-head">
              <h2>For every agent {every.length > 0 && <small>{every.filter(({ on }) => on).length} on</small>}</h2>
              {every.length > 0 ? <HowKept /> : <span>Nothing written yet</span>}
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
                none="Choose an agent, model or project"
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
              {rules.length > every.length && <span className="house-nearest">If two contradict each other, the more specific one counts.</span>}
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
                    {getsHref !== undefined && <Leads href={getsHref} className="house-gets">What <Words>{target.name}</Words> really gets</Leads>}
                  </p>
                )}
              </div>
            ) : (
              <div className="house-card house-none">
                {rules.length > every.length ? 'Choose an agent, model, project or team to see its rules.' : 'Rules for one agent, one model or one project appear here once you add them.'}
              </div>
            )}
          </section>
        </div>
      </Scroller>
      {versionsOf && (
        <Versions key={versionsOf.id} {...props} rule={rules.find(({ id }) => id === versionsOf.id) ?? versionsOf} onClose={() => { setVersionsOf(undefined) }} />
      )}
    </CrewScreen>
  )
}

const HowKept = () => (
  <span className="house-how">
    How it is kept
    <About what="How rules are kept">
      Always in mind: agents get the rule when they start and in the brief of each issue, and hear about a change while they work. Agents mostly follow what they are told, but nobody can promise it.
    </About>
  </span>
)

function Lines({ label, bare = false, children }: { label: string; bare?: boolean; children: ReactNode }) {
  return <ul ref={useNextLine()} aria-label={label} className={bare ? 'house-lines' : 'house-lines house-card'}>{children}</ul>
}

interface NewRuleProps {
  props: HouseRulesProps
  choices: ComposerProps['choices']
  whom: readonly string[]
  setWhom: (keys: readonly string[]) => void
  writing: Drafting
  isWriting: boolean
  setWriting: (is: boolean) => void
  box: ComposerProps['fieldRef'] & object
}

/** The box on top. It is one line until somebody goes into it. */
function NewRule({ props, choices, whom, setWhom, writing, isWriting, setWriting, box }: NewRuleProps) {
  const { known, off } = props
  const { sending, save, looksLike, letGo } = props.useSaving()
  const [isLarge, setLarge] = useState(false)
  const has = writing.drafts[WORDS] !== undefined
  const part = useRef<HTMLElement>(null)
  const shared: ComposerProps = {
    label: 'What should be different?', placeholder: 'For example: Ask me before you add a package',
    whom, onWhom: setWhom, choices, known, writing, sending, looksLike, off, save: 'Add rule', fieldRef: box,
    returnTo: () => part.current?.querySelector<HTMLElement>('.house-begin') ?? null,
    onSave: (words, notAKey) => {
      const { text } = writing.drafts[WORDS] ?? { text: words }
      save(null, { id: 0, words, is_for: whom.map(whomOf), on: true }, notAKey, () => {
        writing.putAway(WORDS, text)
        // It shows right away, also if it is for one agent.
        const [first = EVERY] = whom
        if (first !== EVERY && !whom.includes(props.chosen)) props.onChoose(first)
        setWhom([EVERY])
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
    <section ref={part} className="house-part" aria-label="What should be different?" data-setting="new-rule">
      <div className="house-head">
        <h2>What should be different?</h2>
        <Button look="text" size="small" off={offToWrite(off)} onPress={() => { setLarge(true) }}>Custom instructions…</Button>
      </div>
      {isWriting ? <Composer {...shared} onLarger={() => { setLarge(true) }} autoFocus /> : (
        <MayBeOff className="house-begin" off={offToWrite(off)} onPress={() => { setWriting(true) }}>
          <span>{has ? 'Continue writing…' : 'For example: Ask me before you add a package'}</span>
          <small>For: <b>{whom.length === 1 ? namedOf(whom[0] ?? EVERY, known).name : `${String(whom.length)} choices`}</b></small>
        </MayBeOff>
      )}
      <CustomInstructions {...shared} fieldRef={undefined} isOpen={isLarge} />
    </section>
  )
}

interface RuleProps extends HouseRulesProps {
  rule: HouseRule
  /** Under what it stands here. */
  under: string
  choices: ComposerProps['choices']
  isOpen: boolean
  onOpen: (isOpen: boolean) => void
  onVersions: () => void
}

function Rule({ rule, under, choices, isOpen, onOpen, onVersions, onSwitch, onTrash, known, off, ...of }: RuleProps) {
  const writing = of.useDrafts(draftOf(rule.id))
  const { sending, save, looksLike, letGo } = of.useSaving()
  const [whom, setWhom] = useState<readonly string[]>()
  const line = useRef<HTMLLIElement>(null)
  const first = rule.words.split('\n').find((line) => line.trim() !== '') ?? rule.words
  const isLong = first !== rule.words
  const others = rule.is_for.map(keyOf).filter((key) => key !== under).map((key) => namedOf(key, known).name)
  const has = writing.drafts[WORDS] !== undefined
  if (isOpen) {
    const now = whom ?? rule.is_for.map(keyOf)
    const close = () => {
      setWhom(undefined)
      letGo()
      onOpen(false)
    }
    return (
      <li ref={line} data-key={rule.id} className="house-open">
        <Composer
          label="Edit rule" from={rule.words} whom={now} onWhom={setWhom} {...{ choices, known, writing, sending, looksLike, off }} save="Save" autoFocus
          returnTo={() => line.current?.querySelector<HTMLElement>('.house-rule-words') ?? null}
          onSave={(words, notAKey) => {
            const { text } = writing.drafts[WORDS] ?? { text: words }
            save(rule, { ...rule, words, is_for: now.map(whomOf) }, notAKey, () => {
              writing.putAway(WORDS, text, words)
              close()
            })
          }}
          onCancel={close}
        />
      </li>
    )
  }
  return (
    <li ref={line} data-key={rule.id} className="house-rule" data-off={!rule.on || undefined}>
      <MayBeOff className="house-rule-words" off={offToWrite(off)} aria-label={`Edit rule: ${first}`} onPress={() => { onOpen(true) }}>
        <span className="house-first"><Words>{first}</Words></span>
        {(isLong || others.length > 0 || has) && (
          <small>
            {[
              has && 'Unsaved draft',
              isLong && `${countWords(rule.words).toLocaleString('en-US')} words`,
              others.length > 0 && `Also for ${others.join(', ')}`,
            ].filter((one) => one !== false).join(' · ')}
          </small>
        )}
      </MayBeOff>
      <span className="house-kept"><Icon name="comment" size={15} /> Always in mind</span>
      <Menu label={`More about this rule: ${first}`} width={210} button={<IconButton icon="more" label={`More about this rule: ${first}`} iconSize={18} />}>
        <MenuItem icon="write" off={offToWrite(off)} onAction={() => { onOpen(true) }}>{has ? 'Resume draft' : 'Edit'}</MenuItem>
        <MenuItem icon="undo" onAction={onVersions}>Earlier versions…</MenuItem>
        <MenuRule />
        <MenuItem icon="trash" off={off} onAction={() => { onTrash(rule) }}>Move to Trash</MenuItem>
      </Menu>
      <Switch label={`On: ${first}`} isSelected={rule.on} off={off} onChange={(on) => { onSwitch(rule, on) }}>{''}</Switch>
    </li>
  )
}

/** What a rule said before. Going back makes a new version, so nothing is lost by it. */
function Versions({ rule, useVersions, onClose, off, known, ...of }: HouseRulesProps & { rule: HouseRule; onClose: () => void }) {
  const { versions, problem } = useVersions(rule.id)
  const { sending, save } = of.useSaving()
  return (
    <Dialog title="Earlier versions" sub="Going back adds a new version, so you don’t lose anything." isOpen onClose={onClose} close="Close" width={600}>
      <div className="house-versions">
        <Refused what="Not saved.">{sending.refused ?? problem}</Refused>
        {versions === undefined ? problem === undefined && <p role="status">Loading versions…</p> : (
          <ul>
            {versions.map((one, at) => (
              <li key={one.version}>
                <div className="house-version">
                  <span><Ago at={one.at} />{at === 0 ? ' · Current' : ''}{one.rule.on ? '' : ' · Off'} · {one.rule.is_for.map((whom) => namedOf(keyOf(whom), known).name).join(', ')}</span>
                  {at > 0 && one.rule.words !== rule.words && (
                    <Button size="small" off={off} isPending={sending.isSaving} onPress={() => { save(rule, { ...rule, words: one.rule.words }, true, onClose) }}>Use these words</Button>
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
