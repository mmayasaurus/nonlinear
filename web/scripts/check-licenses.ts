// Prints what licenses.ts finds, for `npm run licenses`. It looks at web/, or at the
// folder that it is given. Exit codes: 0 all is well, 1 it isn't.
import { join } from 'node:path'
import { check } from './licenses.ts'

const problems = check(process.argv[2] ?? join(import.meta.dirname, '..'))
for (const problem of problems) console.error(problem)
if (problems.length > 0) process.exitCode = 1
