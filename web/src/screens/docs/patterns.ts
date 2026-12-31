/** What an empty page can begin with. It is only text: from there on it is a page like any other. */
export const patterns: readonly { name: string; text: string }[] = [
  {
    name: 'Meeting notes',
    text: '**When:** \n**Who:** \n\n## What we talked about\n\n- \n\n## What we decided\n\n- \n\n## What happens next\n\n- [ ] \n',
  },
  {
    name: 'Decision',
    text: '> [!note]\n> What we will do, in one sentence.\n\n## Why it came up\n\n\n## What we looked at\n\n| Choice | Good | Not so good |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |\n\n## What we decided, and why\n\n\n## When to look at it again\n\n',
  },
  {
    name: 'How-to',
    text: 'What this is for, and when you need it.\n\n## Before you begin\n\n- \n\n## Steps\n\n1. \n2. \n3. \n\n## If something goes wrong\n\n- \n',
  },
  {
    name: 'Plan',
    text: '## Goal\n\nWhat will be different when this is done.\n\n## Steps\n\n- [ ] \n- [ ] \n\n## What could go wrong\n\n- \n\n## Open questions\n\n- \n',
  },
]
