import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Flag, ProjectMark } from '../icons/marks.tsx'
import { BothValues } from '../parts/both-values.tsx'
import { Boxes } from '../parts/boxes.tsx'
import { Button } from '../parts/button.tsx'
import { Answer, Choices, Swatches } from '../parts/choices.tsx'
import { ChangedPassages, ChangedRuns } from '../parts/changed-passages.tsx'
import { Dialog } from '../parts/dialog.tsx'
import { Empty } from '../parts/empty.tsx'
import { FieldAsk } from '../parts/field-ask.tsx'
import { Field } from '../parts/field.tsx'
import { Found } from '../parts/found.tsx'
import { Graph } from '../parts/graph.tsx'
import { Keys } from '../parts/keys.tsx'
import { LinksProvider, TextLink } from '../parts/link.tsx'
import { Counted } from '../parts/counted.tsx'
import { LongList, More, RestOf } from '../parts/long-list.tsx'
import { Windowed } from '../parts/windowed.tsx'
import { Passage, Suggested } from '../parts/suggested.tsx'
import { Words as LongWords } from '../parts/long-words.tsx'
import { Menu, MenuItem, MenuLines, MenuSection, SubMenu } from '../parts/menu.tsx'
import { NotSavedList, type NotSavedLine } from '../parts/not-saved.tsx'
import { PageHead } from '../parts/page-head.tsx'
import { Numbers, Opens } from '../parts/numbers.tsx'
import { Picker, type PickerChoice } from '../parts/picker.tsx'
import { Ask, Popup } from '../parts/popup.tsx'
import { Question, type QuestionProps } from '../parts/question.tsx'
import { Refused } from '../parts/refused.tsx'
import { Segments } from '../parts/segments.tsx'
import { Settings, SettingsLine } from '../parts/settings.tsx'
import { Chip, Switch, Tick } from '../parts/tick.tsx'
import { toast, Toasts, type ToastWords } from '../parts/toast.tsx'
import { OnlyYou, Verdict } from '../parts/verdict.tsx'
import { YouWereWriting } from '../parts/you-were-writing.tsx'
import type { AskView } from '../wire/AskView.ts'
import { usualLook, useLook } from '../theme/look.ts'

const nothing = () => undefined

/** For what hangs on something. */
function On({ children }: { children: (anchor: RefObject<HTMLDivElement | null>) => ReactNode }) {
  const anchor = useRef<HTMLDivElement>(null)
  return (
    <>
      <div ref={anchor}>Here</div>
      {children(anchor)}
    </>
  )
}

function Said(words: ToastWords) {
  const [first] = useState(words)
  useEffect(() => toast({ ...first, stays: true }), [first])
  return <Toasts />
}

/** The reason shows while what is off has the focus. */
function Reached({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    box.current?.querySelector('button')?.focus()
  }, [])
  return <div ref={box}>{children}</div>
}

type Words = (text: string) => ReactNode

const menu = (lines: Words, more: Omit<Partial<Parameters<typeof Menu>[0]>, 'button' | 'anchor' | 'isOpen'> = {}) => (
  <On>
    {(anchor) => (
      <Menu {...more} label="A menu" anchor={anchor} isOpen>
        {lines('')}
      </Menu>
    )}
  </On>
)

const picker = (choice: Partial<PickerChoice<string>>, more: Partial<Parameters<typeof Picker<string>>[0]> = {}) => (
  <Picker
    label="Pick"
    none="None"
    choices={[{ id: 'one', name: 'One', ...choice }]}
    {...more}
    {...{ several: false, value: null, onChange: nothing }}
  />
)

const dialog = (more: { sub?: ReactNode; note?: ReactNode; children?: ReactNode; title?: string; actions?: ReactNode }) => (
  <Dialog
    title={more.title ?? 'A dialog'}
    sub={more.sub}
    note={more.note}
    actions={more.actions ?? <Button>Continue</Button>}
    isOpen
    onClose={nothing}
  >
    {more.children ?? <p>Inside</p>}
  </Dialog>
)

const ask = (more: Partial<Parameters<typeof Ask>[0]>) => (
  <On>
    {(anchor) => (
      <Ask title="Move it?" about="TST-14" answers={<Button>Yes</Button>} {...more} anchor={anchor} isOpen onClose={nothing} />
    )}
  </On>
)

// What stands with its field comes from the screen, which sees to those texts itself.
const fieldAsk = (more: { title?: string; about?: string; answers?: ReactNode }) => (
  <On>
    {(anchor) => (
      <FieldAsk title={more.title ?? 'What shows it?'} about={more.about ?? 'A line'} answers={() => more.answers ?? <Button>Tick it</Button>} anchor={anchor} isOpen>
        <Field label="What you saw" hideLabel />
      </FieldAsk>
    )}
  </On>
)

const both = (more: { title?: string; note?: ReactNode; press?: string; sub?: ReactNode }) => {
  const value = { title: 'One', face: <i />, note: 'Now', press: 'Keep it', text: 'One text.', onPress: nothing }
  return (
    <BothValues
      title="Both"
      sub={more.sub}
      isOpen
      onClose={nothing}
      texts={[
        { ...value, ...(more.title !== undefined && { title: more.title }), ...(more.note !== undefined && { note: more.note }), ...(more.press !== undefined && { press: more.press }) },
        { ...value, title: 'Other', press: 'Use mine', text: 'Another text.' },
      ]}
    />
  )
}

const choices = (look: 'cards' | 'lines' | 'steps' | 'beside', more: { name?: string; note?: string; label?: string }) => (
  <Choices
    label={more.label ?? 'Which one?'}
    look={look}
    choices={[{ id: 'one', name: more.name ?? 'One', note: more.note }]}
    value={null}
    onChange={nothing}
  />
)

const notSaved = (more: Partial<NotSavedLine>) => (
  <NotSavedList
    lines={[{ id: 1, what: 'The title of TST-14', says: 'It is too long.', texts: [], onDrop: nothing, ...more }]}
    isOpen
    onClose={nothing}
  />
)

const asked: AskView = {
  id: 12, issue: 'TST-14', crew: 'agent-a', question: 'Which one?', choices: ['One'], pick: null, reason: null, meanwhile: null,
  asked_at: 1_766_000_000_000, answer: null, answered_at: null, reported_by: null, reopened_at: null,
  closed_itself: false,
}
const question = (ask: Partial<AskView>, more: Partial<QuestionProps> = {}) => (
  <Question
    ask={{ ...asked, ...ask }}
    writing={{ drafts: {}, write: nothing, putAway: nothing, throwAway: nothing }}
    sending={{ isSaving: false, refused: undefined }}
    onItsWay={undefined}
    onAnswer={nothing}
    {...more}
  />
)
const verdict = (refused: string | undefined, names = {}) => (
  <Verdict
    issue={{ id: 'TST-14', done_means: [] }}
    finishedAt={1_766_000_000_000}
    writing={{ drafts: {}, write: nothing, putAway: nothing, throwAway: nothing }}
    sending={{ isSaving: false, refused }}
    onItsWay={undefined}
    names={names}
    onAccept={nothing}
    onSendBack={nothing}
  />
)
const settings = (line: ReactNode, more: { intro?: string; foot?: string } = {}) => (
  <Settings label="Settings" {...more}>
    {line}
  </Settings>
)

/** Every place in a part where a text can stand that somebody may have written, each one by
    itself. A test puts words in there for which the browser takes long. The long texts of
    `BothValues` and `NotSavedList` come in parts, and have tests of their own. */
const graph = (more: { name?: string; column?: string; what?: string; asTable?: boolean }) => (
  <Graph
    label="A graph"
    today="2026-12-02"
    days={['2026-12-01', '2026-12-02']}
    lines={[{ id: 'all', name: more.name ?? 'in all', high: [3, 4], says: 4 }]}
    table={[{ id: 'all', name: more.column ?? 'in all', at: [3, 4] }]}
    asTable={more.asTable ?? false}
    height={100}
    unknown={more.what === undefined ? undefined : { before: '2026-12-02', what: more.what }}
    onPick={nothing}
  />
)

const suggested = (text: string, isOpen: boolean) => (
  <ul>
    <Suggested isOpen={isOpen} showsText onOpen={nothing} people={{ owner: 'You', crew: [] }}
      one={{ id: 1, revision: 1, author: text, at: 0, why: text, places: [{ was: '', now: text }], changed: [], sections: [], refused: false, helped: [], replies: [], decided: null, may_decide: true }}
      useDrafts={() => ({ drafts: {}, write: nothing, putAway: nothing, throwAway: nothing })}
      onAnswer={() => Promise.resolve()} onReply={() => Promise.resolve()} />
  </ul>
)

export const places: Record<string, Words> = {
  'Boxes, a choice': (text) => <Boxes label="Boxes" choices={[{ id: 'a', name: text }]} value={null} onChange={nothing} />,
  'Boxes, the first letters': (text) => <Boxes label="Boxes" choices={[{ id: 'a', name: 'One', short: text }]} value={null} onChange={nothing} />,
  'Button': (text) => <Button>{text}</Button>,
  'Button, in pieces': (text) => <Button>Show {text} again</Button>,
  'Button, that leads somewhere': (text) => <Button href="/issue/TST-1">{text}</Button>,
  'Button, why it is off': (text) => <Reached><Button off={text}>Press</Button></Reached>,
  'Button, keys': (text) => <Button keys={text}>Press</Button>,
  'Answer': (text) => <Answer onPress={nothing}>{text}</Answer>,
  'Answer, note': (text) => <Answer onPress={nothing} note={text}>Yes</Answer>,
  'Answer, pick': (text) => <Answer onPress={nothing} pick={text}>Yes</Answer>,
  'Choices, question': (text) => choices('cards', { label: text }),
  'Choices, name': (text) => choices('cards', { name: text }),
  'Choices, note': (text) => choices('cards', { note: text }),
  'Choices as lines, name': (text) => choices('lines', { name: text }),
  'Choices as steps, name': (text) => choices('steps', { name: text }),
  'Choices as steps, note': (text) => choices('steps', { note: text }),
  'Choices as lines, note': (text) => choices('lines', { note: text }),
  'Choices beside each other, question': (text) => choices('beside', { label: text }),
  'Choices beside each other, name': (text) => choices('beside', { name: text }),
  'Choices beside each other, note': (text) => choices('beside', { note: text }),
  'Swatches, label': (text) => (
    <Swatches label={text} choices={[{ id: 'one', name: 'One', show: <ProjectMark color={null} size={22} /> }]} value="one" onChange={nothing} />
  ),
  'Swatches, name': (text) => (
    <Swatches label="Mark" showName choices={[{ id: 'one', name: text, show: <ProjectMark color={null} size={22} /> }]} value="one" onChange={nothing} />
  ),
  'BothValues, title of a text': (text) => both({ title: text }),
  'BothValues, note of a text': (text) => both({ note: text }),
  'BothValues, button of a text': (text) => both({ press: text }),
  'BothValues, below the title': (text) => both({ sub: text }),
  'Dialog, title': (text) => dialog({ title: text }),
  'Dialog, below the title': (text) => dialog({ sub: text }),
  'Dialog, note': (text) => dialog({ note: text }),
  'Dialog, actions': (text) => dialog({ actions: text }),
  'Dialog, inside': (text) => dialog({ children: text }),
  'Dialog without a title, inside': (text) => (
    <Dialog label="A dialog" close={null} isOpen onClose={nothing}>
      {text}
    </Dialog>
  ),
  'Empty, title': (text) => <Empty icon="pr" title={text} />,
  'Empty, words': (text) => <Empty icon="pr" title="Nothing">{text}</Empty>,
  'Empty, note': (text) => <Empty icon="pr" title="Nothing" note={text} />,
  'Empty, actions': (text) => <Empty icon="pr" title="Nothing" actions={text} />,
  'Empty, small, title': (text) => <Empty title={text} />,
  'Empty, small, words': (text) => <Empty title="Nothing">{text}</Empty>,
  'Empty, small, actions': (text) => <Empty title="Nothing" actions={text} />,
  'Field, label': (text) => <Field label={text} />,
  'Field, hint': (text) => <Field label="Name" hint={text} />,
  'Field, error': (text) => <Field label="Name" error={text} />,
  'Field, at its end': (text) => <Field label="Name" end={text} />,
  'Flag': (text) => <Flag kind="stuck">{text}</Flag>,
  'Found': (text) => <Found words="a">{text}</Found>,
  'Graph, the name of a line': (text) => graph({ name: text }),
  'Graph, what isn’t known': (text) => graph({ what: text }),
  'Graph as a table, a column': (text) => graph({ column: text, asTable: true }),
  'Suggested': (text) => suggested(text, true),
  'Suggested, closed': (text) => suggested(text, false),
  'ChangedRuns': (text) => <p><ChangedRuns runs={[{ text, kind: 'new' }]} /></p>,
  'ChangedPassages': (text) => <ChangedPassages places={[{ line: 0, was: null, now: text }]} />,
  'Passage': (text) => <Passage was="" now={text} />,
  'Keys': (text) => <Keys press={[text]} />,
  'LongList': (text) => <LongList label="Lines" rows={[text]} problem={text}>{() => <RestOf names={[text]} />}</LongList>,
  'Counted': (text) => <Counted label="Lines" count={1} preview={text}><More onPress={nothing} /></Counted>,
  'Windowed': (text) => <Windowed label="Lines" place="sample" rows={[text]} className="practice-lines" height={60} keyOf={() => 'one'} textOf={(line) => line}>{(line) => <LongWords>{line}</LongWords>}</Windowed>,
  'MenuItem': (text) => menu(() => <MenuItem>{text}</MenuItem>),
  'MenuItem, note': (text) => menu(() => <MenuItem note={text}>One</MenuItem>),
  'MenuItem, right': (text) => menu(() => <MenuItem right={text}>One</MenuItem>),
  'MenuItem, why it is off': (text) => menu(() => <MenuItem off={text}>One</MenuItem>),
  'MenuSection, title': (text) => menu(() => <MenuSection title={text}><MenuItem>One</MenuItem></MenuSection>),
  'SubMenu': (text) => menu(() => <SubMenu label={text}><MenuItem>One</MenuItem></SubMenu>),
  'SubMenu, note': (text) => menu(() => <SubMenu label="More" note={text}><MenuItem>One</MenuItem></SubMenu>),
  'Menu, head': (text) => menu(() => <MenuItem>One</MenuItem>, { head: text }),
  'Menu, foot': (text) => menu(() => <MenuItem>One</MenuItem>, { foot: text }),
  'Menu, beside the search': (text) => menu(() => <MenuItem>One</MenuItem>, { search: 'Find one', searchNote: text }),
  'Menu, no line': (text) => menu(() => [], { nothing: text }),
  'MenuLines': (text) => <MenuLines label="All" onClose={nothing}><MenuItem>{text}</MenuItem></MenuLines>,
  'Numbers, a column': (text) => <Numbers label="Numbers" heads={[{ name: text }]}><tr><td>1</td></tr></Numbers>,
  'Opens': (text) => <Opens label="Show the issues" onPress={nothing}>{text}</Opens>,
  'Picker, label': (text) => picker({}, { look: 'field', showLabel: true, label: text }),
  'Picker, what is picked': (text) => (
    <Picker label="Pick" none="None" choices={[{ id: 'one', name: text }]} value="one" onChange={nothing} />
  ),
  'Picker, what it says instead': (text) => (
    <Picker label="Pick" none="None" says={text} choices={[{ id: 'one', name: 'One' }]} value="one" onChange={nothing} />
  ),
  'NotSavedList, what it is': (text) => notSaved({ what: text }),
  'NotSavedList, why': (text) => notSaved({ says: text }),
  'NotSavedList, the name of a text': (text) =>
    notSaved({ texts: [{ name: text, text: 'One' }, { name: 'title', text: 'Two' }] }),
  'Picker, nothing picked': (text) => picker({}, { none: text }),
  'Picker, name': (text) => picker({ name: text }, { isOpen: true }),
  'Picker, note': (text) => picker({ note: text }, { isOpen: true }),
  'Picker, right': (text) => picker({ right: text }, { isOpen: true }),
  'Picker, group': (text) => picker({ group: text }, { isOpen: true }),
  'Picker, foot': (text) => picker({}, { isOpen: true, foot: text }),
  'Picker, hint': (text) => picker({}, { look: 'field', hint: text }),
  'Picker, error': (text) => picker({}, { look: 'field', error: text }),
  'Popup': (text) => <On>{(anchor) => <Popup label="More" anchor={anchor} isOpen>{text}</Popup>}</On>,
  'Ask, title': (text) => ask({ title: text }),
  'Ask, what it is about': (text) => ask({ about: text }),
  'Ask, note': (text) => ask({ note: text }),
  'Ask, before the title': (text) => ask({ lead: text }),
  'Ask, answers': (text) => ask({ answers: text }),
  'Ask, words': (text) => ask({ children: text }),
  'FieldAsk, title': (text) => fieldAsk({ title: text }),
  'FieldAsk, what it is about': (text) => fieldAsk({ about: text }),
  'FieldAsk, answers': (text) => fieldAsk({ answers: text }),
  'PageHead, title': (text) => <PageHead title={text} />,
  'PageHead, the page before': (text) => <PageHead title="Usage" behind={{ name: text, href: '#before' }} />,
  'PageHead, a page': (text) => <PageHead title="Usage" tabs={[{ id: 'one', name: text, href: '#one' }]} page="one" />,
  'PageHead, at the right': (text) => <PageHead title="Usage">{text}</PageHead>,
  'Question, what is asked': (text) => question({ question: text }),
  'Question, who asks': (text) => question({ crew: text }),
  'Question, a choice': (text) => question({ choices: [text] }),
  'Question, why a choice': (text) => question({ choices: [`One\n${text}`] }),
  'Question, what its agent would choose': (text) => question({ choices: [], pick: text }),
  'Question, meanwhile': (text) => question({ meanwhile: text }),
  'Question, the answer so far': (text) => question({}, { was: text }),
  'Question, about': (text) => question({}, { about: text }),
  'Question, why it was not sent': (text) => question({}, { sending: { isSaving: false, refused: text } }),
  'Question, own words on their way': (text) => question({}, { onItsWay: { answer: text } }),
  'Refused': (text) => <Refused>{text}</Refused>,
  'Settings, what it is for': (text) => settings(<SettingsLine name="One" />, { intro: text }),
  'Settings, foot': (text) => settings(<SettingsLine name="One" />, { foot: text }),
  'SettingsLine, name': (text) => settings(<SettingsLine name={text} />),
  'SettingsLine, beside its name': (text) => settings(<SettingsLine name="One" beside={text} />),
  'SettingsLine, how it is': (text) => settings(<SettingsLine name="One" state={text} />),
  'SettingsLine, words': (text) => settings(<SettingsLine name="One">{text}</SettingsLine>),
  'SettingsLine, what to do': (text) => settings(<SettingsLine name="One" action={text} />),
  'Segments': (text) => <Segments label="View" choices={[{ id: 'one', name: text }]} value="one" onChange={nothing} />,
  'TextLink': (text) => <TextLink href="/issue/TST-1">{text}</TextLink>,
  'TextLink, to the internet': (text) => <TextLink href="https://example.com/">{text}</TextLink>,
  'TextLink, that can’t lead there': (text) => <TextLink href="nowhere">{text}</TextLink>,
  'Tick': (text) => <Tick label={text} />,
  'OnlyYou, who checked': (text) => <OnlyYou issue={{ owner_accepts: true, own_proof_level: null, waiting_check_by: text }} />,
  'Verdict, why it was not sent': (text) => verdict(text),
  'Verdict, the name of a status': (text) => verdict(undefined, { done: text }),
  'YouWereWriting, where': (text) => <YouWereWriting drafts={{ one: { from: '', text: 'Words' } }} write={nothing} throwAway={nothing} gone={() => text} />,
  'YouWereWriting, the words': (text) => <YouWereWriting drafts={{ one: { from: '', text } }} write={nothing} throwAway={nothing} gone={() => 'in a line'} />,
  'Switch': (text) => <Switch label={text} />,
  'Switch, beside it': (text) => <Switch label="Pause">{text}</Switch>,
  'Chip': (text) => <Chip isOn onChange={nothing}>{text}</Chip>,
  'Toasts': (text) => <Said text={text} />,
  'Toasts, note': (text) => <Said text="It is done" note={text} />,
  'Toasts, button': (text) => <Said text="It is done" action={{ name: text, onPress: nothing }} />,
}

interface Shown {
  place: string
  texts: string[]
}

/** The same part once for each text, with the text in one place: `gallery.html?only=parts`, and
    then the event `gallery-place` with the name of the place and the texts. `main` names all
    places. */
export function AnyParts() {
  useLook(usualLook)
  const [shown, setShown] = useState<Shown | null>(null)
  useEffect(() => {
    const onPlace = (event: Event) => {
      setShown((event as CustomEvent<Shown | null>).detail)
    }
    window.addEventListener('gallery-place', onPlace)
    return () => {
      window.removeEventListener('gallery-place', onPlace)
    }
  }, [])
  return (
    <LinksProvider openLink={nothing} issue={nothing}>
      <h1>Gallery</h1>
      <main tabIndex={-1} style={{ width: 300 }} data-places={JSON.stringify(Object.keys(places))}>
        {shown?.texts.map((text, i) => (
          <div key={`${shown.place} ${String(i)}`}>{places[shown.place]?.(text)}</div>
        ))}
      </main>
    </LinksProvider>
  )
}
