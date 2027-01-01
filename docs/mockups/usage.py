"""Usage and stats: how full the AI plans are, what they read and wrote, and what was done."""
import datetime
from kit import *
from board import ISS, issue_link
from daily import dark, page, seg
from screens import H2, MUT

# One blue for every bar. It is blue in all four themes, so a red bar always means trouble.
BAR = "var(--rev)"
TRACK = "color-mix(in srgb, var(--rev) 18%, var(--panel))"
GRAY = "color-mix(in srgb, var(--mut) 70%, var(--panel))"
LINK = "border: 0; padding: 0; background: none; font-size: inherit; font-weight: 600; color: var(--acc); white-space: nowrap"
CREW = ["Distaff", "Merino", "Shetland", "Jacob", "Weld", "Madder", "Niddy", "Bobbin", "Romney"]
DAYS = 30
TODAY = datetime.date(2026, 12, 26)
def day(i, long=False):
    d = TODAY - datetime.timedelta(DAYS - 1 - i)
    return f"{d:%A, %B} {d.day}" if long else f"{d:%b} {d.day}"
def big(n):
    """2_100_000 -> 2.1M, 520_000 -> 520K"""
    return f"{n / 1e6:.0f}M" if n >= 1e7 else f"{n / 1e6:.1f}M" if n >= 1e6 else f"{n / 1e3:.0f}K" if n else "0"
def usagehead(tab):
    return pagehead("Usage and stats", tab, [("plans", "AI plans", "Usage.dc.html"), ("work", "Work", "UsageWork.dc.html")])
def span(p): return seg(p, "30 days", "7 days", "30 days", "90 days", "All")
def head(t, sub="", right=""):
    return f'<div style="display: flex; align-items: center; gap: 12px; min-height: 30px"><div style="flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 12px">{H2(t, "white-space: nowrap")}<p style="margin: 0; {MUT}">{sub}</p></div>{right}</div>'
def now(p, ic, c, said, right=""):
    """The one sentence that matters most, at the very top."""
    return f'<div style="display: flex; align-items: center; gap: 11px; min-height: 32px"><span style="display: flex">{p.ic(ic, 20, f"color: var({c})")}</span><p style="flex: 1; margin: 0; font-size: 16px; line-height: 1.4">{said}</p>{right}</div>'

# ------------------------------------------------ Charts
def ticks(steps, most, left=0):
    """Hairlines with their numbers, from the bottom up."""
    return "".join(f'<span aria-hidden="true" style="position: absolute; left: {left}px; right: 0; bottom: {v / most * 100:.2f}%; border-top: 1px solid var(--line)"><span style="position: absolute; left: -{left}px; top: -9px; width: {left - 9}px; font-size: 13px; line-height: 18px; text-align: right; font-variant-numeric: tabular-nums; {MUT}">{t}</span></span>' for v, t in steps)
def dates(left, label=day, last="Today"):
    """A date under every seventh day, and today."""
    at = lambda i, t: f'<span style="position: absolute; left: {(i + .5) / DAYS * 100:.2f}%; transform: translateX(-50%); white-space: nowrap">{t}</span>'
    return f'<div aria-hidden="true" style="position: relative; height: 18px; margin: 6px 0 0 {left}px; font-size: 13px; line-height: 18px; {MUT}">{"".join(at(i, label(i)) for i in range(1, DAYS - 3, 7))}{at(DAYS - 1.6, last)}</div>'
def bar(v, most, color, tell, up=True, said="", on=False, last=False, clear=0):
    """One day. Its whole slot can be pointed at, not only the bar."""
    r = "4px 4px 0 0" if up else "0 0 4px 4px"
    cap = f'<span style="position: absolute; left: 50%; {"bottom" if up else "top"}: calc({max(v, clear) / most * 100:.2f}% + 3px); transform: translateX({"-76%" if last and len(said) > 2 else "-50%"}); font-size: 13px; line-height: 16px; font-weight: 600; white-space: nowrap">{said}</span>' if said else ""
    return f'<span title="{tell}" style="position: relative; flex: 1; height: 100%; display: flex; flex-direction: column; justify-content: {"flex-end" if up else "flex-start"}; align-items: center{"; background: var(--sel)" if on else ""}">{cap}<span style="width: 64%; max-width: 20px; height: {v / most * 100:.2f}%; border-radius: {r}; background: {color}"></span></span>'

# Tokens read and written on each day, in thousands.
SHAPE = [62, 18, 9, 58, 71, 66, 80, 74, 22, 14, 69, 88, 77, 92, 85, 31, 20, 79, 96, 104, 90, 83, 35, 41, 88, 112, 95, 46, 70, 78]
def day_tip(left, tip, value, date, prices=False):
    return f'<div role="status" style="{POP}; position: absolute; z-index: 2; left: calc({left}px + (100% - {left}px) * {(tip + 1.4) / DAYS:.4f}); top: 4px; padding: 8px 12px; white-space: nowrap; line-height: 1.4"><strong style="font-size: 15px">{value}</strong>{"" if prices else " tokens"}<br><span style="font-size: 13px; {MUT}">{date}</span></div>'

def tokens(p, h, tip=None):
    total = sum(a[2] + a[3] for a in AGENTS)
    vals = [round(s * total / sum(SHAPE)) for s in SHAPE]
    most, top_ = 1_300_000, vals.index(max(vals))
    left = 46
    def one(i, v):
        return bar(v, most, BAR, f"{day(i, True)}: {big(v)}", said=big(v) if i in (top_, DAYS - 1) and tip is None else "", on=i == tip, last=i == DAYS - 1)
    over = day_tip(left, tip, big(vals[tip]), day(tip, True)) if tip is not None else ""
    return f'<figure style="margin: 0"><figcaption style="display: flex; align-items: center; justify-content: space-between; height: 30px; margin-bottom: 8px; font-size: 13px"><span style="font-weight: 600">Read and written, each day</span><button style="{LINK}">Show as a table</button></figcaption><div style="position: relative; height: {h}px">{ticks([(0, "0"), (500_000, "500K"), (1_000_000, "1M")], most, left)}<div style="position: absolute; inset: 0 0 0 {left}px; display: flex">{"".join(one(i, v) for i, v in enumerate(vals))}</div>{over}</div>{dates(left)}</figure>'

# ------------------------------------------------ AI plans: how full they are
def limit(name, used, full, small, warn=False):
    c = "var(--stuck)" if warn else BAR
    track = "color-mix(in srgb, var(--stuck) 18%, var(--panel))" if warn else TRACK
    cols = "150px minmax(0, 1fr) 76px 196px" if small else "170px minmax(0, 1fr) 80px 226px"
    return f'<div style="display: grid; grid-template-columns: {cols}; align-items: center; gap: 14px; min-height: 22px"><span>{name}</span><span role="img" aria-label="{used} percent used" style="height: 8px; border-radius: 4px; background: {track}; overflow: hidden"><span style="display: block; width: {used}%; height: 100%; border-radius: 4px; background: {c}"></span></span><span style="font-weight: 600; text-align: right; font-variant-numeric: tabular-nums">{used}% used</span><span style="font-size: 13px; {MUT}">Full again {full}</span></div>'
def account(p, name, agents, inner, small, first=False, single=False):
    """`single`: there is only one line to say about it."""
    faces = f'<span style="display: flex; gap: 4px">{"".join(p.av(n, 22) for n in agents)}</span>'
    who = f'<div style="display: flex; align-items: center; gap: 10px; margin-bottom: 3px"><h3 style="margin: 0; font-size: 15px; font-weight: 700">{name}</h3>{faces}</div>' if small else f'<div style="flex: none; width: 190px; display: flex; flex-direction: column; gap: 5px"><h3 style="margin: 0; font-size: 15px; line-height: 22px; font-weight: 700">{name}</h3>{faces}</div>'
    if single: who = f'<div style="flex: none; {"" if small else "width: 190px; "}display: flex; align-items: center; gap: 10px"><h3 style="margin: 0; font-size: 15px; line-height: 22px; font-weight: 700">{name}</h3>{faces}</div>'
    return f'<li style="{"" if small and not single else "display: flex; gap: 20px; "}padding: {"8px 0 9px" if small else "9px 0"}{"" if first else "; border-top: 1px solid var(--line)"}">{who}<div style="flex: 1; min-width: 0">{inner}</div></li>'
def plans(p, small, trouble=False):
    """`trouble`: one account didn't answer, one runs on a paid key."""
    l = lambda *a, **k: limit(*a, small, **k)
    tues = "Tuesday at 7:00 PM"
    say = lambda t, c="--ink", ic="", more="": f'<p style="margin: 0; display: flex; align-items: center; gap: 7px; min-height: 22px"><span style="display: inline-flex; align-items: center; gap: 7px; font-weight: 600; color: var({c})">{p.ic(ic, 17) if ic else ""}{t}</span>{more}</p>'
    plain_ = lambda t: f'<p style="margin: 0; min-height: 22px; line-height: 22px">{t}</p>'
    one = l("This week, all models", 62, tues) + l("This week, Opus", 48, tues) + l("5 hours", 35, "today at 4:10 PM")
    two = l("This week, all models", 33, tues) + l("This week, Opus", 21, tues) + l("5 hours", 18, "today at 5:40 PM")
    codex = l("30 days", 91, "January 9 at 9:00 AM", warn=True) + say("At this speed it runs out today around 5 PM", "--stuck", "away") + plain_(f'Madder and Weld have 2 issues on it. No credits are left to go on with. <button style="{LINK}">Show the issues</button>')
    if trouble:
        two = say("Didn’t answer at 2:44 PM", "--prog", "away", f'<button style="{LINK}; margin-left: 5px">Ask again</button>') + plain_(f'It may not be signed in any more. <a href="Accounts.dc.html" style="{LINK}">Look at AI accounts</a>') + plain_(f'<span style="{MUT}">At 1:50 PM it was: this week 33% used, 5 hours 18% used</span>')
        codex = say("Runs on a paid key", "--stuck", "key") + plain_(f'So there is no limit to show, and each request costs money. <a href="Accounts.dc.html" style="{LINK}">Sign in with your plan</a>')
    rows = [("Claude, account 1", ["Merino", "Jacob"], one), ("Claude, account 2", ["Distaff", "Shetland", "Romney"], two), ("Codex", ["Weld", "Madder"], codex),
            ("Gemini, in Antigravity", ["Niddy"], l("This week", 22, "Thursday at 9:00 AM") + l("5 hours", 40, "today at 6:00 PM")),
            ("GLM", ["Bobbin"], f'<p style="margin: 0; line-height: 22px; {MUT}">Nonlinear can’t ask GLM how much is left.</p>')]
    said = "<strong>Claude, account 2 didn’t answer.</strong> Codex costs money right now." if trouble else "<strong>Codex runs out today around 5 PM.</strong> The others have room."
    ask = f'<span style="font-size: 13px; {MUT}">Asked 2 minutes ago. <button style="{LINK}">Ask again</button></span>'
    return f'<section aria-label="How full your plans are">{now(p, "away", "--prog" if trouble else "--stuck", said, ask)}<ul style="list-style: none; margin: {4 if small else 8}px 0 0; padding: 0">{"".join(account(p, n, a, i, small, k == 0, n == "GLM") for k, (n, a, i) in enumerate(rows))}</ul></section>'

# ------------------------------------------------ AI plans: tokens
# agent, model, read, written, read again, sessions
K, M = 1000, 1_000_000
AGENTS = [("Distaff", "Opus", 2900*K, 520*K, 38*M, 22), ("Merino", "Opus", 3600*K, 760*K, 52*M, 31), ("Shetland", "Sonnet", 2300*K, 430*K, 30*M, 24), ("Jacob", "Opus", 1500*K, 330*K, 19*M, 15), ("Weld", "GPT", 1700*K, 340*K, 21*M, 18),
          ("Madder", "GPT", 1400*K, 280*K, 17*M, 21), ("Romney", "Sonnet", 400*K, 120*K, 5*M, 7)]
UNCOUNTED = ["Niddy", "Bobbin"]  # only the session files of Claude and Codex are read
TOKENS = sum(a[2] + a[3] for a in AGENTS)
SESSIONS = sum(a[5] for a in AGENTS)
def table(heads, rows, high=28):
    """`heads`: (name, width, is it a number). The last cell of a row that is too short goes on to the end."""
    pad = lambda i: "0 0 0 10px" if i else "0"
    th = "".join(f'<th scope="col" style="width: {w}; padding: {pad(i)}; height: 24px; border-bottom: 1px solid var(--line); text-align: {"right" if num else "left"}; font-size: 13px; font-weight: 500; white-space: nowrap; {MUT}">{t}</th>' for i, (t, w, num) in enumerate(heads))
    td = lambda i, x, wide=1: f'<{"th scope=\"row\"" if i == 0 else "td"}{f" colspan=\"{wide}\"" if wide > 1 else ""} style="padding: {pad(i)}; height: {high}px; text-align: {"right" if heads[i][2] else "left"}; font-weight: 400; white-space: nowrap; overflow: hidden; text-overflow: ellipsis{"; font-variant-numeric: tabular-nums" if heads[i][2] else ""}">{x}</{"th" if i == 0 else "td"}>'
    return f'<table style="width: 100%; border-collapse: collapse; table-layout: fixed"><thead><tr>{th}</tr></thead><tbody>{"".join("<tr>" + "".join(td(i, x, len(heads) - i if i == len(r) - 1 else 1) for i, x in enumerate(r)) + "</tr>" for r in rows)}</tbody></table>'
def person(p, n): return f'<span style="display: flex; align-items: center; gap: 9px; font-weight: 600">{p.av(n, 20)}{n}</span>'
def byagent(p):
    return table([("Agent", "auto", 0), ("Model", "88px", 0), ("Read", "62px", 1), ("Written", "68px", 1), ("Read again", "88px", 1), ("Sessions", "72px", 1)], [(person(p, n), m, big(r), big(w), big(c), s) for n, m, r, w, c, s in AGENTS] + [(person(p, n), f'<span style="{MUT}">Not counted</span>') for n in UNCOUNTED], 26)
def token_bar(v, most, c=BAR, width=38, number=None):
    return f'<span style="display: flex; align-items: center; gap: 9px"><span style="flex: 1; height: 8px"><span style="display: block; width: {v / most * 100 if c else 0:.1f}%; height: 100%; border-radius: 0 4px 4px 0; background: {c}"></span></span><span style="width: {width}px; text-align: right">{big(v) if number is None else number}</span></span>'
def byissue(p, rows):
    from at_api_prices import dollars, totals
    # Divide each agent's sessions between their issues. The remaining sessions
    # belong to other issues or work outside an issue.
    issues = {"Merino": [14, 6], "Shetland": [32, 12], "Weld": [21], "Jacob": [15],
              "Madder": [28], "Distaff": ["37 other issues"], "Romney": ["Not on an issue"]}
    parts = []
    for row in rows:
        who = row[1]
        group = issues[who]
        assert all(n % len(group) == 0 for n in row[3:])
        part = (*row[:3], *(n // len(group) for n in row[3:]))
        parts.extend((issue, part) for issue in group)
    assert totals([r for _, r in parts]) == totals(rows)
    assert sum(r[6] for _, r in parts) == sum(r[6] for r in rows)
    most = max(r[3] + r[4] for _, r in parts)
    lines = []
    for n, r in sorted(parts, key=lambda pair: (not isinstance(pair[0], int), -sum(pair[1][3:5]))):
        if isinstance(n, int):
            label = (f'<a {issue_link(n)} style="display: flex; align-items: center; gap: 8px">{p.st(ISS[n][0], 16)}'
                     f'<span style="{MUT}; font-size: 13px">NON-{n}</span><span style="flex: 1; min-width: 0; '
                     f'overflow: hidden; text-overflow: ellipsis; font-weight: 600">{ISS[n][2]}</span></a>')
        else:
            label = f'<span style="{MUT}">{n}</span>'
        count, amount = totals([r])
        lines.append((label, p.av(r[1], 20), token_bar(count * M, most * M), r[6], dollars(amount)))
    return table([("Issue", "auto", 0), ("Who", "42px", 0), ("Read and written", "120px", 0),
                  ("Sessions", "62px", 1), ("At API prices", "99px", 1)], lines, 26)


def spent(p, small, by="By agent", tip=None, trouble=False, accounts=None):
    """`accounts`: the table by account. If it is given, "By account" is one of the choices."""
    chart, tab = tokens(p, 124 if small else 206, tip), accounts if by == "By account" else byagent(p)
    ways = ["By agent", "By program", *(["By account"] if accounts is not None else []), "By model", "By issue"]
    both = f'<div style="display: flex; {"flex-direction: column; gap: 9px" if small else "gap: 36px"}; margin-top: 10px"><div style="flex: {"none" if small else "1 1 0"}; min-width: 0">{chart}</div><div style="flex: {"none" if small else "0 0 590px"}; min-width: 0"><div style="display: flex; justify-content: flex-end; margin-bottom: 6px">{seg(p, by, *ways)}</div>{tab}<p style="margin: 4px 0 0; font-size: 13px; line-height: 18px; {MUT}">Not counted: only the files of Claude and Codex are read. {"Gemini" if by == "By account" else "Niddy"}’s plan is shown above.</p></div></div>'
    foot = f'<p style="margin: 8px 0 0; font-size: 13px; line-height: 1.45; {MUT}">Read again is text kept from a moment before. The days leave it out. At the prices for paid keys this would have been $198. {"Only Codex is paid for that way now. The rest is in your plans." if trouble else "You didn’t pay that: it is in your plans."}</p>'
    return f'<section aria-label="Tokens">{head("Tokens", "" if small else "Pieces of words that your agents on Claude and Codex read and wrote: 16.6 million in 30 days", span(p))}{both}{foot}</section>'
def screen(p, tab, body, small, title, **more):
    return page(title, p, sidebar(p, "usage", small) + main(usagehead(tab) + f'<div style="flex: 1; min-height: 0; overflow: hidden; padding: {"14px 24px 0" if small else "16px 24px 0"}; display: flex; flex-direction: column; gap: {18 if small else 22}px">{body}</div>'), small, **more)
def Usage(small=False, trouble=False, by="By agent", tip=None, down=False, mode="Light"):
    """`down`: the small window, scrolled down to the tokens."""
    if not trouble and by in ("By agent", "By issue"):
        from at_api_prices import UsageAtPrices
        from routing import told
        return told(lambda: UsageAtPrices(small, mode, prices=False, down=down, by_issue=by == "By issue", tip=tip))()
    p = Page()
    return screen(p, "plans", ("" if down else plans(p, small, trouble)) + spent(p, small, by, tip, trouble), small, "Usage and stats: AI plans")
def UsageEmpty():
    p = Page()
    path = lambda n, f: f'<li style="display: flex; gap: 14px; padding: 7px 0"><span style="flex: none; width: 70px; font-weight: 600">{n}</span><code style="font-family: ui-monospace, \'SF Mono\', Menlo, monospace; font-size: 13px; line-height: 20px">{f}</code></li>'
    box_ = f'<div style="margin-top: 12px; padding: 24px 26px 26px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); display: flex; gap: 48px"><div style="flex: 1; min-width: 0"><h3 style="margin: 0; font-size: 17px; font-weight: 700">Nothing is counted yet</h3><p style="margin: 8px 0 18px; line-height: 1.55; text-wrap: pretty">Claude and Codex write down every session in files on this Mac. Nonlinear can count from them how much each agent read and wrote, and for which issue. It keeps only the numbers, never what was said, and nothing leaves this Mac.</p><button style="{PRIM}">Turn on counting tokens</button></div><div style="flex: 0 0 380px"><h3 style="margin: 0 0 6px; font-size: 14px; font-weight: 600">These folders are read, and nothing in them is changed</h3><ul style="list-style: none; margin: 0; padding: 0">{path("Claude", "~/.claude/projects")}{path("Codex", "~/.codex/sessions")}</ul></div></div>'
    return screen(p, "plans", plans(p, False) + f'<section aria-label="Tokens">{head("Tokens", "Pieces of words that your agents read and wrote")}{box_}</section>', False, "Usage and stats: nothing is counted yet")

# ------------------------------------------------ Work
FINISHED = [1, 0, 0, 1, 2, 1, 2, 2, 0, 0, 1, 2, 1, 3, 2, 0, 0, 1, 2, 1, 3, 1, 0, 0, 2, 1, 3, 1, 2, 6]
NEW =      [3, 1, 0, 2, 1, 0, 2, 1, 0, 1, 3, 1, 0, 2, 1, 0, 1, 2, 1, 0, 1, 2, 0, 1, 1, 2, 1, 3, 2, 3]
# agent: finished, checked for others, sent back to it, hours at work
DID = {"Distaff": (3, 4, 0, 26), "Merino": (8, 3, 1, 48), "Shetland": (6, 2, 1, 35), "Jacob": (4, 2, 0, 21), "Weld": (4, 2, 1, 29), "Madder": (5, 8, 0, 33), "Niddy": (2, 1, 0, 18), "Bobbin": (7, 4, 1, 22), "Romney": (2, 1, 0, 8)}
# project: open, finished, overdue, hours
WHERE = [(14, 8, 2, 96), (1, 11, 0, 52), (1, 13, 0, 58), (1, 9, 0, 34)]
DONE, CAME = sum(FINISHED), sum(NEW)
assert DONE == sum(d[0] for d in DID.values()) == sum(w[1] for w in WHERE) == 41, f"Finished has to be 41 by day, by agent and by project. By day it is {DONE}. Look at FINISHED, DID and WHERE."
assert CAME == 38, f"New has to be 38, or the sentence that 3 fewer are open isn’t true. It is {CAME}. Look at NEW."
assert sum(d[3] for d in DID.values()) == sum(w[3] for w in WHERE), "By agent and by project have to come to the same hours. Look at DID and WHERE."
assert sum(w[0] for w in WHERE) == 17, "The projects have to come to the 17 open issues of the team menu. Look at WHERE."
def pile(p, h):
    """Finished grows up, new grows down, so nobody has to tell colors apart."""
    most = 6.7
    name = lambda n, t, c, side: f'<span style="position: absolute; left: 0; {side}: 0; width: 96px; line-height: 1.3"><span style="display: block; font-size: 20px; font-weight: 700">{n}</span><span style="display: inline-flex; align-items: center; gap: 6px"><span aria-hidden="true" style="width: 9px; height: 9px; border-radius: 2px; background: {c}"></span>{t}</span></span>'
    row = lambda vals, c, up, what: f'<div style="height: {h}px; display: flex">{"".join(bar(v, most, c, f"{day(i, True)}: {v} {what}", up, said=str(v) if i == DAYS - 1 else "") for i, v in enumerate(vals))}</div>'
    low = round(h * max(NEW) / most) + 20
    return f'<figure aria-label="Finished and new issues, each day" style="margin: 0"><div style="position: relative; padding-left: 100px">{name(DONE, "finished", BAR, "top")}{name(CAME, "new", GRAY, "bottom")}{row(FINISHED, BAR, True, "finished")}<div style="height: 1px; background: var(--mut)"></div><div style="height: {low}px; overflow: hidden">{row(NEW, GRAY, False, "new")}</div></div><div style="position: relative">{dates(100)}<button style="{LINK}; position: absolute; left: 0; top: 0; font-size: 13px; line-height: 18px">Show as a table</button></div></figure>'
def fact(t, inner): return f'<section style="padding-top: 11px; border-top: 1px solid var(--line)"><h3 style="margin: 0 0 5px; font-size: 14px; font-weight: 700">{t}</h3>{inner}</section>'
def facts(p, small):
    s = lambda t: f'<p style="margin: 0; line-height: 1.5; text-wrap: pretty">{t}</p>'
    li = lambda n, t: f'<li style="display: flex; gap: 9px; line-height: 23px"><a {issue_link(n)} style="flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis"><span style="{MUT}; font-size: 13px">NON-{n}</span> {ISS[n][2]}</a><span style="white-space: nowrap">{t}</span></li>'
    slow = f'<p style="margin: 5px 0 0; font-size: 13px; {MUT}">The slowest</p><ul style="list-style: none; margin: 0; padding: 0">{li(32, "19 hr")}{li(29, "14 hr")}</ul>'
    parts = [(25, "--done", p.st("done", 16), "passed the first time"), (4, "--prog", p.ic("undo", 16, "color: var(--prog)"), "were sent back"), (3, "--merg", p.st("merged", 16), "still to check")]
    thin = f'<div role="img" aria-label="25 passed the first time, 4 were sent back, 3 are still to check" style="display: flex; gap: 2px; height: 8px; margin: 7px 0 8px; border-radius: 4px; overflow: hidden">{"".join(f"<span style=\"flex: {n}; background: var({c})\"></span>" for n, c, _, _ in parts)}</div>'
    checks = thin + '<ul style="list-style: none; margin: 0; padding: 0">' + "".join(f'<li style="display: flex; align-items: center; gap: 8px; line-height: 23px">{m}<span><strong>{n}</strong> {t}</span></li>' for n, _, m, t in parts) + "</ul>"
    four = [fact("How long things waited for you", s("Half of your answers came within <strong>35 min</strong>. The longest took 1 day 3 hr, for NON-6.")),
            fact("How long an issue takes", s("Half of them were done within <strong>2 hr 40 min</strong> of being claimed.") + slow),
            fact("Stuck", s("<strong>3 times</strong>. The longest was NON-32, for 2 hr 10 min.")),
            fact("Checks", checks)]
    c = lambda *x: f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 16px">{"".join(x)}</div>'
    return f'<div style="display: flex; gap: 28px">{c(four[0], four[1])}{c(four[2], four[3])}</div>'
def people(p): return table([("By agent", "auto", 0), ("Finished", "68px", 1), ("Checked", "68px", 1), ("Sent back", "78px", 1), ("At work", "68px", 1)], [(person(p, n), *DID[n][:3], f"{DID[n][3]} hr") for n in CREW], 31)
def places(p): return table([("By project", "auto", 0), ("Open", "68px", 1), ("Finished", "68px", 1), ("Overdue", "78px", 1), ("At work", "68px", 1)], [(f'<span style="display: flex; align-items: center; gap: 9px; font-weight: 600">{wave(c, 18)}{n}</span>', w[0], w[1], f'<strong style="color: var(--prog)">{w[2]}</strong>' if w[2] else 0, f"{w[3]} hr") for (n, c), w in zip(PROJ, WHERE)], 31)
def UsageWork(small=False):
    p = Page()
    top_ = now(p, "waiting", "--ask", "<strong>4 things wait for you,</strong> the oldest since yesterday. Weld is stuck on NON-21.", f'<a href="WaitingAsk.dc.html" style="{SEC}">Answer them</a>')
    time = head("The last 30 days", "The pile got smaller: 3 fewer issues are open", span(p))
    foot = f'<p style="margin: 0; font-size: 13px; {MUT}">Press any number to see the issues behind it.</p>'
    left = f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: {18 if small else 26}px">{pile(p, 88 if small else 160)}{facts(p, small)}</div>'
    right = "" if small else f'<div style="flex: 0 0 490px; display: flex; flex-direction: column; gap: 24px">{people(p)}{places(p)}{foot}</div>'
    return screen(p, "work", f'{top_}<div style="margin-top: -4px; padding-top: {12 if small else 16}px; border-top: 1px solid var(--line)">{time}</div><div style="display: flex; gap: 40px">{left}{right}</div>', small, "Usage and stats: work")

# name: (title on the canvas, how it is drawn, small)
U = [
 [("Usage", "Usage and stats: AI plans, one nearly used up", Usage, False), ("UsageIssues", "Usage and stats: tokens by issue, pointing at a day", lambda: Usage(by="By issue", tip=13), False), ("UsageTrouble", "Usage and stats: an account that didn’t answer, and a paid key", lambda: Usage(trouble=True), False), ("UsageEmpty", "Usage and stats: nothing is counted yet", UsageEmpty, False),
  ("UsageDark", "Usage and stats: AI plans, dark", lambda: Usage(mode="Dark"), False), ("UsageSmall", "Usage and stats: AI plans, smallest window", lambda: Usage(True), True), ("UsageSmallDown", "Usage and stats: tokens, smallest window", lambda: Usage(True, down=True), True)],
 [("UsageWork", "Usage and stats: work", UsageWork, False), ("UsageWorkDark", "Usage and stats: work, dark", dark("UsageWork", "Usage and stats: work, dark"), False), ("UsageWorkSmall", "Usage and stats: work, smallest window", lambda: UsageWork(True), True)],
]
