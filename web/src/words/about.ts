export interface Word {
  word: string
  says: string
  was?: string[]
  guideOnly?: boolean
}

export const about: readonly Word[] = [
  { word: 'claim', says: 'A claim reserves an issue for one agent to work on or review.', guideOnly: true },
  {
    word: 'pull request',
    says: 'A pull request proposes code changes for review and merging on GitHub. Nonlinear updates the linked issue’s status when the request opens or merges.',
    guideOnly: true,
  },
  {
    word: 'branch',
    says: 'A branch lets an agent work on code separately before merging it into the main codebase. Include the issue ID in the branch name so Nonlinear can match its pull request automatically.',
    guideOnly: true,
  },
  {
    word: 'repository',
    says: 'A GitHub repository holds code and its change history. Link a repository to a team and Nonlinear checks its pull requests once a minute.',
    guideOnly: true,
  },
  {
    word: 'label',
    says: 'Labels are short, colored tags for grouping and filtering issues and projects. The “I want to see it” label always requires your review before an issue is done.',
    guideOnly: true,
  },
  {
    word: 'handoff',
    says: 'When an agent stops mid-task, it leaves a handoff describing what it tried, what works, and what to do next. You or another agent can continue from there.',
    guideOnly: true,
  },
  {
    word: 'session',
    says: 'A session is one running conversation in an AI program such as Claude or Codex. While an agent is on shift in a session, Nonlinear tracks its claims and when it was last heard from.',
    guideOnly: true,
  },
  {
    word: 'sign-on',
    says: 'At sign-on, an AI session identifies its agent to Nonlinear. The agent can then claim issues, ask questions, and get credit for its work.',
    guideOnly: true,
  },
  {
    word: 'token',
    says: 'AI programs measure text in tokens, which can be parts of words. Turn on token counting to total what agents read and write from local session files on your Mac.',
    guideOnly: true,
  },
  {
    word: 'non',
    says: 'Agents use non, the local command included with Nonlinear, to read issues, claim work, record proof, and ask questions. You’ll rarely need to type it. Agents run it in Terminal or use its MCP tools.',
    guideOnly: true,
  },
]
