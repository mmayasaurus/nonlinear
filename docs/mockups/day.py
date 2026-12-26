"""A day to pick: what opens at "Due" of an issue and at "From, to" of a project.
A line to type in, quick choices with the day they mean, and a month. The week begins as the Mac's region says: here on Sunday.
What tells the days apart, without color alone: chosen is filled, looked at with the arrow keys has a ring, today has a dot below,
days of another month stand on a gray ground, and between "from" and "to" runs a band."""
import calendar, datetime
from kit import *
from daily import CARET, dark, page
from issue import issue14
from screens import MUT
from teams import projectpage

TODAY = datetime.date(2026, 12, 26)
WEEK = calendar.SUNDAY
WIDE = 300
day = lambda y, m, d: datetime.date(y, m, d)
short = lambda d: f"{d:%B} {d.day}"
words = lambda d: f"{d:%A}, {short(d)}"
brief = lambda d: f"{d:%a}, {short(d)}"  # at the right edge of a choice
def away(d):
    n = (d - TODAY).days
    return {0: "today", 1: "tomorrow", -1: "yesterday"}.get(n) or (f"in {n} days" if n > 0 else f"{-n} days ago")

def month(p, y, m, chosen=(), looked=None, start=None):
    """Always six weeks, so that nothing jumps from month to month. `start`: from there to the last chosen day, or the one looked at, runs a band."""
    first = calendar.Calendar(WEEK).monthdatescalendar(y, m)[0][0]
    days = [first + datetime.timedelta(i) for i in range(42)]
    end = looked or (max(chosen) if chosen else None)
    def cell(d):
        on, at = d in chosen, d == looked
        far, over = d.month != m, d < TODAY
        off = bool(start) and d < start
        ground = "var(--well)" if far else "transparent"
        if start and end and start <= d <= end:
            ground = f"linear-gradient(90deg, {ground} 50%, var(--soft) 50%)" if d == start else f"linear-gradient(90deg, var(--soft) 50%, {ground} 50%)" if d == end else "var(--soft)"
        look = "background: var(--acc); color: var(--onacc); font-weight: 700" if on else f"background: none; color: var({'--mut' if far or over else '--ink'}); font-weight: {700 if at or d == TODAY else 500 if not (far or over) else 400}"
        ring = f"; outline: 2px solid var(--acc); outline-offset: {'2px' if on else '-2px'}" if at else ""
        dot = f'<span aria-hidden="true" style="position: absolute; left: 50%; bottom: 3px; width: 4px; height: 4px; margin-left: -2px; border-radius: 2px; background: currentColor"></span>' if d == TODAY else ""
        now = ' aria-current="date"' if d == TODAY else ""
        return f'<span role="gridcell" aria-selected="{"true" if on else "false"}" style="display: grid; place-items: center; height: 31px; background: {ground}"><button aria-label="{words(d)}"{now}{" aria-disabled=\"true\"" if off else ""} style="position: relative; width: 34px; height: 27px; padding: 0; border: 0; border-radius: 7px; {look}{ring}{"; opacity: .42" if off else ""}; font-size: 14px; line-height: 27px; font-variant-numeric: tabular-nums">{d.day}{dot}</button></span>'
    turn = lambda t, way: f'<button aria-label="{t}" style="width: 28px; height: 28px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; {MUT}"><span style="display: flex; transform: rotate({way}deg)">{p.ic("chevron", 16)}</span></button>'
    names = "".join(f'<span role="columnheader" aria-label="{calendar.day_name[d.weekday()]}" style="text-align: center; font-size: 13px; line-height: 22px; {MUT}">{calendar.day_name[d.weekday()][:2]}</span>' for d in days[:7])
    head = f'<div style="display: flex; align-items: center; height: 32px; padding-left: 10px"><h3 aria-live="polite" style="margin: 0; flex: 1; font-size: 14px; font-weight: 700">{calendar.month_name[m]} {y}</h3>{turn("The month before", 180)}{turn("The month after", 0)}</div>'
    grid = "display: grid; grid-template-columns: repeat(7, 1fr)"
    weeks = "".join(f'<div role="row" style="{grid}">{"".join(cell(d) for d in days[i:i + 7])}</div>' for i in range(0, 42, 7))
    return f'{head}<div role="grid" aria-label="{calendar.month_name[m]} {y}" style="border-radius: 8px; overflow: hidden"><div role="row" style="{grid}">{names}</div>{weeks}</div>'
def choices(p, rows, on=None, chosen=None):
    """Words at the left, the day they mean at the right. `chosen`: the one that is set now. `on`: the one looked at."""
    mark = lambda i: f'<span style="display: flex; width: 16px">{p.ic("check", 16, "color: var(--acc)") if i == chosen else ""}</span>'
    return "".join(menuline(mark(i), t, f'<span style="font-size: 13px; white-space: nowrap; {MUT}">{d}</span>', on=i == on, extra="min-height: 30px; white-space: nowrap") for i, (t, d) in enumerate(rows))
RULE = '<div style="margin: 5px 3px 3px; border-top: 1px solid var(--line)"></div>'
def typing(p, text="", caret=False):
    """The line to type in. Before anything stands in it, it shows how a day can be said."""
    inner = f'{text}{CARET}' if text else f'{CARET if caret else ""}<span style="{MUT}">“Friday”, “Jan 3” or “in 2 weeks”</span>'
    return f'<div style="display: flex; align-items: center; gap: 9px; height: 34px; margin-bottom: 5px; padding: 0 9px; border-bottom: 1px solid var(--line)">{p.ic("calendar", 16, "color: var(--mut)")}<span role="textbox" aria-label="Type a day" style="white-space: nowrap">{inner}</span></div>'
def foot(t):
    """The day that is looked at, in words, and the key that takes it."""
    return f'<p role="status" style="margin: 6px 3px 0; display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 22px; padding: 6px 6px 1px; border-top: 1px solid var(--line); font-size: 13px">{t}</p>'
takes = lambda t: foot(f"<span>{t}</span>{kbd('Enter')}")
def small_window(label, place, *parts):
    return f'<div role="dialog" aria-label="{label}" style="{POP}; position: absolute; z-index: 3; {place}; width: {WIDE}px; font-size: 14px; font-weight: 400; color: var(--ink)">{"".join(parts)}</div>'
QUICK = [("Today", brief(TODAY)), ("Tomorrow", brief(day(2026, 12, 27))), ("End of the week", brief(day(2027, 1, 1))), ("In a week", brief(day(2027, 1, 2))), ("No date", "")]

# ------------------------------------------------ "Due" of an issue
LEFT = "right: calc(100% - 76px)"
DUE = day(2026, 12, 28)
def DayPick():
    """The chosen day is filled. The arrow keys are at another one."""
    p = Page()
    at = day(2026, 12, 31)
    pop = small_window("Due", f"{LEFT}; top: -118px", typing(p), choices(p, QUICK), RULE, month(p, 2026, 12, [DUE], at), takes(f"{words(at)}, {away(at)}"))
    return page("A day to pick", p, issue14(p, due=pop))
def DayTyped():
    """What is typed is understood at once, and the month goes there."""
    p = Page()
    at = day(2027, 1, 9)
    pop = small_window("Due", f"{LEFT}; top: -118px", typing(p, "in 2 weeks"), choices(p, [("In 2 weeks", brief(at))], on=0), RULE, month(p, 2027, 1, [DUE], at), takes(f"{words(at)}, {away(at)}"))
    return page("A day that is typed", p, issue14(p, due=pop))
def DayOdd():
    """What is typed is no day."""
    p = Page()
    no = f'<p role="status" style="margin: 0; padding: 5px 9px 7px; line-height: 1.45"><strong>That isn’t a day.</strong><br><span style="{MUT}">Try “Friday”, “Jan 3” or “in 2 weeks”.</span></p>'
    pop = small_window("Due", f"{LEFT}; top: -118px", typing(p, "when it’s done"), no, RULE, month(p, 2026, 12, [DUE]))
    return page("Typed, but no day", p, issue14(p, due=pop))
def DayPickSmall():
    """The smallest window, just opened, on an issue without a day. It moves up as far as it has to."""
    p = Page()
    pop = small_window("Due", "right: calc(100% - 64px); top: -276px", typing(p, caret=True), choices(p, QUICK, chosen=4), RULE, month(p, 2026, 12))
    return page("A day to pick, smallest window", p, issue14(p, True, due=pop, when=""), True)

# ------------------------------------------------ "From, to" of a project
def fields(a, b):
    """From and to. The one that is being chosen has the line around it."""
    one = lambda name, t, on: f'<label style="flex: 1; min-width: 0"><span style="display: block; margin-bottom: 3px; padding-left: 2px; font-size: 13px; {MUT}">{name}</span><span role="textbox" aria-label="{name}" style="display: block; height: 32px; box-sizing: border-box; padding: 5px 10px; border: 1px solid var({"--acc" if on else "--line"}); border-radius: 7px; white-space: nowrap; overflow: hidden">{t}</span></label>'
    return f'<div style="display: flex; gap: 8px; padding: 2px 4px 7px">{one("From", a, False)}{one("To", b, True)}</div>'
ENDS = [("End of the month", brief(day(2026, 12, 31))), ("In 3 months", brief(day(2027, 3, 26))), ("No end yet", "")]
def DayRange(small=False):
    """A project from December 1. `small`: its end is chosen already, in the next month."""
    p = Page()
    start, at, end = day(2026, 12, 1), day(2026, 12, 31), day(2027, 1, 8)
    if small:
        pop = small_window("From, to", "left: calc(100% + 3px); top: -232px", fields(short(start), f"{short(end)}{CARET}"), choices(p, ENDS), RULE, month(p, 2026, 12, [start, end], start=start), foot(f"<span>{short(start)} to {short(end)}, {(end - start).days + 1} days</span>"))
    else:
        pop = small_window("From, to", "left: calc(100% + 8px); top: -120px", fields(short(start), f'{CARET}<span style="{MUT}">Type a day</span>'), choices(p, ENDS, chosen=2), RULE, month(p, 2026, 12, [start], at, start), takes(f"{short(start)} to {short(at)}, {(at - start).days + 1} days"))
    return page("From, to of a project", p, projectpage(p, small, pop, short(end) if small else ""), small)

# name: (title on the canvas, how it is drawn, small)
E = [[("DayPick", "A day to pick", DayPick, False), ("DayTyped", "A day that is typed", DayTyped, False), ("DayOdd", "Typed, but no day", DayOdd, False), ("DayRange", "From, to of a project", DayRange, False), ("DayPickDark", "A day to pick, dark", dark("DayPick", "A day to pick, dark"), False),
  ("DayPickSmall", "A day to pick, smallest window, just opened", DayPickSmall, True), ("DayRangeSmall", "From, to of a project, smallest window, with its end", lambda: DayRange(True), True)]]
