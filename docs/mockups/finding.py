"""Finding things: by words, by meaning, and by a map.
Search with hits and preview, nothing fits, words only while the Mac reads,
the map of pages in Docs, a briefing with pages that fit, the settings page Finding
(before, ready with all options, and when the helper can't be shut in),
the switch at a folder, the switches at a repository, the code map beside the Code tab,
and Command-K finding a name from the code."""
import re
from kit import *
import tools  # its texts for the little i are numbered before the ones of this file
import profiles  # and so are those of the profiles
import openrouter  # and of OpenRouter
import places  # and of Places
from accounts import MONO, QUIET
from accounts_more import LINK, gauge, swap, thumb
from board import ISS
from chats import SMALL, UL, tool
from daily import CARET, boardmain, page, switch
from github import OUT, word
from github_issues import pickone, picks
from routing import B, INFO, card, column, far, flip, fold, info, intro, named, radios, told
from screens import H2, MUT
from teams import teampage
from together import find
import workbench as wb

INFO.update({  # only added at the end, because each one is numbered by its place
 "By meaning": "Also finds what says the same in other words.",
 "The map": "What there is and how it hangs together, in one look.",
 "Code by meaning": "Also finds a place in the code when you don’t know what it is called.",
 "How long a question waits": "How long a search waits to read the meaning of your question before it answers by words alone.",
 "Files that are slow to read": "A file that takes longer than this is skipped and named, so one strange file can’t hold up the rest.",
})
assert all(len(t) <= 240 for t in INFO.values()), [k for k, t in INFO.items() if len(t) > 240]

# ------------------------------------------------ Shared pieces
QUERY = "how do we give money back"
TEXTS = 412  # how many texts are read in these drawings
MARKED = "font-weight: 700; color: var(--ink); text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 3px; text-decoration-color: var(--acc)"
def hitword(t): return t.replace("[", f'<span style="{MARKED}">').replace("]", "</span>")
def rad(p, label, on, *xs, pad=9):
    """Segmented radios whose buttons never wrap."""
    return radios(p, label, on, *xs).replace("padding: 0 11px", f"padding: 0 {pad}px; white-space: nowrap")
def seal_(p, text, c="--done"):
    """Checked state of a page: seal when good, clock when due, plain when not checked."""
    if c == "--done": return f'<span style="display: inline-flex; align-items: center; gap: 5px; color: var(--done); font-weight: 600; white-space: nowrap">{p.ic("seal", 14)}{text}</span>'
    if c == "--prog": return f'<span style="display: inline-flex; align-items: center; gap: 5px; color: var(--prog); font-weight: 600; white-space: nowrap">{p.ic("away", 14)}{text}</span>'
    return f'<span style="{MUT}; white-space: nowrap">{text}</span>'
def outside_tag(p):
    return f'<span style="display: inline-flex; align-items: center; gap: 4px; {SMALL}; font-weight: 600; color: var(--prog); white-space: nowrap">{p.ic("cloud", 14)}From outside</span>'
def searchbar(p, typed, small=False):
    return f'<header style="flex: none; display: flex; align-items: center; gap: 12px; height: {48 if small else 56}px; box-sizing: border-box; padding: 0 14px 0 18px; border-bottom: 1px solid var(--line); font-size: {16 if small else 17}px">{p.ic("search", 19, MUT)}<h1 style="margin: 0; flex: 1; min-width: 0; font-size: inherit; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{typed}{CARET}</h1>{kbd("Esc")}</header>'
def searchtabs(p, tabs, active, right="", small=False):
    def tb(t, n):
        on = t == active
        return f'<button aria-pressed="{"true" if on else "false"}" style="height: 28px; padding: 0 {8 if small else 11}px; border: 0; border-radius: 7px; white-space: nowrap; {SMALL if small else ""}; {"background: var(--sel); font-weight: 600" if on else "background: none; font-weight: 500; " + MUT}">{t} <span style="font-weight: 400">{n}</span></button>'
    return f'<div style="flex: none; display: flex; align-items: center; gap: 2px; padding: {6 if small else 9}px 14px; border-bottom: 1px solid var(--line)">{"".join(tb(t, n) for t, n in tabs)}<span style="flex: 1"></span>{right}</div>'
def why_tag(label, on=False):
    """Why a hit is here. On a chosen row, ink stays readable in every theme."""
    if on: return f'<span style="font-weight: 600; color: var(--ink)">{label}</span>'
    return f'<span style="font-weight: 600; color: var(--acc)">{label}</span>' if "nearly" in label else f'<span style="font-weight: 500; color: var(--ink)">{label}</span>'

# ------------------------------------------------ 1. Search with hits and marked preview
def hitrow(p, lead, title, sub, excerpt, meta, on=False, outside=False, more_line="", small=False):
    bg = "background: var(--sel); --ko: var(--sel); box-shadow: inset 3px 0 0 var(--acc)" if on else ""
    lh = "1.38" if small else "1.45"
    quote_style = f"margin: {3 if small else 5}px 0 {4 if small else 6}px; padding: {5 if small else 6}px 10px; border-left: 2px solid var(--prog); border-radius: 0 6px 6px 0; background: var(--well); --ko: var(--well); {SMALL}; line-height: {lh}" if outside else f"margin: {3 if small else 4}px 0 {4 if small else 6}px; {SMALL}; line-height: {lh}; {'color: var(--ink)' if on else MUT}"
    end = f'<span style="flex: none; display: flex; align-self: center; {MUT}">{p.ic("chevron", 14)}</span>' if on else ""
    more = f'<div style="display: flex; align-items: center; gap: 10px; margin-top: {5 if small else 7}px; padding-top: {5 if small else 6}px; border-top: 1px dashed var(--line); {SMALL}"><span style="{MUT}">{more_line}</span><button style="{LINK}; {SMALL}">Show them</button></div>' if more_line else ""
    head_ = f'<div style="display: flex; align-items: baseline; gap: 6px; flex-wrap: wrap; line-height: 1.3"><span style="font-weight: 700; font-size: {14 if small else 15}px">{hitword(title)}</span>{f"<span style=\"{SMALL}; {MUT}\">{sub}</span>" if sub else ""}{outside_tag(p) if outside else ""}</div>'
    return f'<li style="border-bottom: 1px solid var(--line); {bg}"><div role="option" aria-selected="{"true" if on else "false"}" style="display: flex; align-items: flex-start; gap: {9 if small else 11}px; padding: {8 if small else 13}px {11 if small else 16}px"><span style="flex: none; display: flex; padding-top: 2px">{lead}</span><div style="flex: 1; min-width: 0">{head_}<p style="{quote_style}">{hitword(excerpt)}</p><div style="display: flex; flex-wrap: wrap; align-items: center; gap: 3px 8px; {SMALL}; {MUT}">{meta}</div>{more}</div>{end}</div></li>'

def refunds_preview(p, small=False):
    """The opened page on the right, scrolled straight to the marked paragraph."""
    pad = "14px 20px" if small else "26px 36px"
    crumb = f'<div style="flex: none; display: flex; align-items: center; gap: 8px; min-height: {40 if small else 48}px; padding: 0 {14 if small else 20}px; border-bottom: 1px solid var(--line); {SMALL}"><span style="{MUT}">Docs</span><span style="display: flex; {MUT}">{p.ic("chevron", 12)}</span><span style="{MUT}">Shop guides</span><span style="display: flex; {MUT}">{p.ic("chevron", 12)}</span><span style="{B}">Refunds</span><span style="flex: 1"></span><a href="DocsMap.dc.html" style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Open page</a></div>'
    meta = f'<div style="margin: 7px 0 {12 if small else 18}px; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; {SMALL}"><span style="display: inline-flex; align-items: center; gap: 7px">{p.av("Fred", 20)}Your page</span>{seal_(p, "Checked, good until 23 January")}</div>'
    h3 = f"margin: {12 if small else 18}px 0 5px; font-size: {15 if small else 18}px; line-height: 1.3; font-weight: 700"
    p_ = f"margin: 0; font-size: {14 if small else 15}px; line-height: 1.52"
    marked = f'<div style="margin: 6px {-12 if small else -16}px; padding: {10 if small else 13}px {12 if small else 16}px; border-radius: 9px; background: var(--soft); --ko: var(--soft); box-shadow: inset 3px 0 0 var(--acc)"><span style="display: block; margin-bottom: 4px; {SMALL}; font-weight: 600; color: var(--acc)">Means nearly the same</span><p style="{p_}">After 14 days we give shop credit, and only the owner can approve a full return to the card. If the item arrived broken, we still refund the card in full and pay for return shipping.</p></div>'
    body = f'<article aria-label="Refunds" style="flex: 1; min-height: 0; overflow: hidden; box-sizing: border-box; padding: {pad}"><div style="max-width: 64ch"><h2 style="margin: 0; font-size: {21 if small else 27}px; line-height: 1.2; font-weight: 700">Refunds</h2>{meta}<h3 style="{h3}; margin-top: 0">Within 14 days</h3><p style="{p_}; {MUT}">Customers can ask for their money back within 14 days of delivery. Support returns the full amount to the original card.</p><h3 style="{h3}">After 14 days</h3>{marked}<h3 style="{h3}">What support writes down</h3><p style="{p_}; {MUT}">Note the order number and the reason on the ticket, so we can spot broken batches early.</p></div></article>'
    return f'<section aria-label="Matched paragraph" style="flex: 1; min-width: 0; display: flex; flex-direction: column; background: var(--panel); --ko: var(--panel)">{crumb}{body}</section>'

def FindHits(small=False, mode="Light"):
    p = Page()
    dot = '<span aria-hidden="true">·</span>'
    chk = f'<span style="display: inline-flex; align-items: center; gap: 5px; color: var(--ink); font-weight: 600">{p.ic("seal", 14, "color: var(--done)")}Checked, good until 23 January</span>'
    r1 = hitrow(p, p.ic("docs", 18, "color: var(--acc)"), "Refunds", "under After 14 days",
                "“After 14 days we give shop credit, and only the owner can approve a full return to the card.”",
                f'{why_tag("Means nearly the same", True)} {dot} {chk}', on=True, small=small)
    r2 = hitrow(p, p.st("progress", 18), "NON-41, [Give money back] on canceled orders", "",
                "“Let support [give money back] from the order page within 14 days, without asking Fred.”",
                f'{why_tag("Same words")} {dot} <span>Merino</span> {dot} <span>Yesterday</span>', small=small)
    r3 = hitrow(p, p.ic("brain", 18, MUT), "Returns after 14 days become shop credit", "Decision",
                "“Settled in Shop guides: store credit after two weeks, unless the item arrived broken.”",
                f'{why_tag("Means nearly the same")} {dot} <span>You, December 18</span>', small=small)
    r4 = hitrow(p, p.ic("comment", 18, MUT), "olive-tern on NON-41", "",
                "“If you [give money back] to the card, please send a receipt by email too.”",
                f'{why_tag("Same words")} {dot} <span>2 days ago</span>', outside=True, more_line="9 more from the same author", small=small)
    left_w = 356 if small else 486
    left = f'<section aria-label="Search hits" style="flex: 0 0 {left_w}px; min-height: 0; overflow: hidden; border-right: 1px solid var(--line)"><ul role="listbox" aria-label="Hits" style="{UL}">{r1}{r2}{r3}{r4}</ul></section>'
    tabs = [("Everything", 14), ("Pages", 2), ("Issues", 1), ("Decisions", 1)] + ([] if small else [("Comments", 10)])
    mode_tag = "" if small else f'<span style="display: inline-flex; align-items: center; gap: 2px; {SMALL}; {MUT}">By words and {named("by meaning", "By meaning")}</span>'
    body = searchbar(p, QUERY, small) + searchtabs(p, tabs, "Everything", mode_tag, small) + f'<div style="flex: 1; min-height: 0; display: flex">{left}{refunds_preview(p, small)}</div>'
    return page("Search with hits by meaning and by words", p, sidebar(p, "search", small) + main(body), small, mode=mode)

# ------------------------------------------------ 2. Nothing fits
def FindNothing(mode="Light"):
    p = Page()
    q = "holiday shipping cutoffs"
    closest = f'<div style="margin-top: 26px"><h3 style="margin: 0 0 8px; {SMALL}; font-weight: 600; {MUT}">Closest by words</h3><a href="FindHits.dc.html" style="display: flex; align-items: flex-start; gap: 12px; padding: 13px 16px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)"><span style="flex: none; display: flex; padding-top: 2px">{p.ic("docs", 18, MUT)}</span><span style="flex: 1; min-width: 0; line-height: 1.45"><span style="display: flex; align-items: baseline; gap: 8px"><span style="font-size: 15px; font-weight: 700">Refunds</span><span style="{SMALL}; {MUT}">under After 14 days</span></span><span style="display: block; margin: 3px 0 5px; {SMALL}; {MUT}">“If the item arrived broken, we still refund the card in full and pay for return {hitword("[shipping]")}.”</span><span style="display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; {SMALL}; {MUT}"><span>Only 1 word matched</span><span aria-hidden="true">·</span>{seal_(p, "Checked, good until 23 January")}</span></span>{far(p)}</a></div>'
    center = f'<div style="flex: 1; display: flex; justify-content: center; padding: 104px 40px 0"><div style="width: 540px; max-width: 100%"><span style="display: flex; margin: 0 0 12px -2px">{p.ic("search", 32, "color: var(--acc)")}</span><h2 style="margin: 0; font-size: 24px; line-height: 1.25; font-weight: 700">Nothing fits.</h2><p style="margin: 8px 0 0; font-size: 15px; line-height: 1.55; {MUT}">No page, issue, decision or comment answers “{q}”.</p>{closest}<div style="margin-top: 20px; display: flex; align-items: center; gap: 10px"><button style="{SEC}">{p.ic("write", 16)}New issue called “{q}”</button></div></div></div>'
    return page("Search finds nothing that fits", p, sidebar(p, "search") + main(searchbar(p, q) + center), mode=mode)

# ------------------------------------------------ 3. By words only while the Mac reads
def FindWordsOnly(mode="Light"):
    p = Page()
    dot = '<span aria-hidden="true">·</span>'
    notice = f'<div role="status" style="flex: none; display: flex; align-items: center; gap: 12px; min-height: 42px; padding: 6px 18px; border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well)">{p.ic("away", 17, MUT)}<span style="flex: 1"><strong>By words only.</strong> The Mac is still reading {TEXTS} texts.</span>{gauge(38, "78px")}<a href="FindingReady.dc.html" style="{LINK}; {SMALL}">Finding settings</a></div>'
    r1 = hitrow(p, p.st("progress", 18), "NON-41, [Give money back] on canceled orders", "",
                "“Let support [give money back] from the order page within 14 days, without asking Fred.”",
                f'{why_tag("Same words", True)} {dot} <span>Merino</span> {dot} <span>Yesterday</span>', on=True)
    r2 = hitrow(p, p.ic("comment", 18, MUT), "olive-tern on NON-41", "",
                "“If you [give money back] to the card, please send a receipt by email too.”",
                f'{why_tag("Same words")} {dot} <span>2 days ago</span>', outside=True, more_line="9 more from the same author")
    wait_note = f'<p style="margin: 16px 18px 0; {SMALL}; line-height: 1.5; {MUT}">Pages that say the same in other words, such as “Refunds”, appear once your Mac finishes reading.</p>'
    left = f'<section aria-label="Search hits" style="flex: 0 0 486px; min-height: 0; overflow: hidden; border-right: 1px solid var(--line)"><ul role="listbox" aria-label="Hits" style="{UL}">{r1}{r2}</ul>{wait_note}</section>'
    crumb = f'<div style="flex: none; display: flex; align-items: center; gap: 8px; min-height: 48px; padding: 0 20px; border-bottom: 1px solid var(--line); {SMALL}"><span style="{MUT}">Shop guides</span><span style="display: flex; {MUT}">{p.ic("chevron", 12)}</span><span style="{B}">NON-41</span><span style="flex: 1"></span><button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Open issue</button></div>'
    matched = f'<div style="margin: 14px -16px; padding: 13px 16px; border-radius: 9px; background: var(--soft); --ko: var(--soft); box-shadow: inset 3px 0 0 var(--acc)"><span style="display: block; margin-bottom: 4px; {SMALL}; font-weight: 600; color: var(--acc)">Same words</span><p style="margin: 0; font-size: 15px; line-height: 1.55">Let support {hitword("[give money back]")} from the order page within 14 days, without asking Fred. After 14 days, follow the Refunds page.</p></div>'
    right = f'<section aria-label="Matched issue" style="flex: 1; min-width: 0; display: flex; flex-direction: column">{crumb}<article style="flex: 1; padding: 26px 36px"><div style="max-width: 64ch"><h2 style="margin: 0; font-size: 25px; line-height: 1.22; font-weight: 700">Give money back on canceled orders</h2><div style="margin: 8px 0 16px; display: flex; align-items: center; gap: 14px; {SMALL}; {MUT}"><span style="display: inline-flex; align-items: center; gap: 6px; color: var(--ink)">{p.av("Merino", 20)}Merino</span><span>In progress</span><span>Yesterday</span></div>{matched}<h3 style="margin: 20px 0 8px; font-size: 15px; font-weight: 700">Done means</h3><p style="margin: 0; font-size: 15px; line-height: 1.5; {MUT}">A refund within 14 days sends a receipt and updates the order page.</p></div></article></section>'
    tabs = [("Everything", 11), ("Issues", 1), ("Comments", 10)]
    body = searchbar(p, QUERY) + notice + searchtabs(p, tabs, "Everything") + f'<div style="flex: 1; min-height: 0; display: flex">{left}{right}</div>'
    return page("Search by words only while the Mac reads", p, sidebar(p, "search") + main(body), mode=mode)

# ------------------------------------------------ 4. Map of pages in Docs
# depth, name, first sentence, checked label, checked color, how many point here, branch state ("open", "closed", ""), folded count
PAGES = [
 (0, "How claims work", "A claim means one agent is on an issue and nobody else should touch it.", "Good until 23 January", "--done", 7, "open", 0),
 (1, "When a claim ends", "A claim ends after 30 quiet minutes, and its notes stay on the issue.", "Good until 23 January", "--done", 4, "", 0),
 (1, "What counts as quiet", "Any save, comment or hook call resets the 30-minute timer.", "Not checked", "--mut", 2, "", 0),
 (0, "Shop guides", "How support answers questions about orders, returns and billing.", "Good until 23 January", "--done", 5, "open", 0),
 (1, "Refunds", "Customers can ask for their money back within 14 days of delivery.", "Good until 23 January", "--done", 6, "", 0),
 (1, "Writing a good brief", "Every agent reads the goal, linked pages and done lines first.", "Due since 3 March", "--prog", 4, "", 0),
 (0, "Linear import", "Notes and mappings for bringing a team over from Linear.", "Not checked", "--mut", 3, "closed", 14),
 (0, "Trackers we looked at", "What Linear, Jira and GitHub issues do well, and what we skip.", "Due since 12 February", "--prog", 1, "", 0),
 (0, "Release checklist", "(no text yet)", "Not checked", "--mut", 0, "", 0),
]
assert len(PAGES) + sum(r[7] for r in PAGES) == 23 and sum(r[4] == "--prog" for r in PAGES) == 2
def DocsMap(mode="Light"):
    p = Page()
    bar = f'<div style="flex: none; display: flex; align-items: center; gap: 10px; padding: 10px 18px; border-bottom: 1px solid var(--line)">{rad(p, "Docs view", "Map", "Pages", "Map", pad=11)}{info("The map")}<span style="flex: 1"></span>{find("Filter pages", 220)}<span style="{SMALL}; {MUT}; white-space: nowrap">23 pages · 2 due for a check</span></div>'
    cols = "display: grid; grid-template-columns: minmax(0, 1fr) 186px 116px; align-items: center; gap: 16px"
    head_ = f'<li style="{cols}; min-height: 34px; padding: 0 16px; background: var(--well); --ko: var(--well); {SMALL}; {B}"><span>Page and first sentence</span><span>Checked</span><span style="text-align: right">Links</span></li>'
    def row_(depth, name, line, chk, col_, pts, branch, folded):
        pad = 16 + depth * 28
        if branch == "open": lead = f'<span style="width: 16px; display: flex; transform: rotate(90deg); {MUT}">{p.ic("chevron", 12)}</span>'
        elif branch == "closed": lead = f'<span style="width: 16px; display: flex; {MUT}">{p.ic("chevron", 12)}</span>'
        else: lead = '<span style="width: 16px; flex: none"></span>'
        badge = f'<button style="margin-left: 8px; height: 22px; padding: 0 8px; border: 1px solid var(--line); border-radius: 6px; background: var(--well); --ko: var(--well); {SMALL}; font-weight: 600; color: var(--acc); white-space: nowrap">{folded} more inside</button>' if folded else ""
        pts_txt = f"{pts} point here" if pts else "None"
        line_style = f"font-style: italic; {MUT}" if line.startswith("(") else MUT
        return f'<li style="{cols}; padding: 10px 16px 11px {pad}px; border-top: 1px solid var(--line)"><div style="display: flex; align-items: flex-start; gap: 8px; min-width: 0">{lead}<span style="flex: none; display: flex; padding-top: 2px; {MUT}">{p.ic("folder" if branch else "docs", 17)}</span><div style="flex: 1; min-width: 0; line-height: 1.4"><div style="display: flex; align-items: center; flex-wrap: wrap"><a href="Docs.dc.html" style="font-size: 15px; font-weight: 700">{name}</a>{badge}</div><span style="display: block; {SMALL}; {line_style}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{line}</span></div></div><span style="{SMALL}">{seal_(p, chk, col_)}</span><span style="text-align: right; {SMALL}; {MUT}; white-space: nowrap">{pts_txt}</span></li>'
    rows = [head_] + [row_(*r) for r in PAGES]
    foot = f'<p style="margin: 10px 2px 0; {SMALL}; line-height: 1.5; {MUT}">Each line is the page’s first sentence. Agents read this map first and open only the pages they need.</p>'
    body = column(card(rows, "Map of pages") + foot, wide=960, pad=20)
    return page("Map of the pages in Docs", p, sidebar(p, "docs") + main(projhead(p, "docs") + bar + body), mode=mode)

# ------------------------------------------------ 5. An agent's briefing with "Pages that fit"
FIT_PAGES = [
 ("How claims work", "If two agents want the same thing", "Linked to NON-14", "Your page", "Checked, good until 23 January", "--done"),
 ("When a claim ends", "After 30 quiet minutes", "Means nearly the same", "Your page", "Checked, good until 23 January", "--done"),
 ("Writing a good brief", "Keeping notes for the next agent", "Same words", "Distaff", "Due since 3 March", "--prog"),
]
def BriefWithPages(mode="Light"):
    p = Page()
    step = f'<span style="display: flex; {MUT}">{p.ic("chevron", 14)}</span>'
    head_ = f'<header style="flex: none; display: flex; align-items: center; gap: 8px; height: 52px; box-sizing: border-box; padding: 0 18px; border-bottom: 1px solid var(--line)"><a href="FlagsBoard.dc.html" style="{MUT}">Claims and status</a>{step}<a href="IssuePage.dc.html" style="{MUT}">NON-14</a>{step}<h1 style="margin: 0; font-size: 14px; font-weight: 600">Briefing</h1><span style="flex: 1"></span><span style="display: inline-flex; align-items: center; gap: 7px; {SMALL}">{p.av("Merino", 22)}<strong>Merino</strong></span><a href="IssuePage.dc.html" style="{SEC}; height: 30px; margin-left: 8px">Open NON-14</a></header>'
    top_ = f'<div style="margin-bottom: 18px"><h2 style="margin: 0; font-size: 22px; line-height: 1.25; font-weight: 700">What Merino gets for NON-14</h2><p style="margin: 4px 0 0; font-size: 15px; {MUT}">{ISS[14][2]}. Sent when Merino starts work.</p></div>'
    def prow(i, name, heading, why, who, chk, col_):
        dot = '<span aria-hidden="true">·</span>'
        why_c = "color: var(--acc); font-weight: 600" if why != "Same words" else "color: var(--ink); font-weight: 600"
        return f'<li style="display: flex; align-items: center; gap: 13px; padding: 12px 16px 13px{"; border-top: 1px solid var(--line)" if i else ""}"><span style="flex: none; display: flex; color: var({"--acc" if i == 0 else "--mut"})">{p.ic("docs", 19)}</span><span style="flex: 1; min-width: 0; line-height: 1.45"><span style="display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap"><span style="font-size: 15px; font-weight: 700">{name}</span><span style="{SMALL}; {MUT}">under {heading}</span></span><span style="display: flex; flex-wrap: wrap; align-items: center; gap: 4px 9px; {SMALL}; {MUT}"><span style="{why_c}">{why}</span>{dot}<span>{who}</span>{dot}{seal_(p, chk, col_)}</span></span><a href="Docs.dc.html" style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Open</a></li>'
    sec1_head = f'<div style="display: flex; align-items: baseline; gap: 10px; margin: 0 0 8px"><h3 style="margin: 0; font-size: 15px; font-weight: 700">Pages that fit</h3><span style="{SMALL}; {MUT}">3 of up to 5</span><span style="flex: 1"></span><a href="FindingReady.dc.html" style="{LINK}; {SMALL}">Change in Finding</a></div>'
    sec1_foot = f'<p style="margin: 8px 2px 0; {SMALL}; line-height: 1.5; {MUT}">Linked pages come first, then those that fit. Merino gets the name, heading and why, and opens a page only when it needs the words.</p>'
    def piece(i, ic, name, note, text):
        return f'<li style="display: grid; grid-template-columns: 204px minmax(0, 1fr); gap: 20px; padding: 11px 16px 12px{"; border-top: 1px solid var(--line)" if i else ""}"><div style="display: flex; gap: 10px; line-height: 1.35"><span style="flex: none; display: flex; padding-top: 2px; {MUT}">{ic}</span><span><span style="display: block; {B}">{name}</span><span style="display: block; {SMALL}; {MUT}">{note}</span></span></div><p style="margin: 0; font-size: 14px; line-height: 1.5; text-wrap: pretty">{text}</p></li>'
    rest = [piece(0, p.st("progress", 17), "The issue", "NON-14, 3 done lines", "Today an agent checks who owns an issue, then takes it. Make it one step: the first agent gets the issue and the second is told who has it."),
            piece(1, p.ic("brain", 17), "Shared brain", "2 rules, 2 decisions", "Claim before you code. Let the database refuse the second claim. A claim ends after 30 quiet minutes."),
            piece(2, wb.sign("code", 17), "Map of named files", "2 files, 6 of 10 lines", f'<span style="{MONO}">claims.rs</span> (claim, Refused, used by 31) and <span style="{MONO}">store.rs</span> (take, owner_of, used by 24).')]
    sec2 = f'<h3 style="margin: 22px 0 8px; font-size: 15px; font-weight: 700">The rest of the briefing</h3>' + card(rest, "The rest of the briefing")
    body = column(top_ + sec1_head + card([prow(i, *x) for i, x in enumerate(FIT_PAGES)], "Pages that fit") + sec1_foot + sec2, wide=860, pad=22)
    return page("An agent’s briefing with pages that fit", p, sidebar(p, "board") + main(head_ + body), mode=mode)

# ------------------------------------------------ 6, 7, 8. Settings: Finding
FIND_TABS = [("general", "General", "Preferences.dc.html"), ("look", "Appearance", "PreferencesLook.dc.html"),
             ("backups", "Backups", "Backups.dc.html"), ("places", "Places", "Places.dc.html"), ("finding", "Finding", "FindingReady.dc.html")]
def findprefs(p, body, small=False):
    saved = "" if small else f'<span role="status" style="display: flex; align-items: center; gap: 7px; {SMALL}; {MUT}">{p.ic("check", 15)}Everything is saved</span>'
    head_ = pagehead("Preferences", "finding", FIND_TABS, saved)
    if small: head_ = head_.replace("gap: 18px; min-height", "gap: 12px; min-height").replace("padding: 0 11px", "padding: 0 8px; white-space: nowrap")
    return sidebar(p, "prefs", small) + main(head_ + body)

def setrow(label, control, note="", first=False, compact=False, small=False):
    if small:
        return f'<li style="display: flex; flex-direction: column; gap: 5px; padding: 8px 14px 9px 16px{"" if first else "; border-top: 1px solid var(--line)"}"><div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; line-height: 1.3"><span style="{B}">{label}</span></div><div>{control}</div>{f"<span style=\"{SMALL}; {MUT}; line-height: 1.35\">{note}</span>" if note else ""}</li>'
    pad = "4px 14px 4px 16px" if compact else "11px 14px 12px 16px"
    sub = f'<span style="display: block; {SMALL}; {MUT}; line-height: 1.3">{note}</span>' if note else ""
    return f'<li style="display: flex; align-items: center; gap: 14px; min-height: {36 if compact else 48}px; padding: {pad}{"" if first else "; border-top: 1px solid var(--line)"}"><span style="flex: 1; min-width: 0; line-height: 1.3"><span style="{B}">{label}</span>{sub}</span><span style="flex: none">{control}</span></li>'

def FindingBefore(mode="Light"):
    p = Page()
    one = setrow("Finding", f'<span style="margin-right: -6px">{switch(True, "On")}</span>',
                 "When off, search works only by words, as before: no map and no pages in briefings.", True)
    facts = f'<dl style="margin: 12px 0 15px; padding: 11px 15px; border-radius: 9px; background: var(--well); --ko: var(--well); display: grid; grid-template-columns: 82px minmax(0, 1fr); gap: 5px 14px; line-height: 1.45"><dt style="{MUT}">From</dt><dd style="margin: 0"><strong>Apple</strong>, fetched once by macOS</dd><dt style="{MUT}">How much</dt><dd style="margin: 0"><strong>About 110 MB</strong>, kept on this Mac</dd><dt style="{MUT}">Cost</dt><dd style="margin: 0"><strong>Free.</strong> Nothing of yours leaves this Mac.</dd></dl>'
    ready_card = f'<section aria-label="Find by meaning" style="margin-top: 16px; padding: 16px 18px 17px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)"><div style="display: flex; align-items: center; gap: 8px"><h2 style="margin: 0; font-size: 16px; font-weight: 700">{named("Find by meaning", "By meaning")}</h2><span style="{SMALL}; {MUT}">Not ready yet</span></div>{facts}<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px"><button style="{PRIM}">Get it ready</button><button style="{SEC}">Use an engine on this Mac…</button></div><p style="margin: 11px 0 0; {SMALL}; line-height: 1.45; {MUT}">Nothing is fetched until you press “Get it ready”. Search by words and the maps work already.</p></section>'
    more = f'<div style="margin-top: 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">{fold(p, "More options", 13, "When it runs, briefings, maps and code. You don’t need these.")}</div>'
    body = column(intro("Find pages, issues, decisions and code by words, by meaning and by a map.") + card([one], "Finding") + ready_card + more, wide=780, pad=26)
    return page("Finding, before anything is set", p, findprefs(p, body), mode=mode)

def FindingReady(small=False, mode="Light"):
    p = Page()
    r = lambda label, on, *xs: rad(p, label, on, *xs, pad=8 if small else 9)
    fl = lambda on, name: flip(on, name).replace("height: 32px", "height: 26px")
    top_ = f'<div style="display: flex; align-items: center; gap: 12px; min-height: 34px; margin-bottom: {9 if small else 8}px">{p.st("done", 20)}<span style="flex: 1; min-width: 0; font-size: {14 if small else 15}px"><strong>Ready.</strong> {TEXTS} texts read, 1.8 MB on this Mac.</span><button style="{SEC}; height: 30px; {SMALL}">Make it all anew</button></div>'
    in_sight = [
     setrow("Finding", r("Finding", "On", "On", "Only by words, as before"), "", True, True, small),
     setrow(named("Find by meaning", "By meaning"), r("Find by meaning", "On", "On", "Off"), "", False, True, small),
     setrow("Who works out the meaning", r("Who works out the meaning", "What the Mac brings", "What the Mac brings", "An engine on this Mac"), "", False, True, small),
    ]
    folded_rows = [
     setrow("When", r("When", "When not busy", "When not busy", "Only on power", "Only when I press"), "Until then new texts are found by words only.", False, True, small),
     setrow("Memory for it", r("Memory for it", "1 GB", "1 GB", "… GB", "As much as it takes"), "Builds and models share it.", False, True, small),
     setrow(named("How long a question waits", "How long a question waits"), r("How long a question waits", "0.3 sec", "0.3 sec", "… sec", "As long as it takes"), "", False, True, small),
     setrow(named("The map of the pages", "The map"), fl(True, "The map of the pages"), "", False, True, small),
     setrow("Pages in a briefing", r("Pages in a briefing", "Up to 5", "Up to 5", "…", "All that fit", "Only linked", "None"), "Each one costs a little with every start.", False, True, small),
     setrow("What of them", r("What of them", "Name, heading and why", "Name, heading and why", "The passage, too"), "", False, True, small),
     setrow("Hits for an agent", r("Hits for an agent", "8", "8", "…", "All"), "Each one costs a little with every start.", False, True, small),
     setrow("Hits by one author from outside", r("Hits by one author from outside", "2, and how many more", "2, and how many more", "…", "All"), "Somebody can then fill an answer with their own words.", False, True, small),
     setrow("Size of a map", r("Size of a map", "6 KB", "6 KB", "… KB", "All of it"), "Each one costs a little.", False, True, small),
     setrow(named("The map of a repository", "The map"), fl(True, "The map of a repository"), "", False, True, small),
     setrow(named("Files that are slow to read", "Files that are slow to read"), r("Files that are slow to read", "After 2 sec, named", "After 2 sec, named", "… sec", "Never left out"), "", False, True, small),
     setrow("Lines about the code in a briefing", r("Lines about the code in a briefing", "10", "10", "…", "All", "None"), "Each one costs a little with every start.", False, True, small),
     setrow(named("Code by meaning", "Code by meaning"), r("Code by meaning", "Off", "Off", "On, per folder or repository"), "The first time can take a while.", False, True, small),
    ]
    fold_line = fold(p, "More options", len(folded_rows), "You don’t need these. Everything works without them.", open_=True).replace("min-height: 43px", "min-height: 34px")
    more_card = f'<div style="margin-top: 8px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">{fold_line}<ul aria-label="More options" style="{UL}">{"".join(folded_rows)}</ul></div>'
    folder_note = f'<p style="margin: 6px 2px 0; {SMALL}; {MUT}">Added folders follow “May agents see it?”, with a switch of their own for your search. <a href="FolderFound.dc.html" style="{LINK}; {SMALL}">Open a folder’s settings</a></p>'
    wide = 680 if small else 880
    body = column(top_ + card(in_sight, "Finding") + more_card + folder_note, small, wide=wide, pad=10)
    if small: body = body.replace('padding: 16px 24px 0', 'padding: 10px 20px 0')
    return page("Finding, ready with all options", p, findprefs(p, body, small) + (thumb(72, 230) if small else ""), small, mode=mode)

def FindingTrouble(mode="Light"):
    p = Page()
    alert = f'<section role="alert" style="display: flex; gap: 14px; padding: 16px 18px 17px; border: 1px solid var(--stuck); border-radius: 10px; background: var(--card); --ko: var(--card)">{p.st("stuck", 22)}<div style="flex: 1; min-width: 0; line-height: 1.5"><h2 style="margin: 0; font-size: 16px; font-weight: 700">Find by meaning and the code map are off</h2><p style="margin: 5px 0 0; font-size: 15px">Nonlinear runs that work inside a closed-off helper so a strange file can’t reach your Mac or the internet. This Mac didn’t let Nonlinear shut that helper in, so those parts stay off.</p><p style="margin: 7px 0 0; font-size: 15px"><strong>Search by words and the map of your pages go on as usual.</strong></p><div style="display: flex; gap: 9px; margin-top: 13px"><button style="{PRIM}">Try again</button><button style="{SEC}">Copy details</button></div></div></section>'
    def st_row(i, ok, title, state, sub):
        c = "--mut" if ok else "--stuck"
        return f'<li style="display: flex; align-items: flex-start; gap: 12px; padding: 12px 16px 13px{"; border-top: 1px solid var(--line)" if i else ""}"><span style="flex: none; display: flex; padding-top: 2px">{p.st("done" if ok else "stuck", 18)}</span><span style="flex: 1; min-width: 0; line-height: 1.4"><span style="{B}">{title}</span><span style="display: block; {SMALL}; {MUT}">{sub}</span></span><span style="flex: none; {SMALL}; font-weight: {500 if ok else 600}; color: var({c}); white-space: nowrap">{state}</span></li>'
    rows = [
     st_row(0, True, "Search by words", "Works as usual", "Issues, pages, decisions, comments and code."),
     st_row(1, True, "The map of the pages", "Works as usual", "Made directly from your pages."),
     st_row(2, False, "Find by meaning", "Off", "Needs the closed-off helper to read texts safely."),
     st_row(3, False, "The map of the code", "Off", "Needs the closed-off helper to read code files safely."),
    ]
    more = f'<div style="margin-top: 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">{fold(p, "More options", 13, "Your settings stay as you left them. You don’t need these.")}</div>'
    body = column(alert + f'<h3 style="margin: 22px 0 9px; font-size: 15px; font-weight: 700">What works right now</h3>' + card(rows, "What works right now") + more, wide=780, pad=26)
    return page("Finding, when the helper can’t be shut in", p, findprefs(p, body), mode=mode)

# ------------------------------------------------ 9. Switch at a folder
def FolderFound(mode="Light"):
    p = Page()
    step = f'<span style="display: flex; {MUT}">{p.ic("chevron", 14)}</span>'
    head_ = f'<header style="flex: none; display: flex; align-items: center; gap: 8px; height: 52px; box-sizing: border-box; padding: 0 18px; border-bottom: 1px solid var(--line)"><a href="AllDocs.dc.html" style="{MUT}">Docs</a>{step}<span style="{MUT}">Folders</span>{step}<h1 style="margin: 0; font-size: 14px; font-weight: 600">Notes</h1><span style="flex: 1"></span><button style="{SEC}; height: 30px">Show in Finder</button><button style="{QUIET}; height: 30px">Remove from Nonlinear</button></header>'
    title_ = f'<div style="display: flex; align-items: center; gap: 14px; margin-bottom: 18px"><span style="width: 44px; height: 44px; display: grid; place-items: center; border-radius: 11px; background: var(--soft); color: var(--acc)">{p.ic("folder", 24)}</span><div style="min-width: 0; line-height: 1.35"><h2 style="margin: 0; font-size: 21px; font-weight: 700">Notes</h2><span style="{MONO}; {MUT}">~/Documents/Notes</span><span style="{SMALL}; {MUT}"> · 148 notes, looked at just now</span></div></div>'
    def box_switch(label, on, state, sub, first=False):
        edge_ = "" if first else "border-left: 1px solid var(--line)"
        return f'<div style="flex: 1; min-width: 0; padding: 15px 18px 16px; {edge_}"><div style="display: flex; align-items: center; justify-content: space-between; gap: 12px"><span style="font-size: 15px; font-weight: 700">{label}</span><span style="margin-right: -6px">{switch(on, state)}</span></div><p style="margin: 6px 0 0; {SMALL}; line-height: 1.45; {MUT}">{sub}</p></div>'
    beside_pair = f'<li style="display: flex">{box_switch("May agents see it?", False, "No", "Agents see nothing here, and nothing from this folder appears in their searches or maps.", True)}{box_switch("Found by me, too", True, "On", "Your own search finds notes here. Agents still see nothing until you turn their switch on.")}</li>'
    write_row = setrow("May Nonlinear write here?", rad(p, "May Nonlinear write here?", "Read and write", "Only look", "Read and write", pad=11),
                       "Keeps a way back for every note Nonlinear changes.")
    more = f'<li style="border-top: 1px solid var(--line)">{fold(p, "More options", 2, "On the phone, and code by meaning. You don’t need these.")}</li>'
    foot = f'<p style="margin: 12px 2px 0; {SMALL}; line-height: 1.5; {MUT}">Giving a folder more rights asks your Mac first. Removing a folder from Nonlinear touches no file on your disk.</p>'
    body = column(title_ + card([beside_pair, write_row, more], "Folder settings") + foot, wide=780, pad=26)
    return page("Switch at a folder, beside May agents see it?", p, sidebar(p, "alldocs") + main(head_ + body), mode=mode)

# ------------------------------------------------ 10. At a repository
def RepoMapSwitch(mode="Light"):
    p = Page()
    head_ = f'<div><p style="margin: 0 0 6px; display: flex; align-items: center; gap: 7px; {SMALL}; {MUT}"><a href="TeamGitHub.dc.html" style="text-decoration: underline">GitHub</a>{p.ic("chevron", 13)}One repository</p><div style="display: flex; align-items: center; gap: 11px"><h2 style="margin: 0; font-size: 22px; line-height: 1.25; font-weight: 700">fred/nonlinear</h2>{word("public")}<span style="flex: 1; {SMALL}; {MUT}">Everybody on the internet can read it. Looked at 20 sec ago.</span>{OUT(p)}</div></div>'
    r1 = f'<li style="display: flex; align-items: center; gap: 14px; min-height: 52px; padding: 0 14px 0 16px"><span style="flex: 1; min-width: 0; font-size: 15px; {B}">{named("The map", "The map")}</span><span style="{SMALL}; {MUT}">184 files read, 1 slow file left out</span><span style="margin-right: -6px">{switch(True, "On")}</span></li>'
    r2 = f'<li style="display: flex; align-items: center; gap: 14px; min-height: 52px; padding: 0 14px 0 16px; border-top: 1px solid var(--line)"><span style="flex: 1; min-width: 0; font-size: 15px; {B}">{named("Code by meaning", "Code by meaning", "left: -12px; top: 30px")}</span><span style="margin-right: -6px">{switch(False, "Off")}</span></li>'
    open_card = card([r1, r2], "Finding in this repository").replace("; overflow: hidden", "")
    finding_sec = f'<section style="margin-bottom: 48px">{H2("Finding in this repository")}<div style="margin-top: 9px">{open_card}</div></section>'
    ways = picks([pickone("Off", "What people report on GitHub stays there. Nonlinear doesn’t look at it.", False, True),
                  pickone("From GitHub", "What people report comes here and waits for you. Nothing goes out.", True),
                  pickone("Both ways", "What is marked “Also on GitHub” goes out too, under your name.", False)])
    sync = f'<section>{H2("Issues on GitHub")}<p style="margin: 3px 0 10px; line-height: 1.5; {MUT}">People can report a problem or a wish on GitHub too. Should that come here?</p>{ways}<label style="display: flex; align-items: center; gap: 10px; margin-top: 11px">{tick(p, True)}<span>Bring the 14 that are open there now, too</span></label></section>'
    body = f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; justify-content: center; padding: 24px 40px 0"><div style="width: 780px; max-width: 100%; display: flex; flex-direction: column; gap: 20px">{head_}{finding_sec}{sync}</div></div>'
    return page("At a repository: The map and Code by meaning", p, teampage(p, "github", body), mode=mode)

# ------------------------------------------------ 11. The map beside the Code tab
# file path, what it makes, used_by, [(who, doing)], [(issue_no, short_title)]
CODE_MAP = [
 ("crates/core/src/claims.rs", ["fn claim", "enum Refused", "fn let_go", "fn end_quiet"], 31, [("Merino", "writing now")], [(14, "Two agents can’t claim the same issue"), (17, "Claims expire when an agent goes quiet")]),
 ("crates/core/src/store.rs", ["struct Store", "fn take", "fn owner_of", "fn next_free"], 24, [("Merino", "2 min ago")], [(14, "Two agents can’t claim the same issue"), (6, "Undo anything an agent did")]),
 ("crates/core/src/sync.rs", ["fn catch_up", "struct Sent", "fn mark_sent"], 19, [("Madder", "on NON-28"), ("Niddy", "on NON-34")], [(28, "Work without the internet"), (34, "Match Linear’s labels")]),
 ("web/src/parts/Refused.tsx", ["function Refused", "type Props"], 11, [("Distaff", "1:02 PM")], [(14, "Two agents can’t claim the same issue")]),
 ("crates/core/src/issues.rs", ["struct Issue", "fn create", "fn move_status"], 9, [], [(19, "Look for duplicates"), (21, "Bring issues over from Linear")]),
]
def codemap_panel(p, small=False):
    wide = 342 if small else 428
    bar = f'<div style="flex: none; display: flex; align-items: center; gap: 8px; height: 48px; box-sizing: border-box; padding: 0 10px 0 16px; border-bottom: 1px solid var(--line)"><h2 style="margin: 0; font-size: 15px; font-weight: 700">{named("Code map", "The map")}</h2><span style="flex: 1; {SMALL}; {MUT}">Most used first</span>{tool(p, "close", "Close the map")}</div>'
    sub = f'<div style="flex: none; display: flex; align-items: center; gap: 8px; padding: 8px 16px; border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}; {MUT}"><span style="flex: 1">184 files · 1 slow file left out</span><button style="{LINK}; {SMALL}">Show it</button></div>'
    def frow(i, path, makes, used, now, issues):
        on = i == 0
        folder, name = path.rsplit("/", 1)
        bg = "background: var(--soft); --ko: var(--soft); box-shadow: inset 3px 0 0 var(--acc)" if on else ""
        mk = " · ".join(makes[:3 if small else 4])
        who_ = ""
        if now:
            bits = []
            for a, what in now:
                live = '<span role="img" aria-label="Working now" style="width: 7px; height: 7px; border-radius: 4px; background: var(--prog)"></span>' if "now" in what else ""
                bits.append(f'<span style="display: inline-flex; align-items: center; gap: 5px; white-space: nowrap">{p.av(a, 18)}{live}<strong style="font-weight: 600">{a}</strong> <span style="{MUT}">{what}</span></span>')
            who_ = f'<div style="display: flex; flex-wrap: wrap; gap: 4px 12px; margin-top: 6px; {SMALL}">{"".join(bits)}</div>'
        iss_ = ""
        if issues:
            if on:
                chips = "".join(f'<span style="display: inline-flex; align-items: center; gap: 5px; max-width: 100%; padding: 2px 7px; border: 1px solid var(--line); border-radius: 6px; background: var(--card); --ko: var(--card); {SMALL}"><strong style="font-weight: 600; white-space: nowrap">NON-{n}</strong><span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap; {MUT}">{t}</span></span>' for n, t in issues[:2])
            else:
                chips = "".join(f'<span style="display: inline-flex; align-items: center; gap: 5px; padding: 2px 7px; border: 1px solid var(--line); border-radius: 6px; background: var(--card); --ko: var(--card); {SMALL}; white-space: nowrap"><strong style="font-weight: 600">NON-{n}</strong></span>' for n, _ in issues[:2])
            iss_ = f'<div style="display: flex; flex-wrap: wrap; gap: 5px; margin-top: 6px">{chips}</div>'
        return f'<li style="padding: {9 if small else 11}px 14px {10 if small else 12}px 16px; {"border-top: 1px solid var(--line); " if i else ""}{bg}"><div style="display: flex; align-items: baseline; gap: 8px"><span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap"><span style="font-size: 14px; font-weight: 700">{name}</span> <span style="{SMALL}; {MUT}">{folder}</span></span><span style="flex: none; {SMALL}; font-weight: 600; color: var({"--ink" if on else "--mut"}); white-space: nowrap">used by {used}</span></div><div style="margin-top: 3px; {MONO}; {MUT}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{mk}</div>{who_}{iss_}</li>'
    shown = CODE_MAP[:3] if small else CODE_MAP
    more_files = f'<li style="padding: 9px 16px; border-top: 1px solid var(--line); {SMALL}; {MUT}">181 more files</li>' if small else ""
    rows = "".join(frow(i, *r) for i, r in enumerate(shown)) + more_files
    foot = f'<div style="margin-top: auto; padding: 9px 16px 10px; border-top: 1px solid var(--line); {SMALL}; line-height: 1.4; {MUT}">Read without running anything of the project.</div>'
    return f'<aside aria-label="Map of the code" style="--ko: var(--panel); flex: 0 0 {wide}px; min-height: 0; display: flex; flex-direction: column; border-left: 1px solid var(--line); background: var(--panel)">{bar}{sub}<ul style="{UL}; flex: 1; min-height: 0; overflow: hidden">{rows}</ul>{foot}</aside>'

def CodeMapBeside(small=False, mode="Light"):
    p = Page()
    head_ = wb.head(p, small=small)
    map_btn = wb.opens(p.ic("list", 16), "Map", True, small)
    head_ = swap(head_, '<span style="flex: 1"></span>', '<span style="flex: 1"></span>' + map_btn)
    if not small:
        head_ = head_.replace("gap: 8px; height: 48px", "gap: 6px; height: 48px", 1)
        head_ = head_.replace("padding: 0 9px; border: 0", "padding: 0 7px; border: 0")
        head_ = head_.replace('<span style="font-weight: 600; white-space: nowrap">', '<span style="min-width: 0; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">', 1)
    ls = wb.lines(wb.WHY, 12, 12); two = wb.lines(wb.CLAIM, 30, 34)
    now = {46: (wb.WRITES, wb.at_it("Merino", "writes here", "--prog"))}
    if small:
        code_rows = "".join(wb.row(t, (b or a,), k, "", *(now[b][1], now[b][0]) if b in now and k != "-" else ("", ""), fade=True) for k, a, b, t in two)
        code_body = wb.area(wb.filehead(p, folded=True, small=True), wb.does(p, wb.FIRST), wb.sheet_(code_rows))
    else:
        code_body = wb.area(wb.filehead(p, folded=True), wb.does(p, wb.FIRST), wb.sheet_(wb.below(ls) + wb.same(14) + wb.below(two, more=now)))
    return page("The map beside the Code tab", p, sidebar(p, "board", small) + main(head_ + wb.across(code_body, codemap_panel(p, small))), small, mode=mode)

# ------------------------------------------------ 12. Command-K with a name from the code
def CommandCode(mode="Light"):
    p = Page()
    word_ = "Refused"
    hi = lambda t: wb.esc(t).replace(word_, f'<span style="{MARKED}">{word_}</span>')
    def line(lead, code_txt, where, tag="", on=False):
        right = f'<span style="flex: none; display: inline-flex; align-items: center; gap: 10px; {SMALL}; white-space: nowrap"><span style="{MUT}">{where}</span>{f"<span style=\"{B}\">{tag}</span>" if tag else ""}</span>'
        return menuline(f'<span style="width: 20px; display: flex; justify-content: center; {MUT}">{lead}</span>', f'<code style="display: block; {MONO}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{hi(code_txt)}</code>', right, on)
    def group(t, lines, right=""):
        return f'<section style="padding: 0 6px 6px"><h3 style="margin: 0; display: flex; align-items: center; justify-content: space-between; padding: 8px 9px 5px; {SMALL}; font-weight: 500; {MUT}"><span>{t}</span><span>{right}</span></h3>{"".join(lines)}</section>'
    made = group("Made in the code", [
     line(wb.sign("code", 16), "pub enum Refused {", "claims.rs, line 13", "Made here", True),
     line(wb.sign("code", 16), "export function Refused({ answer }: Props)", "Refused.tsx, line 9", "Made here"),
    ], "2 places")
    used = group("Used in the code", [
     line(p.ic("file", 16), ") -> Result<Claim, Refused> {", "claims.rs, line 39"),
     line(p.ic("file", 16), "Taken::No(owner) => Err(Refused::HasIt {", "claims.rs, line 43"),
     line(p.ic("file", 16), 'Refused::NoNote => "Write a note first.",', "answers.rs, line 77"),
     line(p.ic("file", 16), "if (answer.refused) show(<Refused answer={answer} />);", "board.tsx, line 212"),
    ], "12 places in 4 files")
    more = f'<div style="padding: 0 15px 6px 45px"><button style="{LINK}; {SMALL}">Show 8 more places</button></div>'
    other = group("Not there?", [
     menuline(f'<span style="width: 20px; display: flex; justify-content: center">{p.ic("search", 17)}</span>', f"Search everything for “{word_}”", f'<span style="{SMALL}; {MUT}">Issues, pages, comments, code</span>'),
    ])
    foot = lambda k, t: f'<span style="display: inline-flex; align-items: center; gap: 7px">{kbd(*k)}{t}</span>'
    menu = dialog("Command menu", 700, f'''<div style="display: flex; align-items: center; gap: 11px; height: 54px; padding: 0 14px 0 17px; border-bottom: 1px solid var(--line); font-size: 17px">{p.ic("search", 19, MUT)}<span style="flex: 1">{word_}{CARET}</span>{kbd("Esc")}</div>
<div>{made}{used}{more}{other}</div>
<div style="display: flex; gap: 20px; padding: 9px 15px; border-top: 1px solid var(--line); {SMALL}; {MUT}">{foot("↑↓", "Choose")}{foot(["Enter"], "Open that line")}<span style="margin-left: auto">{foot("?", "All shortcuts")}</span></div>''')
    return page("Command menu: finding a name from the code", p, boardmain(p) + veil(menu, 96), mode=mode)

# ------------------------------------------------ Export rows for build.py
FD = [
 [("FindHits", "Search: hits by meaning and by words", FindHits, False),
  ("FindHitsDark", "Search: hits by meaning and by words, dark", lambda: FindHits(mode="Dark"), False),
  ("FindHitsSmall", "Search: hits by meaning and by words, small window", lambda: FindHits(True), True),
  ("FindNothing", "Search: nothing fits, closest by words", FindNothing, False),
  ("FindNothingDark", "Search: nothing fits, dark", lambda: FindNothing("Dark"), False),
  ("FindWordsOnly", "Search: by words only while the Mac reads", FindWordsOnly, False),
  ("FindWordsOnlyDark", "Search: by words only, dark", lambda: FindWordsOnly("Dark"), False)],
 [("DocsMap", "Docs: the map of the pages", DocsMap, False),
  ("DocsMapDark", "Docs: the map of the pages, dark", lambda: DocsMap("Dark"), False),
  ("BriefWithPages", "An agent’s briefing with pages that fit", BriefWithPages, False),
  ("BriefWithPagesDark", "An agent’s briefing with pages that fit, dark", lambda: BriefWithPages("Dark"), False)],
 [("FindingBefore", "Finding, before anything is set", FindingBefore, False),
  ("FindingBeforeDark", "Finding, before anything is set, dark", lambda: FindingBefore("Dark"), False),
  ("FindingReady", "Finding, ready with all options", FindingReady, False),
  ("FindingReadyDark", "Finding, ready with all options, dark", lambda: FindingReady(mode="Dark"), False),
  ("FindingReadySmall", "Finding, ready with all options, small window", lambda: FindingReady(True), True),
  ("FindingTrouble", "Finding, when the helper can’t be shut in", FindingTrouble, False),
  ("FindingTroubleDark", "Finding, when the helper can’t be shut in, dark", lambda: FindingTrouble("Dark"), False)],
 [("FolderFound", "Switch at a folder, beside May agents see it?", FolderFound, False),
  ("FolderFoundDark", "Switch at a folder, dark", lambda: FolderFound("Dark"), False),
  ("RepoMapSwitch", "At a repository: The map and Code by meaning", RepoMapSwitch, False),
  ("RepoMapSwitchDark", "At a repository: The map and Code by meaning, dark", lambda: RepoMapSwitch("Dark"), False),
  ("CodeMapBeside", "The map beside the Code tab", CodeMapBeside, False),
  ("CodeMapBesideDark", "The map beside the Code tab, dark", lambda: CodeMapBeside(mode="Dark"), False),
  ("CodeMapBesideSmall", "The map beside the Code tab, small window", lambda: CodeMapBeside(True), True),
  ("CommandCode", "Command menu: finding a name from the code", CommandCode, False),
  ("CommandCodeDark", "Command menu: finding a name from the code, dark", lambda: CommandCode("Dark"), False)],
]
FD = [[(name, title_, told(draw), small) for name, title_, draw, small in row] for row in FD]
