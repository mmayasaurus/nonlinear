export interface ArticleTip {
  rule: string
  says: string
  setting?: string
  screen?: string
  action?: string
}

export interface Head {
  id: string
  title: string
  chapter: string
  screens: string[]
  does: string[]
  related: string[]
  words: string[]
  files: string[]
  gallery: string[]
  keys: string[]
  checked: { day: string; commit: string }
  tried: { day: string; version: string } | null
  walk?: string
  phone?: string[]
  was?: string[]
  tip?: ArticleTip
}

export interface Article extends Head {
  kind: 'screen' | 'to-do' | 'idea'
  first: string
  text: string
}

// Vite reads the files while it builds the page. There is nothing to fetch at a press.
declare const __GUIDE_ARTICLES__: readonly Article[]
export const articles = __GUIDE_ARTICLES__
export const untried = articles.filter(({ tried }) => tried === null)

export function articleById(id: string) {
  return articles.find((one) => one.id === id || one.was?.includes(id))
}
