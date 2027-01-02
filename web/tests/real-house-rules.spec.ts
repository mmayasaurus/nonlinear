import { expect, expectRefusalIsSaid, expectWellMade, looks, test } from './nonlinear.ts'

// The page "Rules" from end to end: what the owner writes here is what an agent reads.

const rule = (words: string, on = true) => ({ id: 0, words, is_for: ['everybody' as const], on })

test('a rule is written, changed, switched off, thrown away and brought back, and its agent hears it', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ path: '/settings/rules', mayComplain: true })
  const agent = await nonlinear.asAgent('agent-a')
  const told = async () => (await agent.call('rules')).text

  await page.getByRole('button', { name: /^Explain new words/ }).click()
  await expect(page.getByRole('textbox', { name: 'What should be different?' })).toHaveValue('Explain new words the first time you use them')
  await page.getByRole('button', { name: 'Add rule' }).click()
  const every = page.getByRole('list', { name: 'Rules for every agent' })
  await expect(every.getByRole('listitem')).toHaveCount(1)
  expect(await told()).toContain('for every agent:\n> Explain new words the first time you use them')

  await every.getByRole('button', { name: /^Edit rule/ }).click()
  await page.getByRole('textbox', { name: 'Edit rule' }).fill('Explain every new word')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(every).toContainText('Explain every new word')
  expect(await told()).toContain('> Explain every new word')
  // The words are in the form already before the list has them.
  await expect(every.getByRole('button', { name: 'Edit rule: Explain every new word' })).toBeVisible()

  await every.getByRole('switch').press('Space')
  await expect.poll(told).toBe('')
  await page.keyboard.press('Meta+z')
  await expect.poll(told).toContain('> Explain every new word')

  await every.getByRole('button', { name: /^More about this rule/ }).click()
  await page.getByRole('menuitem', { name: 'Move to Trash' }).click()
  await expect(page.getByText('No rules yet')).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).last().click()
  await expect(every.getByRole('listitem')).toHaveCount(1)

  // Another window changes the rule meanwhile. Nothing of either is lost without a word.
  const edit = page.getByRole('textbox', { name: 'Edit rule' })
  await every.getByRole('button', { name: /^Edit rule/ }).click()
  await edit.fill('Mine')
  const was = { ...rule('Explain every new word'), id: 1 }
  await nonlinear.call({ owner: { save_house_rule: { from: was, to: { ...was, words: 'Theirs' }, not_a_key: false } } })
  await expect(page.getByText('This rule changed in another window.')).toBeVisible()
  await edit.press('Meta+Enter')
  await page.getByRole('button', { name: 'Replace saved rule' }).click()
  await expect(every).toContainText('Mine')
  expect(await told()).toContain('> Mine')
  // And its words stay when the rule goes.
  await every.getByRole('button', { name: /^Edit rule/ }).click()
  await edit.fill('Mine too')
  await edit.press('Escape')
  await expect(edit).toHaveCount(0)
  await nonlinear.call({ owner: { trash: [{ kind: 'house_rule', id: '1' }] } })
  await expect(page.getByRole('region', { name: 'Unsent draft' })).toContainText('Mine too')
  await page.getByRole('button', { name: 'Discard my draft' }).click()
  await nonlinear.call({ owner: { put_back: [{ kind: 'house_rule', id: '1' }] } })
  await expect(every.getByRole('listitem')).toHaveCount(1)
  // The keys rest for 0.4 seconds after a line came by itself.
  await page.waitForTimeout(500)
  await expectRefusalIsSaid(page, () => every.getByRole('switch').press('Space'))
})

test('a rule for one agent stands under it, and the page says what that agent gets', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ path: '/settings/rules?for=crew-1' })
  await page.getByRole('button', { name: 'Write a rule' }).click()
  await page.getByRole('textbox', { name: 'What should be different?' }).fill('Slow down at dates')
  await page.getByRole('button', { name: 'Add rule' }).click()
  await expect(page.getByRole('list', { name: /^Rules for agent-a/ })).toContainText('Slow down at dates')
  await page.getByRole('link', { name: 'What agent-a gets' }).click()
  const { text } = await (await nonlinear.asAgent('agent-a')).call('rules')
  await expect(page.getByRole('region', { name: 'Word for word' }).locator('.house-exact')).toHaveText(text)
  expect((await (await nonlinear.asAgent('agent-b')).call('rules')).text).toBe('')
  const crew = await openWindow({ path: '/crew' })
  await crew.getByRole('button', { name: 'More about agent-a' }).press('Enter')
  await crew.getByRole('menuitem', { name: 'View rules' }).press('Enter')
  await expect(crew.getByRole('region', { name: 'Word for word' }).locator('.house-exact')).toHaveText(text)
})

for (const { name, ...look } of looks) {
  test(`the rules: ${name}`, async ({ nonlinear, openWindow }) => {
    await nonlinear.call({ owner: { save_house_rule: { from: null, to: rule('Explain new words the first time you use them'), not_a_key: false } } })
    await nonlinear.call({ owner: { save_house_rule: { from: null, to: rule('Write a short note before changing an older test', false), not_a_key: false } } })
    const page = await openWindow({ path: '/settings/rules', ...look })
    await expect(page.getByRole('list', { name: 'Rules for every agent' })).toBeVisible()
    await expectWellMade(page)
    await page.getByRole('button', { name: 'Custom instructions…' }).click()
    await expect(page.getByRole('dialog', { name: 'Custom instructions' })).toBeVisible()
    await expectWellMade(page)
    const gets = await openWindow({ path: '/settings/rules?gets=1', ...look })
    await expect(gets.getByRole('region', { name: 'Word for word' })).toBeVisible()
    await expectWellMade(gets)
  })
}
