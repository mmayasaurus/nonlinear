# Mockups

The approved look, and the scripts that draw it.

- `kit.py`: palettes for every theme (light and dark), all three icon sets, status marks, crew portraits
- `board.py`, `screens.py`, `more.py`: the screens
- `daily.py`: the screens that stage 1b adds for every day: flags, New issue, menus, the bar for several issues, `⌘K`, both values.
- `needs_you.py`: what needs you: Inbox, a notice on the Mac, My issues, the strip with an agent's work, the history of an issue, the trash, moving a card that an agent has, search, the list of shortcuts
- `setup.py`: setting up: the first start, the team switcher
- `accounts.py`: AI accounts, hooks, adding an agent, retiring one
- `teams.py`: a team's settings, a project's settings, linking GitHub
- `usage.py`: Usage and stats: how full the AI plans are, tokens, and the work that was done
- `rest.py`: preferences, backups, looking inside one, the bars of the copies
- What several of the new screens share is at the end of `kit.py`: every flag with its mark, color and word, menus, small windows, keys
- `project/`: the finished screens, made to open in a Claude Design canvas
- `python3 build.py` redraws `project/` and says whether every color can be read. The new screens are on the canvas page "New in 1b", one row for each, with dark and the smallest window (960 by 640) at the right. `node static.mjs` then writes plain pages to `static/` that open in any browser

These are pictures with working buttons, not app code. Take the colors, icons and spacing from here. Don't build the app on top of them.
