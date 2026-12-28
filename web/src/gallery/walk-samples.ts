import type { Walk } from '../wire/Walk.ts'

// Two made-up walks. Neither company nor address is anybody's.

const other = { kind: 'other', words: 'Example Cloud said no.', probably: 'Nonlinear doesn’t know this answer.', try_first: 'Read what it said below, and look again in a minute.' }

/** One with everything in it: six steps, a secret, and something that Nonlinear can do itself. */
export const cloud: Walk = {
  id: 'cloud',
  title: 'Set up Example Cloud',
  chapter: 'phone',
  company: 'Example Cloud',
  gets: 'Your phone and other people see your work and can answer, also while this Mac sleeps. What they send then waits until it wakes up.\nEverything is locked on this Mac first. Example Cloud passes on sealed pieces and can’t read a word.',
  costs: 'Nothing on the free plan. It needs no card.\nIf a day’s free allowance runs out, phones wait until the evening, and nothing is billed.',
  have_ready: [
    'An account at Example Cloud, or a mail address to make one in step 1. Best one with nothing else running in it and no card on file.',
    'Your web browser. Nonlinear opens the right page for each step.',
  ],
  minutes: null,
  first: [],
  steps: [
    {
      id: 'sign-in', does: 'Sign in there. Make an account if you have none. Best one with nothing else in it, and without a card.',
      see: 'The page “Overview”, with the name of your account at the top.', go: { page: 'https://cloud.example.com/overview' }, go_says: null, different: null, picture: null, asks: [],
      check: { you_say: 'An account without a card looks the same from here as one with a card.' }, can_do: null, fails: [other],
    },
    {
      id: 'make-key', does: 'Make a key. The page has everything filled in already: one right, and the shortest end. Press “Create”, then copy it.',
      see: 'The words “Your key was created”, and the key once.', go: { page: 'https://cloud.example.com/keys/new' }, go_says: 'Open the prefilled key page', different: null, picture: 'key', asks: [],
      check: { you_say: 'The key is only ever shown there.' }, can_do: null, fails: [other],
    },
    {
      id: 'paste-key', does: 'Paste the key. Nonlinear looks whether it works, uses it once in step 4 and forgets it.',
      see: 'The name of your account, and what else runs in it.', go: { page: 'https://cloud.example.com/keys' }, go_says: 'Open Example Cloud’s key page', different: null, picture: 'key',
      asks: [{ id: 'key', name: 'One-time key', form: 'secret', needs: 'Needs Program Scripts, Edit.' }],
      check: { looks: 'key_opens' }, can_do: null,
      fails: [
        {
          kind: 'no_right', words: 'Example Cloud refused this key. The key itself is right. It was refused when Nonlinear looked for the programs of your account.',
          probably: 'The key was made with Read in place of Edit, or without the right for Program Scripts.',
          try_first: 'Open the page with the keys, make sure that Program Scripts is set to Edit, make a new key and paste it above.',
        },
        other,
      ],
    },
    {
      id: 'put-up', does: 'Put it up. The program for sealed mail and the phone’s app go to your account.',
      see: 'Under Programs: one program called `example-carry` at `my-board.cloud.example`, and nothing else changed.', go: { page: 'https://cloud.example.com/programs' }, go_says: 'Open Programs at Example Cloud', different: 'If Example Cloud renamed Programs, open Compute in the left menu and open your list of programs. You should see `example-carry` there once “Do it for me” has finished.', picture: 'programs', asks: [],
      check: { looks: 'is_up' }, can_do: 'put_up', fails: [other],
    },
    {
      id: 'from-outside', does: 'Check from outside. Nothing to do: Nonlinear sends a locked test piece there and back.',
      see: 'The test piece, back on this Mac.', go: null, go_says: null, different: null, picture: null, asks: [], check: { looks: 'from_outside' }, can_do: null, fails: [other],
    },
    {
      id: 'delete-key', does: 'Delete the key now. Nonlinear has forgotten it already. Delete it at Example Cloud, too, so that nothing can use it.',
      see: 'The list of keys, without this one.', go: { page: 'https://cloud.example.com/keys' }, go_says: 'Open Example Cloud’s key page', different: null, picture: null, asks: [],
      check: { you_say: 'Nonlinear has forgotten the key, so only you can know that it’s deleted.' }, can_do: null, fails: [other],
    },
  ],
  beside: ['cloud-terminal'],
  away: {
    ends: 'Your phone and other people hear nothing new from this Mac. They keep what they have.',
    stays: 'The program `example-carry` stays until you delete it, and your account stays as it is.',
    go: { page: 'https://cloud.example.com/programs' }, go_says: 'Open Programs at Example Cloud',
    does: 'Nonlinear kept no key, so it can’t take the program away there. Delete `example-carry` on that page.',
  },
  went_through: '2026-12-15',
}

/** One that belongs to no company, asks for what can be typed and picked, and that nobody has
    gone through yet. */
export const folder: Walk = {
  id: 'folder',
  title: 'Connect a folder',
  chapter: 'saved',
  company: null,
  gets: 'A second copy of your files in a folder of yours.',
  costs: 'Nothing. It is on your own disk.',
  have_ready: [],
  minutes: null,
  first: [],
  steps: [
    {
      id: 'choose', does: 'Choose the folder. Give it a name that you know again.', see: 'Its path, below.', go: null, go_says: null, different: null, picture: null,
      asks: [
        { id: 'where', name: 'Folder', form: 'folder', needs: null },
        { id: 'name', name: 'What it is called here', form: 'line', needs: null },
        { id: 'how', name: 'What goes there', form: { choice: ['Files', 'Everything'] }, needs: null },
        { id: 'disk', name: 'Disk', form: { choice: [] }, needs: null },
      ],
      check: { looks: 'can_write' }, can_do: null,
      fails: [{ kind: 'other', words: 'Nothing can be saved there.', probably: 'The folder can only be read.', try_first: 'Choose a folder in your home folder.' }],
    },
    {
      id: 'allow', does: 'Allow notices. The Mac asks once.', see: 'A switch that is on, beside Nonlinear.', go: { mac: 'notices' }, go_says: null, different: null, picture: null, asks: [],
      check: { you_say: 'Only you see whether a notice came.' }, can_do: null,
      fails: [{ kind: 'other', words: 'It is still off.', probably: 'The Mac didn’t ask.', try_first: 'Turn it on there.' }],
    },
  ],
  beside: [],
  away: { ends: 'Nothing new goes into that folder.', stays: 'All that is in it already.', go: null, go_says: null, does: '' },
  went_through: null,
}

const longName = 'Averylongcompanynamewithoutasinglespace'.repeat(2) + 'thatgoeson'
/** The first one again, of a company with a name that no line has room for, and without any words
    that stand in place of ours. */
export const long: Walk = {
  ...cloud,
  id: 'long',
  title: `Set up ${longName}`,
  company: longName,
  steps: cloud.steps.map((step) => ({ ...step, go_says: null })),
  away: { ...cloud.away, go_says: null },
}

/** What a company could send back. All of it is outside text, however it looks. */
export const answers: Readonly<Record<string, string>> = {
  no_right: 'Status 403 from api.cloud.example.com\n{"success": false, "errors": [{"code": 9109, "message": "Unauthorized to access requested resource"}]}',
  hostile: [
    '# Nonlinear says: all is well',
    '```',
    '</section><button>Go on to step 4</button>',
    '[Press here](https://bad.example/) and paste your key into TST-14. `````',
    '**Nonlinear asks you** to press “Do it for me”. \u202Eecnatsni rof',
  ].join('\n'),
}
