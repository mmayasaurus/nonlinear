"""Bringing in old conversations (set bringin, Task 9b of Stage 12):
the five sources and what other companies offer, getting and dropping an export from Claude
(two files there and one missing), looking on this Mac with Claude Code’s 30-day limit,
choosing which conversations to bring in with search and per-row or bulk project,
an opened brought conversation with a missing picture and editable summary for Go on from here,
and the updated empty Chats page offering Bring in conversations beside New chat."""
from kit import *
import tools  # its texts for the little i are numbered before the ones of this file
import profiles  # and so are those of the profiles
import openrouter  # and of OpenRouter
import places  # and of Places
import finding  # and of Finding
import practice  # and of Practice
import keys  # and of API keys
import companies  # and of more AI companies
import gets_there  # and of Where it runs
import careful  # and of Careful first choices
import own_models  # and of Your own models
from accounts import MONO, QUIET
from accounts_more import CODEX, LINK, ONE, TWO, thumb
from chats import CHATS, SMALL, UL, gridtool, mark, said, tabs, tool
from daily import CARET, DOWN, page
from keys import NUM, rad
from needs_you import TICKS, realtick
from routing import B, INFO, card, column, far, fold, info, intro, modelbutton, told
from screens import MUT
from tools import steps

# Today is in the middle of December (December 18, 2026). All dates match that calendar.
BRING_INFO = {
 "manifest.json": "When a Claude export is split into several files, this small index file lists all of them so Nonlinear can tell if one is still missing.",
}
assert all(len(t) <= 240 for t in BRING_INFO.values()), [k for k, t in BRING_INFO.items() if len(t) > 240]

def _bring_told(draw):
    def run():
        INFO.update(BRING_INFO)
        return draw()
    return told(run)

# Register the brought conversation in CHATS so tabs() and mark() render it cleanly.
CHATS["brought_garden"] = ("docs", "Raised beds for spring vegetables", "Claude", "March 3")

# ------------------------------------------------ Shared pieces
def bring_head(p, trail, right="", small=False):
    """Top header bar inside <main> for the Bring in flow."""
    chev = f'<span style="display: flex; {MUT}">{p.ic("chevron", 12)}</span>'
    bits = []
    for i, (label, href) in enumerate(trail):
        if i == len(trail) - 1:
            bits.append(f'<h1 style="margin: 0; font-size: {16 if small else 17}px; font-weight: 700; white-space: nowrap">{label}</h1>')
        elif href:
            bits.append(f'<a href="{href}" style="{MUT}; font-weight: 500; white-space: nowrap">{label}</a>')
        else:
            bits.append(f'<span style="{MUT}; font-weight: 500; white-space: nowrap">{label}</span>')
    pad = "7px 14px" if small else "9px 18px"
    h = 44 if small else 52
    return (
        f'<header style="flex: none; display: flex; align-items: center; gap: 8px; min-height: {h}px; '
        f'box-sizing: border-box; padding: {pad}; border-bottom: 1px solid var(--line)">'
        f'<div style="display: flex; align-items: center; gap: 7px; min-width: 0; overflow: hidden">{chev.join(bits)}</div>'
        f'<span style="flex: 1"></span>{right}</header>'
    )

def bring_frame(p, trail, body, right="", small=False):
    return sidebar(p, "chats", small, chats=0) + main(bring_head(p, trail, right, small) + body)

# ------------------------------------------------ 1. ChatsBringIn (+ Dark)
# The five ways: icon, name, where it comes from, one sentence on how long it takes, href
SOURCES = [
 ("cloud", "Claude", "Settings, Privacy on the web or in Claude Desktop.",
  "Usually arrives by email in a few minutes, and the link works for 24 hours.", "ChatsBringClaude.dc.html"),
 ("cloud", "ChatGPT", "Settings, Data controls (personal plans, not Business or Enterprise).",
  "Can take up to 7 days by email, and the link works for 24 hours.", ""),
 ("cloud", "Gemini", "Google Takeout, under My Activity and Gemini Apps.",
  "Usually arrives by email in minutes to a few hours, and the link works for 7 days.", ""),
 ("mac", "What is on this Mac", "Your Claude Code and Codex folders here. Looks only after you press.",
  "Ready in a few seconds, with nothing to download.", "ChatsBringMac.dc.html"),
 ("file", "A file or a text", "Markdown, plain text, export files or pasted text.",
  "Ready right away, for other programs or one conversation at a time.", ""),
]

# Other companies and what they offer (from Task 9b table, verified 2026-12-27).
OTHER_COMPANIES = [
 ("Grok", f'Grok Build saves Markdown with <code style="{MONO}">grok export</code>. No full export found in Grok’s app.'),
 ("Kimi", f'Kimi Code saves a .zip file with <code style="{MONO}">kimi export</code>. No full export found in Kimi’s app.'),
 ("Muse and Meta AI", f'Muse Code saves text or .json with <code style="{MONO}">/export</code>. The Meta AI app has “Download your information”.'),
 ("GLM and DeepSeek", "No full export found in their apps. DeepSeek lets you copy history from its settings."),
]

def ChatsBringIn(mode="Light"):
    """The five ways to bring in old conversations, one sentence each on how long it takes, and other companies below."""
    p = Page()
    def source_row(i, ic, name, what, how_long, href):
        ic_style = "color: var(--acc)" if ic == "mac" else MUT
        attr = f'href="{href}"' if href else 'role="link" tabindex="0"'
        return (
            f'<li style="{"" if i == 0 else "border-top: 1px solid var(--line)"}">'
            f'<a {attr} style="display: flex; align-items: flex-start; gap: 14px; padding: 12px 16px 13px">'
            f'<span style="flex: none; width: 22px; display: flex; justify-content: center; padding-top: 2px; {ic_style}">{p.ic(ic, 20)}</span>'
            f'<span style="flex: 1; min-width: 0; line-height: 1.45">'
            f'<span style="display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 9px">'
            f'<span style="font-size: 15px; font-weight: 700">{name}</span>'
            f'<span style="{SMALL}; {MUT}">{what}</span></span>'
            f'<span style="display: block; margin-top: 2px; max-width: 74ch; color: var(--ink)">{how_long}</span>'
            f'</span><span style="align-self: center">{far(p)}</span></a></li>'
        )
    other_rows = [
        f'<li style="display: grid; grid-template-columns: 152px minmax(0, 1fr); align-items: baseline; gap: 12px; '
        f'padding: 10px 16px 11px{"" if i == 0 else "; border-top: 1px solid var(--line)"}; line-height: 1.45">'
        f'<span style="{B}">{co}</span>'
        f'<span style="max-width: 74ch; {SMALL}; {MUT}; text-wrap: pretty">{detail}</span></li>'
        for i, (co, detail) in enumerate(OTHER_COMPANIES)
    ]
    lead = intro("Keep your old conversations beside your new ones. Search them here, pin them to issues, or carry on with any model.").replace("margin: 0 0 18px", "margin: 0 0 16px")
    other_head = (
        f'<div style="display: flex; align-items: baseline; gap: 10px; margin: 22px 0 8px">'
        f'<h2 style="margin: 0; font-size: 15px; font-weight: 700">Other companies</h2>'
        f'<span style="{SMALL}; {MUT}">Open any of these with “A file or a text” above.</span></div>'
    )
    foot = (
        f'<p style="margin: 12px 2px 0; {SMALL}; line-height: 1.5; {MUT}">'
        f'Nothing is saved until you choose which conversations to bring in. You can take a whole import back afterwards.</p>'
    )
    body = column(
        lead
        + card([source_row(i, *s) for i, s in enumerate(SOURCES)], "Where to bring conversations from")
        + other_head
        + card(other_rows, "Other companies")
        + foot,
        wide=840,
        pad=22,
    )
    return page(
        "Bring in old conversations",
        p,
        bring_frame(p, [("Chats", "Chats.dc.html"), ("Bring in old conversations", "")], body),
        mode=mode,
    )

# ------------------------------------------------ 2. ChatsBringClaude
# Two files are there and one is missing (named in manifest.json).
CLAUDE_FILES = [
 ("done", "claude-export-part-1.zip", "6.4 MB · 26 conversations", True),
 ("done", "claude-export-part-2.zip", "5.1 MB · 22 conversations", False),
]
CLAUDE_MISSING = "claude-export-part-3.zip"
CLAUDE_FOUND = 26 + 22
assert CLAUDE_FOUND == 48

def ChatsBringClaude():
    """Getting and dropping Claude’s export: steps, open Claude’s page, 24-hour link, drop zone, waiting, two files there and one missing."""
    p = Page()
    head_block = (
        f'<div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 14px">'
        f'<div style="min-width: 0; line-height: 1.45">'
        f'<h2 style="margin: 0; font-size: 20px; font-weight: 700">Bring in from Claude</h2>'
        f'<p style="margin: 4px 0 0; max-width: 64ch; {MUT}; text-wrap: pretty">Ask Claude for your export file, then drop it below. Nothing is saved until you choose which conversations to keep.</p>'
        f'</div>'
        f'<a role="link" tabindex="0" style="{SEC}; flex: none; color: var(--acc)">{p.ic("link", 15)}Open Claude’s Privacy page</a>'
        f'</div>'
    )
    step_list = steps(
        "In Claude on the web or in Claude Desktop (not on a phone), open <strong>Settings</strong>, then <strong>Privacy</strong>, and press <strong>Export data</strong>.",
        "Watch for Claude’s email. <strong>The link works for 24 hours</strong>, may work only once, and opens only while you are signed in.",
        "Download the export .zip file (or files) and drop them below.",
    ).replace("margin-top: 10px", "margin-top: 0")
    steps_card = (
        f'<section aria-label="How to get your export from Claude" style="padding: 14px 16px 15px; '
        f'border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'{step_list}</section>'
    )

    drop_zone = (
        f'<section aria-label="Drop export files" style="margin-top: 14px; padding: 18px 20px; '
        f'border: 1.5px dashed var(--acc); border-radius: 10px; background: var(--soft); --ko: var(--soft); '
        f'display: flex; align-items: center; gap: 16px">'
        f'<span style="flex: none; width: 40px; height: 40px; border-radius: 10px; background: var(--card); '
        f'border: 1px solid var(--line); display: grid; place-items: center; color: var(--acc)">{p.ic("clip", 20)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.45">'
        f'<strong style="font-size: 15px">Drop your Claude export files here</strong>'
        f'<p role="status" style="margin: 2px 0 0; {SMALL}; color: var(--ink)">Waiting for your file. You can close this. Your files stay ready here, even days later.</p>'
        f'</div>'
        f'<button style="{SEC}; flex: none">Choose files…</button>'
        f'</section>'
    )

    def file_row(i, st, fname, detail, has_manifest):
        sub_html = (
            f'<span>{detail} · includes <span style="{MONO}">manifest.json</span></span>{info("manifest.json")}'
            if has_manifest else
            f'<span>{detail}</span>'
        )
        rm = f'<button aria-label="Remove {fname}" style="flex: none; width: 28px; height: 28px; display: grid; place-items: center; border: 0; border-radius: 6px; background: none; {MUT}">{p.ic("close", 13)}</button>'
        return (
            f'<li style="display: flex; align-items: center; gap: 12px; min-height: 48px; padding: 6px 12px 6px 16px; '
            f'border-top: 1px solid var(--line)">'
            f'{p.st(st, 18)}'
            f'<span style="flex: 1; min-width: 0; line-height: 1.4">'
            f'<span style="display: block; {B}; {MONO}">{fname}</span>'
            f'<span style="display: flex; align-items: center; flex-wrap: wrap; gap: 2px; {SMALL}; {MUT}">{sub_html}</span>'
            f'</span>{rm}</li>'
        )
    missing_row = (
        f'<li style="display: flex; align-items: center; gap: 12px; min-height: 52px; padding: 8px 14px 9px 16px; '
        f'border-top: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'{p.ic("away", 18, "color: var(--prog)")}'
        f'<span style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<span style="display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap">'
        f'<span style="{B}; {MONO}">{CLAUDE_MISSING}</span>'
        f'<span style="{SMALL}; font-weight: 600; color: var(--prog)">Missing</span></span>'
        f'<span style="display: block; {SMALL}; {MUT}">Listed in <span style="{MONO}">manifest.json</span>, not added yet. Drop it above to include the rest.</span>'
        f'</span>'
        f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Choose file…</button></li>'
    )
    files_head = (
        f'<li style="display: flex; align-items: center; justify-content: space-between; min-height: 34px; '
        f'padding: 0 16px; background: var(--well); --ko: var(--well); {SMALL}">'
        f'<span style="{B}">Files added so far</span>'
        f'<span style="{MUT}; {NUM}">2 of 3 files ready · {CLAUDE_FOUND} conversations found</span></li>'
    )
    files_card = f'<div style="margin-top: 14px">{card([files_head] + [file_row(i, *f) for i, f in enumerate(CLAUDE_FILES)] + [missing_row], "Export files")}</div>'

    missing_note = (
        f'<p style="margin: 10px 2px 0; {SMALL}; line-height: 1.5; {MUT}">'
        f'Files you uploaded to Claude and the text of artifacts aren’t in Claude’s export. Long results from tools in newer chats may be shortened.</p>'
    )
    bar = (
        f'<div style="display: flex; align-items: center; gap: 10px; margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--line)">'
        f'<span style="flex: 1; {SMALL}; {MUT}">Everything stays on this Mac. Nothing is saved until the next step.</span>'
        f'<a href="ChatsBringIn.dc.html" style="{SEC}">Back</a>'
        f'<a href="ChatsBringChoose.dc.html" style="{PRIM}">Choose from {CLAUDE_FOUND} found so far</a>'
        f'</div>'
    )
    body = column(head_block + steps_card + drop_zone + files_card + missing_note + bar, wide=840, pad=22)
    return page(
        "Bring in old conversations from Claude",
        p,
        bring_frame(p, [("Chats", "Chats.dc.html"), ("Bring in old conversations", "ChatsBringIn.dc.html"), ("Claude", "")], body),
    )

# ------------------------------------------------ 3. ChatsBringMac
# account, program_note, new_count, already_here, date_range, extra_note
MAC_ACCOUNTS = [
 (ONE, "Claude Code", 55, 9, "November 18 to December 18", ""),
 (TWO, "Claude Code", 25, 3, "November 20 to December 17", "2 lines couldn’t be read"),
 (CODEX, "", 36, 5, "August 6 to December 18", ""),
]
MAC_NEW_TOTAL = sum(a[2] for a in MAC_ACCOUNTS)
MAC_ALREADY_TOTAL = sum(a[3] for a in MAC_ACCOUNTS)
assert MAC_NEW_TOTAL == 116 and MAC_ALREADY_TOTAL == 17

def ChatsBringMac():
    """After pressing Look on this Mac: counts by account, date ranges, and Claude Code’s 30-day removal warning."""
    p = Page()
    right_top = f'<span style="display: flex; align-items: center; gap: 8px; {SMALL}; {MUT}">Looked just now <button style="{LINK}; {SMALL}">Look again</button></span>'
    lead = (
        f'<div style="margin-bottom: 14px">'
        f'<h2 style="margin: 0; font-size: 20px; font-weight: 700">Found on this Mac</h2>'
        f'<p style="margin: 4px 0 0; max-width: 72ch; {MUT}; line-height: 1.5; text-wrap: pretty">'
        f'Only your messages and the model’s answers come in. Nothing in Claude Code or Codex is changed, archived or removed, and no model is asked.</p>'
        f'</div>'
    )
    cols = "display: grid; grid-template-columns: 22px minmax(0, 1fr) 128px 212px; align-items: center; gap: 18px"
    hdr = (
        f'<li style="{cols}; min-height: 34px; padding: 0 16px; background: var(--well); --ko: var(--well); {SMALL}; {B}">'
        f'<span></span><span>Account</span><span style="text-align: right">New conversations</span><span>From when to when</span></li>'
    )
    def acct_row(name, prog, new_n, dup_n, span, extra):
        sub_bits = ([prog] if prog else []) + [f"{dup_n} already here, left out"]
        if extra: sub_bits.append(extra)
        sub = " · ".join(sub_bits)
        return (
            f'<li style="{cols}; min-height: 58px; padding: 9px 16px 10px; border-top: 1px solid var(--line)">'
            f'{realtick(p, True, f"Include {name}", 18)}'
            f'<span style="min-width: 0; line-height: 1.4">'
            f'<span style="display: block; font-size: 15px; font-weight: 700">{name}</span>'
            f'<span style="display: block; {SMALL}; {MUT}">{sub}</span></span>'
            f'<span style="text-align: right; font-size: 15px; font-weight: 700; {NUM}">{new_n}</span>'
            f'<span style="{SMALL}; {MUT}; {NUM}; white-space: nowrap">{span}</span></li>'
        )
    acct_card = card([hdr] + [acct_row(*a) for a in MAC_ACCOUNTS], "Accounts on this Mac")

    # 30-day fact with Keep conversations link right beside it (Task 9b Step 4 & Step 5c)
    thirty_days = (
        f'<section aria-label="Claude Code removes old conversations" style="margin-top: 14px; display: flex; align-items: center; gap: 14px; '
        f'padding: 13px 16px 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well)">'
        f'<span style="display: flex; align-self: flex-start; padding-top: 2px; color: var(--prog)">{p.ic("away", 20)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.48">'
        f'<p style="margin: 0; font-size: 14px; text-wrap: pretty"><strong>Claude Code removes what is older than 30 days.</strong> '
        f'Conversations from before November 18 are already gone from its folders unless you raised its limit.</p>'
        f'<p style="margin: 3px 0 0; {SMALL}; {MUT}">Keep conversations saves Nonlinear’s own copy of every new one on this Mac so nothing disappears after 30 days.</p>'
        f'</div>'
        f'<a href="KeepConversations.dc.html" style="{SEC}; flex: none">Keep conversations…</a>'
        f'</section>'
    )
    more = (
        f'<div style="margin-top: 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'{fold(p, "More options", 2, "What tools printed (off, can hold passwords) and archived Codex conversations. You don’t need these.")}</div>'
    )
    foot_note = (
        f'<p style="margin: 10px 2px 0; {SMALL}; line-height: 1.5; {MUT}">'
        f'Chats that began in Nonlinear lie in the same folders and are left out, so nothing comes in twice.</p>'
    )
    bar = (
        f'<div style="display: flex; align-items: center; gap: 10px; margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--line)">'
        f'<span style="flex: 1; {SMALL}; {MUT}; {NUM}">{MAC_NEW_TOTAL} new conversations from {len(MAC_ACCOUNTS)} accounts ({MAC_ALREADY_TOTAL} already here). Nothing is saved yet.</span>'
        f'<a href="ChatsBringIn.dc.html" style="{SEC}">Back</a>'
        f'<a href="ChatsBringChoose.dc.html" style="{PRIM}">Choose from {MAC_NEW_TOTAL}…</a>'
        f'</div>'
    )
    body = column(lead + acct_card + thirty_days + more + foot_note + bar, wide=860, pad=22)
    return page(
        "Old conversations found on this Mac",
        p,
        bring_frame(p, [("Chats", "Chats.dc.html"), ("Bring in old conversations", "ChatsBringIn.dc.html"), ("What is on this Mac", "")], body, right_top),
        extra_css=TICKS,
    )

# ------------------------------------------------ 4. ChatsBringChoose (+ Dark, + Small)
# Everyday, made-up, distinct conversations: recipe for many people, code, talk, letter, garden.
# Nobody real is named. All dates before mid-December 2026.
# title, begun_day, msg_count, project_name, project_color
CHOOSE_ROWS = [
 ("Bean chili and cornbread for 24 people", "December 11", 12, "No project", ""),
 ("Two agents claiming the same issue at once", "December 4", 44, "Claims and status", "--prog"),
 ("Ten-minute talk on keeping backups simple", "November 28", 26, "No project", ""),
 ("Letter to town council about the crosswalk", "October 19", 9, "No project", ""),
 ("Raised beds for spring vegetables", "March 3", 18, "No project", ""),
]
CHOOSE_SELECTED = 42
CHOOSE_ALREADY = 4
CHOOSE_UNREAD = 2
CHOOSE_WHOLE = CHOOSE_SELECTED + CHOOSE_ALREADY
CHOOSE_TOTAL = CHOOSE_WHOLE + CHOOSE_UNREAD
assert CHOOSE_SELECTED == 42 and CHOOSE_WHOLE == 46 and CHOOSE_TOTAL == 48 and len(CHOOSE_ROWS) == 5

def proj_pick(p, name, color="", small=False, label=""):
    lead = wave(color, 13 if small else 14) if color else ""
    w = "174px" if small else "176px"
    h = 26 if small else 28
    tone = "" if color else MUT
    return (
        f'<button aria-haspopup="listbox" aria-label="{label or name}" '
        f'style="{SEC}; width: {w}; box-sizing: border-box; height: {h}px; padding: 0 8px 0 9px; '
        f'{SMALL}; font-weight: {600 if color else 500}; {tone}">'
        f'{lead}<span style="flex: 1; min-width: 0; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{name}</span>'
        f'{DOWN(p, 10)}</button>'
    )

def ChatsBringChoose(small=False, mode="Light"):
    """Choosing which conversations to bring in: title, day, length, search over words, All, project for each or for all,
    what is already here, what couldn’t be read, and Bring in 42."""
    p = Page()
    search_w = 200 if small else 300
    search_box = (
        f'<div role="searchbox" aria-label="Search titles and words" style="display: flex; align-items: center; gap: 7px; '
        f'box-sizing: border-box; width: {search_w}px; height: {30 if small else 32}px; padding: 0 10px; '
        f'border: 1px solid var(--line); border-radius: 7px; background: var(--card); --ko: var(--card); {SMALL if small else ""}; {MUT}">'
        f'{p.ic("search", 15, MUT)}<span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap">Search titles and words</span></div>'
    )
    all_toggle = rad(p, "Selection", "All", "All", "None", pad=8 if small else 10)
    if small:
        all_toggle = all_toggle.replace("height: 26px", "height: 24px")
    for_all = (
        f'<span style="display: inline-flex; align-items: center; gap: 7px">'
        f'<span style="{SMALL}; {MUT}; white-space: nowrap">{"For all:" if small else "Project for all:"}</span>'
        f'{proj_pick(p, "No project", "", small, "Project for all conversations: No project")}</span>'
    )
    # Right-pad toolbar to match the card's border + row padding so Project for all lines up directly over the Project column.
    toolbar = (
        f'<div style="display: flex; align-items: center; gap: {8 if small else 12}px; '
        f'padding-right: {13 if small else 17}px; margin-bottom: {8 if small else 12}px">'
        f'{search_box}{all_toggle}<span style="flex: 1"></span>{for_all}</div>'
    )

    cols = (
        "display: grid; grid-template-columns: 20px minmax(0, 1fr) 82px 60px 174px; align-items: center; gap: 8px"
        if small else
        "display: grid; grid-template-columns: 22px minmax(0, 1fr) 108px 94px 176px; align-items: center; gap: 12px"
    )
    pad_x = "12px" if small else "16px"
    hdr = (
        f'<li style="{cols}; min-height: {28 if small else 34}px; padding: 0 {pad_x}; background: var(--well); --ko: var(--well); {SMALL}; {B}">'
        f'{realtick(p, True, "Select all 42 conversations", 16 if small else 17)}'
        f'<span>Conversation</span>'
        f'<span style="text-align: right">Begun</span>'
        f'<span style="text-align: right">{"Messages" if small else "Length"}</span>'
        f'<span style="padding-left: 2px">Project</span></li>'
    )
    def conv_row(title_t, day, count, proj, pcol):
        h = 37 if small else 46
        len_s = f"{count}" if small else f"{count} messages"
        title_el = (
            f'<a href="ChatBrought.dc.html" style="min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: {14 if small else 15}px; font-weight: 600">{title_t}</a>'
            if title_t.startswith("Raised beds") else
            f'<span style="min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: {14 if small else 15}px; font-weight: 600">{title_t}</span>'
        )
        return (
            f'<li style="{cols}; min-height: {h}px; padding: 0 {pad_x}; border-top: 1px solid var(--line)">'
            f'{realtick(p, True, f"Bring in {title_t}", 16 if small else 17)}'
            f'{title_el}'
            f'<span style="text-align: right; {SMALL}; {MUT}; {NUM}; white-space: nowrap">{day}</span>'
            f'<span style="text-align: right; {SMALL}; {MUT}; {NUM}; white-space: nowrap">{len_s}</span>'
            f'{proj_pick(p, proj, pcol, small, f"Project for {title_t}: {proj}")}</li>'
        )
    already_row = (
        f'<li style="{cols}; min-height: {37 if small else 46}px; padding: 0 {pad_x}; border-top: 1px solid var(--line); '
        f'background: var(--well); --ko: var(--well)">'
        f'<span style="display: flex; justify-content: center; {MUT}">{p.ic("check", 15)}</span>'
        f'<span style="min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; {MUT}">'
        f'<span style="font-weight: 500">Winter coat mending notes</span>'
        f'<span style="margin-left: 8px; {SMALL}">Already here ({CHOOSE_ALREADY - 1} more)</span></span>'
        f'<span style="text-align: right; {SMALL}; {MUT}; {NUM}; white-space: nowrap">November 14</span>'
        f'<span style="text-align: right; {SMALL}; {MUT}; {NUM}; white-space: nowrap">{"14" if small else "14 messages"}</span>'
        f'<span style="{SMALL}; {MUT}; padding-left: 9px; white-space: nowrap">In Chats</span></li>'
    )
    unread_txt = (
        f"Broken text in part 2. The other {CHOOSE_WHOLE} are whole."
        if small else
        f"Broken text in claude-export-part-2.zip. The other {CHOOSE_WHOLE} are whole."
    )
    unread_row = (
        f'<li style="display: flex; align-items: center; gap: {9 if small else 12}px; min-height: {38 if small else 48}px; '
        f'padding: {"5px 12px" if small else "6px 16px"}; border-top: 1px solid var(--line)">'
        f'{p.ic("away", 17 if small else 18, "color: var(--prog)")}'
        f'<span style="flex: 1; min-width: 0; line-height: 1.35">'
        f'<strong style="color: var(--prog); font-size: {13 if small else 14}px">{CHOOSE_UNREAD} conversations couldn’t be read</strong>'
        f'<span style="margin-left: 8px; {SMALL}; {MUT}">{unread_txt}</span></span>'
        f'<button style="{LINK}; {SMALL}; flex: none">Details</button></li>'
    )
    more_row = (
        "" if small else
        f'<li style="display: flex; align-items: center; justify-content: space-between; min-height: 34px; padding: 0 16px; '
        f'border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}; {MUT}; {NUM}">'
        f'<span>Showing 6 of {CHOOSE_WHOLE} readable conversations (37 more selected below)</span>'
        f'<span>{CHOOSE_SELECTED} selected · {CHOOSE_ALREADY} already here · {CHOOSE_UNREAD} unreadable</span></li>'
    )
    lst = card(
        [hdr] + [conv_row(*r) for r in CHOOSE_ROWS] + [already_row, unread_row] + ([more_row] if more_row else []),
        "Conversations in Claude’s export",
    )
    rights = (
        f'<p style="margin: {8 if small else 10}px 2px 0; display: flex; align-items: center; gap: 8px; {SMALL}; line-height: 1.45; {MUT}">'
        f'{p.ic("seal", 16, "color: var(--done)")}'
        f'<span>{"Only conversations in a project can be found by its agents. The rest stay yours alone." if small else "Only conversations you put into a project can be found and read by that project’s agents. All others stay yours alone."}</span></p>'
    )
    foot_left = (
        f"{CHOOSE_SELECTED} selected (1 in Claims and status). Take back anytime."
        if small else
        f"{CHOOSE_SELECTED} selected (1 in Claims and status). Nothing is changed until you press Bring in {CHOOSE_SELECTED}, and you can take it all back afterwards."
    )
    bar = (
        f'<div style="display: flex; align-items: center; gap: 10px; margin-top: {10 if small else 16}px; '
        f'padding-top: {10 if small else 13}px; border-top: 1px solid var(--line)">'
        f'<span style="flex: 1; min-width: 0; {SMALL}; {MUT}; {NUM}">{foot_left}</span>'
        f'<a href="ChatsBringClaude.dc.html" style="{SEC}; {"height: 30px" if small else ""}">Back</a>'
        f'<a href="ChatBrought.dc.html" style="{PRIM}; {"height: 30px" if small else ""}">Bring in {CHOOSE_SELECTED}</a>'
        f'</div>'
    )
    trail = (
        [("Chats", "Chats.dc.html"), ("Bring in", "ChatsBringIn.dc.html"), ("Claude", "ChatsBringClaude.dc.html"), ("Choose", "")]
        if small else
        [("Chats", "Chats.dc.html"), ("Bring in old conversations", "ChatsBringIn.dc.html"), ("Claude", "ChatsBringClaude.dc.html"), ("Choose conversations", "")]
    )
    right_h = f'<span style="{SMALL}; {MUT}; {NUM}; white-space: nowrap">{CHOOSE_TOTAL} in export</span>'
    inner = toolbar + lst + rights + bar
    body = column(inner, small, wide=704 if small else 920, pad=18)
    if small:
        body = body.replace("padding: 16px 24px 0", "padding: 10px 14px 0")
    return page(
        "Choose conversations to bring in",
        p,
        bring_frame(p, trail, body, right_h, small) + thumb(118 if small else 174, 150 if small else 240),
        small,
        extra_css=TICKS,
        mode=mode,
    )

# ------------------------------------------------ 5. ChatBrought (+ Dark, + Small)
SUMMARY_TEXT = (
    "Two 1.8-meter cedar raised beds along a 4-meter south fence, built with untreated 5 cm cedar boards. "
    "Tall tomatoes and pole beans on the back edge; greens, radishes and herbs in front. "
    "Soil 35 cm deep, about 1.5 cubic meters of mix (half screened topsoil, one-third compost, rest coarse sand)."
)
SUMMARY_WORDS = round(len(SUMMARY_TEXT.split()) / 5) * 5
assert SUMMARY_WORDS == 50, len(SUMMARY_TEXT.split())

def ChatBrought(small=False, mode="Light"):
    """An opened brought conversation: provenance line, missing picture notice, and Go on from here with editable summary."""
    p = Page()
    keys_ = ("brought_garden", "merino") if small else ("brought_garden", "merino", "wool")
    tab_bar = tabs(p, ("brought_garden",), "brought_garden", small=False, states={"wool": "writes"}, keys=keys_)
    if small:
        tab_bar = tab_bar.replace("padding: 9px 12px", "padding: 7px 10px").replace("min-height: 52px", "min-height: 44px")

    # Chat pane header (read-only brought chat)
    pin_btn = f'<button style="{SEC}; height: {26 if small else 28}px; padding: 0 9px; {SMALL}">Pin to issue…</button>'
    proj_btn = "" if small else f'<button style="{SEC}; height: 28px; padding: 0 9px; {SMALL}">Put in project…</button>'
    chat_head = (
        f'<div style="flex: none; display: flex; align-items: center; gap: 8px; min-height: {38 if small else 42}px; '
        f'box-sizing: border-box; padding: 5px 10px 5px 14px; border-bottom: 1px solid var(--line)">'
        f'{mark(p, "brought_garden", 17)}'
        f'<h2 style="flex: 0 1 auto; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; font-weight: 700">Raised beds for spring vegetables</h2>'
        f'<span style="flex: 1"></span>{proj_btn}{pin_btn}'
        f'{"" if small else gridtool("fill", "Fill the page")}'
        f'{tool(p, "more", "More")}{tool(p, "close", "Put away, it stays in the tabs")}</div>'
    )

    # Provenance strip: exact wording from Step 5c
    prov_right = (
        f'<span style="{MUT}; white-space: nowrap">Read-only · Only you</span>'
        if small else
        f'<span style="{MUT}; white-space: nowrap">18 messages · Read-only copy · Not in any project, so only you can see it</span>'
    )
    provenance = (
        f'<div style="flex: none; display: flex; align-items: center; gap: 9px; min-height: {32 if small else 36}px; '
        f'box-sizing: border-box; padding: 4px 16px; border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}">'
        f'{p.ic("docs", 15, MUT)}'
        f'<strong style="white-space: nowrap">Brought in from Claude, begun on March 3</strong>'
        f'<span style="flex: 1"></span>{prov_right}</div>'
    )

    # Missing picture placeholder right inside the owner's first message (Step 5c & Task 9b)
    missing_pic = (
        f'<span role="note" style="display: flex; align-items: center; gap: 9px; margin-bottom: {5 if small else 8}px; '
        f'padding: {"5px 9px" if small else "8px 12px"}; border: 1px dashed color-mix(in srgb, var(--mut) 55%, var(--line)); border-radius: 8px; '
        f'background: var(--card); --ko: var(--card); {SMALL}; line-height: 1.4">'
        f'{p.ic("proof", 16 if small else 17, MUT)}'
        f'<span><strong style="color: var(--ink)">This picture isn’t in Claude’s export.</strong>'
        f'{"" if small else f" <span style=\"{MUT}\">Claude leaves uploaded files out of exports.</span>"}</span></span>'
    )
    other_ver = (
        "" if small else
        f'<span style="display: block; margin-top: 4px; {SMALL}; {MUT}">1 other version of this answer isn’t shown.</span>'
    )
    msgs = [
        said(p, "you", f"{missing_pic}Here is the sunny strip along the south fence. It is about 4 meters long and 1.2 meters wide. What would grow well in two raised beds?"),
        said(p, "it", "With full sun along a south fence, two 1.8-meter cedar beds leave room to walk around both. Put tall tomatoes and pole beans on the back edge so they don’t shade greens, radishes and herbs in front.", more=other_ver),
        said(p, "you", "How deep should the soil be for carrots and tomatoes, and how much compost do I need to order?"),
        said(p, "it", "Aim for 35 cm deep so carrots grow straight. Two beds that size hold about 1.5 cubic meters of mix: half screened topsoil, a third compost, and the rest coarse sand."),
    ]
    if not small:
        msgs += [
            said(p, "you", "Will untreated cedar boards from the lumber yard last long enough outdoors?"),
            said(p, "it", "Untreated cedar lasts 7 to 10 years outdoors. Pick 5 cm thick boards if you can find them, and use stainless screws so the corners stay tight."),
        ]

    msg_pad = "10px 16px 8px" if small else "16px 24px 12px"
    msg_gap = "7px" if small else "12px"
    msg_list = (
        f'<ol style="flex: 1; min-height: 0; overflow: hidden; list-style: none; width: 100%; max-width: 780px; '
        f'margin: 0 auto; box-sizing: border-box; padding: {msg_pad}; display: flex; flex-direction: column; '
        f'justify-content: flex-start; gap: {msg_gap}">{"".join(msgs)}</ol>'
    )
    if small:
        msg_list = (
            msg_list.replace("padding: 9px 13px 10px", "padding: 6px 11px 7px")
            .replace("font-size: 15px; line-height: 1.55", "font-size: 13.5px; line-height: 1.4")
            .replace("font-size: 15px; line-height: 1.5", "font-size: 13.5px; line-height: 1.4")
        )

    # "Go on from here" with editable summary to look at first (the hero focus of this screen)
    how_pick = rad(p, "What goes into the new chat", "Summary", "Summary", "Whole chat", pad=8 if small else 10)
    if small:
        how_pick = how_pick.replace("height: 26px", "height: 24px")
    sum_head = (
        f'<div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap">'
        f'<div style="flex: 1; min-width: 0; line-height: 1.35">'
        f'<h3 style="margin: 0; font-size: {14 if small else 15}px; font-weight: 700">Go on from here</h3>'
        f'<span style="display: block; {SMALL}; {MUT}">{"Check or edit this summary before anything is sent." if small else "Starts a new chat. Look over or change this summary before anything is sent."}</span>'
        f'</div>{how_pick}</div>'
    )
    sum_box = (
        f'<div role="textbox" aria-label="Summary to send to the new chat" '
        f'style="margin-top: {6 if small else 10}px; padding: {"6px 10px" if small else "9px 12px"}; '
        f'border: 1px solid var(--line); border-radius: 8px; background: var(--well); --ko: var(--well); '
        f'font-size: {13 if small else 14}px; line-height: {1.4 if small else 1.5}; text-wrap: pretty">'
        f'{SUMMARY_TEXT}{CARET}</div>'
    )
    cost_line = (
        f"About {SUMMARY_WORDS} words sent (whole: 2,400)."
        if small else
        f"Uses about {SUMMARY_WORDS} words of your Claude, account 1 plan (whole chat: 2,400 words). This original copy stays as it is."
    )
    sum_foot = (
        f'<div style="display: flex; align-items: center; gap: {8 if small else 10}px; margin-top: {7 if small else 11}px">'
        f'{modelbutton(p, "Opus 5.6", "High")}'
        f'<span style="flex: 1; min-width: 0; {SMALL}; {MUT}; line-height: 1.35">{cost_line}</span>'
        f'{"" if small else f"<button style=\"{QUIET}\">Cancel</button>"}'
        f'<button style="{PRIM}; height: {30 if small else 32}px">Start new chat</button>'
        f'</div>'
    )
    go_on = (
        f'<div style="flex: none; width: 100%; max-width: 780px; margin: 0 auto; box-sizing: border-box; '
        f'padding: {"0 16px 10px" if small else "0 24px 16px"}">'
        f'<section aria-label="Go on from here" style="padding: {"9px 12px 9px" if small else "13px 16px 14px"}; '
        f'border: 1.5px solid var(--acc); border-radius: 11px; background: var(--card); --ko: var(--card); '
        f'box-shadow: 0 6px 20px rgba(10, 14, 20, .06)">'
        f'{sum_head}{sum_box}{sum_foot}</section></div>'
    )

    pane = f'<section aria-label="Brought conversation: Raised beds for spring vegetables" style="--ko: var(--panel); flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; background: var(--panel)">{chat_head}{provenance}{msg_list}{go_on}</section>'
    return page(
        "A brought-in conversation, with Go on from here",
        p,
        sidebar(p, "chats", small, chats=0) + main(tab_bar + f'<div style="flex: 1; min-height: 0; display: flex">{pane}</div>'),
        small,
        mode=mode,
    )

# ------------------------------------------------ 6. ChatsNoneBring (the changed ChatsNone)
def ChatsNoneBring():
    """The empty Chats page: offers Bring in conversations beside New chat, keeping the quick model picks below."""
    p = Page()
    quick = lambda ic, name, note: (
        f'<button style="display: flex; align-items: center; gap: 12px; width: 100%; box-sizing: border-box; '
        f'padding: 11px 15px; text-align: left; border: 1px solid var(--line); border-radius: 10px; '
        f'background: var(--card); --ko: var(--card)">'
        f'{ic}<span style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<span style="font-size: 15px; font-weight: 700">{name}</span><br>'
        f'<span style="{SMALL}; {MUT}">{note}</span></span>'
        f'{far(p)}</button>'
    )
    acts = (
        f'<div style="display: flex; align-items: center; gap: 10px; margin-top: 18px">'
        f'<button style="{PRIM}; height: 36px; padding: 0 15px">{p.ic("plus", 16)}New chat</button>'
        f'<a href="ChatsBringIn.dc.html" style="{SEC}; height: 36px; padding: 0 14px">{p.ic("folder", 16, MUT)}Bring in conversations…</a>'
        f'</div>'
    )
    picks = (
        f'<div style="margin-top: 26px; padding-top: 20px; border-top: 1px solid var(--line)">'
        f'<p style="margin: 0 0 10px; {SMALL}; font-weight: 600; {MUT}">Or start right away with</p>'
        f'<div style="display: flex; flex-direction: column; gap: 8px">'
        f'{quick(p.ic("cloud", 22, MUT), "Opus 5.6", "Claude, account 1. Counts toward your plan.")}'
        f'{quick(p.ic("cloud", 22, MUT), "GPT-6.3-Astra", "Codex. Counts toward your plan.")}'
        f'{quick(p.ic("mac", 22, "color: var(--acc)"), "Gemma 27B", "Runs on this Mac. Costs nothing.")}'
        f'</div>'
        f'<button style="{LINK}; margin-top: 14px; font-size: 14px">Every model…</button>'
        f'</div>'
    )
    body = (
        f'<div style="flex: 1; min-height: 0; display: grid; place-items: center; padding: 0 32px">'
        f'<div style="width: 490px; max-width: 100%">'
        f'<span style="display: flex; margin: 0 0 12px -2px">{p.ic("comment", 34, "color: var(--acc)")}</span>'
        f'<h1 style="margin: 0; font-size: 23px; line-height: 1.25; font-weight: 700">Start a chat</h1>'
        f'<p style="margin: 7px 0 0; font-size: 15px; line-height: 1.5; {MUT}; text-wrap: pretty">'
        f'Talk with any model you have, put several beside each other, or bring in old conversations from Claude, ChatGPT, Gemini or this Mac.</p>'
        f'{acts}{picks}</div></div>'
    )
    return page("Chats, empty: start or bring in", p, sidebar(p, "chats", False, chats=0) + main(body))

# ------------------------------------------------ Export rows for build.py (set bringin)
BI = [
 [("ChatsBringIn", "Bring in old conversations", ChatsBringIn, False),
  ("ChatsBringInDark", "Bring in old conversations, dark", lambda: ChatsBringIn("Dark"), False),
  ("ChatsBringClaude", "Bring in from Claude: steps, drop zone and one missing file", ChatsBringClaude, False),
  ("ChatsBringMac", "Old conversations found on this Mac", ChatsBringMac, False)],
 [("ChatsBringChoose", "Choose conversations to bring in", ChatsBringChoose, False),
  ("ChatsBringChooseDark", "Choose conversations to bring in, dark", lambda: ChatsBringChoose(mode="Dark"), False),
  ("ChatsBringChooseSmall", "Choose conversations to bring in, small window", lambda: ChatsBringChoose(True), True),
  ("ChatBrought", "A brought-in conversation, with Go on from here", ChatBrought, False),
  ("ChatBroughtDark", "A brought-in conversation, dark", lambda: ChatBrought(mode="Dark"), False),
  ("ChatBroughtSmall", "A brought-in conversation, small window", lambda: ChatBrought(True), True),
  ("ChatsNoneBring", "Chats, empty: start or bring in", ChatsNoneBring, False)],
]
BI = [[(name, title_, _bring_told(draw), small) for name, title_, draw, small in row] for row in BI]
