export interface Word {
  word: string
  says: string
  was?: string[]
  guideOnly?: boolean
}

export const about: readonly Word[] = [
  { word: 'claim', says: 'A claim reserves one issue for one agent to work on or check.', guideOnly: true },
]
