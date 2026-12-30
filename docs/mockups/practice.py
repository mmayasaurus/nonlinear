"""Stage 1c, Practice (filled from Linear or made-up issues):
where Practice is found in Preferences, making and pasting a read-only Linear key in the Mac’s own window,
when a key doesn’t work, choosing teams, saying who is who and what statuses mean, running and waiting on
Linear’s hourly limit, the report with both sides counted, Compare 20, running again, and throwing Practice away."""
from kit import *
import tools  # its texts for the little i are numbered before the ones of this file
import profiles  # and so are those of the profiles
import openrouter  # and of OpenRouter
import places  # and of Places
import finding  # and of Finding
from accounts import MONO, QUIET, footer, title
from accounts_more import LINK, swap
from chats import SMALL, UL
from daily import CARET, DOWN, page
import easy
from github import over
from github_issues import point, points
from issue import head, outside, said
from moving import GO, frame, item, small_
from needs_you import desktop
from rest import ONBAR, bar
from routing import B, INFO, card, flip, fold, info, named, radios, told
from screens import H2, MUT, fchip
from teams import dot, form

INFO.update({  # only added at the end, because each one is numbered by its place
 "Kept whole": "Saved whole in Practice’s database so later stages can show it without copying from Linear again.",
})
assert all(len(t) <= 240 for t in INFO.values()), [k for k, t in INFO.items() if len(t) > 240]

# ------------------------------------------------ Shared pieces for the practice walk
# Unified timeline across the set: started at 2:10 PM, paused at 2:19 PM until 2:43 PM (24 min),
# finished at 2:48 PM (38 minutes total, 14 minutes working + 24 minutes waiting).
STEPS = ["Linear key", "Choose teams", "Who is who", "Copy and count", "The report"]
SINCE = "today, 2:48 PM"
TEAM = "Website"
PRE = "WEB"

def walk(p, n, head_text, text, inner, foot="", small=False, wide=820, here="progress", top_right="", top_pad=None):
    """One step of bringing a practice copy over from Linear. Modeled on `mover` in `moving.py`."""
    def step(i, t):
        st = "done" if i < n else here if i == n else "todo"
        cur = ' aria-current="step"' if i == n else ""
        look = "background: var(--sel); --ko: var(--sel); font-weight: 600" if i == n else "" if i < n else MUT
        return f'<li{cur} style="display: flex; align-items: center; gap: 10px; min-height: {32 if small else 36}px; padding: 0 10px; border-radius: 7px; {look}">{p.st(st)}<span>{t}</span></li>'
    nav_w = 196 if small else 244
    left = (
        f'<nav aria-label="Practice, fill from Linear" style="--ko: var(--side); flex: 0 0 {nav_w}px; box-sizing: border-box; padding: 14px 10px; display: flex; flex-direction: column; gap: {18 if small else 24}px">'
        f'<div style="display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 10px">{MARK}<span style="font-size: {15 if small else 16}px; font-weight: 700">Practice</span></div>'
        f'<ol style="{UL}; display: flex; flex-direction: column; gap: 2px">{"".join(step(i, t) for i, t in enumerate(STEPS))}</ol>'
        f'<p style="margin: auto 10px 4px; {SMALL}; line-height: 1.5; {MUT}">Fills Practice with a copy from Linear. Nothing in Linear is changed, and your real board never notices.</p></nav>'
    )
    pad = top_pad or ("16px 22px 0" if small else "36px 44px 0")
    bottom = (
        f'<div style="flex: none; border-top: 1px solid var(--line); padding: {"10px 22px" if small else "14px 44px"}; display: flex; justify-content: center">'
        f'<div style="width: {wide}px; max-width: 100%; display: flex; align-items: center; gap: 9px">{foot}</div></div>'
    ) if foot else ""
    title_row = (
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">'
        f'<h1 style="margin: 0; font-size: {21 if small else 26}px; line-height: 1.2; font-weight: 700">{head_text}</h1>{top_right}</div>'
    )
    intro_m = "4px 0 10px" if small else "7px 0 18px"
    intro_p = f'<p style="margin: {intro_m}; font-size: {14 if small else 15}px; line-height: 1.5; max-width: 68ch; text-wrap: pretty">{text}</p>'
    mid = f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; justify-content: center; padding: {pad}"><div style="width: {wide}px; max-width: 100%">{title_row}{intro_p}{inner}</div></div>{bottom}'
    return left + main(mid).replace("flex: 999 1 560px", "flex: 1")

def extlink(p, label, button=False):
    """A link that opens Linear in the browser (never an internal artboard link)."""
    if button:
        return f'<a role="link" tabindex="0" style="{SEC}; height: 32px; padding: 0 11px; {SMALL}; font-weight: 600; color: var(--acc)">{p.ic("link", 15)}{label}</a>'
    return f'<a role="link" tabindex="0" style="display: inline-flex; align-items: center; gap: 5px; {SMALL}; font-weight: 600; color: var(--acc); text-decoration: underline; text-underline-offset: 3px; white-space: nowrap">{p.ic("link", 14)}{label}</a>'

def numstep(i, t, small=False):
    return (
        f'<li style="display: flex; gap: {9 if small else 10}px; align-items: flex-start">'
        f'<span aria-hidden="true" style="flex: none; width: 20px; height: 20px; margin-top: 1px; display: grid; place-items: center; border-radius: 10px; background: var(--well); --ko: var(--well); box-shadow: 0 0 0 1px var(--line); {SMALL}; {B}">{i}</span>'
        f'<span style="flex: 1; min-width: 0; font-size: {13 if small else 14}px; line-height: {1.42 if small else 1.48}">{t}</span></li>'
    )

def pbar(percent, color="--acc", bg="var(--panel)", edge=True, height=9):
    """A wide progress bar with clear contrast in both light and dark themes."""
    border = "box-shadow: inset 0 0 0 1px var(--line); " if edge else ""
    return f'<div role="progressbar" aria-valuenow="{percent}" aria-valuemin="0" aria-valuemax="100" style="width: 100%; height: {height}px; border-radius: {height}px; background: {bg}; {border}overflow: hidden"><div style="width: {percent}%; height: 100%; border-radius: {height}px; background: var({color})"></div></div>'

def teambadge(pre, on=False):
    bg = "var(--card)" if on else "var(--well)"
    return f'<span style="flex: none; width: 44px; box-sizing: border-box; padding: 2px 0; border: 1px solid var(--line); border-radius: 6px; background: {bg}; --ko: {bg}; {SMALL}; line-height: 18px; font-weight: 700; text-align: center">{pre}</span>'

# ------------------------------------------------ 1. PracticeFind: a line in Preferences
def PracticeFind():
    """Where Practice is found: one quiet row on Preferences, General with Open, Fill it with…, Agents switch and Throw it away."""
    p = Page()
    down_white = DOWN(p, 11).replace(MUT, "")
    acts_row = (
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 10px">'
        f'<a href="PracticeBoard.dc.html" style="{SEC}; height: 32px">Open</a>'
        f'<a href="PracticeKey.dc.html" style="{PRIM}; height: 32px">Fill it with…{down_white}</a>'
        f'<span style="{SMALL}; {MUT}">A copy from Linear, or made-up issues</span>'
        f'<a href="PracticeAway.dc.html" style="{SEC}; height: 32px; margin-left: auto; color: var(--stuck)">Throw it away</a>'
        f'</div>'
    )
    agents_row = (
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; '
        f'margin-top: 11px; padding-top: 10px; border-top: 1px solid var(--line)">'
        f'<span style="line-height: 1.35"><span style="font-weight: 600">Agents may work in it, too</span>'
        f'<span style="display: block; {SMALL}; {MUT}">Off at first: agents can only look in Practice.</span></span>'
        f'<span style="flex: none; margin-right: -6px">{flip(False, "Agents may work in it, too")}</span></div>'
    )
    inner = (
        f'<div style="line-height: 1.45">'
        f'<span style="display: block; font-size: 15px; font-weight: 700">A window and database of its own</span>'
        f'<p style="margin: 3px 0 0; line-height: 1.5; max-width: 62ch; text-wrap: pretty">Filled with made-up issues or a copy from Linear. Nothing touches your real board or Linear.</p>'
        f'{acts_row}{agents_row}</div>'
    )
    line = form("Practice", inner, False, top_=True).replace("padding-top: 6px; ", "padding-top: 1px; ")
    html = easy.body(p, False)
    anchor = '</div></div></main>'
    html = swap(html, anchor, line + anchor)
    return page("Preferences: where Practice is found", p, html)

# ------------------------------------------------ 2 & 3. PracticeKey & PracticeKeyWrong
def key_steps_card(p, small=False):
    pad = "13px 15px 14px" if small else "18px 20px 19px"
    steps = "".join(numstep(i + 1, t, small) for i, t in enumerate([
        "In Linear, open <strong>Settings</strong>, then <strong>Account</strong>, then <strong>Security &amp; Access</strong>.",
        "Under personal keys, press <strong>New key</strong> and name it “Nonlinear practice”.",
        "Set its permission to <strong>Read</strong> only, and pick the teams it may see.",
        "Copy the key once, then press <strong>Paste the key…</strong> to enter it in the Mac’s own window.",
    ]))
    return (
        f'<section aria-label="How to make a key at Linear" style="flex: 1; min-width: 0; display: flex; flex-direction: column; padding: {pad}; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<h2 style="margin: 0; font-size: {14 if small else 15}px; font-weight: 700">How to make a read-only key</h2>'
        f'<div style="margin: {8 if small else 11}px 0 {10 if small else 14}px">{extlink(p, "Open Linear’s Security & Access", button=True)}</div>'
        f'<ol style="{UL}; display: flex; flex-direction: column; gap: {7 if small else 10}px">{steps}</ol>'
        f'<p style="margin: auto 0 0; padding-top: {10 if small else 14}px; border-top: 1px solid var(--line); {SMALL}; line-height: 1.45; {MUT}">Don’t see personal keys? Whoever runs your Linear workspace can allow them.</p>'
        f'</section>'
    )

def PracticeKey(small=False):
    """Step-by-step guide beside the key panel (no key field on the page); pressing Paste the key… opens the Mac’s own secret window."""
    p = Page()
    _, _, _, face = desktop(p)
    pad = "13px 15px 14px" if small else "18px 20px 19px"
    paste_box = (
        f'<div style="display: flex; align-items: center; gap: 10px; padding: {10 if small else 12}px 14px; '
        f'border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well)">'
        f'{p.ic("key", 18, "color: var(--acc)")}'
        f'<span style="flex: 1; min-width: 0; font-size: {13 if small else 14}px; line-height: 1.38">No key saved yet.</span>'
        f'<button style="{PRIM}; height: 32px; padding: 0 12px; {SMALL}">Paste the key…</button></div>'
    )
    keychain = (
        f'<p style="margin: {10 if small else 14}px 0 0; display: flex; align-items: flex-start; gap: 8px; {SMALL}; line-height: 1.48; {MUT}">'
        f'<span style="display: flex; padding-top: 2px">{p.ic("seal", 16)}</span>'
        f'<span>The page has no field for the key. It goes from the Mac’s own window straight into Keychain.{info("Keychain")}</span></p>'
    )
    forget = (
        f'<div style="margin-top: auto; padding-top: {10 if small else 14}px; border-top: 1px solid var(--line)">'
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 10px">'
        f'<span style="{SMALL}; {MUT}">Once saved, you can forget it here any time.</span>'
        f'{extlink(p, "Remove it at Linear")}'
        f'</div>'
        f'<p style="margin: 5px 0 0; {SMALL}; line-height: 1.4; {MUT}">Forgetting takes the key out of Keychain. Practice stays until you throw it away.</p>'
        f'</div>'
    )
    right = (
        f'<section aria-label="Your Linear key" style="flex: 1; min-width: 0; display: flex; flex-direction: column; padding: {pad}; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<h2 style="margin: 0 0 {7 if small else 9}px; font-size: {14 if small else 15}px; font-weight: 700">Your Linear key</h2>'
        f'{paste_box}{keychain}{forget}'
        f'</section>'
    )
    cols = f'<div style="display: flex; align-items: stretch; gap: {14 if small else 18}px; min-height: {326 if small else 400}px">{key_steps_card(p, small)}{right}</div>'
    foot = f'{small_("You can stop at any step and come back later.")}<a href="PracticeFind.dc.html" style="{SEC}; height: 36px">Cancel</a><button aria-disabled="true" style="{GO}; opacity: .42">Choose teams</button>'
    behind = walk(p, 0, "Connect to Linear, only to read", "Make a personal key that can only read, then paste it into the Mac’s own window. Nothing in Linear is ever changed.", cols, foot, small, wide=720 if small else 860)

    # The Mac's own small window for a secret (Desk::ask_secret), outside the web page
    pw_box = (
        f'<div role="textbox" aria-label="Linear read-only key" style="box-sizing: border-box; height: 38px; padding: 0 12px; '
        f'border: 1.5px solid var(--acc); border-radius: 8px; background: var(--panel); --ko: var(--panel); '
        f'display: flex; align-items: center; gap: 4px; font-size: 16px; letter-spacing: 2px">'
        f'<span>••••••••••••••••••••••••</span>{CARET}</div>'
    )
    mac_note = (
        f'<p style="margin: 10px 0 0; display: flex; align-items: flex-start; gap: 7px; {SMALL}; line-height: 1.45; {MUT}">'
        f'<span style="display: flex; padding-top: 2px; color: var(--acc)">{p.ic("seal", 15)}</span>'
        f'<span>Goes straight to Keychain. No page or agent ever sees it.</span></p>'
    )
    ask = (
        f'<section role="dialog" aria-label="Paste your Linear key" style="--ko: var(--card); box-sizing: border-box; '
        f'width: {468 if small else 500}px; max-width: 100%; padding: {"18px 20px 16px" if small else "22px 24px 20px"}; '
        f'border: 1px solid var(--line); border-radius: 14px; background: var(--card); '
        f'box-shadow: 0 24px 64px rgba(10, 14, 20, .34); display: flex; gap: 15px">'
        f'{face(44 if small else 48)}'
        f'<div style="flex: 1; min-width: 0">'
        f'<h2 style="margin: 0; font-size: {17 if small else 18}px; line-height: 1.25; font-weight: 700">Paste your Linear key</h2>'
        f'<p style="margin: 4px 0 11px; {SMALL}; line-height: 1.45; {MUT}">Only to fill Practice. Nonlinear checks that it can only read.</p>'
        f'{pw_box}{mac_note}'
        f'<div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 15px">'
        f'<button style="{SEC}">Cancel</button>'
        f'<a href="PracticeTeams.dc.html" style="{PRIM}">Save and check</a></div>'
        f'</div></section>'
    )
    return page("Practice: your Linear key in the Mac’s window", p, behind + veil(ask, 150 if small else 248, 16 if small else 24), small)

def PracticeKeyWrong():
    """The key entered in the Mac’s window did not work: plain explanation, no key field on the page, and Paste another key…"""
    p = Page()
    status_row = (
        f'<div style="display: flex; align-items: center; gap: 9px; box-sizing: border-box; min-height: 44px; padding: 7px 10px 7px 12px; '
        f'border: 1.5px solid var(--stuck); border-radius: 8px; background: var(--card); --ko: var(--card)">'
        f'{p.st("stuck", 17)}'
        f'<span style="flex: 1; min-width: 0; font-size: 14px; font-weight: 600; color: var(--stuck)">Not accepted. Nothing saved.</span>'
        f'<a href="PracticeKey.dc.html" style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Paste another key…</a>'
        f'</div>'
    )
    alert = (
        f'<div role="alert" style="margin-top: 12px; padding: 13px 15px 14px; border-radius: 9px; background: var(--well); --ko: var(--well); box-shadow: inset 3px 0 0 var(--stuck)">'
        f'<h3 style="margin: 0; font-size: 15px; font-weight: 700">Linear didn’t accept this key</h3>'
        f'<p style="margin: 4px 0 10px; line-height: 1.48">Part of the key may be missing from copying, or the key was removed at Linear.</p>'
        f'<ol style="{UL}; display: flex; flex-direction: column; gap: 6px; font-size: 13px; line-height: 1.45">'
        f'<li style="display: flex; gap: 8px"><span style="{B}">1.</span><span>Copy the whole key again, or make a new read-only key at Linear.</span></li>'
        f'<li style="display: flex; gap: 8px"><span style="{B}">2.</span><span>Check that personal keys are allowed in your workspace.</span></li>'
        f'<li style="display: flex; gap: 8px"><span style="{B}">3.</span><span>Press “Paste another key…” above to open the Mac’s window again.</span></li>'
        f'</ol>'
        f'<div style="margin-top: 11px; padding: 8px 11px; border: 1px solid var(--line); border-radius: 7px; background: var(--card); --ko: var(--card)">'
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 2px">'
        f'<span style="{SMALL}; {MUT}">What Linear answered</span><button style="{LINK}; {SMALL}">Copy</button></div>'
        f'<span style="display: block; {MONO}; line-height: 1.45">Authentication failed (invalid token)</span>'
        f'</div>'
        f'</div>'
    )
    keychain = (
        f'<p style="margin: auto 0 0; padding-top: 12px; {SMALL}; line-height: 1.45; {MUT}">'
        f'Keys are entered only in the Mac’s own window, and nothing goes into Keychain until Linear accepts it.{info("Keychain")}</p>'
    )
    right = (
        f'<section aria-label="Your Linear key" style="flex: 1; min-width: 0; display: flex; flex-direction: column; padding: 18px 20px 19px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<h2 style="margin: 0 0 9px; font-size: 15px; font-weight: 700">Your Linear key</h2>'
        f'{status_row}{alert}{keychain}'
        f'</section>'
    )
    cols = f'<div style="display: flex; align-items: stretch; gap: 18px; min-height: 416px">{key_steps_card(p)}{right}</div>'
    foot = f'{small_("Paste a working key in the Mac’s window to go on.")}<a href="PracticeFind.dc.html" style="{SEC}; height: 36px">Cancel</a><button aria-disabled="true" style="{GO}; opacity: .42">Choose teams</button>'
    return page("Practice: the key didn’t work", p, walk(p, 0, "Connect to Linear, only to read", "Make a personal key that can only read, then paste it into the Mac’s own window. Nothing in Linear is ever changed.", cols, foot, wide=860, here="stuck"))

# ------------------------------------------------ 4. PracticeTeams
TEAMS_DATA = [
 (PRE, TEAM, 412, 96, 4, "About 15 min", True, ""),
 ("SHP", "Shop", 1840, 380, 7, "About 45 min", False, ""),
 ("SUP", "Support", 4620, 1190, 11, "Over 1 hour", False, "Big team. Linear’s hourly allowance may pause this once."),
]
def PracticeTeams(mode="Light"):
    """Choose teams to copy, with issue counts, and what to do if a team is missing."""
    p = Page()
    head_row = (
        f'<li style="display: flex; align-items: center; justify-content: space-between; min-height: 36px; padding: 0 16px; background: var(--well); --ko: var(--well); {SMALL}; {B}">'
        f'<span>3 teams your key can see</span>'
        f'<button style="{LINK}; {SMALL}">Select all</button>'
        f'</li>'
    )
    def trow(pre, name, total, arch, projs, est, on, note):
        bg = "; background: var(--soft); --ko: var(--soft)" if on else ""
        sub_c = "" if on else MUT
        extra = f'<span style="display: block; margin-top: 2px; {SMALL}; font-weight: 600; color: var(--prog)">{note}</span>' if note else ""
        return (
            f'<li style="display: flex; align-items: center; gap: 14px; min-height: 62px; padding: 10px 16px; border-top: 1px solid var(--line){bg}">'
            f'{tick(p, on, 18)}{teambadge(pre, on)}'
            f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
            f'<span style="font-size: 15px; font-weight: 700">{name}</span>'
            f'<span style="display: block; {SMALL}; {sub_c}">{projs} projects · {arch:,} archived</span>{extra}'
            f'</div>'
            f'<div style="text-align: right; line-height: 1.4; white-space: nowrap">'
            f'<span style="display: block; font-size: 15px; font-weight: 700; font-variant-numeric: tabular-nums">{total:,} issues</span>'
            f'<span style="{SMALL}; {sub_c}">{est}</span>'
            f'</div>'
            f'</li>'
        )
    rows = [head_row] + [trow(*t) for t in TEAMS_DATA]
    archived_note = f'<p style="margin: 10px 2px 0; {SMALL}; line-height: 1.5; {MUT}">Archived issues come along too. Issues in Linear’s trash stay there and are only counted.</p>'
    missing = (
        f'<section aria-label="Missing a team" style="margin-top: 20px; padding: 14px 18px 15px; border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well)">'
        f'<div style="display: flex; align-items: flex-start; gap: 12px">'
        f'<span style="display: flex; padding-top: 2px; {MUT}">{p.ic("key", 18)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.5">'
        f'<h2 style="margin: 0; font-size: 15px; font-weight: 700">Is a team missing?</h2>'
        f'<p style="margin: 3px 0 9px; text-wrap: pretty">A personal key can be limited to chosen teams in Linear. Make a key for all teams, or add the missing team to your key there, then paste it again.</p>'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 16px">{extlink(p, "Open Linear’s Security & Access")}<a href="PracticeKey.dc.html" style="{LINK}; {SMALL}">Use a different key</a></div>'
        f'</div></div></section>'
    )
    foot = f'{small_("1 team chosen · 412 issues. Start with one small team, or pick several.")}<a href="PracticeKey.dc.html" style="{SEC}; height: 36px">Back</a><a href="PracticeWho.dc.html" style="{GO}">Continue</a>'
    return page("Practice: choose teams", p, walk(p, 1, "Choose which teams to copy into Practice", "Connected as Fred. Pick the teams you want to fill Practice with.", card(rows, "Teams in Linear") + archived_note + missing, foot), mode=mode)

# ------------------------------------------------ 5. PracticeWho
PEOPLE_MAP = [
 ("Fred", "fred@example.com", "Fred", "You"),
 ("Shetland", "shetland-bot@example.com", "Shetland", "Shetland"),
 ("Nora", "nora@example.com", "", "Stay a name only"),
 ("Tomas", "tomas@example.com", "", "Stay a name only"),
]
STATUS_MAP = [
 ("In Progress", "14 issues", "progress", "In progress", False),
 ("In Review", "3 issues", "review", "In review", False),
 ("Ready to check", "2 issues", "", "Choose what it means", True),
]
def pickbox(p, text, lead="", wide=220, ask=False, small=False):
    edge = "1.5px solid var(--acc)" if ask else "1px solid var(--line)"
    weight = 600 if ask else 500
    col = "color: var(--acc)" if ask else ""
    h = 28 if small else 32
    return (
        f'<button aria-haspopup="listbox" style="{SEC}; width: {wide}px; box-sizing: border-box; height: {h}px; padding: 0 10px 0 11px; border: {edge}; justify-content: space-between; font-weight: {weight}; {SMALL if small else ""}; {col}">'
        f'<span style="display: inline-flex; align-items: center; gap: 7px; min-width: 0; overflow: hidden; text-overflow: ellipsis">{lead}{text}</span>{DOWN(p, 11)}</button>'
    )

def PracticeWho(small=False):
    """Who is who and what each status means, filled in with suggestions, with one needing the owner's word."""
    p = Page()
    pw = 196 if small else 230
    tag_w = 104 if small else 112  # identical on both cards so dropdowns line up vertically
    shown_people = PEOPLE_MAP[:3] if small else PEOPLE_MAP
    def prow(i, name, email, av, mapped):
        lead = p.av(av, 18 if small else 20) if av else ""
        tag = f'<span style="flex: none; width: {tag_w}px; text-align: right; {SMALL}; {MUT}">Suggested</span>'
        return (
            f'<li style="box-sizing: border-box; display: flex; align-items: center; gap: 12px; min-height: {36 if small else 46}px; padding: {3 if small else 6}px 14px {3 if small else 6}px 16px{"" if not i else "; border-top: 1px solid var(--line)"}">'
            f'<span style="flex: 1; min-width: 0; line-height: 1.35"><span style="{B}">{name}</span> <span style="{SMALL}; {MUT}">{email}</span></span>'
            f'{pickbox(p, mapped, lead, pw, small=small)}{tag}</li>'
        )
    people_more = (
        f'<li style="box-sizing: border-box; display: flex; align-items: center; min-height: 30px; padding: 0 16px; border-top: 1px solid var(--line); {SMALL}; {MUT}">9 more people stay names only (Tomas and 8 others).</li>'
        if small else
        f'<li style="border-top: 1px solid var(--line)">{fold(p, "8 more stay names only", "", "Other people who wrote issues or comments in Website.", pad=16).replace("min-height: 43px", "min-height: 38px")}</li>'
    )
    people_sec = (
        f'<section><div style="display: flex; align-items: baseline; justify-content: space-between; margin: 0 0 {5 if small else 8}px">'
        f'{H2("People in " + TEAM)}<span style="{SMALL}; {MUT}">12 found · names from Linear stay on what they wrote</span></div>'
        f'{card([prow(i, *x) for i, x in enumerate(shown_people)] + [people_more], "People in Website")}'
        f'<p style="margin: {4 if small else 7}px 2px 0; {SMALL}; line-height: 1.4; {MUT}">What you wrote stays yours. Everybody else stays a name on what they wrote, marked as from outside.</p></section>'
    )
    def srow(i, name, count_txt, st, mapped, needs):
        bg = "; background: var(--soft); --ko: var(--soft); box-shadow: inset 3px 0 0 var(--acc)" if needs else ""
        lead = p.st(st, 15 if small else 16) if st else ""
        right_tag = f'<span style="flex: none; width: {tag_w}px; text-align: right; {SMALL}; font-weight: 700; color: var(--acc)">Needs your word</span>' if needs else f'<span style="flex: none; width: {tag_w}px; text-align: right; {SMALL}; {MUT}">Suggested</span>'
        return (
            f'<li style="box-sizing: border-box; display: flex; align-items: center; gap: 12px; min-height: {36 if small else 46}px; padding: {3 if small else 6}px 14px {3 if small else 6}px 16px{"" if not i else "; border-top: 1px solid var(--line)"}{bg}">'
            f'<span style="flex: 1; min-width: 0; line-height: 1.35"><span style="{B}">{name}</span> <span style="{SMALL}; {"" if needs else MUT}">{count_txt}</span></span>'
            f'{pickbox(p, mapped, lead, pw, needs, small=small)}{right_tag}</li>'
        )
    auto_fold = f'<li style="border-top: 1px solid var(--line)">{fold(p, "4 others matched by themselves", "", "Backlog, To do, Done, Canceled. Your names stay as they are.", pad=16).replace("min-height: 43px", "min-height: 32px" if small else "min-height: 38px")}</li>'
    status_sec = (
        f'<section style="margin-top: {11 if small else 20}px"><div style="display: flex; align-items: baseline; justify-content: space-between; margin: 0 0 {5 if small else 8}px">'
        f'{H2("Statuses of " + TEAM)}<span style="{SMALL}; {MUT}">3 of Linear’s “Started” kind</span></div>'
        f'{card([srow(i, *x) for i, x in enumerate(STATUS_MAP)] + [auto_fold], "Statuses of Website")}</section>'
    )
    more_labels = (
        f'<div style="margin-top: {9 if small else 14}px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'{fold(p, "More options", 2, "Label groups for Type and Area (suggested: Type, Area). You don’t need these.").replace("min-height: 43px", "min-height: 34px" if small else "min-height: 42px")}'
        f'</div>'
    )
    foot = f'{small_("1 status still needs your word before Practice fills.")}<a href="PracticeTeams.dc.html" style="{SEC}; height: 36px">Back</a><button aria-disabled="true" style="{GO}; opacity: .42">Fill Practice</button>'
    return page("Practice: who is who and statuses", p, walk(p, 2, "Who is who, and what statuses mean", "Filled in from Website in Linear. Check these, and pick what the one unmarked status means.", people_sec + status_sec + more_labels, foot, small, wide=720 if small else 820, top_pad="12px 22px 0" if small else None), small)

# ------------------------------------------------ 6. PracticeRuns
def PracticeRuns(mode="Light"):
    """What is happening now, how far, about how long, Stop, and that it resumes after Linear's hourly allowance."""
    p = Page()
    hero = (
        f'<section role="status" aria-label="Progress" style="padding: 18px 20px 17px; border: 1px solid var(--line); border-radius: 11px; background: var(--soft); --ko: var(--soft); margin-bottom: 18px">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 14px; margin-bottom: 11px">'
        f'<span style="display: inline-flex; align-items: center; gap: 9px; font-size: 17px; font-weight: 700">{p.st("progress", 20)}Fetching comments<span style="font-size: 14px; font-weight: 500; {MUT}">1,140 of about 1,870</span></span>'
        f'<span style="font-size: 15px; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap">About 8 minutes left</span>'
        f'</div>'
        f'{pbar(44, "--acc", "var(--panel)")}'
        f'<p style="margin: 10px 0 0; {SMALL}; line-height: 1.45">Reading only. Nothing in Linear is changed, and every page is saved as it arrives.</p>'
        f'</section>'
    )
    st = lambda k, t, d, right, first=False, now=False: item(
        p.st(k, 20), t, d,
        f'<span style="{SMALL}; {"font-weight: 600" if now else MUT}; white-space: nowrap">{right}</span>',
        first, 56
    ).replace("<li style=\"", '<li style="background: var(--soft); --ko: var(--soft); ' if now else '<li style="', 1)
    rows = [
        st("done", "Teams, projects, labels and people", "4 projects, 31 labels, 12 people.", "Done", True),
        st("done", "Issues and ties between them", "412 issues (96 archived) and 167 ties.", "Done"),
        st("progress", "Comments and history", "1,140 comments fetched so far; issue history comes next.", "Now", now=True),
        st("todo", "Files and turning into Nonlinear issues", "Fetches pictures and links, then fills Practice without internet.", "Next"),
        st("todo", "Count both sides anew", "Checks Linear again so nothing is missing.", "Last"),
    ]
    notes = points([
        point(p, "away", "--mut", "<strong>If Linear’s allowance for the hour is used up,</strong> this pauses and goes on by itself as soon as Linear allows more. You don’t have to stay here or restart."),
        point(p, "folder", "--mut", "<strong>Nothing is lost if you close Nonlinear.</strong> It saves every page as it arrives and goes on where it stopped."),
    ], "margin-top: 16px")
    foot = f'{small_("Stops within 2 seconds. Everything fetched so far stays.")}<button style="{SEC}; height: 36px">Stop</button>'
    return page("Practice: running", p, walk(p, 3, "Filling Practice with Website from Linear", "You can keep working on your real board meanwhile. Nothing here touches it.", hero + frame(rows) + notes, foot), mode=mode)

# ------------------------------------------------ 7. PracticeWaits
def PracticeWaits():
    """Linear's hourly allowance is used up: pauses and resumes by itself at the given time."""
    p = Page()
    hero = (
        f'<section role="status" aria-label="Waiting for Linear" style="padding: 18px 20px 17px; border: 1px solid var(--prog); border-radius: 11px; background: var(--card); --ko: var(--card); margin-bottom: 18px">'
        f'<div style="display: flex; align-items: center; gap: 22px; margin-bottom: 14px">'
        f'<div style="flex: none; padding-right: 22px; border-right: 1px solid var(--line)">'
        f'<div style="font-size: 32px; line-height: 1.05; font-weight: 700; font-variant-numeric: tabular-nums">2:43 PM</div>'
        f'<div style="margin-top: 3px; {SMALL}; font-weight: 600; color: var(--prog)">in 24 minutes</div>'
        f'</div>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.5">'
        f'<h2 style="margin: 0; font-size: 16px; font-weight: 700">Goes on by itself, right where it stopped</h2>'
        f'<p style="margin: 3px 0 0; text-wrap: pretty">Linear’s allowance for this hour is used up. All of your keys and other tools in Linear share it. Nothing is wrong and nothing costs extra.</p>'
        f'</div>'
        f'</div>'
        f'{pbar(68, "--prog", "var(--well)")}'
        f'<p style="margin: 9px 0 0; {SMALL}; {MUT}">68% fetched · 412 issues, 1,873 comments and 5,120 history entries saved so far.</p>'
        f'</section>'
    )
    st = lambda lead, t, d, right, first=False, warn=False: item(
        lead, t, d,
        f'<span style="{SMALL}; {"font-weight: 600; color: var(--prog)" if warn else MUT}; white-space: nowrap">{right}</span>',
        first, 56
    )
    rows = [
        st(p.st("done", 20), "Teams, projects, labels and people", "4 projects, 31 labels, 12 people.", "Done", True),
        st(p.st("done", 20), "Issues, ties and comments", "412 issues, 167 ties and 1,873 comments.", "Done"),
        st(p.ic("away", 20, "color: var(--prog)"), "What happened to each issue", "Paused at 5,120 entries. Picks up here at 2:43 PM.", "Waiting", warn=True),
        st(p.st("todo", 20), "Files and turning into Nonlinear issues", "214 files waiting to be fetched.", "Next"),
        st(p.st("todo", 20), "Count both sides anew", "Checks Linear again so nothing is missing.", "Last"),
    ]
    notes = points([
        point(p, "home", "--mut", "<strong>You can leave this window or close Nonlinear.</strong> If the app is closed at 2:43 PM, it goes on the next time you open it."),
        point(p, "away", "--mut", "<strong>Other tools connected to your Linear account</strong> share this same hourly allowance, so they may wait until 2:43 PM too."),
    ], "margin-top: 16px")
    foot = f'{small_("Paused at 2:19 PM. Everything fetched so far is saved.")}<button style="{SEC}; height: 36px">Stop</button><button style="{GO}">Back to your board</button>'
    return page("Practice: waiting for Linear’s hourly allowance", p, walk(p, 3, "Waiting for Linear until 2:43 PM", "Linear gives one allowance an hour. Nonlinear pauses until it resets, then carries on filling Practice by itself.", hero + frame(rows) + notes, foot))

# ------------------------------------------------ 8. PracticeReport
# (name, subtitle, in_linear, here, diff_text)
REPORT_ROWS = [
 ("Issues", "96 of them archived", "412", "412", ""),
 ("Comments", "", "1,873", "1,873", ""),
 ("Links", "Linear calls these attachments", "64", "64", ""),
 ("Ties between issues", "blocks, belongs to, the same as", "167", "167", ""),
 ("Projects", "1 also has another team", "4", "4", ""),
 ("Labels", "", "31", "31", ""),
 ("What happened to each issue", "its history", "9,406", "9,406", ""),
 ("Files", "1.9 GB", "214", "213", "1 missing"),
]
KEPT_ONLY = [
 ("Documents and milestones", "shown when their stage is built", "35"),
 ("Cycles, views, templates and reactions", "kept for later stages", "362"),
]
REPORT_TOTAL_LIN = sum(int(r[2].replace(",", "")) for r in REPORT_ROWS) + sum(int(k[2].replace(",", "")) for k in KEPT_ONLY)
REPORT_TOTAL_HERE = sum(int(r[3].replace(",", "")) for r in REPORT_ROWS) + sum(int(k[2].replace(",", "")) for k in KEPT_ONLY)
assert REPORT_TOTAL_LIN - REPORT_TOTAL_HERE == 1, (REPORT_TOTAL_LIN, REPORT_TOTAL_HERE)

def report_body(p):
    summary = (
        f'<p role="status" style="margin: 0 0 12px; display: flex; align-items: center; gap: 10px; font-size: 16px; font-weight: 700">'
        f'{p.ic("flag", 20, "color: var(--prog)")}'
        f'<span>{REPORT_TOTAL_HERE:,} of {REPORT_TOTAL_LIN:,} items arrived, with 1 file missing.</span>'
        f'<span style="font-size: 13px; font-weight: 400; {MUT}">Both sides were counted anew after everything had arrived.</span>'
        f'</p>'
    )
    th = lambda t, al="right", w="": f'<th scope="col" style="padding: 8px 15px 7px; text-align: {al}; {SMALL}; font-weight: 500; {MUT}{f"; width: {w}" if w else ""}">{t}</th>'
    def tr(name, sub, lin, here, diff):
        if diff:
            mark = f'<span style="display: inline-flex; align-items: center; gap: 5px; {SMALL}; font-weight: 700; color: var(--prog); white-space: nowrap">{p.ic("flag", 15, "color: var(--prog)")}{diff}</span>'
            return (
                f'<tr style="border-top: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
                f'<td style="padding: 8px 15px"><strong>{name}</strong> <span style="{SMALL}; {MUT}">{sub}</span></td>'
                f'<td style="padding: 0 15px; text-align: right; font-variant-numeric: tabular-nums; font-weight: 600">{lin}</td>'
                f'<td style="padding: 0 15px; text-align: right; font-variant-numeric: tabular-nums; font-weight: 700; color: var(--prog)">{here}</td>'
                f'<td style="padding: 0 15px 0 6px; text-align: right">{mark}</td></tr>'
            )
        # Equal rows stay quiet so the single difference stands out immediately.
        sub_h = f' <span style="{SMALL}; {MUT}">{sub}</span>' if sub else ""
        return (
            f'<tr style="border-top: 1px solid var(--line)">'
            f'<td style="padding: 6px 15px"><span style="font-weight: 500">{name}</span>{sub_h}</td>'
            f'<td style="padding: 0 15px; text-align: right; font-variant-numeric: tabular-nums; {MUT}">{lin}</td>'
            f'<td style="padding: 0 15px; text-align: right; font-variant-numeric: tabular-nums; {MUT}">{here}</td>'
            f'<td style="padding: 0 15px 0 6px; text-align: right"><span style="display: inline-flex; vertical-align: middle; {MUT}">{p.ic("check", 15)}</span></td></tr>'
        )
    reason_row = (
        f'<tr style="border-top: 1px dashed var(--line); background: var(--well); --ko: var(--well)">'
        f'<td colspan="4" style="padding: 9px 15px 10px; line-height: 1.45">'
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 14px">'
        f'<span><strong>Why 1 file is missing:</strong> on WEB-118, Linear had no file at <span style="{MONO}">draft-header.png</span>. A note stands in its place on the issue.</span>'
        f'{extlink(p, "Open WEB-118 in Linear")}'
        f'</div></td></tr>'
    )
    kept_head = (
        f'<tr style="border-top: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'<td style="padding: 6px 15px; {SMALL}; font-weight: 600">{named("Kept whole, not shown yet", "Kept whole")}</td>'
        f'<td style="padding: 6px 15px; text-align: right; {SMALL}; font-weight: 500; {MUT}">In Linear</td>'
        f'<td style="padding: 6px 15px; text-align: right; {SMALL}; font-weight: 500; {MUT}">Kept</td>'
        f'<td style="padding: 6px 15px 6px 6px"></td></tr>'
    )
    def ktr(name, sub, n):
        return (
            f'<tr style="border-top: 1px solid var(--line)">'
            f'<td style="padding: 6px 15px"><span style="font-weight: 500">{name}</span> <span style="{SMALL}; {MUT}">{sub}</span></td>'
            f'<td style="padding: 0 15px; text-align: right; font-variant-numeric: tabular-nums; {MUT}">{n}</td>'
            f'<td style="padding: 0 15px; text-align: right; font-variant-numeric: tabular-nums; {MUT}">{n}</td>'
            f'<td style="padding: 0 15px 0 6px; text-align: right"><span style="display: inline-flex; vertical-align: middle; {MUT}">{p.ic("folder", 15)}</span></td></tr>'
        )
    table = (
        f'<div style="border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'<table style="width: 100%; border-collapse: collapse; line-height: 1.4">'
        f'<thead><tr>{th("", "left")}{th("In Linear", w="96px")}{th("Here", w="82px")}{th("", w="102px")}</tr></thead>'
        f'<tbody>{"".join(tr(*r) for r in REPORT_ROWS)}{reason_row}{kept_head}{"".join(ktr(*k) for k in KEPT_ONLY)}</tbody>'
        f'</table></div>'
    )
    notes = points([
        point(p, "away", "--prog", "<strong>5 issues were changed in Linear meanwhile.</strong> That isn’t missing. They changed after the copy began."),
        point(p, "trash", "--mut", "<strong>7 issues are in Linear’s trash.</strong> They are counted apart, and stay there."),
    ], "margin-top: 13px")
    top_acts = (
        f'<div style="display: flex; align-items: center; gap: 8px">'
        f'<a href="PracticeAgain.dc.html" style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Run again…</a>'
        f'<a href="PracticeAway.dc.html" style="{QUIET}; height: 30px; padding: 0 10px; {SMALL}">Throw it away…</a>'
        f'</div>'
    )
    foot = (
        f'<span style="flex: 1; display: inline-flex; align-items: center; gap: 14px; {SMALL}; {MUT}">'
        f'<span>It took 38 minutes, 24 of them waiting for Linear.</span>'
        f'<button style="{LINK}; {SMALL}">Save the report</button>'
        f'</span>'
        f'<a href="PracticeCompare.dc.html" style="{SEC}; height: 36px">Compare 20</a>'
        f'<a href="BarPractice.dc.html" style="{GO}">Open Practice</a>'
    )
    return walk(p, 4, "Practice is filled with Website from Linear", f"Copied {SINCE}. Linear and your real board weren’t changed. Agents in Practice: Off.", summary + table + notes, foot, wide=840, here="done", top_right=top_acts)

def PracticeReport(mode="Light"):
    """Both sides counted for each kind, equal ones quiet, 1 difference named with reason, kept-only shown."""
    p = Page()
    return page("Practice: the report", p, report_body(p), mode=mode)

# ------------------------------------------------ 9. PracticeCompare
def PracticeCompare(small=False):
    """Compare 20: one issue in Practice, link to Linear, Right and Wrong with a note, 7 of 20."""
    p = Page()
    bar_text = "Filled with Website from Linear · Agents: Off" if small else f"Filled with Website from Linear, {SINCE} · Agents: Off · Your real board never notices."
    top_bar = bar(p, "--rev", "cloud", "Practice", bar_text, f'<a href="PracticeReport.dc.html" style="{ONBAR}">Close</a>')
    step = f'<span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span>'
    nav_bar = (
        f'<header style="flex: none; display: flex; align-items: center; gap: 10px; height: {44 if small else 48}px; box-sizing: border-box; padding: 0 {14 if small else 20}px; border-bottom: 1px solid var(--line)">'
        f'<a href="PracticeReport.dc.html" style="{MUT}">Report</a>{step}'
        f'<h1 style="margin: 0; font-size: {14 if small else 15}px; font-weight: 700">Compare 20</h1>'
        f'<span style="padding: 2px 9px; border-radius: 10px; background: var(--soft); --ko: var(--soft); {SMALL}; font-weight: 700; color: var(--acc); font-variant-numeric: tabular-nums">7 of 20</span>'
        f'<span style="{SMALL}; {MUT}; white-space: nowrap">5 right · 1 wrong · 14 to go</span>'
        f'<span style="flex: 1"></span>'
        f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Previous</button>'
        f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Next</button>'
        f'</header>'
    )
    # Left: the issue as it arrived in the practice copy (capped at 68ch so Links and From outside align)
    meta_chips = (
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; padding: {8 if small else 10}px 12px; border-radius: 9px; background: var(--well); --ko: var(--well); {SMALL}">'
        f'<span style="display: inline-flex; align-items: center; gap: 6px; font-weight: 600">{p.st("progress", 16)}In progress</span>'
        f'<span style="display: inline-flex; align-items: center; gap: 5px">{p.pri("high", 14)}High</span>'
        f'<span style="display: inline-flex; align-items: center; gap: 6px">{p.av("Shetland", 18)}Shetland</span>'
        f'<span style="display: inline-flex; align-items: center; gap: 5px">{dot("--merg")}Design</span>'
        f'<span style="display: inline-flex; align-items: center; gap: 5px; {MUT}">{p.ic("calendar", 14)}Due December 22</span>'
        f'</div>'
    )
    desc = (
        f'<p style="margin: 0; font-size: {14 if small else 15}px; line-height: 1.55">'
        f'Replace the two hero drawings on the landing page with the lighter versions, and check dark contrast on both. Asked @Nora about the wider crop for phones.'
        f'</p>'
    )
    links_sec = (
        f'<section><h2 style="margin: 0 0 6px; {SMALL}; font-weight: 700; {MUT}">Links</h2>'
        f'<div style="display: flex; align-items: center; gap: 9px; padding: 8px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); --ko: var(--card)">'
        f'{p.ic("link", 16, "color: var(--acc)")}<span style="font-weight: 600">Front page sketches</span>'
        f'<span style="{SMALL}; {MUT}">figma.com/file/front-page</span></div></section>'
    )
    files_sec = (
        f'<section><h2 style="margin: 0 0 6px; {SMALL}; font-weight: 700; {MUT}">Files</h2>'
        f'<div style="display: flex; flex-wrap: wrap; gap: 8px">{fchip(p, "proof", "hero-light.png", "240 KB, fetched from Linear")}</div></section>'
    )
    nora_face = f'<span style="flex: none; width: 22px; height: 22px; display: grid; place-items: center; border-radius: 7px; background: var(--well); --ko: var(--well); {SMALL}; font-weight: 700">N</span>'
    bad_link = f'<span style="text-decoration: underline; color: var(--acc)">linear.app/studio/issue/WEB-42</span>'
    c1 = said(p, "Fred", "Nora", "December 12", f"The wider crop works better on small screens. I put the light version above and left the size notes on {bad_link}.", outside(p)).replace(p.av("Fred", 22), nora_face, 1)
    c2 = said(p, "Fred", "You", "December 13", "Looks good. Keep the same framing for dark mode too.")
    comments_list = [c1] if small else [c1, c2]
    more_c = f'<p style="margin: 8px 0 0 32px; {SMALL}; {MUT}">1 more comment from you, December 13</p>' if small else ""
    comments_sec = (
        f'<section>{head("Comments", "2")}<ol style="{UL}; margin-top: 8px; display: flex; flex-direction: column; gap: {10 if small else 12}px">{"".join(comments_list)}</ol>{more_c}</section>'
    )
    left_parts = (
        f'<div style="max-width: 68ch">'
        f'<div style="display: flex; align-items: center; gap: 8px; {SMALL}; {MUT}">'
        f'<span style="font-weight: 700; color: var(--ink)">WEB-88</span><span>·</span><span>Website</span><span>·</span><span>Copied from Linear</span>'
        f'</div>'
        f'<h2 style="margin: 4px 0 10px; font-size: {20 if small else 25}px; line-height: 1.22; font-weight: 700">New pictures for the front page</h2>'
        f'{meta_chips}'
        f'<div style="margin-top: {12 if small else 16}px; display: flex; flex-direction: column; gap: {12 if small else 18}px">{desc}{"" if small else links_sec}{files_sec}{comments_sec}</div>'
        f'</div>'
    )
    issue_col = f'<article aria-label="WEB-88 in Practice" style="flex: 1; min-width: 0; overflow: hidden; box-sizing: border-box; padding: {"16px 22px" if small else "26px 40px"}">{left_parts}</article>'

    # Right: Compare 20 check panel
    aside_w = 324 if small else 400
    open_lin = (
        f'<a role="link" tabindex="0" style="{SEC}; width: 100%; box-sizing: border-box; justify-content: center; height: 36px; font-weight: 600; color: var(--acc)">'
        f'{p.ic("link", 16)}Open WEB-88 in Linear</a>'
    )
    verdict = (
        f'<div role="group" aria-label="Does it match?" style="display: grid; grid-template-columns: 1fr 1fr; gap: 9px">'
        f'<button aria-pressed="false" style="{SEC}; height: 38px; justify-content: center">{p.ic("check", 16, "color: var(--done)")}Right</button>'
        f'<button aria-pressed="true" style="{BTN}; height: 38px; justify-content: center; border: 1.5px solid var(--stuck); background: var(--card); --ko: var(--card); color: var(--stuck); font-weight: 700">{p.ic("close", 15)}Wrong</button>'
        f'</div>'
    )
    note_field = (
        f'<div>'
        f'<label for="cmp-note" style="display: block; margin-bottom: 6px; font-weight: 600">What looks different?</label>'
        f'<div id="cmp-note" role="textbox" aria-label="What looks different?" style="box-sizing: border-box; min-height: {74 if small else 98}px; padding: 9px 12px; border: 1.5px solid var(--acc); border-radius: 8px; background: var(--card); --ko: var(--card); font-size: 14px; line-height: 1.48">'
        f'The link to WEB-42 in Nora’s comment still opens Linear instead of jumping to WEB-42 here.{CARET}'
        f'</div>'
        f'<p style="margin: 6px 0 0; {SMALL}; line-height: 1.45; {MUT}">Kept on your report. You can fix what is wrong and rebuild the copy without asking Linear again.</p>'
        f'</div>'
    )
    slots = "".join(
        f'<span style="height: 6px; border-radius: 3px; background: var({"--done" if i < 5 else "--stuck" if i == 5 else "--acc" if i == 6 else "--line"})"></span>'
        for i in range(20)
    )
    strip = (
        f'<div style="margin-top: {4 if small else 10}px; padding-top: {10 if small else 14}px; border-top: 1px solid var(--line)">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 7px; {SMALL}">'
        f'<span style="{B}">Issue 7 of 20</span><span style="{MUT}">Picked by chance</span></div>'
        f'<div role="img" aria-label="5 right, 1 wrong, now checking number 7 of 20" style="display: grid; grid-template-columns: repeat(20, 1fr); gap: 3px">{slots}</div>'
        f'</div>'
    )
    check_col = (
        f'<aside aria-label="Your check" style="flex: 0 0 {aside_w}px; box-sizing: border-box; padding: {"16px 18px" if small else "26px 26px"}; border-left: 1px solid var(--line); background: var(--well); --ko: var(--well); display: flex; flex-direction: column; gap: {11 if small else 16}px">'
        f'<div><h2 style="margin: 0; font-size: {16 if small else 17}px; font-weight: 700">Does WEB-88 match Linear?</h2>'
        f'<p style="margin: 4px 0 0; {SMALL}; line-height: 1.45; {MUT}">Open it in Linear beside this window and compare by eye.</p></div>'
        f'{open_lin}{verdict}{note_field}'
        f'<button style="{PRIM}; width: 100%; justify-content: center; height: 38px">Save and go to 8 of 20</button>'
        f'{strip}'
        f'</aside>'
    )
    shell = main(nav_bar + f'<div style="flex: 1; min-height: 0; display: flex">{issue_col}{check_col}</div>').replace("margin: 8px 8px 8px 0", "margin: 8px").replace("flex: 999 1 560px", "flex: 1")
    return page("Practice: Compare 20", p, over(top_bar, shell), small)

# ------------------------------------------------ 10. PracticeAgain
def PracticeAgain():
    """Run again: warns clearly before starting that what was tried out in Practice will be lost."""
    p = Page()
    n = lambda k, t: f'<span style="display: inline-flex; align-items: baseline; gap: 5px"><strong style="font-size: 16px; font-variant-numeric: tabular-nums">{k}</strong><span>{t}</span></span>'
    lost = (
        f'<section style="padding: 12px 15px 13px; border-radius: 10px; background: var(--well); --ko: var(--well)">'
        f'<h3 style="margin: 0; font-size: 14px; font-weight: 700">What you tried out in Practice</h3>'
        f'<div style="margin: 6px 0 7px; display: flex; flex-wrap: wrap; gap: 6px 20px">{n(3, "new issues")}{n(8, "changes")}{n(4, "comments")}</div>'
        f'<p style="margin: 0; line-height: 1.48"><strong>All of this will be lost</strong> once Practice is filled anew.</p>'
        f'</section>'
    )
    pts = points([
        point(p, "folder", "--mut", "<strong>What is in Practice now stays usable until the new copy is complete.</strong> Then the old folder goes to your Mac’s Trash."),
        point(p, "crew", "--mut", "<strong>“Agents may work in it, too” starts Off again.</strong>"),
        point(p, "cloud", "--done", "<strong>Linear and your real board stay untouched.</strong>"),
    ], "margin-top: 12px")
    d = dialog(
        "Fill Practice with Website again?", 560,
        title("Fill Practice with Website again?", f"Starts fresh from Linear and replaces what is in Practice from {SINCE}.")
        + f'<div style="padding: 13px 20px 18px">{lost}{pts}</div>'
        + footer("Uses your saved Linear key in Keychain.", "Cancel", f'<button style="{PRIM}">Fill Practice anew</button>')
    )
    return page("Practice: run again", p, report_body(p) + veil(d, 175))

# ------------------------------------------------ 11. PracticeAway
def PracticeAway():
    """Throw Practice away: goes to Mac’s Trash, optional forget key in Keychain."""
    p = Page()
    pts = points([
        point(p, "trash", "--mut", "<strong>Practice’s folder goes to your Mac’s Trash.</strong> You can rescue it from there until you empty the Mac’s Trash."),
        point(p, "home", "--done", "<strong>Your real board and Linear are untouched.</strong> Nothing in either of them changes."),
    ], "margin-top: 4px")
    key_box = (
        f'<div style="margin-top: 12px; padding: 12px 14px; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well)">'
        f'<label style="display: flex; align-items: flex-start; gap: 10px; line-height: 1.45">'
        f'<span style="display: flex; padding-top: 2px">{tick(p, True)}</span>'
        f'<span><strong>Also forget the Linear key from this Mac’s Keychain</strong>{info("Keychain")}'
        f'<span style="display: block; margin-top: 3px; {SMALL}; {MUT}">At Linear, the key stays until you remove it there. {extlink(p, "Open Linear’s Security & Access")}</span>'
        f'</span></label></div>'
    )
    d = dialog(
        "Throw Practice away?", 540,
        title("Throw Practice away?", f"Filled with {TEAM} from Linear ({SINCE}) · 2.1 GB on this Mac.")
        + f'<div style="padding: 10px 20px 18px">{pts}{key_box}</div>'
        + footer("You can fill Practice again at any time under Preferences, General.", "Cancel", f'<button style="{PRIM}">Throw it away</button>')
    )
    return page("Practice: throw it away", p, report_body(p) + veil(d, 190))

# ------------------------------------------------ Export rows for build.py
PR = [
 [("PracticeFind", "Practice: where it is found in Preferences", PracticeFind, False),
  ("PracticeKey", "Practice: your Linear key in the Mac’s window", PracticeKey, False),
  ("PracticeKeySmall", "Practice: your Linear key in the Mac’s window, small window", lambda: PracticeKey(True), True),
  ("PracticeKeyWrong", "Practice: the key didn’t work", PracticeKeyWrong, False)],
 [("PracticeTeams", "Practice: choose teams", PracticeTeams, False),
  ("PracticeTeamsDark", "Practice: choose teams, dark", lambda: PracticeTeams("Dark"), False),
  ("PracticeWho", "Practice: who is who and statuses", PracticeWho, False),
  ("PracticeWhoSmall", "Practice: who is who and statuses, small window", lambda: PracticeWho(True), True)],
 [("PracticeRuns", "Practice: running", PracticeRuns, False),
  ("PracticeRunsDark", "Practice: running, dark", lambda: PracticeRuns("Dark"), False),
  ("PracticeWaits", "Practice: waiting for Linear’s hourly allowance", PracticeWaits, False)],
 [("PracticeReport", "Practice: the report", PracticeReport, False),
  ("PracticeReportDark", "Practice: the report, dark", lambda: PracticeReport("Dark"), False),
  ("PracticeCompare", "Practice: Compare 20", PracticeCompare, False),
  ("PracticeCompareSmall", "Practice: Compare 20, small window", lambda: PracticeCompare(True), True),
  ("PracticeAgain", "Practice: run again", PracticeAgain, False),
  ("PracticeAway", "Practice: throw it away", PracticeAway, False)],
]
PR = [[(name, title_, told(draw), small) for name, title_, draw, small in row] for row in PR]
