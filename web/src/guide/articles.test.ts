import { expect, test } from 'vitest'
import { settingById, teamSettingById } from '../screens/settings/table.ts'
import { articleById, articles } from './articles.ts'
import { formsIn } from './forms.ts'
import { named } from './names.ts'

test('each name in the guide leads to an article or a name in the app', () => {
  const missing: string[] = []
  const tipRules = new Set<string>()
  for (const article of articles) {
    const file = `guide/articles/${article.id}.md`
    for (const form of formsIn(article.text)) {
      if ('button' in form || 'non' in form || 'picture' in form) continue
      if (named(form, {})) continue
      for (const [kind, value] of Object.entries(form)) {
        missing.push(`${file}: ${kind === 'article' ? 'guide' : kind}:${value}`)
      }
    }
    for (const screen of article.screens) {
      if (!named({ screen }, {})) missing.push(`${file}: screens: ${screen}`)
    }
    for (const field of ['does', 'related'] as const) {
      for (const id of article[field]) {
        if (!articleById(id)) missing.push(`${file}: ${field}: ${id}`)
      }
    }
    if (article.tip) {
      const { rule, setting, screen } = article.tip
      if (tipRules.has(rule)) missing.push(`${file}: duplicate tip rule: ${rule}`)
      tipRules.add(rule)
      if (setting !== undefined && !settingById(setting) && !teamSettingById(setting)) {
        missing.push(`${file}: tip.setting: ${setting}`)
      }
      if (screen !== undefined && !named({ screen }, {})) {
        missing.push(`${file}: tip.screen: ${screen}`)
      }
    }
  }
  expect(missing).toEqual([])
})
