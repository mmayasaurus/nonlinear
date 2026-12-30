import { expect, test } from './nonlinear.ts'

test('an edit arriving while the page has focus preserves both writers’ paragraphs', async ({ nonlinear, openWindow }) => {
  const text = 'First paragraph.\n\nSecond paragraph.'
  const page = await nonlinear.call({ new_page: { project: null, parent: null, private: false, name: 'Notes', text } })
  const window = await openWindow({ path: `/docs?doc=${String(page)}` })
  await window.getByRole('button', { name: 'Edit page', exact: true }).click()
  const field = window.getByRole('textbox', { name: 'Notes, as text' })
  await field.focus()
  const agent = await nonlinear.asAgent('agent-a')
  await agent.call({ sign_on: { hooked: false, wrapped: false, take_over: false } })
  const read = { page: { page, version: null, section: null } }
  await agent.call(read)
  const answer = await agent.call({
    write_page: { page, text: text.replace('Second', 'Their second'), section: null, from: null, start: null, take_out: false, append: false, beside: false, cuts: false },
  })
  expect(answer).toHaveProperty('done')
  await expect(field).toHaveValue(text)
  await field.fill(text.replace('First', 'My first'))
  await field.blur()
  const joined = 'My first paragraph.\n\nTheir second paragraph.'
  await expect.poll(async () => (await nonlinear.call(read)).text).toBe(joined)
  await expect(field).toHaveValue(joined)
  await window.reload()
  await expect(window.getByText('Their second paragraph.', { exact: true })).toBeVisible()
})
