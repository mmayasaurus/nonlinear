import { expect, test } from 'vitest'
import { articleById, articles } from '../../guide/articles.ts'
import { named } from '../../guide/names.ts'
import { settingById, teamSettingById } from '../settings/table.ts'
import {
  isPastedFromOtherChat,
  matchTipRule,
  ownWordsOnly,
  recordOpening,
  TIP_ACTIONS,
  TIP_RULES,
  tipCatalog,
  tipForSentMessage,
  type SentMessage,
  type TipRule,
} from './tips.ts'

test('every tip in the catalog has an existing article, setting, screen or action', () => {
  const catalog = tipCatalog(articles)
  expect(catalog.map(({ rule }) => rule)).toEqual([...TIP_RULES])
  for (const tip of catalog) {
    expect(articleById(tip.article), tip.rule).toBeDefined()
    expect(tip.says.trim(), tip.rule).not.toBe('')
    expect(tip.says, tip.rule).not.toContain('!')
    const targets = [tip.setting, tip.screen, tip.action].filter((v) => v !== undefined)
    expect(targets, tip.rule).toHaveLength(1)
    if (tip.setting !== undefined) {
      expect(settingById(tip.setting) ?? teamSettingById(tip.setting), tip.setting).toBeDefined()
    }
    if (tip.screen !== undefined) {
      expect(named({ screen: tip.screen }, {}), tip.screen).toBeDefined()
    }
    if (tip.action !== undefined) {
      expect(TIP_ACTIONS, tip.action).toContain(tip.action)
    }
  }
})

// At least 10 positive sentences and 10 look-alike negatives for every text-matched tip.
const cases: Record<Exclude<TipRule, 'rules'>, { yes: SentMessage[]; no: SentMessage[] }> = {
  'long-chat': {
    yes: [
      { text: 'Write a handoff for the next agent.' },
      { text: 'Can you summarize where we are so I can start a new chat?' },
      { text: 'Please draft a handoff note before we switch to a fresh session.' },
      { text: 'Give me a handoff summary I can paste into another chat.' },
      { text: 'This conversation is getting too long, can you summarize where we are?' },
      { text: 'Could you prepare a handoff doc for the next agent?' },
      { text: 'Write up a recap so I can open a clean conversation.' },
      { text: 'Let me start a fresh chat — can you summarize what we decided so far?' },
      { text: 'Make a handoff prompt to give to another agent.' },
      { text: 'Our context is getting full; write a quick summary to carry over.' },
      { text: 'Can you condense our notes to pass to a fresh session?' },
    ],
    no: [
      { text: 'Hand off the file to the parser.' },
      { text: 'Can you summarize the diff in claims.rs?' },
      { text: 'Summarize where we are in the sprint for the team.' },
      { text: 'The handoff between threads causes a race condition.' },
      { text: 'Check how TCP handoff works on iOS.' },
      { text: 'Start a new chat component in the sidebar.' },
      { text: 'We need a fresh session cookie after sign-in.' },
      { text: 'Fix the handoff latency bug in the router.' },
      { text: 'Clear the context cache before running the benchmark.' },
      { text: 'Write a summary of this article in three bullet points.' },
      { text: 'Hand off control to the worker thread once the buffer fills.' },
    ],
  },
  opinions: {
    yes: [
      { text: 'What do you think of this?\n\nHere is a detailed architectural plan from the first chat with trade-offs and risks.', pasted: ['Here is a detailed architectural plan from the first chat with trade-offs and risks.'], pastedFromOtherChat: true },
      { text: 'Here is a long answer copied straight from another chat explaining why locks fail.', pasted: ['Here is a long answer copied straight from another chat explaining why locks fail.'], pastedFromOtherChat: true },
      { text: 'Another model said this, what do you think?\n\nUse an event log and rebuild the index asynchronously on startup so reads never block.', pasted: ['Use an event log and rebuild the index asynchronously on startup so reads never block.'] },
      { text: 'Can you compare what another AI suggested with your plan?\n\nSplit the migration into two phases with a shadow table and dual writes for safety.', pasted: ['Split the migration into two phases with a shadow table and dual writes for safety.'] },
      { text: 'Here’s what the other chat answered, do you agree?\n\nWe should debounce the file watcher by 250ms and batch updates per directory.', pasted: ['We should debounce the file watcher by 250ms and batch updates per directory.'] },
      { text: 'I want a second opinion on the other model’s take.\n\nKeep state in SQLite WAL mode and let every reader open its own connection.', pasted: ['Keep state in SQLite WAL mode and let every reader open its own connection.'] },
      { text: 'A different model replied with this approach:\n\nUse a ring buffer in shared memory instead of piping JSON lines over stdio.', pasted: ['Use a ring buffer in shared memory instead of piping JSON lines over stdio.'] },
      { text: 'Sanity-check what another assistant wrote here:\n\nSwitch the parser to streaming chunks so large payloads never sit in memory.', pasted: ['Switch the parser to streaming chunks so large payloads never sit in memory.'] },
      { text: 'This is what another agent proposed—please weigh in:\n\nStore preferences as individual rows rather than one JSON blob per user.', pasted: ['Store preferences as individual rows rather than one JSON blob per user.'] },
      { text: 'Do you agree with the other AI’s answer?\n\nPrefer optimistic concurrency checks over long-lived locks across network hops.', pasted: ['Prefer optimistic concurrency checks over long-lived locks across network hops.'] },
    ],
    no: [
      { text: 'What do you think another model would say about this?' },
      { text: 'Compare how another model handles long prompts.' },
      { text: 'Here is the stack trace I got:\n\nTypeError: Cannot read properties of undefined (reading map) at renderList.tsx:42', pasted: ['TypeError: Cannot read properties of undefined (reading map) at renderList.tsx:42'] },
      { text: 'Another chat component said invalid token in the test output.' },
      { text: 'Look at this config file:\n\nserver:\n  host: 127.0.0.1\n  port: 8080\n  timeout_ms: 5000\n  retries: 3', pasted: ['server:\n  host: 127.0.0.1\n  port: 8080\n  timeout_ms: 5000\n  retries: 3'] },
      { text: 'Please check this short phrase: ok', pasted: ['ok'] },
      { text: 'Here is what the compiler said:\n\nerror[E0382]: borrow of moved value: `store` in crates/core/src/prefs.rs:142', pasted: ['error[E0382]: borrow of moved value: `store` in crates/core/src/prefs.rs:142'] },
      { text: 'Can you summarize this pasted email from a customer?\n\nHi team, we tried upgrading yesterday and hit a timeout during backup.', pasted: ['Hi team, we tried upgrading yesterday and hit a timeout during backup.'] },
      { text: 'Another model in the database schema has a foreign key to users.' },
      { text: 'Here is a reply from this same chat.', pasted: ['Here is a reply from this same chat.'], pastedFromOtherChat: false },
    ],
  },
  schedules: {
    yes: [
      { text: 'Every morning check if any tests failed overnight.' },
      { text: 'Can you run a dependency audit every Monday?' },
      { text: 'Every week summarize the open bugs in Triage.' },
      { text: 'Please check stale pull requests every Friday at 9am.' },
      { text: 'Could you scan for outdated docs every month?' },
      { text: 'Every weekday morning, review the new issues and flag blockers.' },
      { text: 'Remind me to clean up merged branches every Friday.' },
      { text: 'Check the error logs every day and file an issue if anything spikes.' },
      { text: 'Can you generate a weekly digest of completed work?' },
      { text: 'On Mondays, triage any new issues that came in over the weekend.' },
    ],
    no: [
      { text: 'Every day has 24 hours.' },
      { text: 'Every week we ship a new build on Friday.' },
      { text: 'The cron job runs every morning at 6am.' },
      { text: 'Our billing cycle resets every month.' },
      { text: 'Format dates for every Monday in the calendar.' },
      { text: 'Users get a weekly digest email from the server.' },
      { text: 'I check my email every morning before standup.' },
      { text: 'Every day of the week is listed in this array.' },
      { text: 'The backup runs every morning automatically.' },
      { text: 'Tests run every night in CI on Linux.' },
    ],
  },
  reviewers: {
    yes: [
      { text: 'Can you review this branch before I push to GitHub?' },
      { text: 'Please check my changes before opening a pull request.' },
      { text: 'I want a review before this goes to GitHub.' },
      { text: 'Before we open a PR, can you look over the diff for bugs?' },
      { text: 'Could you audit this code before I submit the pull request?' },
      { text: 'Have another model review this before pushing to GitHub.' },
      { text: 'Double-check these commits before creating a PR.' },
      { text: 'Can I get a second pair of eyes before this goes up to GitHub?' },
      { text: 'Please do a pre-PR review on my changes.' },
      { text: 'Before I push to GitHub, please review the error handling.' },
    ],
    no: [
      { text: 'GitHub requires a review before merging.' },
      { text: 'Review this email before I send it to the customer.' },
      { text: 'Check if GitHub is reachable from this machine.' },
      { text: 'How do pull request reviews work on GitHub?' },
      { text: 'I already pushed the PR to GitHub, can you check why CI failed?' },
      { text: 'Review the design doc before the afternoon meeting.' },
      { text: 'Before we merge this PR, update the changelog.' },
      { text: 'The review button on GitHub is disabled.' },
      { text: 'Fetch the pull request review comments from GitHub.' },
      { text: 'Write a test for the PR review handler.' },
    ],
  },
  canvas: {
    yes: [
      { text: 'Can you make a mockup of the new settings screen?' },
      { text: 'Show me how this dialog could look.' },
      { text: 'Let’s sketch out the layout for the empty state.' },
      { text: 'Could you wireframe the sidebar navigation?' },
      { text: 'Draw a quick mockup for the onboarding page.' },
      { text: 'What would this settings page look like with two columns?' },
      { text: 'Can you design a mockup for the mobile filter panel?' },
      { text: 'Give me a few layout ideas for the project overview screen.' },
      { text: 'Let’s explore how the notification card might look.' },
      { text: 'Sketch a screen design for comparing two versions.' },
    ],
    no: [
      { text: 'The mockup file is in docs/mockups.' },
      { text: 'Mock up a fake database for this unit test.' },
      { text: 'The HTML canvas element isn’t resizing on retina displays.' },
      { text: 'Draw a line on the SVG canvas when the user drags.' },
      { text: 'Check how the screen looks in Safari.' },
      { text: 'This page looks broken on mobile widths.' },
      { text: 'Design a database schema for storing user sessions.' },
      { text: 'Design the retry API for background jobs.' },
      { text: 'Sketch out the algorithm for topological sort.' },
      { text: 'Remove the old wireframe CSS class from the stylesheet.' },
    ],
  },
  'message-to-issue': {
    yes: [
      { text: 'Turn that into an issue.', hasPriorReply: true },
      { text: 'Can you make an issue from your last answer?', hasPriorReply: true },
      { text: 'Please create an issue out of your reply.', hasPriorReply: true },
      { text: 'File an issue based on what you just said.', hasPriorReply: true },
      { text: 'Convert your response into an issue for the team.', hasPriorReply: true },
      { text: 'Save your last message as an issue.', hasPriorReply: true },
      { text: 'Could you open an issue from this plan?', hasPriorReply: true },
      { text: 'Make an issue from that list.', hasPriorReply: true },
      { text: 'Put that summary into an issue so we don’t forget.', hasPriorReply: true },
      { text: 'Create a ticket out of your previous explanation.', hasPriorReply: true },
    ],
    no: [
      { text: 'Turn that into an issue.', hasPriorReply: false },
      { text: 'Make an issue tracker in React.', hasPriorReply: true },
      { text: 'This creates an issue with memory leaks.', hasPriorReply: true },
      { text: 'That caused an issue in production yesterday.', hasPriorReply: true },
      { text: 'There is an issue with your last answer.', hasPriorReply: true },
      { text: 'Create an issue template for bug reports.', hasPriorReply: true },
      { text: 'Open the issue page for NON-14.', hasPriorReply: true },
      { text: 'Turn that warning into an error.', hasPriorReply: true },
      { text: 'The parser has an issue with empty responses.', hasPriorReply: true },
      { text: 'Can you explain what caused this issue?', hasPriorReply: true },
    ],
  },
}

for (const [rule, { yes, no }] of Object.entries(cases) as [Exclude<TipRule, 'rules'>, { yes: SentMessage[]; no: SentMessage[] }][]) {
  test(`rule "${rule}" matches real phrasing and rejects look-alikes`, () => {
    expect(yes.length).toBeGreaterThanOrEqual(10)
    expect(no.length).toBeGreaterThanOrEqual(10)
    for (const msg of yes) {
      expect(matchTipRule(msg), `expected "${rule}" for: ${msg.text}`).toBe(rule)
    }
    for (const msg of no) {
      expect(matchTipRule(msg), `expected no tip for: ${msg.text}`).not.toBe(rule)
    }
  })
}

test('rule "rules" triggers on the third distinct chat with the same opening text and rejects look-alikes', () => {
  const repeated = [
    'Always explain trade-offs clearly and keep code changes small and focused.',
    'Respond in concise bullet points and cite the exact file paths you read.',
    'Never add new dependencies without asking me first in this repository.',
    'Check edge cases first, then propose the smallest safe fix you can find.',
    'Use American spelling, plain English, and avoid unnecessary abstractions.',
    'Before writing code, list the files you plan to touch and why they change.',
    'Keep every function short and prefer pure helpers we can unit test easily.',
    'Flag any security or data-loss risks up front before making edits here.',
    'Write tests only for behavior that could regress without anyone noticing.',
    'Summarize what changed, what was tested, and what still needs manual review.',
  ]
  for (const text of repeated) {
    let starts: [string, number[]][] = []
    starts = recordOpening(starts, 1, text).next
    starts = recordOpening(starts, 2, text).next
    const third = recordOpening(starts, 3, text)
    expect(third.count, text).toBe(3)
    expect(matchTipRule({ text, isFirstOwnerMessage: true }, third.count), text).toBe('rules')
  }

  const sample = repeated[0] ?? ''
  const nonTriggers: { msg: SentMessage; chatIds: number[] }[] = [
    { msg: { text: sample, isFirstOwnerMessage: true }, chatIds: [1, 2] }, // only 2 chats
    { msg: { text: sample, isFirstOwnerMessage: true }, chatIds: [1, 1, 1] }, // same chat 3 times
    { msg: { text: sample, isFirstOwnerMessage: false }, chatIds: [1, 2, 3] }, // not first message
    { msg: { text: 'Hi there!', isFirstOwnerMessage: true }, chatIds: [1, 2, 3] }, // too short
    { msg: { text: 'Can you help me?', isFirstOwnerMessage: true }, chatIds: [1, 2, 3] }, // trivial greeting
    { msg: { text: 'Please continue.', isFirstOwnerMessage: true }, chatIds: [1, 2, 3] }, // trivial
    { msg: { text: '```\nconst x = 1\nconst y = 2\nconst z = 3\n```', isFirstOwnerMessage: true }, chatIds: [1, 2, 3] }, // pure code fence
    { msg: { text: 'https://example.com/some/very/long/documentation/path', isFirstOwnerMessage: true }, chatIds: [1, 2, 3] }, // pure URL
    { msg: { text: 'one two three', isFirstOwnerMessage: true }, chatIds: [1, 2, 3] }, // fewer than 4 words
    { msg: { text: '   ', isFirstOwnerMessage: true }, chatIds: [1, 2, 3] }, // blank
  ]
  for (const { msg, chatIds } of nonTriggers) {
    let starts: [string, number[]][] = []
    let count = 0
    for (const id of chatIds) {
      const res = recordOpening(starts, id, msg.text)
      starts = res.next
      count = res.count
    }
    expect(matchTipRule(msg, count), msg.text).not.toBe('rules')
  }
})

test('code blocks, inline code, quotes and pasted text never trigger non-paste rules', () => {
  expect(matchTipRule({ text: '```\nWrite a handoff for the next agent.\n```' })).toBeUndefined()
  expect(matchTipRule({ text: 'Look at `write a handoff for the next agent` in the docs.' })).toBeUndefined()
  expect(matchTipRule({ text: '> Write a handoff for the next agent.' })).toBeUndefined()
  expect(matchTipRule({ text: 'The user wrote "write a handoff for the next agent" in the bug report.' })).toBeUndefined()
  expect(matchTipRule({ text: 'The spec says “every morning check the logs”.' })).toBeUndefined()
  expect(matchTipRule({ text: '    Every morning check the error logs.' })).toBeUndefined()
  expect(matchTipRule({ text: 'Write a handoff for the next agent.', pasted: ['Write a handoff for the next agent.'] })).toBeUndefined()
  expect(ownWordsOnly('Look:\n```ts\nconst a = 1\n```\n> quoted\n`inline` "str" real words')).toBe('Look: real words')
})

test('cross-chat paste detection distinguishes another chat from the same chat', () => {
  const reply = 'Use an explicit transaction around both writes so a crash never leaves half a record behind.'
  expect(isPastedFromOtherChat([reply], 2, [{ chatId: 1, text: reply }])).toBe(true)
  expect(isPastedFromOtherChat([reply], 1, [{ chatId: 1, text: reply }])).toBe(false)
  expect(isPastedFromOtherChat(['short'], 2, [{ chatId: 1, text: reply }])).toBe(false)
})

test('quiet rules enforce closed tips, one per chat per day, unavailable features and busy states', () => {
  const msg: SentMessage = { text: 'Write a handoff for the next agent.' }
  const base = { chatId: 5, today: '2027-01-02', closed: [], unavailable: [] as TipRule[] }
  expect(tipForSentMessage(msg, base)?.rule).toBe('long-chat')
  expect(tipForSentMessage(msg, { ...base, closed: ['long-chat'] })).toBeUndefined()
  expect(tipForSentMessage(msg, { ...base, unavailable: ['long-chat'] })).toBeUndefined()
  expect(tipForSentMessage(msg, { ...base, quiet: true })).toBeUndefined()
  expect(tipForSentMessage(msg, { ...base, lastInChat: { day: '2027-01-02', rule: 'canvas', said: 10 } })).toBeUndefined()
  expect(tipForSentMessage(msg, { ...base, lastInChat: { day: '2027-01-01', rule: 'canvas', said: 10 } })?.rule).toBe('long-chat')
})
