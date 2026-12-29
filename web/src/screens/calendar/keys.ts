// The names of the lines that can have the focus in the calendar. Most are the ID of an issue.

/** An issue that is late stands on its day too. So its line here has a key of its own. */
const LATE = 'late '
export const lateKey = (id: string) => `${LATE}${id}`
/** The line of a day that says "2 more". It is no issue, but it can have the focus. */
const MORE = 'more '
export const moreKey = (day: string) => `${MORE}${day}`
export const isMoreKey = (key: string) => key.startsWith(MORE)
export const idOfKey = (key: string) => (key.startsWith(LATE) ? key.slice(LATE.length) : key)
