/** The CSS of a screen in the mode that somebody chose for it. Every page asks for the mode of the Mac, and two
    screens side by side can have one each. */
export const inMode = (css: string, mode: 'dark' | 'light') =>
  css.replace(/\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)/gi, (_, which: string) => (which.toLowerCase() === mode ? '(min-width: 0px)' : '(max-width: 0px)'))
