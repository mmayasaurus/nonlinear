import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'
import { readHead } from './head.ts'
import { shapeFaults } from './shape.ts'

export function guide(): Plugin {
  return {
    name: 'guide',
    config() {
      const folder = 'guide/articles'
      const articles = readdirSync(folder).filter((name) => name.endsWith('.md')).sort().map((name) => {
        const file = join(folder, name)
        const source = readFileSync(file, 'utf8')
        const article = readHead(file, source)
        const start = Array.isArray(article) ? 0 : source.split('\n').length - article.text.split('\n').length
        const faults = Array.isArray(article) ? article : shapeFaults(article)
        if (faults.length) throw new Error(faults.map(({ line, says }) => `${file}:${String(start + line)}: ${says}`).join('\n'))
        return article
      })
      return { define: { __GUIDE_ARTICLES__: JSON.stringify(articles) } }
    },
  }
}
