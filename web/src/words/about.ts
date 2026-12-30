export interface Word {
  word: string
  says: string
  was?: string[]
  guideOnly?: boolean
}

export const about: readonly Word[] = [
  { word: 'claim', says: 'A claim reserves one issue for one agent to work on or check.', guideOnly: true },
  {
    word: 'pull request',
    says: 'A pull request is a set of proposed code changes on GitHub waiting to be reviewed and combined. When one opens or merges for an issue, Nonlinear moves that issue along.',
    guideOnly: true,
  },
  {
    word: 'branch',
    says: 'A branch is a separate line of code changes where an agent works before combining them into the main code. Naming a branch with an issue ID lets Nonlinear match its pull request automatically.',
    guideOnly: true,
  },
  {
    word: 'repository',
    says: 'A repository is a folder of code and its change history kept on GitHub. Linking one to a team lets Nonlinear watch its pull requests once a minute.',
    guideOnly: true,
  },
  {
    word: 'label',
    says: 'A label is a short colored tag you put on issues or projects to group and filter them. The label “I want to see it” always asks for your own check before an issue is done.',
    guideOnly: true,
  },
  {
    word: 'handoff',
    says: 'A handoff is a short note an agent leaves when it stops before finishing—saying what it tried, what works, and what comes next—so another agent or you can pick up from there.',
    guideOnly: true,
  },
  {
    word: 'session',
    says: 'A session is one running conversation in an AI program such as Claude or Codex. While an agent is on shift in a session, Nonlinear tracks its claims and when it was last heard from.',
    guideOnly: true,
  },
  {
    word: 'sign-on',
    says: 'Signing on is how a running AI session tells Nonlinear which agent it is. Once signed on, the agent can claim issues, ask questions, and have its work credited to its name.',
    guideOnly: true,
  },
  {
    word: 'token',
    says: 'A token is a piece of a word that AI programs use to measure how much text an agent reads and writes. If you turn on token counting, Nonlinear adds up those numbers from local session files on your Mac.',
    guideOnly: true,
  },
  {
    word: 'non',
    says: 'non is the small local command bundled inside Nonlinear that your agents use to read issues, claim work, record proof, and ask you questions. You rarely type it yourself—your agents run it in Terminal or call it as MCP tools.',
    guideOnly: true,
  },
]
