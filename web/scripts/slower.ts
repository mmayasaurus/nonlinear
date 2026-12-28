import { env } from 'node:process'

/** For tests that measure how long something takes: the most milliseconds that it may take. The
    number is meant for a Mac. The computers of GitHub are up to three times slower. */
export const atMost = (milliseconds: number) => milliseconds * (env['CI'] === undefined ? 1 : 3)
