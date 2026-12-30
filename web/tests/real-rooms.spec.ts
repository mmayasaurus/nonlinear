import { expect, test } from './nonlinear.ts'

test.use({ issues: 5 })

test('an issue and its room share one draft and one saved comment across windows', async ({ nonlinear, openWindow }) => {
  const id = 'TST-1'
  await nonlinear.call({ window: { list_room: { issue: id } } })
  const issue = await openWindow({ path: `/issue/${id}` })
  const room = await openWindow({ path: `/rooms?room=${id}` })
  const draft = issue.getByPlaceholder('Leave a comment')
  const field = room.locator('.room-write textarea')
  await draft.fill('Keep these words')
  await draft.blur()
  await expect(field).toHaveValue('Keep these words')
  await room.getByRole('link', { name: 'Everyone', exact: true }).click()
  await expect(field).toHaveValue('')
  await room.getByRole('link', { name: /TST-1,/ }).click()
  await expect(field).toHaveValue('Keep these words')
  await room.getByRole('button', { name: 'Send', exact: true }).click()
  await expect(issue.getByText('Keep these words', { exact: true })).toBeVisible()
  await expect(draft).toHaveValue('')
  await expect(field).toHaveValue('')
  const saved = await nonlinear.call({ comments: { id } })
  expect(saved.filter(({ body }) => body === 'Keep these words')).toHaveLength(1)
})
