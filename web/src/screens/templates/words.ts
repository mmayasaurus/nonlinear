import type { LabelView } from '../../wire/LabelView.ts'
import type { Answers, Ask, DefaultFor, IssueShape, TemplateView } from './made-of.ts'

/** A piece of a text. `isHole`: it stands in square brackets, and is filled in each time. */
export interface TextPiece {
  text: string
  isHole: boolean
}

/** Where a text has something to fill in. A link, "[words](address)", and a box to tick, "[ ]" or
    "[x]", are none. */
export function piecesOf(text: string): TextPiece[] {
  const pieces: TextPiece[] = []
  let from = 0
  for (const found of text.matchAll(/\[([^[\]\n]+)\](?!\()/g)) {
    const inside = found[1]?.trim() ?? ''
    if (inside === '' || inside.toLowerCase() === 'x') continue
    if (found.index > from) pieces.push({ text: text.slice(from, found.index), isHole: false })
    pieces.push({ text: inside, isHole: true })
    from = found.index + found[0].length
  }
  if (from < text.length) pieces.push({ text: text.slice(from), isHole: false })
  return pieces
}

/** The same for VoiceOver, on one line. */
export const holesSaid = (text: string) => piecesOf(text).map(({ text: words, isHole }) => (isHole ? `to fill in: ${words}` : words)).join('').replace(/\s*\n\s*/g, ', ')

export const emptyShape: IssueShape = {
  title: '', description: '', kind: null, priority: 0, labels: [], project: null, estimate: null, proof_level: null,
  done_means: [], parts: [], fields: [], owner: null, status: null, due_in: null,
}

/** Lines that are written below each other, as a list. */
export const linesOf = (text: string): string[] => text.split('\n').map((line) => line.trim()).filter((line) => line !== '')

/** The sub-issues by their titles. One whose title stays keeps all that it had. */
export function partsOf(titles: readonly string[], before: readonly IssueShape[]): IssueShape[] {
  const left = [...before]
  return titles.map((title) => {
    const at = left.findIndex((one) => one.title === title)
    return at < 0 ? { ...emptyShape, title } : (left.splice(at, 1)[0] as IssueShape)
  })
}

/** A label as a template keeps it. */
export const labelName = ({ name, group }: Pick<LabelView, 'name' | 'group'>) => (group === null ? name : `${group} › ${name}`)

const count = (many: number, one: string) => `${String(many)} ${many === 1 ? one : `${one}s`}`

const whose: Record<DefaultFor, string> = { nobody: '', owner: 'You', agents: 'Your agents', both: 'You and your agents' }

/** What stands beside its name in the list. */
export function besideName({ body, default_for: who }: TemplateView): string {
  if ('form' in body) return count(questionsOf(body.form.asks).length, 'question')
  if ('project' in body) return `${count(body.project.steps.length, 'step')}, ${count(body.project.issues.length, 'issue')}`
  return whose[who]
}

/** What the choice "Used by itself for" means. */
export const forWhom: Record<DefaultFor, string> = {
  nobody: 'Nobody gets this one without asking for it.',
  owner: 'A new issue of yours begins with this one.',
  agents: 'An agent that files something without a template gets this one.',
  both: 'A new issue of yours begins with this one, and an agent that files something without a template gets it, too.',
}

export const usedSays = (used: number) => (used === 0 ? 'Not used yet' : used === 1 ? 'Used once' : `Used ${String(used)} times`)

// ---------- Forms ----------

export const questionsOf = (asks: readonly Ask[]) => asks.filter(({ kind }) => kind !== 'only_text')

export function isAnswered(answers: Answers, { name }: Pick<Ask, 'name'>): boolean {
  const answer = answers[name]
  return typeof answer === 'string' ? answer.trim() !== '' : (answer?.length ?? 0) > 0
}

export const missingIn = (asks: readonly Ask[], answers: Answers) => questionsOf(asks).filter((ask) => ask.needed && !isAnswered(answers, ask))

/** Why no issue can be made of it yet. Nothing: it can. */
export function notYet(asks: readonly Ask[], answers: Answers): string | undefined {
  const { length } = missingIn(asks, answers)
  if (length > 0) return length === 1 ? '1 answer is still missing' : `${String(length)} answers are still missing`
  return questionsOf(asks).some((ask) => isAnswered(answers, ask)) ? undefined : 'Nothing is filled in yet'
}

/** What goes out: only the answers to the questions of this form. */
export function answersTo(asks: readonly Ask[], answers: Answers): Answers {
  return Object.fromEntries(questionsOf(asks).filter((ask) => isAnswered(answers, ask)).map(({ name }) => {
    const answer = answers[name] ?? ''
    return [name, typeof answer === 'string' ? answer.trim() : answer]
  }))
}
