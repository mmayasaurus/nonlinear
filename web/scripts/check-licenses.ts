// Prints what licenses.ts finds, for `npm run licenses`. It looks at web/, or at the
// folder that it is given. Arguments after the folder name the shipped source files
// when the folder has no Vite build. Exit codes: 0 all is well, 1 it isn't.
import { join } from 'node:path'
import { check } from './licenses.ts'

const folder = process.argv[2] ?? join(import.meta.dirname, '..')
const parts = process.argv.slice(3)
const problems = check(folder, parts.length > 0 ? { parts } : undefined)
for (const problem of problems) console.error(problem)
if (problems.length > 0) process.exitCode = 1
