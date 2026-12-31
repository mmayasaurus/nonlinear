import { isDay } from '../../parts/ago.tsx'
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
    // A page name in double brackets stays in the issue description.
    if (text[found.index - 1] === '[' && text[found.index + found[0].length] === ']') continue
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
  nobody: 'This template is used only on request.',
  owner: 'Your new issues start with this template.',
  agents: 'Agents get this template when they create issues without specifying one.',
  both: 'Your new issues start with this template. Agents get it when they create issues without specifying one.',
}

export const usedSays = (used: number) => (used === 0 ? 'Not used yet' : used === 1 ? 'Used once' : `Used ${String(used)} times`)

// ---------- Forms ----------

export const questionsOf = (asks: readonly Ask[]) => asks.filter(({ kind }) => kind !== 'only_text')

type AnswerValue = string | readonly string[]
type FormEntry = FormDraft['answers'][number]

const asList = (value: AnswerValue | undefined): readonly string[] =>
  value === undefined ? [] : typeof value === 'string' ? (value.trim() === '' ? [] : [value]) : value.filter((one) => one.trim() !== '')

const isAnswer = (answer: AnswerValue) => (typeof answer === 'string' ? answer.trim() !== '' : answer.length > 0)
const keptKey = (answer: AnswerValue) => JSON.stringify(typeof answer === 'string' ? answer.trim() : answer)

function mergeValues(first: AnswerValue | undefined, second: AnswerValue | undefined): AnswerValue | undefined {
  if (first === undefined) return second
  if (second === undefined) return first
  const all = [...new Set([...asList(first), ...asList(second)])]
  if (all.length === 0) return undefined
  if (typeof first === 'string' && typeof second === 'string' && all.length === 1) return all[0]
  return all
}

/** What of an answer has no place in `ask` (or all of it if `ask` is gone). */
function lostIn(ask: Pick<Ask, 'name' | 'kind'> | undefined, answer: AnswerValue | undefined): AnswerValue | undefined {
  if (answer === undefined) return undefined
  if (typeof answer === 'string') {
    if (answer.trim() === '') return undefined
    if (!ask) return answer
    return answerTo(ask, { [ask.name]: answer }) === undefined ? answer : undefined
  }
  const items = answer.filter((one) => one.trim() !== '')
  if (items.length === 0) return undefined
  if (!ask) return items
  const valid = answerTo(ask, { [ask.name]: items })
  if (valid === undefined) return items
  const shown = typeof valid === 'string' ? [valid] : valid
  const rest = items.filter((one) => !shown.includes(one))
  return rest.length > 0 ? rest : undefined
}

function entryWith(draft: FormDraft, template: number, update: (entry: FormEntry) => FormEntry): FormDraft {
  const before = draft.answers.find((one) => one.template === template) ?? { template, answers: {} }
  const next = update(before)
  const keptEntries = Object.entries(next.kept ?? {}).filter(([, value]) => isAnswer(value))
  const cleaned: FormEntry = keptEntries.length > 0
    ? { template, answers: next.answers, kept: Object.fromEntries(keptEntries) }
    : { template, answers: next.answers }
  return { ...draft, answers: [...draft.answers.filter((one) => one.template !== template), cleaned] }
}

/** What was answered to a question, as far as it is one of its answers. A draft can have one of
    another form that asks the same with other choices. It stays there, and isn't one here. */
export function answerTo({ name, kind }: Pick<Ask, 'name' | 'kind'>, answers: Answers): AnswerValue | undefined {
  const answer = answers[name]
  if (answer === undefined || kind === 'only_text') return undefined
  if (typeof kind === 'object' && 'some_of' in kind) {
    const some = typeof answer === 'string' ? [] : answer.filter((one) => kind.some_of.includes(one))
    return some.length > 0 ? some : undefined
  }
  if (typeof kind === 'object') {
    if (typeof answer === 'string') return kind.one_of.includes(answer) ? answer : undefined
    // From a question that had several choices and has only one now: if only one fits, it stays chosen.
    const fits = answer.filter((one) => kind.one_of.includes(one))
    return fits.length === 1 ? fits[0] : undefined
  }
  if (typeof answer !== 'string' || answer.trim() === '') return undefined
  if (kind === 'date' && !isDay(answer)) return undefined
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
export function withAnswer(draft: FormDraft, name: string, answer: AnswerValue, template = draft.template): FormDraft {
  return entryWith(draft, template, (one) => ({ ...one, answers: { ...one.answers, [name]: answer } }))
}

/** Sets an answer to `ask` in the open form without dropping choices that aren't offered any more. */
export function setAnswer(draft: FormDraft, ask: Pick<Ask, 'name' | 'kind'>, answer: AnswerValue): FormDraft {
  return entryWith(draft, draft.template, (one) => {
    const { [ask.name]: before } = one.answers
    if (typeof ask.kind === 'object' && 'some_of' in ask.kind && typeof answer !== 'string' && before !== undefined && typeof before !== 'string') {
      const offered = ask.kind.some_of
      const merged = [
        ...before.filter((item) => !offered.includes(item) || answer.includes(item)),
        ...answer.filter((item) => !before.includes(item)),
      ]
      return { ...one, answers: { ...one.answers, [ask.name]: merged } }
    }
    const displaced = lostIn(ask, before)
    const keptValue = mergeValues(one.kept?.[ask.name], displaced)
    return {
      ...one,
      answers: { ...one.answers, [ask.name]: answer },
      ...(keptValue !== undefined && { kept: { ...one.kept, [ask.name]: keptValue } }),
    }
  })
}

/** What was answered in this form and has no place in it any more, with its original shape. */
export function lostAnswers({ template, answers: all }: Pick<FormDraft, 'template' | 'answers'>, asks: readonly Ask[]): { name: string; value: AnswerValue }[] {
  const entry = all.find((one) => one.template === template)
  if (!entry) return []
  const own = entry.answers
  const saved = entry.kept ?? {}
  const names = new Set([...Object.keys(own), ...Object.keys(saved)])
  return [...names].flatMap((name) => {
    const ask = asks.find((one) => one.name === name)
    const shown = asList(ask ? answerTo(ask, own) : undefined)
    const fromOwn = lostIn(ask, own[name])
    const earlier = saved[name]
    const fromKept = earlier === undefined
      ? undefined
      : typeof earlier === 'string'
        ? (earlier.trim() === '' || shown.includes(earlier) ? undefined : earlier)
        : (() => {
            const rest = earlier.filter((one) => one.trim() !== '' && !shown.includes(one))
            return rest.length > 0 ? rest : undefined
          })()
    const value = mergeValues(fromKept, fromOwn)
    return value === undefined ? [] : [{ name, value }]
  })
}

/** What was answered in this form and has no place in it any more: somebody took the question out
    of it, or it has other answers now. */
export function outOfPlace(draft: Pick<FormDraft, 'template' | 'answers'>, asks: readonly Ask[]): { name: string; text: string }[] {
  return lostAnswers(draft, asks).map(({ name, value }) => ({ name, text: typeof value === 'string' ? value : value.join('\n') }))
}

/** Drops only the out-of-place part of one answer, keeping any choices that still fit. */
export function withoutOutOfPlace(draft: FormDraft, asks: readonly Ask[], name: string, template = draft.template): FormDraft {
  return entryWith(draft, template, (one) => {
    const ask = template === draft.template ? asks.find((each) => each.name === name) : undefined
    const { [name]: current } = one.answers
    const valid = ask ? answerTo(ask, one.answers) : undefined
    const nextAnswer: AnswerValue = valid === undefined
      ? ''
      : current !== undefined && typeof current !== 'string'
        ? current.filter((item) => (typeof valid === 'string' ? item === valid : valid.includes(item)))
        : valid
    const restKept = Object.fromEntries(Object.entries(one.kept ?? {}).filter(([key]) => key !== name))
    return { ...one, answers: { ...one.answers, [name]: nextAnswer }, kept: restKept }
  })
}

/** Restores a thrown-away answer into `template` without discarding what was chosen since. */
export function restoreOutOfPlace(draft: FormDraft, template: number, name: string, value: AnswerValue, asks: readonly Ask[] = []): FormDraft {
  return entryWith(draft, template, (one) => {
    const { [name]: current } = one.answers
    const ask = template === draft.template ? asks.find((each) => each.name === name) : undefined
    // If all of `current` was already out of place on the open form, `useThrowAway` merged it into `value`.
    if (current === undefined || !isAnswer(current) || (template === draft.template && (!ask || answerTo(ask, one.answers) === undefined) && one.kept?.[name] === undefined)) {
      return { ...one, answers: { ...one.answers, [name]: value } }
    }
    if (typeof current !== 'string' && typeof value !== 'string') {
      return { ...one, answers: { ...one.answers, [name]: [...new Set([...value, ...current])] } }
    }
    const keptValue = mergeValues(value, one.kept?.[name])
    return { ...one, ...(keptValue !== undefined && { kept: { ...one.kept, [name]: keptValue } }) }
  })
}

/** What stays of one answer after `went` was filed. */
function answerLeft(answer: AnswerValue, went: AnswerValue | undefined): AnswerValue | undefined {
  if (!isAnswer(answer)) return undefined
  if (went === undefined) return answer
  if (typeof answer !== 'string') {
    const sentItems = typeof went === 'string' ? [went] : went
    const rest = answer.filter((one) => !sentItems.includes(one))
    return rest.length > 0 ? rest : undefined
  }
  return keptKey(went) === keptKey(answer) ? undefined : answer
}

/** Whether `went` takes anything off `answer`. */
function didTake(answer: AnswerValue | undefined, went: AnswerValue): boolean {
  if (answer === undefined || !isAnswer(answer)) return false
  if (typeof answer !== 'string') {
    const sentItems = typeof went === 'string' ? [went] : went
    return answer.some((one) => sentItems.includes(one))
  }
  return keptKey(went) === keptKey(answer)
}

/** What a draft is once an issue was made with it: `putAway` for a form. What went out goes, and
    all else stays, such as the words of another form and what was written on. `null`: nothing is
    left. Do it to the draft as it is when the server has answered. */
export function draftLeft(now: FormDraft, sent: { template: number; answers: Answers; files: FormDraft['files'] }): FormDraft | null {
  // Each filed answer comes off the filed form's own entry. Only if the filed form had no answer
  // of its own for that question (so `answersIn` borrowed it) does it come off the single latest
  // entry that supplied it.
  const own = now.answers.find((one) => one.template === sent.template)
  const suppliedBy = new Map<string, number>()
  for (const [name, went] of Object.entries(sent.answers)) {
    if (own && Object.hasOwn(own.answers, name)) {
      suppliedBy.set(name, sent.template)
      continue
    }
    const lender = now.answers.findLast((one) => one.template !== sent.template && didTake(one.answers[name], went))
    if (lender) suppliedBy.set(name, lender.template)
  }
  const answers = now.answers.flatMap(({ template, answers: its, kept: saved }) => {
    const promoted: Record<string, AnswerValue> = {}
    for (const [name, answer] of Object.entries(its)) {
      const rest = answerLeft(answer, suppliedBy.get(name) === template ? sent.answers[name] : undefined)
      if (rest !== undefined) promoted[name] = rest
    }
    const remainingKept: [string, AnswerValue][] = []
    for (const [name, answer] of Object.entries(saved ?? {})) {
      const rest = answerLeft(answer, template === sent.template ? sent.answers[name] : undefined)
      if (rest === undefined) continue
      if (suppliedBy.get(name) === template && promoted[name] === undefined) promoted[name] = rest
      else remainingKept.push([name, rest])
    }
    if (Object.keys(promoted).length === 0 && remainingKept.length === 0) return []
    return [{ template, answers: promoted, ...(remainingKept.length > 0 && { kept: Object.fromEntries(remainingKept) }) }]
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
