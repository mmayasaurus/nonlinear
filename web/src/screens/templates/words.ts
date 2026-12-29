import type { LabelView } from '../../wire/LabelView.ts'
import type { Answers, Ask, DefaultFor, FormDraft, IssueShape, TemplateView } from './made-of.ts'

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

/** The sub-issues by the lines that somebody wrote. One whose title stands there again keeps all
    that it had. The other lines are the ones that are left over, in their order, with another
    title. `gone`: those that no line is left for. */
export function partsOf(titles: readonly string[], before: readonly IssueShape[]): { parts: IssueShape[]; gone: IssueShape[] } {
  const left = [...before]
  const same = titles.map((title) => {
    const at = left.findIndex((one) => one.title === title)
    return at < 0 ? undefined : left.splice(at, 1)[0]
  })
  const parts = titles.map((title, i) => same[i] ?? { ...(left.shift() ?? emptyShape), title })
  return { parts, gone: left }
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

/** What was answered to a question, as far as it is one of its answers. A draft can have one of
    another form that asks the same with other choices. It stays there, and isn't one here. */
export function answerTo({ name, kind }: Pick<Ask, 'name' | 'kind'>, answers: Answers): string | readonly string[] | undefined {
  const answer = answers[name]
  if (answer === undefined || kind === 'only_text') return undefined
  if (typeof kind === 'object' && 'some_of' in kind) {
    const some = typeof answer === 'string' ? [] : answer.filter((one) => kind.some_of.includes(one))
    return some.length > 0 ? some : undefined
  }
  if (typeof answer !== 'string' || answer.trim() === '') return undefined
  if (typeof kind === 'object' && !kind.one_of.includes(answer)) return undefined
  if (kind === 'date' && !/^\d{4}-\d\d-\d\d$/.test(answer)) return undefined
  return answer
}

export const isAnswered = (answers: Answers, ask: Pick<Ask, 'name' | 'kind'>) => answerTo(ask, answers) !== undefined

export const missingIn = (asks: readonly Ask[], answers: Answers) => questionsOf(asks).filter((ask) => ask.needed && !isAnswered(answers, ask))

/** Why no issue can be made of it yet. Nothing: it can. */
export function notYet(asks: readonly Ask[], answers: Answers): string | undefined {
  const { length } = missingIn(asks, answers)
  if (length > 0) return length === 1 ? '1 answer is still missing' : `${String(length)} answers are still missing`
  return questionsOf(asks).some((ask) => isAnswered(answers, ask)) ? undefined : 'Nothing is filled in yet'
}

/** What was answered in this form. A question that another form asks too is answered here with
    what was said there, until somebody answers it here. */
export function answersIn({ template, answers: all }: Pick<FormDraft, 'template' | 'answers'>, asks: readonly Ask[]): Answers {
  const own = all.find((one) => one.template === template)?.answers ?? {}
  const others = all.filter((one) => one.template !== template)
  return Object.fromEntries(asks.flatMap((ask) => {
    const { [ask.name]: here } = own
    const answer = here ?? others.map(({ answers }) => answerTo(ask, answers)).findLast((one) => one !== undefined)
    return answer === undefined ? [] : [[ask.name, answer]]
  }))
}

/** The draft with this answer in the named form (by default the one that is open), and nowhere else. */
export function withAnswer(draft: FormDraft, name: string, answer: string | readonly string[], template = draft.template): FormDraft {
  const own = draft.answers.find((one) => one.template === template)?.answers ?? {}
  return { ...draft, answers: [...draft.answers.filter((one) => one.template !== template), { template, answers: { ...own, [name]: answer } }] }
}

/** What was answered in this form and has no place in it any more: somebody took the question out
    of it, or it has other answers now. */
export function outOfPlace({ template, answers: all }: Pick<FormDraft, 'template' | 'answers'>, asks: readonly Ask[]): { name: string; text: string }[] {
  const own = all.find((one) => one.template === template)?.answers ?? {}
  return Object.entries(own).flatMap(([name, answer]) => {
    const ask = asks.find((one) => one.name === name)
    const text = typeof answer === 'string' ? answer : answer.join('\n')
    return text.trim() === '' || (ask && answerTo(ask, own) !== undefined) ? [] : [{ name, text }]
  })
}

const isAnswer = (answer: string | readonly string[]) => (typeof answer === 'string' ? answer.trim() !== '' : answer.length > 0)
const kept = (answer: string | readonly string[]) => JSON.stringify(typeof answer === 'string' ? answer.trim() : answer)

/** What a draft is once an issue was made with it: `putAway` for a form. What went out goes, and
    all else stays, such as the words of another form and what was written on. `null`: nothing is
    left. Do it to the draft as it is when the server has answered. */
export function draftLeft(now: FormDraft, sent: { answers: Answers; files: FormDraft['files'] }): FormDraft | null {
  const answers = now.answers.flatMap(({ template, answers: its }) => {
    const left = Object.entries(its).filter(([name, answer]) => {
      const { [name]: went } = sent.answers
      return isAnswer(answer) && (went === undefined || kept(went) !== kept(answer))
    })
    return left.length === 0 ? [] : [{ template, answers: Object.fromEntries(left) }]
  })
  const files = now.files.filter(({ sha, name }) => !sent.files.some((one) => one.sha === sha && one.name === name))
  const last = answers.at(-1)
  if (!last && files.length === 0) return null
  return { ...now, template: last?.template ?? now.template, answers, files }
}

/** What goes out: only the answers to the questions of this form. */
export function answersTo(asks: readonly Ask[], answers: Answers): Answers {
  return Object.fromEntries(asks.flatMap((ask) => {
    const answer = answerTo(ask, answers)
    return answer === undefined ? [] : [[ask.name, typeof answer === 'string' ? answer.trim() : answer]]
  }))
}
