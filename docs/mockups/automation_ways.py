"""The schedule belongs to the automation. The steps belong to the way."""
from datetime import timedelta
from functools import partial

import automations as auto
from accounts import LINK, footer, title
from agent_choices import choice
from canvas import words
from canvas_work import FILL, PANE, ROW, button, desc, line, pick, variants
from chats import number, ring
from daily import DOWN, page
from kit import PRIM, SEC, Page, dialog, newest, veil
from needs_you import TICKS, realtick
from planning import day
from routing import card, column, crewpage, far, flip, waybar, wayline
from teams import form
from usage import person, table

WAY = "Research, write, check"
MODELS = [("Niddy", "Gemini 3 Pro"), ("Merino", "Opus 5.6"), ("Madder", "GPT-6.3-Astra")]


def schedule(frequency="Every other week", small=False, mode="Light"):
    p = Page()
    choices = ["Every few minutes", "Every few hours", "Several times a day", "Weekdays",
               "Every week", "Every other week", "Day of the month", "Last day of the month", "Custom…"]
    def option(t):
        on = t == frequency
        style = (f'{ROW}; padding: 0 10px; min-height: 34px; border-radius: 6px; '
                 f'{"background: var(--sel); font-weight: 600" if on else ""}')
        return (f'<div role="radio" aria-checked="{str(on).lower()}" tabindex="{0 if on else -1}" '
                f'style="{style}">{ring(on)}{t}</div>')
    options = f'<div role="radiogroup" aria-label="How often" style="width: 218px">{"".join(map(option, choices))}</div>'
    custom = frequency == "Custom…"
    if custom:
        when = ('<strong>Cron</strong><input aria-label="Cron" value="0 8 * * 1" '
                'style="font-family: monospace; padding: 9px 12px; border: 1px solid var(--acc); border-radius: 7px; '
                'background: var(--card)">' + desc("Every Monday at 8:00 AM"))
    else:
        date_label = "Next on" if frequency == "Every week" else "Starting"
        when = (f'<strong>{date_label} {day(auto.NEXT_MON)}</strong><div style="{ROW}">'
                + pick(p, "Monday") + desc("at") + pick(p, "8:00 AM") + '</div>' + desc(frequency))
    weeks = 2 if frequency == "Every other week" else 1
    dates = [auto.NEXT_MON + timedelta(weeks=i * weeks) for i in range(5)]
    rows = "".join(f'<li style="{ROW}; min-height: 31px; border-bottom: 1px solid var(--line)">'
                   f'{d:%A}, {day(d)}{FILL}8:00 AM</li>' for d in dates)
    times = (f'<div style="flex: 1; display: grid; gap: 8px">{when}<strong style="margin-top: 12px">Next 5 times</strong>'
             f'<ol style="list-style: none; margin: 0; padding: 0">{rows}</ol></div>')
    body = f'<div style="{ROW}; align-items: flex-start; gap: 26px; padding: 18px 20px">{options}{times}</div>'
    sheet = dialog("Schedule", 622, title("How often?") + body +
                   footer("New York time", "Cancel", button("Use this schedule", PRIM)))
    behind = auto._back_body(p, small) if frequency == "Every week" else auto._automations_body(p, small)
    return page("Custom schedule" if custom else "Choose a schedule", p,
                auto.autoframe(p, behind, small, veil(sheet, 70 if small else 160)), small, mode=mode)


def research(ask=False):
    p = Page()
    steps = [(name, text, [(agent, model, "")]) for (agent, model), (name, text) in zip(MODELS, [
        ("1 · Research", "Find three sources. Pass on the links."),
        ("2 · Write", "Write a short page. Include the sources."),
        ("3 · Check", "Check the page against its sources.")])]
    head = (f'<div style="{ROW}">{button("Ways of working", LINK, "Ways")}{far(p)}'
            f'<h2 style="font-size: 20px">{WAY}</h2>{FILL}{button("Add a step", SEC, "WayStep")}</div>')
    who = choice(p, MODELS[2][1], work=True, label=False, target="AgentsPickAIWork")
    opened = (f'<div style="{PANE}; flex: 1; border: 1px solid var(--line); border-radius: 10px">'
              + line("<strong>3 · Check</strong>", button("Edit step…", SEC, "WayAsk"))
              + line("Who does it", who)
              + line("From Write", "Draft page and source links")
              + line("Hand over", "Checked page or a list of corrections")
              + line("If it needs changes", "Back to 2 · Write, at most twice") + '</div>')
    body = head + desc("Each run gets an issue in Phone app.") + wayline(p, steps, open_="3 · Check", inside=opened)
    body += (f'<div style="{ROW}; margin: 20px 0 0 34px">{desc("3 agents · Up to 7 steps with corrections")}'
             f'{FILL}{button("See automation", LINK, "AutomationWay")}{button("Start…", PRIM)}</div>')
    overlay = ""
    if ask:
        inputs = "".join(f'<label style="{ROW}">{realtick(p, t in ("Page", "Files"))}{t}</label>'
                         for t in ("Answer", "Page", "Files", "Issue"))
        content = (form("Step", pick(p, "Ask an agent"), False, first=True)
                   + form("What to do", words("Check each claim against its source. List any corrections.", 64), False, top_=True)
                   + form("Who does it", who, False)
                   + form("From step 2", f'<div style="{ROW}; gap: 16px">{inputs}</div>', False)
                   + form("Hand over", words("Checked page or a list of corrections"), False)
                   + form("If it needs changes", f'<div style="{ROW}">Back to {pick(p, "2 · Write")} at most {number(2, 46)} times</div>', False))
        sheet = dialog("Edit step", 658, title("3 · Check") + f'<div style="padding: 4px 20px 12px">{content}</div>'
                       + footer("Research, write, check", "Cancel", button("Save step", PRIM, "WayResearch")))
        overlay = veil(sheet, 138)
    return page(WAY, p, crewpage(p, "ways", column(body, wide=858), over=overlay), extra_css=TICKS)


def starts_way():
    p = Page()
    head = auto.crumb_bar(p, "Weekly research", desc("Off") + flip(False, "Weekly research"))
    when = button("Mondays at 8:00 AM" + DOWN(p, 11), SEC, "AutomationCron")
    then = f'<div style="{ROW}">{pick(p, "Start a way of working")}{button(WAY, SEC, "WayResearch")}{FILL}{button("See steps", LINK, "WayResearch")}</div>'
    body = (head + form("When", when, False, auto.next_mondays(), first=True)
            + form("Only if", pick(p, "The last run is finished"), False)
            + form("Then", then, False, "Niddy looks it up. Merino writes. Madder checks.")
            + form("Save runs in", pick(p, "Phone app"), False)
            + form("Ask for", words("What changed in phone accessibility last week?"), False)
            + form("Limits", f'<div style="{ROW}">{pick(p, "1 run a day")}{pick(p, "30 min per run")}{pick(p, "Plans only")}</div>', False)
            + form("More" + DOWN(p, 12), desc("This issue only · One run at a time"), False)
            + f'<div style="{PANE}; background: var(--well); border-radius: 10px; margin-top: 18px">'
            + line("<strong>Past 30 days · Would have run 4 times</strong>", button("See preview", LINK)) + desc("No agent started.") + '</div>'
            + f'<div style="{ROW}; margin-top: 18px">{button("Run history", LINK, "AutomationRun")}{FILL}'
            + button("Save and leave off") + button("Watch the first run…", PRIM) + '</div>')
    return page("An automation that starts a way", p, auto.autoframe(p, column(body, wide=802)))


def run():
    p = Page()
    steps = ["Research", "Write", "Check"]
    records = [("Source links", 4, 6200), ("Draft page", 5, 4500), ("Checking the draft…", 2, 1300)]
    rows = [(person(p, who), model, output, f"{minutes} min", f"{tokens:,}")
            for (who, model), (output, minutes, tokens) in zip(MODELS, records)]
    spent = sum(r[1] for r in records)
    total_tokens = sum(r[2] for r in records)
    body = (auto.crumb_bar(p, "Weekly research", button("Stop", SEC))
            + line("<strong>Monday, December 14 · 8:00 AM</strong>", button(WAY, LINK, "WayResearch"))
            + line("Issue for this run", button("NON-62 · Phone accessibility", LINK))
            + waybar(p, 2, steps, {k: v[0] for k, v in zip(steps, MODELS)})
            + '<h3 style="font-size: 16px; margin: 32px 0 10px">What each step used</h3>'
            + table([("Agent", "144px", 0), ("Model", "154px", 0), ("Result", "auto", 0),
                     ("Time", "86px", 1), ("Tokens", "90px", 1)], rows, 45)
            + f'<div style="{PANE}; border-radius: 10px; background: var(--well); margin-top: 16px">'
            + line(f"<strong>{spent} of 30 minutes</strong>", f"{total_tokens:,} tokens · Included in plans")
            + desc(f"1 of 1 run today · {30-spent} minutes left") + '</div>')
    return page("A run and what it used", p, auto.autoframe(p, column(body, wide=816)))


def starters():
    p = Page()
    examples = [("Nightly", "Look for outdated packages", "1 agent · 15 min", ""),
                ("Monday", "What happened last week", "1 agent · 10 min", ""),
                ("Each new bug", "One looks for the cause, another checks it", "2 agents · 30 min", ""),
                ("Research, write, check", "Pass a draft and its sources to a checker", "3 agents · 30 min", "WayResearch")]
    rows = []
    for name, text, limit, to in examples:
        border = "border-top: 1px solid var(--line)" if rows else ""
        rows.append(f'<li style="{ROW}; padding: 17px; {border}">'
                    f'<div style="flex: 1"><strong>{name}</strong><div style="margin-top: 3px">{text}</div></div>'
                    f'{desc(limit + " per run · Off")}{button("Use…", SEC, to)}</li>')
    body = auto.crumb_bar(p, "Start from an example") + card(rows, "Examples")
    return page("Four starting points", p, auto.autoframe(p, column(body, wide=840)))


ways31 = [
    [("AutomationWeekly", "Every Monday at 8:00 AM", partial(schedule, "Every week"), False),
     ("AutomationWeeklySmall", "Every Monday at 8:00 AM, small window", partial(schedule, "Every week", small=True), True)],
    variants("AutomationTime", "Changed to every other week", schedule),
    variants("AutomationCron", "Custom schedule and the next five times", partial(schedule, "Custom…")),
    [("WayAsk", "Ask an agent in your own words", partial(research, True), False),
     ("WayResearch", "Research, write, check", research, False)],
    [("AutomationWay", "Start a way of working on a schedule", starts_way, False),
     ("AutomationRun", "A run and what each step used", run, False),
     ("AutomationStarters", "Four starting points", starters, False)],
]
ways31 = [[(n, t, auto._told(newest(draw)), small) for n, t, draw, small in row] for row in ways31]
