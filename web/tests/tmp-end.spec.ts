import { test } from '@playwright/test'
import { openGallery } from './gallery.ts'
for (const busy of [0, 60, 200]) test(`end ${String(busy)}`, async ({ page }) => {
  await openGallery(page)
  const box = await page.evaluate((busy) => {
    const box = document.createElement('div')
    box.style.cssText = 'position:fixed;left:20px;top:20px;width:300px;height:200px;overflow:auto;z-index:999999;background:white'
    const tall = document.createElement('div'); tall.style.height = '4000px'; box.append(tall)
    document.body.append(box)
    const log: string[] = []
    const real = performance.now.bind(performance)
    ;(window as unknown as { log: string[] }).log = log
    const start = real()
    const say = (what: string) => log.push(`${what}@${String(Math.round(real() - start))}:${String(Math.round(box.scrollTop))}`)
    for (const kind of ['wheel', 'scroll', 'scrollend']) window.addEventListener(kind, () => { say(kind) }, { capture: true, passive: true })
    log.push('has ' + String('onscrollend' in window))
    const draw = () => { const t = real(); while (real() - t < busy); requestAnimationFrame(draw) }
    if (busy > 0) requestAnimationFrame(draw)
    return true
  }, busy)
  void box
  await page.mouse.move(100, 100)
  for (const by of [102, 102]) { await page.mouse.wheel(0, by); await page.waitForTimeout(1500) }
  await page.evaluate(() => { (window as unknown as { log: string[] }).log.push('BY CODE'); const b = [...document.querySelectorAll('div')].at(-1)?.parentElement; if (b) b.scrollTop += 50 })
  await page.waitForTimeout(800)
  process.stdout.write(`SAY ${String(busy)} ` + (await page.evaluate(() => (window as unknown as { log: string[] }).log)).join(' ').slice(0, 1500) + '\n')
})
