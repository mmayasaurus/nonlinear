// Checks the license of every package in package-lock.json against licenses.json.
// What ships inside the app has to be on the list. What only helps to build or to
// test has to be on it too, or be named there with its license and the reason, and
// may not be in the page. vite.config.ts writes down what the page is made of.
// Two things it can't see: a file that `url()` or `new URL()` takes with `?inline`,
// and one that was copied here by hand.
// Run `npm ci` and `npm run build` first. Exit codes: 0 all is well, 1 it isn't.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import satisfies from 'spdx-satisfies'

interface Rules {
  ships: string[]
  tools: { names: string[]; license: string; reason: string }[]
}
interface Manifest {
  name?: string
  version?: string
  license?: unknown
  licenses?: unknown
}
interface Entry extends Manifest {
  dev?: boolean
  os?: string[]
  cpu?: string[]
}
interface Lock {
  packages: Record<string, Entry>
}

/** A file that can't be used. The message says which one, and what to do. */
class Unusable extends Error {}

/** What is wrong, one sentence for each. Nothing if all is well. */
export function check(folder: string): string[] {
  try {
    return look(folder)
  } catch (error) {
    if (error instanceof Unusable) return [error.message]
    throw error
  }
}

function look(folder: string): string[] {
  const compare = 'Compare it with the last version that worked: `git diff`.'
  const { ships, tools } = read(folder, 'licenses.json', isRules, compare)
  const { packages } = read(folder, 'package-lock.json', isLock, compare)
  const parts = read(folder, 'dist/.vite/parts.json', isParts, 'Run `npm run build`.')

  const problems = [...broughtIn(folder, parts), ...inPage(packages, parts)]
  const needed = new Set<string>()

  for (const [path, entry] of Object.entries(packages)) {
    if (path === '') continue // our own page
    const name = nameOf(path, entry)
    const which = title(path, entry)

    // The lock file leaves out what is written the old way, and nothing checks what it
    // says. So the package itself is asked too, unless it is for another kind of computer.
    const manifest = join(path, 'package.json')
    const isHere = existsSync(join(folder, manifest))
    const itself = isHere ? read<Manifest>(folder, manifest, isObject, 'Run `npm ci`.') : {}
    const said = new Set([...named(entry), ...named(itself)])
    if (said.size === 0) {
      let next = '. Run `npm ci`, then try again.'
      if (isHere) next = '. Use another package, or ask the owner.'
      else if (entry.os ?? entry.cpu) {
        next =
          ', and it is for another kind of computer. ' +
          'Look the license up on npmjs.com, and ask the owner.'
      }
      problems.push(`${which} doesn't say what its license is${next}`)
      for (const { license } of tools) needed.add(`${name} ${license}`) // it may well be this one
      continue
    }
    if ([...said].every((license) => isOn(ships, license))) continue

    const says = [...said].join(' and ')
    if (!entry.dev) {
      problems.push(
        `${which} ships inside the app, and its license (${says}) isn't on the list. ` +
          'Use another package, or ask the owner.',
      )
    } else if (tools.some((tool) => tool.names.includes(name) && tool.license === says)) {
      needed.add(`${name} ${says}`)
    } else {
      problems.push(
        `${which} only helps to build or to test, but its license (${says}) isn't on the list. ` +
          'Name it under "tools" in licenses.json, with its license and the reason.',
      )
    }
  }

  for (const { names, license, reason } of tools) {
    if (reason.trim() === '') {
      problems.push(
        `licenses.json gives no reason for ${names.join(', ')}. Write down what it is for.`,
      )
    }
    for (const name of names) {
      if (needed.has(`${name} ${license}`)) continue
      problems.push(
        `licenses.json names ${name} as a tool with the license ${license}, ` +
          'and there is no such tool. Take the name off the list.',
      )
    }
  }
  return problems
}

/** What is in the page and may not be, going by where the lock file has it. */
function inPage(packages: Lock['packages'], parts: string[]): string[] {
  const problems: string[] = []
  const paths = new Set<string>()
  for (const part of parts) {
    const path = /^.*node_modules\/(?:@[^/]+\/)?[^/]+(?=\/)/.exec(part)?.[0]
    if (part.startsWith('../')) {
      problems.push(
        `${part} is part of the page, but lies outside this folder. If it belongs to a ` +
          'package, add that with `npm install`. If it is ours, move it here.',
      )
    } else if (path !== undefined) paths.add(path)
  }
  for (const path of paths) {
    const entry = packages[path]
    if (!entry) {
      problems.push(
        `${path} is part of the page, but package-lock.json doesn't know it. ` +
          'Add it with `npm install`, or take it out of the page.',
      )
    } else if (entry.dev) {
      problems.push(
        `${title(path, entry)} is part of the page, but package.json doesn't have it under ` +
          '"dependencies". Move it there.',
      )
    }
  }
  return problems
}

/**
 * The style sheets of packages that our own ones bring in. Vite puts them into ours
 * without a word about where they came from.
 */
function broughtIn(folder: string, parts: string[]): string[] {
  const problems: string[] = []
  const isOurs = (file: string) => !file.startsWith('../') && !file.includes('node_modules/')
  const sheets = parts.filter((part) => isOurs(part) && /(css|\.html)$/.test(part))
  for (const sheet of sheets) {
    const text = readFileSync(join(folder, sheet), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    const all = text.matchAll(
      /@import\s*(?:url\(\s*)?["']?([^"')\s;]+)|(?:composes\s*:|@value\s)[^;{}]*\sfrom\s*["']([^"']+)/g,
    )
    for (const [, imported, taken] of all) {
      const name = imported ?? taken ?? ''
      const file = name.startsWith('/') ? name.slice(1) : join(dirname(sheet), name)
      const own = [file, `${file}.css`]
        .map((one) => relative(folder, join(folder, one)))
        .find((one) => isOurs(one) && existsSync(join(folder, one)))
      if (own === undefined) {
        problems.push(
          `${sheet} brings in ${name}, and this check can't see what comes in that way. ` +
            `Take it out there, and write \`import '${name}'\` in a TypeScript file.`,
        )
      } else if (!sheets.includes(own)) sheets.push(own) // the loop comes to it later
    }
  }
  return problems.sort()
}

function nameOf(path: string, entry: Entry): string {
  return entry.name ?? path.replace(/^.*node_modules\//, '')
}
function title(path: string, entry: Entry): string {
  return `${nameOf(path, entry)}@${entry.version ?? '?'}`
}

/** Every license that a package names. The old ways are an object, or a list of them. */
function named({ license, licenses }: Manifest): string[] {
  return [license, licenses]
    .flat()
    .filter((one) => one !== undefined)
    .map((one: unknown) => {
      if (typeof one === 'string') return one
      const type = (one as { type?: unknown } | null)?.type
      return typeof type === 'string' ? type : 'one without a name'
    })
}

function isOn(list: string[], license: string): boolean {
  try {
    return satisfies(license, list)
  } catch {
    return false // not written the way that SPDX says
  }
}

function read<T>(
  folder: string,
  name: string,
  isRight: (content: unknown) => content is T,
  next: string,
): T {
  let content: unknown
  try {
    content = JSON.parse(readFileSync(join(folder, name), 'utf8'))
  } catch {
    content = undefined
  }
  if (isRight(content)) return content
  throw new Unusable(`${name} is missing, or not what it should be. ${next}`)
}

function isObject(content: unknown): content is Record<string, unknown> {
  return typeof content === 'object' && content !== null && !Array.isArray(content)
}
function isTexts(content: unknown): content is string[] {
  return Array.isArray(content) && content.every((one) => typeof one === 'string')
}
function isRules(content: unknown): content is Rules {
  return (
    isObject(content) &&
    isTexts(content['ships']) &&
    Array.isArray(content['tools']) &&
    content['tools'].every(
      (tool: unknown) =>
        isObject(tool) &&
        isTexts(tool['names']) &&
        typeof tool['license'] === 'string' &&
        typeof tool['reason'] === 'string',
    )
  )
}
function isLock(content: unknown): content is Lock {
  return (
    isObject(content) &&
    isObject(content['packages']) &&
    Object.values(content['packages']).every(isObject)
  )
}
/** A page is always made of something. An empty list means that nothing was looked at. */
function isParts(content: unknown): content is string[] {
  return isTexts(content) && content.length > 0
}

if (import.meta.main) {
  const problems = check(join(import.meta.dirname, '..'))
  for (const problem of problems) console.error(problem)
  if (problems.length > 0) process.exitCode = 1
}
