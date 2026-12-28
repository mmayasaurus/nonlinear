import { expect, test } from './nonlinear.ts'
test('who has the focus', async ({ nonlinear, openWindow }) => {
  await nonlinear.call({ owner: { trash: [{ kind: 'team', id: 'TST' }] } })
  const page = await openWindow({ mayComplain: true })
  await expect(page.getByRole('textbox')).toBeFocused()
  await page.evaluate(() => {
    const w = window as unknown as { log: string[] }
    w.log = []
    const name = (e: Element | null) => e ? `${e.tagName}.${e.className}[${e.getAttribute('aria-label') ?? e.parentElement?.parentElement?.textContent ?? ''}]`.slice(0, 90) : 'none'
    const t0 = performance.now()
    const say = (x: string) => w.log.push(`${String(Math.round(performance.now() - t0))} ${x} | active ${name(document.activeElement)}`)
    for (const k of ['focusin', 'focusout', 'keydown'] as const) document.addEventListener(k, (e) => { say(`${k} ${(e as KeyboardEvent).key ?? ''} ${name(e.target as Element)}`) }, true)
    new MutationObserver(() => { say('h1 ' + (document.querySelector('h1')?.textContent ?? '')) }).observe(document.body, { subtree: true, childList: true })
  })
  await page.keyboard.type('Sam')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Your first team' })).toBeVisible()
  await page.keyboard.type('Recipe book')
  await page.waitForTimeout(1500)
  const value = await page.getByRole('textbox', { name: 'What do its issues begin with?' }).inputValue()
  if (value !== 'REC') console.log(value, JSON.stringify(await nonlinear.call({ window: 'drafts' })), '\n' + (await page.evaluate(() => (window as unknown as { log: string[] }).log)).join('\n'))
  expect(value).toBe('REC')
})
