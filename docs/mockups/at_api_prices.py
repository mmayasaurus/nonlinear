"""The AI plans page in both units. Sample dates end on December 18, 2026."""
from datetime import date, timedelta

import keys
import usage
from accounts import footer, title
from daily import page
from kit import PRIM, Page, dialog, main, pagehead, sidebar, veil
from routing import INFO, info, told
from screens import MUT
from usage import BAR, LINK, person, table

# In millions of tokens. These rates and counts are examples for the drawings.
# Fresh input, output, cached input. Keep the last one out of the token total.
RATES = {"Opus": (5, 25, .50), "Sonnet": (3, 15, .30), "GPT": (1.25, 10, .125)}
ACCOUNTS = ("Claude, account 1", "Claude, account 2", "Codex")
# Account, agent, model, read, written, read again, sessions.
RECENT = [
    (1, "Distaff", "Opus", 10, 4, 60, 20),
    (0, "Merino", "Opus", 20, 10, 100, 30),
    (1, "Shetland", "Sonnet", 10, 4, 100, 20),
    (0, "Jacob", "Opus", 10, 5, 50, 15),
    (2, "Weld", "GPT", 12, 8, 200, 20),
    (2, "Madder", "GPT", 12, 8, 200, 20),
    (1, "Romney", "Sonnet", 5, 2, 50, 10),
]
NOVEMBER = [RECENT[1], RECENT[3], RECENT[4], RECENT[5], RECENT[6],
            (1, "Distaff", "Haiku", 6, 2, 40, 10)]


def cost(row):
    rates = RATES.get(row[2])
    if rates is None:
        return None
    return sum(rate * count for rate, count in zip(rates, row[3:6]))


def totals(rows):
    return sum(r[3] + r[4] for r in rows), sum(c for r in rows if (c := cost(r)) is not None)


# The same twelve days of November appear in both periods.
NOV_COST = [20, 30, 10, 40, 50, 30, 40, 20, 30, 50, 10, 30, 30, 40, 50, 20, 30, 10,
            20, 40, 30, 10, 30, 50, 30, 10, 20, 30, 50, 40]
COST = NOV_COST[-12:] + [40, 60, 40, 30, 60, 50, 30, 50, 60, 40, 50, 50, 60, 30, 40, 50, 40, 60]
TOKENS = [3, 5, 2, 1, 4, 3, 4, 1, 2, 3, 5, 3, 4, 5, 4, 3, 6, 6, 3, 5, 6, 4, 5, 5, 6, 3, 4, 5, 4, 6]
assert len(NOV_COST) == len(COST) == len(TOKENS) == 30
assert totals(RECENT) == (sum(TOKENS), sum(COST)) == (120, 1200)
assert totals(NOVEMBER) == (100, sum(NOV_COST)) == (100, 900)


def dollars(n):
    return f"${n:,.0f}" if n == int(n) else f"${n:,.2f}"


def comparison(now, previous, unit=dollars):
    change = 100 * (now - previous) / previous
    direction = "more" if change > 0 else "less"
    return f'{abs(change):g}% {direction} than the previous 30 days ({unit(previous)})'


def period(p, month=False, small=False):
    return keys.rad(p, "Period", "Last month" if month else "30 days",
                    "7 days", "30 days", "90 days", "All", "This month", "Last month", "Custom",
                    pad=6 if small else 9)


def units(p, prices=False, small=False):
    return keys.rad(p, "Show usage in", "At API prices" if prices else "Tokens",
                    "Tokens", "At API prices", pad=7 if small else 10)


def summary(month=False):
    # Keep the two totals separate even when they refer to the same dates.
    spent = "$60" if month else (f"{keys.d_cents(keys.TOTAL_30_CENTS)}, "
                                  f"{keys.d_cents(keys.EST_CENTS)} of it estimated")
    expected = sum(NOV_COST if month else COST)
    missing = " (excluding Haiku)" if month else ""
    return (f'<span style="font-size: 14px; white-space: nowrap">At API prices: <strong>{dollars(expected)}</strong>{missing}. '
            f'Spent with keys: <strong>{spent}</strong>.</span>')


def heading(tab, small=False, month=False):
    tabs = [("plans", "AI plans", "Usage.dc.html"), ("keys", "API keys", "UsageDollars.dc.html"),
            ("work", "Work", "UsageWork.dc.html")]
    amounts = summary(month) + (price_tip() if tab == "keys" else "")
    return (pagehead("Usage and stats", tab, tabs, "" if small else amounts) +
            (f'<div style="padding: 10px 18px 0">{amounts}</div>' if small else ""))


def account_lines(rows, month, asking, small):
    lines = []
    for i, name in enumerate(ACCOUNTS):
        group = [r for r in rows if r[0] == i]
        tokens, price = totals(group)
        label = "Change" if i == 0 else "Add"
        button = (f'<button aria-haspopup="dialog" aria-expanded="{str(asking and i == 1).lower()}" '
                  f'aria-label="{label} plan price for {name}{", $200 a month" if not i else ""}" '
                  f'style="{LINK}">{"$200 a month" if not i else "Add price…"}</button>')
        if i == 0:
            plan = 200 if month else 200 * (12 / 30 + 18 / 31)
            button += f'<span style="{MUT}"> · about {round(price / plan)} times that</span>'
        known = " (excluding Haiku)" if any(cost(r) is None for r in group) else ""
        lines.append((name, f"{tokens}M", dollars(price) + known, button))
    return table([("Account", "auto", 0), ("Tokens", "70px", 1),
                  ("At API prices", "176px" if month else "110px", 1),
                  ("Your plan", "254px" if small else "286px", 0)], lines, 26)


def chart(prices, month, small, tip=None):
    values = (NOV_COST if month else COST) if prices else TOKENS
    start = date(2026, 11, 1 if month else 19)
    def day(i, long=False):
        d = start + timedelta(days=i)
        return f"{d:%A, %B} {d.day}" if long else f"{d:%b} {d.day}"
    unit = dollars if prices else millions
    scale = 10 if prices else 1
    axis = [(v * scale, unit(v * scale) if v else "0") for v in (0, 2, 4, 6)]
    left = 40
    bars = []
    for i, value in enumerate(values):
        label = f"{day(i, True)}: {unit(value)}"
        bar = usage.bar(value, 7 * scale, BAR, label,
                        on=i == tip, said=unit(value) if tip is None and i in (values.index(max(values)), 29) else "", last=i == 29,
                        clear=values[i - 1] if i == 29 and prices else 0)
        bars.append(bar.replace('<span title=', f'<span role="img" tabindex="0" aria-label="{label}" title=', 1))
    over = usage.day_tip(left, tip, unit(values[tip]), day(tip, True), prices) if tip is not None else ""
    caption = "At API prices, each day" if prices else "Read and written, each day"
    return (f'<figure style="margin: 0"><figcaption style="display: flex; align-items: center; '
            f'justify-content: space-between; height: 30px; margin-bottom: 8px; font-size: 13px">'
            f'<span style="font-weight: 600">{caption}</span><button style="{LINK}">Show as a table</button></figcaption>'
            f'<div style="position: relative; height: {124 if small else 206}px">{usage.ticks(axis, 7 * scale, left)}'
            f'<div style="position: absolute; inset: 0 0 0 {left}px; display: flex">{"".join(bars)}</div>{over}</div>'
            f'{usage.dates(left, day, "Nov 30" if month else "Today")}</figure>')


def millions(n):
    return f"{n}M"


def breakdown(p, rows, prices, month, by_issue=False):
    ways = keys.rad(p, "Group by", "By issue" if by_issue else "By model" if month else "By agent",
                    "By agent", "By program", "By account", "By model", "By issue", pad=8)
    if by_issue:
        return (f'<div style="display: flex; justify-content: flex-end; margin-bottom: 6px">{ways}</div>'
                + usage.byissue(p, rows))
    heads = [("Model" if month else "Agent", "auto", 0)]
    if not month:
        heads.append(("Model", "64px", 0))
    heads += [("Read", "46px", 1), ("Written", "52px", 1), ("Read again", "76px", 1),
              ("Sessions", "58px", 1), ("At API prices", "118px" if month else "99px", 1)]
    groups = {}
    for row in rows:
        groups.setdefault(row[2 if month else 1], []).append(row)
    lines = []
    for name, group in groups.items():
        price = "No price known" if cost(group[0]) is None else dollars(totals(group)[1])
        if prices:
            price = f'<strong>{price}</strong>'
        label = [name] if month else [person(p, name), group[0][2]]
        counts = [millions(sum(r[i] for r in group)) for i in range(3, 6)]
        lines.append((*label, *counts, sum(r[6] for r in group), price))
    if not month:
        lines += [(person(p, n), f'<span style="{MUT}">Not counted</span>') for n in usage.UNCOUNTED]
    return (f'<div style="display: flex; justify-content: flex-end; margin-bottom: 6px">{ways}</div>'
            + table(heads, lines, 26) +
            f'<p style="margin: 5px 0 0; font-size: 13px; {MUT}">Gemini and GLM · Not counted. '
            f'Only Claude and Codex have readable session files.</p>')


def plan_price():
    inner = (title("What does your plan cost?", "Claude, account 2") +
             '<div style="display: flex; align-items: center; gap: 12px; padding: 20px">'
             '<label for="monthly">Monthly price</label><span style="flex: 1"></span>'
             '<span>$</span><input id="monthly" inputmode="decimal" value="100" style="width: 94px; '
             'text-align: right; background: var(--card); border: 1.5px solid var(--acc); '
             'border-radius: 7px; padding: 8px"></div>' +
             footer("Optional. We’ll only ask once.", "Skip", f'<button style="{PRIM}">Save</button>'))
    return veil(dialog("Monthly plan price", 430, inner), 238)


def price_tip():
    # As in Token use, keep the other drawings’ numbered tips in place.
    INFO["At API prices"] = "What the same tokens would cost with an API key. You didn't pay this."
    try:
        return info("At API prices")
    finally:
        del INFO["At API prices"]


def UsageAtPrices(small=False, mode="Light", asking=False, month=False, prices=True, down=False, by_issue=False, tip=None):
    p = Page()
    rows = NOVEMBER if month else RECENT
    tokens, amount = totals(rows)
    if prices:
        number = dollars(amount)
        change = comparison(amount, 750 if month else 1000)
    else:
        number = millions(tokens) + " tokens"
        change = comparison(tokens, 100, millions)
    excluded = " · No price known for Haiku" if month else ""
    dates = "November 1–30" if month else "November 19 – December 18"
    controls = (f'<div style="display: flex; align-items: center; flex-wrap: wrap; gap: 6px">'
                f'{units(p, prices, small)}{price_tip()}<span style="flex: 1"></span>{period(p, month, small)}</div>')
    count = (f'<div style="display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; margin-top: 8px">'
             f'<strong style="font-size: 17px">{number}</strong><span style="{MUT}">{dates} · {change}{excluded}</span>'
             f'<span style="margin-left: auto; font-size: 13px; {MUT}">Included in your plan</span></div>')
    both = (f'<div style="display: flex; {"flex-direction: column; gap: 9px" if small else "gap: 36px"}; margin-top: 10px">'
            f'<div style="flex: {"none" if small else "1 1 0"}; min-width: 0">{chart(prices, month, small, tip)}</div>'
            f'<div style="flex: {"none" if small else "0 0 640px"}; min-width: 0">{breakdown(p, rows, prices, month, by_issue)}</div></div>')
    source = ("Anthropic, November 1 · GPT by OpenRouter's list, November 1" if month
              else "Anthropic and OpenAI, November 19")
    foot = (f'<p style="margin: 8px 0 0; font-size: 13px; line-height: 1.45; {MUT}">'
            f'“Read again” costs less and is counted separately. Prices from {source}.</p>')
    body = (f'<section aria-label="Plan usage">{controls}{count}{account_lines(rows, month, asking, small)}{both}{foot}</section>')
    plans = "" if down else usage.plans(p, small)
    content = (f'<div role="region" aria-label="Usage and stats" tabindex="0" style="flex: 1; min-height: 0; overflow: auto; '
               f'padding: {14 if small else 16}px 24px 18px; display: flex; flex-direction: column; gap: {18 if small else 22}px">'
               f'{plans}{body}</div>')
    frame = sidebar(p, "usage", small) + main(heading("plans", small, month) + content)
    return page("Usage and stats: AI plans", p, frame + (plan_price() if asking else ""), small, mode=mode)


prices31 = [
    [("UsageAtPrices", "Usage and stats at API prices", UsageAtPrices, False),
     ("UsageAtPricesDark", "At API prices, dark", lambda: UsageAtPrices(mode="Dark"), False),
     ("UsageAtPricesSmall", "At API prices, smallest window", lambda: UsageAtPrices(True, down=True), True)],
    [("UsageAtPricesPlan", "Add a monthly plan price", lambda: UsageAtPrices(asking=True), False),
     ("UsageAtPricesMonth", "Last month with a missing price", lambda: UsageAtPrices(month=True), False)],
]
prices31 = [[(name, label, told(draw), small) for name, label, draw, small in row] for row in prices31]
