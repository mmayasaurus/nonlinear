import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, expectWellMade, looks, test } from './nonlinear.ts'

for (const { name, ...how } of looks) {
  test(`local tools and skills on each account, with private settings hidden, ${name}`, async ({ nonlinear, openWindow }) => {
    const { home } = nonlinear
    const guide = join(home, '.claude/skills/sample-guide')
    mkdirSync(guide, { recursive: true })
    mkdirSync(join(home, '.codex'), { recursive: true })
    mkdirSync(join(home, '.gemini/config'), { recursive: true })
    writeFileSync(join(guide, 'SKILL.md'), 'xylophone')
    writeFileSync(join(home, '.claude.json'), JSON.stringify({
      mcpServers: { notes: { command: 'notes-list', args: ['--token', 'xylophone'], env: { PRIVATE_TOKEN: 'xylophone' } } },
    }))
    const config = join(home, '.codex/config.toml')
    const server = '[mcp_servers.memo]\ncommand = "notes-list"\n'
    writeFileSync(config, server)
    // The reload below ends the wait for changes.
    const page = await openWindow({ path: '/settings/tools', ...how, causes: [/^failed: \/v1\/(changes|call)$/] })
    const button = (label: string) => page.getByRole('button', { name: label, exact: true })
    const answer = (words: string) => page.getByRole('button', { name: new RegExp(`^${words}: .* and `) })
    await button('Show accounts for notes').press('Enter')
    const details = page.locator('.tools-open')
    await expect(details).toContainText('memo')
    await expect(details).toContainText('Private settings hidden')
    await button('Show setup instructions for notes on other accounts').click()
    await expect(details.locator('code')).toHaveText('agy mcp add --help')
    await expect(page.locator('body')).not.toContainText('xylophone')
    await expectWellMade(page)
    await page.getByRole('radio', { name: 'Skills', exact: true }).press('Space')
    await button('Show accounts for sample-guide').click()
    await expect(page.locator('body')).not.toContainText('xylophone')
    await expectWellMade(page)
    await page.getByRole('radio', { name: 'Tools', exact: true }).press('Space')
    writeFileSync(config, server + 'args = ["another-folder"]\n[mcp_servers.notes]\ncommand = "second"\n')
    await button('Refresh').click()
    await expect(button('Show accounts for memo')).toBeVisible()
    // Another window puts both together: whoever was on the line that goes is on a line still.
    const { questions: [asked], rows } = await nonlinear.call({ window: 'tools' })
    if (!asked) throw new Error('Nothing is asked about the two tools')
    const say = (was: boolean | null, same: boolean | null) => nonlinear.call({ window: { same_tool: { pair: { ...asked.pair, same: was }, same } } })
    await say(null, true)
    const left = new Set((await nonlinear.call({ window: 'tools' })).rows.map((row) => row.id))
    await say(true, null)
    const going = page.locator(`li[data-key="${rows.find((row) => !left.has(row.id))?.id ?? ''}"]`)
    await going.getByRole('button', { name: /^Show accounts/ }).focus()
    await say(null, true)
    await expect(going).toHaveCount(0)
    await expect(page.locator('li[data-key]:focus')).toHaveCount(1)
    await say(true, null)
    await answer('Yes, same').click()
    await expect(answer('Yes, same')).toHaveCount(0)
    await page.locator('.toast').getByRole('button', { name: 'Undo', exact: true }).click()
    await expect(answer('Yes, same')).toBeVisible()
    await answer('No, two tools').click()
    await expect(answer('No, two tools')).toHaveCount(0)
    await page.reload()
    await page.getByRole('button', { name: /More options/ }).click()
    await expect(answer('Yes, same')).toBeVisible()
  })
}
