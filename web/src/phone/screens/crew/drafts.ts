import { aboutOf } from '../../../screens/panes/store.ts'

// What is written to an agent is a comment on the issue that it has. But the words are for that
// agent: they are kept with it, each under the issue that they were begun for. So they stay there
// when the agent takes another issue, and when somebody looks at another agent.

/** What the drafts of an agent are about, as the store names it. */
export const aboutAgent = (id: number) => aboutOf({ crew: id })

/** The name of the draft of a comment on this issue. */
export const commentOn = (issue: string) => `comment on ${issue}`

/** The issue that a draft is for, by the draft's name. Nothing for any other draft. */
export function issueOfComment(name: string): string | null {
  return /^comment on (.+)$/.exec(name)?.[1] ?? null
}

/** The agent that a draft is about. Nothing for any other draft. */
export function agentOf(about: string): number | null {
  const [, id] = /^crew-(\d+)$/.exec(about) ?? []
  return id === undefined ? null : Number(id)
}
