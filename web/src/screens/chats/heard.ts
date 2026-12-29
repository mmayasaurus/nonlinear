/** So much of an answer is read out by itself. The rest stands in the chat. */
const MOST = 1000

/** An answer as somebody would read it aloud: without the signs for bold, code and heads. */
export function plainWords(text: string): string {
  const plain = text
    .slice(0, MOST * 2)
    .replace(/^\s*(?:`{3,}|~{3,}).*$/gm, '')
    .replace(/^\s*(?:#{1,6}|>)\s+/gm, '')
    .replace(/!?\[([^\]\n]*)\]\([^)\n]*\)/g, '$1')
    .replace(/(\*\*|__|`)/g, '')
    .replace(/\n{2,}/g, '\n')
    .trim()
  if (plain.length <= MOST && text.length <= MOST * 2) return plain
  const cut = plain.slice(0, MOST)
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), MOST / 2))}… The rest is in the chat.`
}
