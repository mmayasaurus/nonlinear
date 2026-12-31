import type { ChatAccount } from '../screens/chats/words.ts'
import type { BigStart, MacModelSetup, MoreOfChat, MoreOfModels } from '../screens/chats/not-in-wire.ts'
import type { GoingAlong } from '../screens/chats/props.ts'
import type { AccountView } from '../wire/AccountView.ts'
import type { ChatPage } from '../wire/ChatPage.ts'
import type { ChatPlace } from '../wire/ChatPlace.ts'
import type { ChatSaid } from '../wire/ChatSaid.ts'
import type { ChatSetting } from '../wire/ChatSetting.ts'
import type { ChatState } from '../wire/ChatState.ts'
import type { LimitView } from '../wire/LimitView.ts'
import type { ModelView } from '../wire/ModelView.ts'
import type { Tuning } from '../wire/Tuning.ts'

// Made-up accounts, models and chats, as the server would give them.

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const now = Date.now()

const limit = (name: string, used: number, full_again: number | null = now + 3 * DAY): LimitView => ({ name, used, full_again, runs_out: null })
const account = (label: string, program: AccountView['program'], limits: LimitView[] | null, some: Partial<AccountView> = {}): ChatAccount => ({
  account: {
    id: null, label, program, family: label.split(',')[0] ?? label, signed_in: 'plan', installed: true, version: null, own_folder: false,
    own_key: false, guide: null, at_work: [], held: null, sign_out_warning: null, ...some,
  },
  limits: limits && { at: now, limits },
})
export const accounts: readonly ChatAccount[] = [
  account('Claude, account 1', 'claude', [limit('5 hours', 12), limit('This week, all models', 62)]),
  account('Claude, account 2', 'claude', null, { id: 2, own_folder: true }),
  account('Codex', 'codex', [limit('This week', 91)]),
  account('Work plan', 'codex', null, { id: 3, own_folder: true, signed_in: 'no' }),
]

const on = (program: AccountView['program'], id: number | null = null): ChatPlace => ({ account: { program, account: id } })
const mac = (model: number): ChatPlace => ({ mac: { model } })
const steps = (...labels: string[]) => labels.map((label) => ({ value: label.toLowerCase().replaceAll(' ', '_'), label }))
const effort = (usual: string, ...labels: string[]): ChatSetting => ({ steps: { name: 'effort', label: 'Effort', steps: steps(...labels), usual } })
const number = (name: string, label: string, says: string, from: number, to: number, usual: number): ChatSetting => ({ number: { name, label, says, from, to, usual } })
const words = (name: string, label: string, says: string): ChatSetting => ({ words: { name, label, says, usual: '' } })
const switched = (name: string, label: string, says: string, isOn = false): ChatSetting => ({ switch: { name, label, says, on: isOn } })
const pick = (name: string, label: string, says: string, usual: string, ...labels: string[]): ChatSetting => ({ pick: { name, label, says, choices: steps(...labels), usual } })

const claude = [effort('high', 'Low', 'Medium', 'High', 'Extra high', 'Max'), switched('fast_mode', 'Fast mode', 'Answers sooner.'), switched('credits', 'Paid credits', 'It goes on with them once your plan is used up.')]
const own = [
  pick('thinks', 'Reasoning effort', 'Thinking makes better answers, and slower ones.', 'a_little', 'Off', 'A little', 'Long'),
  number('temperature', 'Temperature', 'At 0, the model always chooses the most likely token.', 0, 2, 0.7),
  number('top_p', 'Top P', 'At 1, all tokens are eligible.', 0, 1, 0.95),
  number('top_k', 'Top K', 'Number of top choices to consider. Use 0 for no limit.', 0, 200, 64),
  number('min_p', 'Min P', 'Minimum probability relative to the top choice. Use 0 to allow all tokens.', 0, 1, 0.05),
  number('repeats', 'Repetition penalty', 'Use 1 for no penalty.', 0.9, 1.4, 1.05),
  number('subjects', 'Presence penalty', 'Values above 0 discourage tokens already used.', -2, 2, 0),
  number('answer', 'Reply limit', 'In tokens. Leave blank to let the model finish.', 0, 32_000, 32_000),
  words('seed', 'Random seed', 'Enter a number for repeatable results.'),
  words('stop', 'Stops at', 'Enter up to 4 stop sequences, one per line.'),
  words('else', 'Other Splash options', 'name = value'),
]
const model = (id: number, name: string, place: ChatPlace, can: ChatSetting[], note: string | null = null): ModelView => ({ id, name, place, can, usual: {}, note })
export const models: readonly ModelView[] = [
  model(1, 'Opus 5.6', on('claude'), claude),
  model(2, 'Sonnet 5.6', on('claude'), [...claude, pick('tone', 'Tone', '', 'plain', 'Plain', 'Warm', 'Brief', 'Playful')]),
  model(3, 'Opus 5.6', on('claude', 2), claude),
  // Somebody made a paid switch usual, outside of these pages.
  { ...model(4, 'Sonnet 5.6', on('claude', 2), claude), usual: { effort: 'low', fast_mode: true } },
  model(5, 'GPT-6.3-Astra', on('codex'), [
    effort('medium', 'Low', 'Medium', 'High', 'Extra high'),
    switched('fast', 'Fast', 'Twice as fast. Uses more of your plan.'),
    pick('answers', 'Answers', '', 'normal', 'Short', 'Normal', 'Long'),
  ], 'It has one tool that tells the time, and no other.'),
  model(6, 'Gemma 27B', mac(1), own),
  model(7, 'Qwen 32B', mac(2), own.slice(0, 2)),
  model(8, 'Qwen 80B', mac(3), [number('temperature', 'Temperature', 'At 0, the model always chooses the most likely token.', 0, 2, 0.7)]),
  model(9, 'Qwen 480B', mac(4), [number('temperature', 'Temperature', 'At 0, the model always chooses the most likely token.', 0, 2, 0.7)]),
]

export const more: MoreOfModels = {
  1: { money: ['fast_mode', 'credits'], pictures: true },
  2: { money: ['fast_mode', 'credits'], pictures: true },
  3: { money: ['fast_mode', 'credits'], pictures: true },
  4: { money: ['fast_mode', 'credits'], pictures: true },
  5: { money: [], pictures: true },
  6: {
    runs: { is: 'shut_in' }, note: 'Splash · Running', pictures: false,
    sets: [
      { id: 'careful', name: 'Careful', tuning: { temperature: 0.2, top_p: 0.8 } },
      { id: 'normal', name: 'Normal', tuning: { temperature: 0.7, top_p: 0.95 } },
      { id: 'imaginative', name: 'Imaginative', tuning: { temperature: 1.2, top_p: 0.95 } },
    ],
  },
  7: { runs: { is: 'in_program', program: 'Ollama' }, note: 'Ollama · Loaded', pictures: false },
  8: { runs: { is: 'on_computer', computer: 'gpu-box' }, note: 'vLLM · 128K tokens', pictures: false },
  9: { runs: { is: 'at_company', company: 'Ollama' } },
}
/** The same while that computer doesn't answer. */
export const away: MoreOfModels = {
  ...more,
  8: { ...more[8], runs: { is: 'on_computer', computer: 'gpu-box', away: now - 14 * MINUTE } },
}

let ids = 0
const said = (by: ChatSaid['by'], text: string, some: Partial<ChatSaid> = {}): ChatSaid => ({
  id: ++ids, by, words: text, files: [], state: 'whole', model: null, at: now - 5 * MINUTE, ...some,
})
const you = (text: string, some?: Partial<ChatSaid>) => said('owner', text, some)
const it = (text: string, some?: Partial<ChatSaid>) => said('model', text, some)

export interface Sample {
  page: ChatPage
  files?: GoingAlong[]
  typed?: string
  moreOfChat?: MoreOfChat
  isAway?: boolean
}
const chat = (
  id: number, name: string, of: number, all: ChatSaid[],
  { state = 'quiet', tuning = {}, limit: reading = null, isMore = false, used = 0, ...rest }: Partial<Omit<Sample, 'page'>> & { state?: ChatState; tuning?: Tuning; limit?: LimitView | null; isMore?: boolean; used?: number } = {},
): Sample => {
  const { place, name: called } = models.find((one) => one.id === of) ?? { place: mac(99), name: 'A model that has gone' }
  return {
    page: { chat: { id, name, place, model: called, used_at: now - used, state, found: null, has_open_ask: false }, tuning, instructions: '', said: all, more: isMore, limit: reading },
    ...rest,
  }
}

const code = [
  'Three things, and then you are **done**:', '', '1. Look at the claims.', '2. Run `cargo test`.', '3. Read what it says.', '',
  '```rust', 'fn claims() -> usize {', '    // Only one may win.', '    1', '}', '```', '', '| Who | Won |', '|---|---|', '| agent-a | yes |', '| agent-b | no |', '',
  '<img src="https://example.com/a.png"> is only text, and so is ![a picture](https://example.com/b.png).',
].join('\n')
const names = 'Moss Hour, Wet Slate, Pine Smoke, Bottle Glass, Old Ivy, Fern Shade, Juniper, '
const green = 'Ten names for a dark green yarn, please. Nothing with “forest”.'

/** By the name in the address: `#chats/second`. */
export const samples: Readonly<Record<string, Sample>> = {
  second: chat(1, 'A second opinion', 5, [
    you('Is it better if the first agent wins, or the one that is faster at such work?'),
    it('The first one. It’s the only rule that everybody can check afterwards. “Faster” changes from day to day, so two agents could both believe that they won.'),
    you('And if the first one stops answering?'),
    it('Then its claim should run out by itself, and the next one gets it.'),
  ], { tuning: { fast: true }, limit: limit('This week', 91) }),
  writes: chat(2, 'Names for wool colors', 6, [you(green), it(names, { state: 'coming' })], { state: 'writes', tuning: { temperature: 1.2 } }),
  code: chat(3, 'How a claim is tested', 1, [you('How do I test a claim?'), it(code)], { used: 2 * HOUR }),
  old: chat(4, 'A long talk about colors', 1, Array.from({ length: 14 }, (_, i) =>
    i % 2 === 0 ? you(`Question ${String(i / 2 + 1)}: which color is that?`) : it(`Answer ${String((i + 1) / 2)}. That is a green, and quite a dark one. In gray it looks nearly like the red beside it, so give it a dash as well.`)), { isMore: true, used: DAY }),
  runs: chat(5, 'How a claim runs out', 5, [
    you('How does a claim run out? Tell me as if I had never seen one.'),
    it('A claim is a note that says “I have this”. Like a book from the library, it has a last day. As long as the agent is heard from, that day moves on. When nothing has been heard for', { state: 'stopped' }),
  ], { used: 2 * DAY }),
  letter: chat(6, 'Thank-you letter', 4, [it('Here is a shorter one, with the scarf in the first line.')], {
    state: { waits: { limit: { until: now + 3 * DAY } } }, limit: limit('This week, all models', 100), typed: 'Warmer, please. She knitted it herself.', tuning: { effort: 'low' }, used: DAY,
  }),
  phone: chat(7, 'Colors for the phone', 5, [it('Then keep the ground a little gray. On a phone in the sun, pure white is tiring.')], { state: { waits: 'sign_in' }, used: 5 * DAY }),
  stuck: chat(8, 'Warm grays', 6, [you('Now ten for a warm gray.', { state: 'waits' })], {
    state: { waits: { problem: 'Not enough memory is free. 3 agents are building and testing right now.' } }, tuning: { temperature: 1.2 }, used: 6 * DAY,
  }),
  missing: chat(9, 'Without its program', 5, [it('Yes.')], { state: { waits: 'no_program' }, used: 7 * DAY }),
  failed: chat(10, 'One that failed', 1, [you('And now all of it?'), it('It begins with', { state: { failed: 'The reply is too long. Ask for a shorter reply.' } })], { used: 8 * DAY }),
  unsent: chat(11, 'One that wasn’t sent', 1, [it('Good.'), you('Then the next one, please.', { state: 'waits' })], { used: 9 * DAY }),
  starts: chat(12, 'Names for yarns', 6, [you(green, { state: 'waits' })], { state: 'starts', moreOfChat: { startTook: 25 }, tuning: { temperature: 1.2 }, used: 10 * DAY }),
  checklist: chat(13, 'Release checklist', 8, [
    you('Turn these notes into a short release checklist for Friday.'),
    it('1. Run the full test suite and confirm zero warnings.\n2. Check that backups restore cleanly on a fresh copy.\n3. Read the changelog once aloud to catch any jargon.'),
    you('Add one line for the Mac’s Local Network permission.'),
    it('4. Try connecting to a home computer once and confirm the Local Network prompt shows our wording.'),
  ], { used: 11 * DAY }),
  notes: chat(14, 'Release notes', 8, [
    you('Can you look over these two lines for the update notice? “Nonlinear now syncs automatically with your other computers. No setup needed.”'),
    it('“Updates by itself” reads more warmly than “syncs automatically”. The second line isn’t quite true either, because you still add each computer once.'),
  ], { isAway: true, typed: 'Rewrite both lines so they are short and honest.', used: 12 * DAY }),
  line: chat(15, 'Error wording', 8, [you('Rewrite these three error sentences in plain English.', { state: 'waits' })], {
    state: 'starts', moreOfChat: { line: { computer: 'gpu-box', before: 0, busy: 4 } }, used: 13 * DAY,
  }),
  charts: chat(16, 'Colors for charts', 5, [
    you('Why are two of these lines so hard to tell apart?', { files: [{ id: 1, name: 'chart.png', size: 48_000 }] }),
    it('They have nearly the same lightness. Make one much darker, and give it a dash. Then they stay apart in gray too, and for somebody who doesn’t see red and green.'),
  ], {
    typed: 'And like this?', used: 14 * DAY,
    files: [
      { key: 'a', name: 'chart-2.png', size: 52_000, isPicture: true, state: 'here' },
      { key: 'b', name: 'numbers.csv', size: 4_100, isPicture: false, state: 'here' },
    ],
  }),
  yarn: chat(17, 'Which name fits', 6, [you(green, { files: [{ id: 2, name: 'notes.txt', size: 900 }] }), it(`${names}Deep Kale, Rain Barrel, Cellar Door.`)], {
    typed: 'Which of them fits this one?', used: 15 * DAY, files: [{ key: 'a', name: 'yarn.jpg', size: 820_000, isPicture: true, state: 'here' }],
  }),
  money: chat(18, 'What the cloud costs', 9, [
    said('note', "This chat continued from Nonlinear's copy."), it('By use, and not by the month.'),
  ], { used: 16 * DAY }),
  gone: chat(19, 'With a model that has gone', 0, [it('I was here.')], { used: 17 * DAY }),
  paid: chat(23, 'With a paid switch on', 0, [it('I was here, too.')], { tuning: { effort: 'high', fast_mode: true }, used: 21 * DAY }),
  short: chat(24, 'Only the end of it', 1, [you('And this one?'), it('That one, too.')], { isMore: true, used: 22 * DAY }),
  fresh: chat(20, '', 1, [], { used: 18 * DAY }),
  long: chat(21, 'A name that is so long that no head of any chat has room for all of it, not even in the widest window that anybody has', 5, [
    you('Donaudampfschifffahrtsgesellschaftskapitänswitwenpensionsauszahlungsstelle'.repeat(3)), it(`See ${'https://example.com/'.padEnd(200, 'abcdefghij')} for more.`),
  ], { used: 19 * DAY }),
  slow: chat(22, 'Files on their way', 5, [it('Send me what you have.')], {
    typed: 'What is in them?', used: 20 * DAY,
    files: [
      { key: 'a', name: 'notes.txt', size: 4_100, isPicture: false, state: 'here' },
      { key: 'b', name: 'film.mov', size: 21_000_000, isPicture: false, state: 'sending' },
      { key: 'c', name: 'plan.pdf', size: 31_000_000, isPicture: false, state: { refused: 'It is larger than 25 MB.' } },
    ],
  }),
  basics: chat(101, 'Chat basics', 5, [
    you('What did we try yesterday?', { at: now - 2 * DAY - 80_000 }),
    it(code, { at: now - 2 * DAY - 80_000 }),
    you('Earlier words. '.repeat(1600) + 'Needle in a long message.', { at: now - 80_000 }),
    it('Here is what worked.', { at: now - 80_000 }),
  ]),
}

export const picture =
  'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="250" height="140"%3E%3Cpath d="M22 14v106h212M24 104c40-6 60-40 100-44s70-22 108-40M24 70c50 8 90-6 208 14" fill="none" stroke="gray" stroke-width="2.5"/%3E%3C/svg%3E'

export const setup: MacModelSetup = {
  name: 'Gemma 27B',
  runningFor: 2,
  wouldWait: ['Names for wool colors', 'Warm grays'],
  always: 'it answers on this Mac only, has no internet, and nobody gets in without Nonlinear’s own key.',
  values: { mind: 48_000 },
  groups: [
    {
      title: 'Memory',
      settings: [
        number('mind', 'Context size', 'In tokens. Larger sizes use more memory.', 0, 96_000, 32_000),
        number('most', 'Memory limit, in GB', 'Of this Mac’s 64 GB, so that builds have room', 1, 48, 28),
        pick('sleeps', 'Release memory after', 'How long to keep the model in memory while idle.', '10_minutes_without_a_word', '10 minutes without a word', '1 hour without a word', 'Never'),
      ],
    },
    {
      title: 'What it can do',
      settings: [
        switched('pictures', 'Looks at pictures', 'Pictures take more memory'),
        pick('helper', 'Helper model', 'A small one that guesses ahead, so it answers faster', 'the_one_it_came_with', 'The one it came with', 'None at all, only this one'),
      ],
    },
    { title: 'Speed', settings: [words('else', 'Other Splash options', '--option value')] },
  ],
}

export const big: BigStart = {
  model: 'Qwen 80B', program: 'Splash', memory: 64, free: 18, onDisk: 45, held: { program: 'Ollama', model: 'Qwen 32B', memory: 20 },
  agents: ['agent-a', 'agent-b', 'agent-c'], stops: 'Gemma 27B',
}
