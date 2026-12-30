import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { promisify } from 'node:util'

export interface Uses { pid: number; memory: number; seconds: number; written: number; wakes: number }
interface Web { pid: number; kind: string; isTest: boolean }

const ask = async (words: string[]): Promise<unknown> => {
  const { stdout } = await promisify(execFile)('/usr/bin/python3', [join(import.meta.dirname, 'uses.py'), ...words])
  return JSON.parse(stdout) as unknown
}
export const usesOf = (pids: readonly number[]) => ask(pids.map(String)) as Promise<Uses[]>
const web = () => ask(['web']) as Promise<Web[]>

export const sum = (all: readonly Uses[], what: keyof Uses) => all.reduce((sum, one) => sum + one[what], 0)
export const mb = (bytes: number) => (bytes / 1024 / 1024).toFixed(1)
export const middle = (all: readonly number[]) => all.toSorted((one, other) => one - other)[Math.floor(all.length / 2)] ?? NaN

/** Opens windows and says which processes of the Mac they run in. The Mac doesn't say to whom one
    belongs, so what is new since a moment before is ours. If something else on this Mac opened a
    web view in that moment, there are too many, and it is tried again. */
export async function withProcesses<T>(windows: number, isTest: boolean, open: () => Promise<T>, close: (opened: T) => Promise<unknown>): Promise<{ opened: T; web: Web[] }> {
  for (let tries = 0; tries < 8; tries++) {
    const before = new Set((await web()).map(({ pid }) => pid))
    const opened = await open()
    const ours = (await web()).filter((one) => one.isTest === isTest && !before.has(one.pid))
    const count = (kind: string) => ours.filter((one) => one.kind === kind).length
    if (count('WebContent') === windows && count('Networking') === 1 && count('GPU') <= 1) return { opened, web: ours }
    await close(opened)
  }
  throw new Error('Something else on this Mac opens web views all the time, so nobody can tell which are ours. Try again later.')
}

/** Whether they are gone now that ours are closed. If one is still there, it was somebody else's. */
export async function areGone(ours: readonly Web[]): Promise<boolean> {
  for (let tries = 0; tries < 50; tries++) {
    const now = new Set((await web()).map(({ pid }) => pid))
    if (!ours.some(({ pid }) => now.has(pid))) return true
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  return false
}
