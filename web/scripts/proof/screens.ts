// Every page with real data, in Lexend in the smallest window: whether words are cut off, also with
// all text a fifth larger, and whether Tab gets to all that can be pressed or written in.
//
//   node scripts/proof/screens.ts             all of them, in half a minute, with a picture of each
//   node scripts/proof/screens.ts mine,board
//
// AGENTS.md says what has to be built first. On the page of an issue the check names some parts that are 4
// to 9 pixels too wide: that is the room around quiet buttons, and no word in them is cut.

import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { expectNothingCutOff } from '../../tests/well-made.ts'
import { browser, Copy } from './copy.ts'

const say = (line: string) => { process.stdout.write(`${line}\n`) }
const only = process.argv[2]?.split(',')
const pictures = join(tmpdir(), 'screens')
mkdirSync(pictures, { recursive: true })

/** Work beside what the bench made: a long name, a question, a file, a stuck one, something thrown away. */
async function fill(copy: Copy): Promise<{ issue: string; ask: number; file: number }> {
  const [one, two] = [await copy.agent('agent-k'), await copy.agent('agent-l')]
  const does = async (who: typeof one, ...words: string[]) => {
    const { code, out, err } = await copy.non(who, words)
    if (code !== 0) throw new Error(`${words.join(' ')}: ${out}${err}`)
    return /TST-\d+/.exec(out)?.[0] ?? ''
  }
  for (const who of [one, two]) await does(who, 'sign-on')
  const issue = await does(one, 'create', '--desc', 'The vat holds **40 litres**.', '--done-means', 'The wool is blue', '--priority', '2', 'Dye the wool in the big vat before the market opens, and keep a sample of each color for the book')
  await does(one, 'create', '--blocked-by', issue, 'Card the fleece')
  const [spin, wind, mend] = [await does(one, 'create', 'Spin the yarn for the winter socks'), await does(one, 'create', 'Wind the skeins'), await does(one, 'create', 'Mend the loom')]
  await does(one, 'claim', issue)
  await does(one, 'ask', issue, 'Which blue do you want?', '--choice', 'Indigo\nIt lasts longest.', '--choice', 'Woad', '--pick', 'Indigo')
  writeFileSync(join(one.folder, 'colors.md'), '# Colors\n\nIndigo, woad and madder.\n')
  await does(one, 'attach', issue, 'colors.md')
  await does(two, 'claim', spin)
  await does(two, 'stuck', spin, 'The wheel squeaks, and nobody has oil')
  await does(two, 'claim', wind)
  await does(two, 'done', wind, 'All twelve are wound.')
  await does(one, 'learn', '--source', issue, 'Wool shrinks in hot water, so the vat never gets warmer than 40 degrees.')
  await copy.call({ owner: { trash: [{ kind: 'issue', id: mend, held_by: null }] } })
  const ask = (await copy.call('ask_list')).find((asked) => asked.issue === issue)?.id ?? 0
  const file = (await copy.call({ view: { id: issue } })).attachments[0]?.id ?? 0
  return { issue, ask, file }
}

/** All sizes that are fixed numbers, and those that go by the page, a fifth larger. */
const larger = () => {
  const grow = (rules: CSSRuleList) => {
    for (const rule of rules) {
      if (rule instanceof CSSStyleRule) {
        for (const what of ['font-size', 'line-height']) {
          const size = /^([\d.]+)px$/.exec(rule.style.getPropertyValue(what))?.[1]
          if (size !== undefined) rule.style.setProperty(what, `${String(Number(size) * 1.2)}px`)
        }
      }
      if ('cssRules' in rule) grow((rule as CSSGroupingRule).cssRules)
    }
  }
  for (const sheet of document.styleSheets) grow(sheet.cssRules)
  document.documentElement.style.fontSize = '120%'
}

/** What Tab doesn't get to. In a list, a table or a row of choices the arrows go on from there. */
async function missed(page: Page): Promise<string[]> {
  await page.evaluate(() => { Object.assign(window, { reached: new Set<Element>() }) })
  for (let i = 0; i < 160; i++) {
    await page.keyboard.press('Tab')
    const isRound = await page.evaluate(() => {
      const { reached } = window as unknown as { reached: Set<Element> }
      const has = document.activeElement
      if (!has || has === document.body) return false
      const isAgain = reached.has(has)
      reached.add(has)
      return isAgain
    })
    if (isRound) break
  }
  return page.evaluate(() => {
    const reached = [...(window as unknown as { reached: Set<Element> }).reached]
    const groups = ['radiogroup', 'listbox', 'grid', 'menu', 'toolbar', 'tablist', 'slider'].map((role) => `[role=${role}]`).join()
    return [...document.querySelectorAll('button, a[href], input, textarea, [role=switch], [role=radio], [role=option], [role=row]')]
      .filter((one) => one.checkVisibility({ visibilityProperty: true }) && !one.closest('[aria-hidden=true], [inert], [aria-disabled=true], :disabled, .search-hit') && one.getAttribute('tabindex') !== '-1')
      .filter((one) => {
        const group = one.closest(groups)
        return !reached.some((has) => has === one || one.contains(has) || has.closest('label') === one || group?.contains(has) === true)
      })
      .map((one) => one.getAttribute('aria-label') ?? one.textContent.trim().slice(0, 60))
  })
}

const copy = await Copy.start(40)
const own = await browser()
try {
  const { issue, ask, file } = await fill(copy)
  const project = (await copy.call({ window: 'basics' })).projects[0]?.id ?? 0
  await copy.call({ owner: { set_look: { v: 1, theme: 'fleece', mode: 'mac', rows: 'roomy', icons: 'pencil', fonts: { app: { built: 'lexend' } }, own: {}, on: null, paint: { light: {}, dark: {} } } } })
  const team = '/team/TST'
  const all = Object.entries({
    search: '/search?words=wool', new: '/new', waiting: '/waiting', question: `/waiting?open=ask-${String(ask)}`, inbox: '/inbox', mine: '/mine',
    list: `${team}/issues?view=list`, board: `${team}/issues?view=board`, team: `${team}/settings`, statuses: `${team}/settings/issue-fields`, labels: `${team}/settings/issue-fields`,
    proof: `${team}/settings/reviews`, github: `${team}/settings/github`, newteam: '/teams/new', project: `/project/${String(project)}/issues`, brain: `/project/${String(project)}/brain`,
    projectsettings: `/project/${String(project)}/settings`, newproject: '/projects/new', issue: `/issue/${issue}`, issuehistory: `/issue/${issue}/history`, file: `/issue/${issue}/file/${String(file)}`,
    usage: '/usage', work: '/usage/work', crew: '/crew', accounts: '/settings/accounts', hooks: '/settings/accounts', trash: '/trash', preferences: '/settings', look: '/settings/appearance',
    backups: '/settings/backups', history: '/history', drafts: '/drafts', welcome: '/welcome',
  }).filter(([name]) => only?.includes(name) ?? true)
  const looks = async (name: string, path: string) => {
    const page = await copy.window(own, path, { width: 960, height: 640 })
    const isThere = async () => { await page.locator('main h1, [role=dialog] :is(h1, h2)').first().waitFor(); await page.waitForTimeout(600) }
    const cut = async (what: string) => {
      const found = await expectNothingCutOff(page).then(() => [], (why: unknown) => [...String(why).matchAll(/^.*\+ +"(.*)",?.*$/gm)].map(([, line = '']) => line.slice(0, 130)))
      if (found.length > 0) say(`${name}, ${what}: ${found.join('\n    ')}`)
    }
    await isThere()
    await cut('Lexend')
    await page.screenshot({ path: join(pictures, `${name}.png`) })
    const never = await missed(page)
    if (never.length > 0) say(`${name}: Tab doesn’t get to ${never.join(' | ')}`)
    await page.reload()
    await isThere()
    await page.evaluate(larger)
    await cut('a fifth larger')
    await page.screenshot({ path: join(pictures, `${name}-larger.png`) })
    await page.context().close()
  }
  await Promise.all([0, 1, 2].map(async (lane) => { for (const [i, [name, path]] of all.entries()) if (i % 3 === lane) await looks(name, path) }))
  say(`${String(all.length)} pages. Their pictures are in ${pictures}`)
} finally {
  await own.close()
  await copy.end()
}
