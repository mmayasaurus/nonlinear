"""How long an issue has waited: in the list and on the board, counted from when it came into its status."""
import re
from kit import *
from daily import boardbody, displaymenu, listbody, page
from screens import MUT

# In plain words, and never a number of hours: an issue of today says "Today". It is no claim ("has it, 1 hr") and no flag ("Quiet for 2 hr"):
# it stands by itself, with a small clock, and says since when the issue has been in its status.
WAITED = {17: "3 days", 23: "2 weeks", 19: "Today", 35: "5 days", 36: "5 days", 14: "Today", 15: "1 day", 34: "Today", 21: "2 days", 9: "4 days", 12: "Today", 28: "1 day", 6: "Today", 3: "1 day"}
NAME = "How long it has waited"  # its name under Display
def wait(p, n, row=False):
    w = WAITED[n]
    says = "In this status since today" if w == "Today" else f"In this status for {w}"
    return f'<span role="img" aria-label="{says}" title="{says}" style="display: inline-flex; align-items: center; gap: 4px; font-size: 13px; white-space: nowrap; {MUT}{"; width: 74px; justify-content: flex-end" if row else ""}">{p.ic("away", 14)}{w}</span>'
def WaitingLine():
    """The list. The last place of a row says how long, and the first group says what the number means."""
    p = Page()
    rows, n = re.subn(r'(<span style="width: 58px; font-size: 13px; [^"]*">NON-(\d+)</span>(?:(?!</a>).)*?)<span style="width: 62px; text-align: right; font-size: 13px; [^"]*">[^<]*</span>', lambda m: m[1] + wait(p, int(m[2]), True), listbody(p), flags=re.S)
    assert n == len(WAITED), f"Every row of the list says how long its issue has waited, and {n} of {len(WAITED)} do."
    rows, n = re.subn(r"(<h2 [^>]*>(?:(?!</h2>).)*)</h2>", lambda m: m[1] + f'<span style="margin-left: auto; font-size: 13px; font-weight: 400; {MUT}">In this status for</span></h2>', rows, count=1, flags=re.S)
    assert n == 1
    return page("How long an issue has waited, in the list", p, sidebar(p, "board") + main(projhead(p, "issues") + viewbar(p, "list") + rows))
def WaitingLineSmall():
    """The smallest window. A row has no day there, so the time stands after the face."""
    p = Page()
    rows, n = re.subn(r'(<span style="width: 58px; font-size: 13px; [^"]*">NON-(\d+)</span>(?:(?!</a>).)*?<span style="display: flex; justify-content: flex-end; width: 20px">(?:(?!</span>).)*</span>)', lambda m: m[1] + wait(p, int(m[2]), True), listbody(p, True), flags=re.S)
    assert n == len(WAITED), f"Every row of the list says how long its issue has waited, and {n} of {len(WAITED)} do."
    return page("How long an issue has waited, in the list, small window", p, sidebar(p, "board", True) + main(projhead(p, "issues", True) + viewbar(p, "list") + rows), True)
def WaitingCard():
    """The board, with Display open: there it is turned on and off."""
    p = Page()
    chip = f'<button aria-pressed="true" style="display: inline-flex; align-items: center; gap: 5px; height: 28px; box-sizing: border-box; padding: 0 11px 0 8px; border-radius: 7px; font-size: 13px; border: 1px solid var(--soft); background: var(--soft); font-weight: 600">{p.ic("check", 14, "color: var(--acc)")}{NAME}</button>'
    menu, n = re.subn(r"(Comments</button>)", lambda m: m[1] + chip, displaymenu(p, False), count=1)
    assert n == 1
    menu = menu.replace("Flags always show.", "Flags always show. How long counts from when an issue came into its status.")
    board, n = re.subn(r'(color: var\(--mut\)">)NON-(\d+)(<svg)', lambda m: f'{m[1]}<span style="display: flex; align-items: center; gap: 10px">NON-{m[2]}{wait(p, int(m[2]))}</span>{m[3]}', boardbody(p))
    assert n == len(WAITED)
    return page("How long an issue has waited, on the board", p, sidebar(p, "board") + main(projhead(p, "issues") + viewbar(p, "board", ("display", menu)) + board))

# name: (title on the canvas, how it is drawn, small)
Q = [[("WaitingLine", "How long an issue has waited, in the list", WaitingLine, False), ("WaitingLineSmall", "How long an issue has waited, in the list, small window", WaitingLineSmall, True), ("WaitingCard", "How long an issue has waited, on the board", WaitingCard, False)]]
