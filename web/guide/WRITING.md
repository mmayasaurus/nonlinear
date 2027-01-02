# Write an article for the guide

Put one Markdown file in `web/guide/articles/`. Its name without `.md` is its ID.
Keep that name, even if the title changes. Look at `trash.md` for a screen,
`bring-back.md` for a task and `claims.md` for an idea.

## The head

Start and end the head with `---` on a line by itself. Write one YAML field
per line. Put lists in square brackets. Quote a title that has a colon in it.

- Give the article a `title` and a `chapter` from `src/guide/chapters.ts`.
  For a screen with a fixed name, use that name as the title.
- Give `words` at least three different search terms.
- List the `files` and folders you read, starting at the top of the repository.
  In `gallery`, list the pages that show the buttons, such as
  `[prefs?show=Trash]`. Use `[]` if there are none.
- In `checked`, put the day and the commit you read, as in
  `checked: 2026-12-30 915a9784f6`.
- Write `tried: not yet` until you have done every step by hand in the running
  app. Then put the day and app version there, as in `tried: 2026-12-30 0.1.0`.
  Reading the code or looking at the gallery doesn’t count.
  Before a release, no article may still say `not yet` — `untried` in
  `src/guide/articles.ts` lists those that do.
- Only a screen has `screens`. Use the addresses from `src/screens/all.ts`.
  Give each page its own address, such as `/settings/appearance`. List tasks
  under `does` and up to three related articles under `related`, by ID.
- If needed, `keys` lists shortcut areas, `walk` names a guided way, `phone`
  lists phone screens and `was` lists earlier IDs that still lead here.

## The text

Begin with one paragraph of up to three sentences. Say what this is for.
A screen needs only that paragraph. For a task, follow it with `## Steps`
and a numbered list of at most seven steps. Either can end with
`## Good to know`. Give an idea its own headings.

Keep the text to 400 words. Explain new words as they come up. Leave out
“simply”, “just”, “easy”, “obviously” and exclamation marks. Name no agent.
If an example needs a person, call them Captain.

Use names from the code so they can change with the app.

| Write | What it means |
| --- | --- |
| `` `key:command` `` | The shortcut in `src/keys.ts` |
| `` `screen:/trash` `` | The screen’s name, with a link when it can open here |
| `` `button:Restore` `` | The words on the button, in bold. Use the fixed part if the rest varies. |
| `` `flag:stuck` `` | The flag and its name |
| `` `non:brief` `` | The command `non brief` |
| `` `word:claim` `` | A word with its explanation from `src/words/about.ts` (use `` `word:claim|claims` `` for another form) |
| `[More about claims](guide:claims)` | A link to another article |
| `![The trash](gallery:prefs?show=Trash)` | A place for a picture. It shows nothing yet. |
| `` `setting:word-count` `` | The setting’s name, with a link to its row. The names are in `src/screens/settings/table.ts`. |

Check each `button:` label and `non:` command yourself because no test checks them.
Don’t type a shortcut by hand or link to the web. A block of code stays as
written. HTML shows as text.

## Look at it

In `web/`, run `npm run gallery` and open `/gallery.html?only=guide`.
The list marks articles that still need a try by hand. Add `&show=bring-back`
to open one directly. Restart the gallery after editing an article.
Check each screen, button and command against the running app before recording a try.
