"""Signed download, updates, leaving this Mac, and trouble reports (set release, Stage 13 part two):
the disk image Finder window, opening the app from the wrong place, Version with a new update,
downloading an update while agents keep working, putting an update in while 3 agents work,
all four Version settings (including another update address and its public key), going back to an
older version, taking Nonlinear off this Mac, and reporting trouble with non-personal facts."""
import itertools
from kit import *
import icon as icon_mod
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
import bring_in  # and of Bringing in old conversations
import walks  # and of Guided ways
from accounts import MONO, QUIET, footer, title
from accounts_more import LINK, swap
from careful import crumb_bar
from chats import SMALL, UL, purpose, ring
from company import choose
from daily import page
from gets_there import extlink, pill, rad
from keys import NUM
from needs_you import TICKS, realtick
from rest import prefhead, saved
from routing import B, INFO, card, column, fold, info, told
from screens import MUT

# Today is in the middle of December (December 18, 2026). All dates match that calendar.
RELEASE_INFO = {
 "Public key": "The public half of a signing key. It checks that an update really came from whoever holds the private half, and never lets anybody sign one.",
}
assert all(len(t) <= 240 for t in RELEASE_INFO.values()), [k for k, t in RELEASE_INFO.items() if len(t) > 240]

def _release_told(draw):
    def run():
        INFO.update(RELEASE_INFO)
        return draw()
    return told(run)

CUR_VER = "0.2.0"
NEW_VER = "0.3.0"
NEW_DATE = "December 17"
NEW_SIZE = "48.4 MB"
DL_HAVE = "31.0 MB"
DL_PCT = 64
CUSTOM_HOST = "updates.example.org"
CUSTOM_ADDR = f"https://{CUSTOM_HOST}/latest.json"
CUSTOM_PUBKEY = "RWT8F2c9kL4xQ7mN2pV6bH1jD5sW9eA3rT0yU4iO8aK"

# The 3 agents working while an update is ready (matching needs_you.py and routing.py)
WORKING_THREE = [
 ("Merino", 14, "Two agents can’t claim the same issue", "Working, 12 min"),
 ("Shetland", 12, "Drag a card between columns", "Working, 40 min"),
 ("Madder", 28, "Show who has an issue on the board", "Working, 6 min"),
]

WHAT_IS_NEW = [
 ("Clearer handoffs when an agent pauses.", "The strip beside a chat shows how far an agent got."),
 ("Faster search across long issues.", "Finding words in comments and proofs opens without waiting."),
 ("Backups wait for the disk to wake.", "Sleeping your Mac mid-backup leaves no warning behind."),
 ("Changed first setting.", "New projects show how long each issue has waited. Existing projects stay as set."),
]

_REL_IDS = itertools.count(100)

def nl_icon(size):
    """The approved Nonlinear app icon (Proposal C, needle and thread) with a clean accessible name,
    without advancing icon.IDS for later files in build.py."""
    saved_ids = icon_mod.IDS
    icon_mod.IDS = _REL_IDS
    try:
        return icon_mod.tool(size).replace('aria-label="Proposal C"', 'aria-label="Nonlinear"')
    finally:
        icon_mod.IDS = saved_ids

def sidebar_update(p, line_text, href="VersionNew.dc.html", small=False):
    """The standard Preferences sidebar, optionally with the quiet new-version line from Task 5 Step 3."""
    s = sidebar(p, "prefs", small)
    if not line_text:
        return s
    quiet_update = (
        f'<a href="{href}" style="display: flex; align-items: center; gap: 9px; height: 28px; '
        f'padding: 0 10px; border-radius: 7px; {SMALL}; {MUT}; font-weight: 500">'
        f'<span aria-hidden="true" style="width: 7px; height: 7px; margin: 0 5px 0 6px; border-radius: 4px; background: var(--acc)"></span>'
        f'<span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{line_text}</span>'
        f'</a>\n'
    )
    anchor = '<a href="Usage.dc.html"'
    return swap(s, anchor, quiet_update + anchor)

def pref_shell(p, inner, small=False, wide=820, pad=22, side_notice="", side_href="VersionNew.dc.html", over=""):
    """Preferences > General frame matching SettingCareful in careful.py."""
    head = prefhead("general", "" if small else saved(p))
    if small:
        head = head.replace("min-height: 56px; box-sizing: border-box; padding: 12px 18px",
                            "min-height: 48px; box-sizing: border-box; padding: 8px 14px")
    body = column(inner, small, wide=wide, pad=pad)
    if small:
        body = body.replace("padding: 16px 24px 0", "padding: 8px 18px 0")
    return sidebar_update(p, side_notice, side_href, small) + main(head + body) + over

def now_bar(p, mark_html, strong_text, sub_text, right_html=""):
    """Status bar at the top of Preferences > General > Version, matching SettingCareful."""
    return (
        f'<div style="display: flex; align-items: center; gap: 12px; margin-bottom: 14px; '
        f'padding: 10px 16px; border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well)">'
        f'{mark_html}'
        f'<span style="flex: 1; min-width: 0; line-height: 1.4"><strong>{strong_text}</strong> '
        f'<span style="{MUT}">{sub_text}</span></span>'
        f'{right_html}</div>'
    )

def progress_bar(pct, h="8px"):
    """Progress bar using theme tokens verified by kit.check_contrast()."""
    fill = max(0, min(100, pct))
    return (
        f'<div role="progressbar" aria-valuenow="{fill}" aria-valuemin="0" aria-valuemax="100" '
        f'style="width: 100%; height: {h}; border-radius: 4px; '
        f'background: color-mix(in srgb, var(--rev) 20%, var(--ko)); overflow: hidden">'
        f'<div style="width: {fill}%; height: 100%; border-radius: 4px; background: var(--rev)"></div></div>'
    )

def older_link_row(small=False):
    h = "height: 28px; " if small else ""
    return (
        f'<div style="margin-top: {9 if small else 14}px; display: flex; align-items: center; gap: 12px">'
        f'<a href="VersionOlder.dc.html" style="{SEC}; {h}{SMALL if small else ""}">Go back to an older version…</a>'
        f'<span style="{SMALL}; {MUT}">Uses the backup made right before an update.</span>'
        f'</div>'
    )

# ------------------------------------------------ 1. DiskImage (1440 x 900)
def apps_folder_icon(size=128):
    """A calm macOS Applications folder icon with alias arrow badge and matching drop shadow."""
    return f'''<svg width="{size}" height="{size}" viewBox="0 0 128 128" role="img" aria-label="Applications folder" style="flex: none; display: block">
<defs>
<linearGradient id="fld-back" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0" style="stop-color: color-mix(in srgb, var(--rev) 68%, var(--card))"></stop>
  <stop offset="1" style="stop-color: color-mix(in srgb, var(--rev) 82%, var(--ink))"></stop>
</linearGradient>
<linearGradient id="fld-front" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0" style="stop-color: color-mix(in srgb, var(--rev) 44%, var(--card))"></stop>
  <stop offset="1" style="stop-color: color-mix(in srgb, var(--rev) 74%, var(--card))"></stop>
</linearGradient>
<filter id="fld-sh" x="-16%" y="-16%" width="132%" height="136%"><feGaussianBlur stdDeviation="2.6"></feGaussianBlur></filter>
</defs>
<rect x="14" y="40" width="100" height="71" rx="11" fill="var(--ink)" opacity=".15" filter="url(#fld-sh)"></rect>
<path d="M14 30c0-6 4.5-10 10-10h22c4 0 6.5 1.8 9.2 5l4.4 5H104c6 0 10 4.5 10 10v56c0 6-4.5 10-10 10H24c-5.5 0-10-4-10-10V30z" fill="url(#fld-back)"></path>
<rect x="12" y="37" width="104" height="71" rx="11" fill="url(#fld-front)" stroke="color-mix(in srgb, var(--rev) 55%, var(--ink))" stroke-opacity=".22" stroke-width="1.5"></rect>
<path d="M22 40h84" stroke="var(--card)" stroke-opacity=".45" stroke-width="1.5" stroke-linecap="round"></path>
<g fill="none" stroke="color-mix(in srgb, var(--rev) 62%, var(--ink))" stroke-opacity=".55" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round">
  <path d="M64 53L48 91"></path>
  <path d="M64 53L80 91"></path>
  <path d="M51 81h26"></path>
</g>
<g transform="translate(15 80)">
  <rect x="0" y="0" width="24" height="24" rx="6" fill="var(--card)" stroke="var(--line)" stroke-width="1.4"></rect>
  <path d="M6.5 17.5c1-5.5 4.2-8.2 9.8-8.4m0 0l-3.4-3.2m3.4 3.2l-3.2 3.4" fill="none" stroke="var(--ink)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path>
</g>
</svg>'''

def mounted_disk_icon():
    """Small mounted disk-image icon on the desktop, drawn in theme tokens."""
    return (
        '<svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true" style="display: block">'
        '<rect x="6" y="7" width="44" height="42" rx="10" fill="var(--card)" stroke="var(--line)" stroke-width="1.4"></rect>'
        '<path d="M12 37h32" stroke="var(--line)" stroke-width="1.4" stroke-linecap="round"></path>'
        '<circle cx="15" cy="43" r="2" fill="var(--mut)"></circle>'
        '<rect x="21" y="42" width="18" height="2" rx="1" fill="var(--line)"></rect>'
        '<path d="M18 27c2.4-7.2 5.2-7.8 6.9-3.5 1.7 4.4 4.2 5.4 6.2.8.6-1.4 1.6-2.8 3.2-3.6" '
        'fill="none" stroke="var(--acc)" stroke-width="2.4" stroke-linecap="round"></path>'
        '</svg>'
    )

def DiskImage():
    """The Finder window of the disk image: Nonlinear app icon, an arrow, and Applications, with one short line."""
    p = Page()
    menubar = (
        f'<div style="position: absolute; inset: 0 0 auto; height: 28px; box-sizing: border-box; padding: 0 16px; '
        f'display: flex; align-items: center; gap: 18px; background: var(--panel); border-bottom: 1px solid var(--line); {SMALL}">'
        f'<strong>Finder</strong><span style="{MUT}">File</span><span style="{MUT}">Edit</span>'
        f'<span style="{MUT}">View</span><span style="{MUT}">Go</span><span style="{MUT}">Window</span>'
        f'<span style="{MUT}">Help</span><span style="margin-left: auto; {NUM}">Fri Dec 18 &nbsp; 2:47 PM</span></div>'
    )
    vol_icon = (
        f'<div aria-hidden="true" style="position: absolute; right: 34px; top: 54px; display: flex; flex-direction: column; '
        f'align-items: center; gap: 6px; width: 108px">'
        f'<div style="border-radius: 12px; box-shadow: 0 4px 14px rgba(10, 14, 20, .09)">{mounted_disk_icon()}</div>'
        f'<span style="{SMALL}; font-weight: 600; text-align: center; white-space: nowrap">Nonlinear {CUR_VER}</span></div>'
    )
    dots = "".join('<span style="width: 12px; height: 12px; border-radius: 6px; background: var(--line)"></span>' for _ in range(3))
    titlebar = (
        f'<div style="flex: none; height: 42px; box-sizing: border-box; padding: 0 16px; display: flex; align-items: center; '
        f'border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'<span aria-hidden="true" style="display: flex; gap: 8px; width: 80px">{dots}</span>'
        f'<h1 style="flex: 1; margin: 0; text-align: center; font-size: 14px; font-weight: 700">Nonlinear {CUR_VER}</h1>'
        f'<span style="width: 80px"></span></div>'
    )
    drag_arrow = (
        f'<svg width="88" height="40" viewBox="0 0 88 40" role="img" aria-label="Drag to Applications" style="flex: none; margin-bottom: 24px">'
        f'<path d="M10 20H72" fill="none" stroke="var(--acc)" stroke-width="3.2" stroke-linecap="round"></path>'
        f'<path d="M60 9L74 20L60 31" fill="none" stroke="var(--acc)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"></path>'
        f'</svg>'
    )
    tile = lambda graphic, name: (
        f'<div style="display: flex; flex-direction: column; align-items: center; gap: 11px; width: 152px">'
        f'{graphic}'
        f'<span style="font-size: 15px; font-weight: 600; color: var(--ink); white-space: nowrap">{name}</span></div>'
    )
    finder_body = (
        f'<div style="flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; '
        f'padding: 36px 40px 32px; background: var(--panel); --ko: var(--panel)">'
        f'<div style="display: flex; align-items: center; justify-content: center; gap: 38px">'
        f'{tile(nl_icon(128), "Nonlinear")}'
        f'{drag_arrow}'
        f'{tile(apps_folder_icon(128), "Applications")}'
        f'</div>'
        f'<p style="margin: 30px 0 0; font-size: 15px; line-height: 1.45; {MUT}">Drag Nonlinear into Applications to install it.</p>'
        f'</div>'
    )
    finder_win = (
        f'<section aria-label="Nonlinear {CUR_VER} disk image" style="position: absolute; left: 50%; top: 47%; '
        f'transform: translate(-50%, -50%); width: 680px; height: 420px; box-sizing: border-box; '
        f'border: 1px solid var(--line); border-radius: 14px; background: var(--card); overflow: hidden; '
        f'box-shadow: 0 24px 68px rgba(10, 14, 20, .24); display: flex; flex-direction: column">'
        f'{titlebar}{finder_body}</section>'
    )
    blank = "".join('<span style="width: 48px; height: 48px; border-radius: 12px; background: var(--line)"></span>' for _ in range(7))
    dock = (
        f'<div aria-label="Dock" style="position: absolute; left: 50%; bottom: 14px; transform: translateX(-50%); '
        f'padding: 9px 11px; border: 1px solid var(--line); border-radius: 20px; background: var(--panel); '
        f'box-shadow: 0 10px 28px rgba(10, 14, 20, .14); display: flex; gap: 10px">{blank}</div>'
    )
    return wrap("Disk image: install Nonlinear", menubar + vol_icon + finder_win + dock, p, 1440, 900, WINDOW + "; background: var(--sel)")

# ------------------------------------------------ 2. AppWrongPlace (1440 x 900)
def AppWrongPlace():
    """Opened from a disk image, Downloads, or a temporary folder: why moving to Applications helps,
    with Move it to Applications and Run it from here."""
    p = Page()
    where_badge = (
        f'<div style="display: inline-flex; align-items: center; gap: 8px; padding: 5px 11px; margin-bottom: 14px; '
        f'border: 1px solid var(--line); border-radius: 8px; background: var(--well); --ko: var(--well); {SMALL}">'
        f'{p.ic("folder", 15, MUT)}'
        f'<span>Opened from your <strong>Downloads</strong> folder</span>'
        f'</div>'
    )
    def why_row(ic, head_t, body_t, first=False):
        return (
            f'<li style="display: flex; align-items: flex-start; gap: 13px; padding: 13px 16px 14px'
            f'{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'<span style="display: flex; padding-top: 2px; {MUT}">{p.ic(ic, 19)}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.48">'
            f'<span style="display: block; font-size: 15px; font-weight: 700">{head_t}</span>'
            f'<span style="display: block; margin-top: 2px; {MUT}; max-width: 66ch; text-wrap: pretty">{body_t}</span>'
            f'</div></li>'
        )
    reasons = card([
        why_row("mac", "Your Mac runs it from a temporary folder until you move it",
                "That folder disappears when you quit, so links into Nonlinear stop working and the app cannot replace itself during an update.", True),
        why_row("link", "The command non and start at login need a fixed place",
                "If you run Nonlinear from here and move it later, both the command non and start at login stop pointing to it."),
        why_row("check", "Nothing has been created yet",
                "Your database and settings have not been started, so moving Nonlinear now keeps everything in one copy."),
    ], "Why Nonlinear is best kept in Applications")
    acts = (
        f'<div style="margin-top: 22px; display: flex; flex-wrap: wrap; align-items: center; gap: 10px">'
        f'<button style="{PRIM}; height: 38px; padding: 0 18px; font-size: 15px">Move it to Applications…</button>'
        f'<button style="{SEC}; height: 38px; padding: 0 16px; font-size: 15px">Run it from here</button>'
        f'<button style="{QUIET}; height: 38px">Quit</button>'
        f'</div>'
    )
    risk_note = (
        f'<p style="margin: 11px 2px 0; {SMALL}; line-height: 1.5; max-width: 68ch; {MUT}; text-wrap: pretty">'
        f'With “Run it from here”, the command <span style="{MONO}">non</span> and start at login end when you move it.</p>'
    )
    foot = (
        f'<p style="margin: 22px 0 0; padding-top: 14px; border-top: 1px solid var(--line); {SMALL}; line-height: 1.5; {MUT}">'
        f'Not an administrator on this Mac? The Applications folder inside your home folder works as well.</p>'
    )
    inner = (
        f'<div style="flex: 1; display: flex; justify-content: center; padding: 118px 40px 0">'
        f'<div style="width: 640px; max-width: 100%">'
        f'<div style="display: flex; align-items: center; gap: 16px; margin-bottom: 14px">'
        f'{nl_icon(56)}'
        f'<div><h1 style="margin: 0; font-size: 25px; line-height: 1.2; font-weight: 700">Move Nonlinear to Applications</h1>'
        f'<p style="margin: 4px 0 0; font-size: 15px; {MUT}">From Downloads or the disk image it can run, but some things won’t work.</p></div>'
        f'</div>'
        f'{where_badge}{reasons}{acts}{risk_note}{foot}</div></div>'
    )
    outer = main(inner).replace("margin: 8px 8px 8px 0", "margin: 8px").replace("flex: 999 1 560px", "flex: 1")
    return page("Opened from the wrong place", p, outer)

# ------------------------------------------------ 3. VersionNew (+ Dark)
def news_list(compact=False):
    gap = "6px" if compact else "9px"
    rows = "".join(
        f'<li style="display: flex; gap: 9px; line-height: 1.48; max-width: 76ch; text-wrap: pretty">'
        f'<span aria-hidden="true" style="flex: none; width: 6px; height: 6px; margin-top: 8px; border-radius: 3px; background: var(--acc)"></span>'
        f'<span><strong>{head_t}</strong> {body_t}</span></li>'
        for head_t, body_t in WHAT_IS_NEW
    )
    return f'<ul style="{UL}; display: flex; flex-direction: column; gap: {gap}; font-size: {13.5 if compact else 14}px">{rows}</ul>'

def VersionNew(mode="Light"):
    """Preferences, Version: a new version is ready, with plain-English What is new, Get it, and Look now."""
    p = Page()
    crumb = crumb_bar(p, [("General", "PreferencesEasy.dc.html"), ("Version", "")])
    top_status = now_bar(
        p,
        p.ic("mac", 18, MUT),
        f"Nonlinear {CUR_VER}.",
        f"Looked today at 9:12 AM. Nonlinear {NEW_VER} is available.",
        f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Look now</button>',
    )
    hero_head = (
        f'<div style="display: flex; align-items: center; gap: 12px; padding: 14px 18px; '
        f'border-bottom: 1px solid var(--line); background: var(--soft); --ko: var(--soft)">'
        f'{nl_icon(36)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
        f'<h3 style="margin: 0; font-size: 17px; font-weight: 700">Nonlinear {NEW_VER} is ready to download</h3>'
        f'<span style="display: block; {SMALL}; {MUT}; {NUM}">{NEW_DATE} · {NEW_SIZE} · Signed for Apple silicon</span>'
        f'</div>'
        f'<a href="VersionDownloading.dc.html" style="{PRIM}; height: 34px; padding: 0 16px">Get it</a>'
        f'</div>'
    )
    hero_body = (
        f'<div style="padding: 15px 18px 16px">'
        f'<h4 style="margin: 0 0 10px; font-size: 14px; font-weight: 700">What is new</h4>'
        f'{news_list()}'
        f'</div>'
    )
    hero_foot = (
        f'<div style="display: flex; align-items: center; gap: 12px; padding: 11px 18px; '
        f'border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}">'
        f'<span style="flex: 1; min-width: 0; {MUT}">Agents keep working while it downloads. Nothing changes until you press “Put it in and start again”.</span>'
        f'{extlink(p, "Full notes on GitHub")}'
        f'</div>'
    )
    hero_card = (
        f'<section aria-label="Nonlinear {NEW_VER}" style="border: 1.5px solid var(--acc); border-radius: 10px; '
        f'background: var(--card); --ko: var(--card); overflow: hidden">'
        f'{hero_head}{hero_body}{hero_foot}</section>'
    )
    # Calm two-line settings rows matching Tools rhythm
    def set_row(title_t, val_t, sub_t, first=False):
        return (
            f'<li style="display: flex; align-items: center; gap: 14px; padding: 10px 14px 11px 16px'
            f'{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'<span style="flex: 1; min-width: 0; line-height: 1.4">'
            f'<span style="display: block"><span style="{B}">{title_t}</span> '
            f'<span style="{MUT}">· {val_t}</span></span>'
            f'<span style="display: block; {SMALL}; {MUT}">{sub_t}</span>'
            f'</span>'
            f'<a href="VersionSettings.dc.html" style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Change…</a>'
            f'</li>'
        )
    settings_summary = (
        f'<div style="margin-top: 14px">'
        + card([
            set_row("Look for new versions", "Never by itself",
                    "Off at first so Nonlinear talks to nobody on the internet until you ask.", True),
            set_row("Where new versions come from", "This project’s page on GitHub",
                    "Checked with Nonlinear’s update key before anything is replaced."),
            f'<li style="border-top: 1px solid var(--line)">{fold(p, "More options", 2, "Putting a new version in, and backup before an update.")}</li>',
        ], "Version settings")
        + '</div>'
    )
    inner = crumb + top_status + hero_card + settings_summary + older_link_row()
    return page(
        "Preferences, Version: a new version is available",
        p,
        pref_shell(p, inner, wide=820, pad=20, side_notice=f"Nonlinear {NEW_VER} available", side_href="VersionNew.dc.html"),
        mode=mode,
    )

# ------------------------------------------------ 4. VersionDownloading (1440 x 900)
def VersionDownloading():
    """Preferences, Version while the update downloads: progress bar, size, Cancel, and that agents keep working."""
    p = Page()
    crumb = crumb_bar(p, [("General", "PreferencesEasy.dc.html"), ("Version", "")])
    top_status = now_bar(
        p,
        p.ic("mac", 18, MUT),
        f"Nonlinear {CUR_VER}.",
        f"Getting Nonlinear {NEW_VER} from this project’s page on GitHub.",
        f'<span style="{SMALL}; {MUT}; {NUM}; white-space: nowrap">Checked before it is put in</span>',
    )
    faces_three = "".join(p.av(n, 24) for n, *_ in WORKING_THREE)
    agents_note = (
        f'<div role="status" style="margin-top: 15px; display: flex; align-items: center; gap: 12px; '
        f'padding: 11px 14px; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well)">'
        f'<span style="display: flex; gap: 4px; flex: none">{faces_three}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.42">'
        f'<strong style="font-size: 14px">3 agents keep working while this downloads.</strong>'
        f'<span style="display: block; {SMALL}; {MUT}">Merino, Shetland and Madder are not interrupted. Nothing is replaced until you press “Put it in and start again”.</span>'
        f'</div></div>'
    )
    dl_card = (
        f'<section aria-label="Downloading Nonlinear {NEW_VER}" style="padding: 16px 18px 17px; '
        f'border: 1.5px solid var(--acc); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<div style="display: flex; align-items: center; gap: 12px; margin-bottom: 12px">'
        f'{nl_icon(36)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
        f'<h3 style="margin: 0; font-size: 17px; font-weight: 700">Downloading Nonlinear {NEW_VER}…</h3>'
        f'<span style="display: block; {SMALL}; {MUT}; {NUM}">{DL_HAVE} of {NEW_SIZE} ({DL_PCT}%) · About 8 seconds left</span>'
        f'</div>'
        f'<a href="VersionNew.dc.html" style="{SEC}; height: 32px; padding: 0 13px">Cancel</a>'
        f'</div>'
        f'{progress_bar(DL_PCT)}'
        f'{agents_note}'
        f'<p style="margin: 11px 2px 0; {SMALL}; {MUT}; line-height: 1.45">'
        f'Once the download finishes, Nonlinear checks its signature and version before offering to put it in.</p>'
        f'</section>'
    )
    whats_new_card = (
        f'<section aria-label="What is new in {NEW_VER}" style="margin-top: 14px; padding: 15px 18px 16px; '
        f'border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-bottom: 10px">'
        f'<h4 style="margin: 0; font-size: 14px; font-weight: 700">What is new in {NEW_VER}</h4>'
        f'<span style="{SMALL}; {MUT}">{NEW_DATE}</span></div>'
        f'{news_list(compact=True)}'
        f'</section>'
    )
    inner = crumb + top_status + dl_card + whats_new_card
    return page(
        "Preferences, Version: downloading an update",
        p,
        pref_shell(p, inner, wide=820, pad=20, side_notice=f"Downloading {NEW_VER} ({DL_PCT}%)", side_href="VersionDownloading.dc.html"),
    )

# ------------------------------------------------ 5. VersionReady (+ Dark)
def VersionReady(mode="Light"):
    """Preferences, Version before putting the update in while 3 agents are working:
    clear note that a backup is made first, Put it in and start again, and Wait until they finish."""
    p = Page()
    crumb = crumb_bar(p, [("General", "PreferencesEasy.dc.html"), ("Version", "")])
    top_status = now_bar(
        p,
        p.st("done", 18),
        f"Nonlinear {NEW_VER} is downloaded and checked.",
        f"{NEW_SIZE} · Signature and version verified.",
        pill(p.ic("check", 13) + "Ready", "done"),
    )
    def agent_row(name, num, iss_title, state_t, first=False):
        return (
            f'<li style="display: flex; align-items: center; gap: 11px; padding: 8px 14px'
            f'{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'{p.av(name, 28)}'
            f'<span style="flex: 1; min-width: 0; line-height: 1.35">'
            f'<span style="{B}">{name}</span> '
            f'<span style="{SMALL}; {MUT}">· NON-{num}, {iss_title}</span></span>'
            f'<span style="{SMALL}; {MUT}; white-space: nowrap">{state_t}</span>'
            f'</li>'
        )
    agents_card = card([agent_row(*a, i == 0) for i, a in enumerate(WORKING_THREE)], "Agents working right now")

    backup_box = (
        f'<div role="note" style="margin-top: 14px; display: flex; align-items: flex-start; gap: 11px; '
        f'padding: 12px 15px 13px; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well)">'
        f'<span style="display: flex; padding-top: 2px; color: var(--done)">{p.ic("seal", 19)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.48">'
        f'<strong style="font-size: 14px">A backup is made first.</strong>'
        f'<span style="display: block; margin-top: 2px; {SMALL}; {MUT}; max-width: 68ch; text-wrap: pretty">'
        f'Before replacing the app, Nonlinear finishes any active save and writes a full backup of your {CUR_VER} board, '
        f'so you can go back to it at any time. Nothing unsaved is lost.</span>'
        f'</div></div>'
    )
    hero_head = (
        f'<div style="display: flex; align-items: center; gap: 12px; padding: 14px 18px; '
        f'border-bottom: 1px solid var(--line); background: var(--soft); --ko: var(--soft)">'
        f'{nl_icon(36)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
        f'<h3 style="margin: 0; font-size: 17px; font-weight: 700">Put Nonlinear {NEW_VER} in now?</h3>'
        f'<span style="display: block; {SMALL}; color: var(--ink)">3 agents are working. They can go on, and Nonlinear answers them again in a moment.</span>'
        f'</div></div>'
    )
    hero_body = (
        f'<div style="padding: 14px 18px 16px">'
        f'<p style="margin: 0 0 8px; {SMALL}; font-weight: 600; {MUT}">Working right now</p>'
        f'{agents_card}'
        f'{backup_box}'
        f'</div>'
    )
    hero_acts = (
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 13px 18px; '
        f'border-top: 1px solid var(--line)">'
        f'<button style="{PRIM}; height: 34px; padding: 0 16px">Put it in and start again</button>'
        f'<button style="{SEC}; height: 34px; padding: 0 14px">Wait until they finish</button>'
        f'<span style="flex: 1"></span>'
        f'<button style="{QUIET}; height: 32px">Not now</button>'
        f'</div>'
    )
    hero_card = (
        f'<section aria-label="Put Nonlinear {NEW_VER} in" style="border: 1.5px solid var(--acc); border-radius: 10px; '
        f'background: var(--card); --ko: var(--card); overflow: hidden">'
        f'{hero_head}{hero_body}{hero_acts}</section>'
    )
    wait_note = (
        f'<p style="margin: 10px 2px 0; {SMALL}; line-height: 1.5; max-width: 74ch; {MUT}; text-wrap: pretty">'
        f'“Wait until they finish” puts {NEW_VER} in once Merino, Shetland and Madder finish and you aren’t typing. '
        f'You can change how updates are put in under <a href="VersionSettings.dc.html" style="{LINK}; {SMALL}">Version settings</a>.</p>'
    )
    inner = crumb + top_status + hero_card + wait_note + older_link_row()
    return page(
        "Preferences, Version: ready to put in while 3 agents work",
        p,
        pref_shell(p, inner, wide=820, pad=20, side_notice=f"{NEW_VER} ready to put in", side_href="VersionReady.dc.html"),
        mode=mode,
    )

# ------------------------------------------------ 6. VersionSettings (+ Small)
def version_settings_inner(p, small=False, ver=CUR_VER):
    """Shared body of VersionSettings, also used behind the VersionOlder dialog."""
    crumb = crumb_bar(
        p,
        [("General", "PreferencesEasy.dc.html"), ("Version", "")],
        f'<span style="{SMALL}; {MUT}; white-space: nowrap">Nonlinear {ver}</span>',
        small,
    )
    if small:
        crumb = crumb.replace("margin-bottom: 10px", "margin-bottom: 7px")
    first_tag = f'<span style="margin-left: 7px; {SMALL}; font-weight: 500; {MUT}">At first</span>'
    can_happen = (
        f"{CUSTOM_HOST} sees your Mac’s internet address each time Nonlinear looks."
        if small else
        f"{CUSTOM_HOST} sees your Mac’s internet address each time Nonlinear looks. Nothing about you or your work goes along."
    )

    # 1. Look for new versions (In sight, OFF at first, matching SettingCareful)
    opt_never = purpose(
        True,
        f"Never by itself{first_tag}",
        "Only when you press Look now." if small else "Nonlinear looks only when you press Look now.",
    )
    happen_line = f'<p style="margin: {2 if small else 4}px 0 0; {SMALL}; line-height: 1.38; color: var(--ink); text-wrap: pretty">{can_happen}</p>'
    opt_auto = purpose(
        False,
        "Check by itself",
        "Each day, every 6 hours, or Other…" if small else "Each day, every 6 hours, or your own schedule.",
        happen_line,
    )
    if small:
        opt_never = opt_never.replace("padding: 11px 14px 12px", "padding: 7px 10px 8px")
        opt_auto = opt_auto.replace("padding: 11px 14px 12px", "padding: 7px 10px 8px")
        look_choices = f'<div role="radiogroup" aria-label="Look for new versions" style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px">{opt_never}{opt_auto}</div>'
    else:
        look_choices = choose("Look for new versions", opt_never, opt_auto)
    look_reason = (
        "Off at first so Nonlinear talks to nobody until you ask. One press changes this."
        if small else
        "Off at first so Nonlinear talks to nobody on the internet until you ask. One press changes this with no second question."
    )
    look_card = (
        f'<section aria-label="Look for new versions" style="--ko: var(--card); '
        f'padding: {"9px 13px 10px" if small else "14px 16px 14px"}; '
        f'border: 1px solid var(--line); border-radius: 10px; background: var(--card)">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: {1 if small else 3}px">'
        f'<h3 style="margin: 0; font-size: {15 if small else 16}px; font-weight: 700">Look for new versions</h3>'
        f'<button style="{SEC}; height: {26 if small else 28}px; padding: 0 10px; {SMALL}">Look now</button>'
        f'</div>'
        f'<p style="margin: 0 0 {6 if small else 10}px; max-width: 72ch; {SMALL if small else ""}; line-height: 1.4; {MUT}; text-wrap: pretty">'
        f'{look_reason}</p>'
        f'{look_choices}'
        f'</section>'
    )

    # 2. Where new versions come from (In sight — GivesRights, showing Another address + Public key)
    field_h = 30 if small else 36
    addr_field = (
        f'<div style="min-width: 0">'
        f'<span style="display: block; margin-bottom: {3 if small else 4}px; {SMALL}; {B}">Update address</span>'
        f'<div role="textbox" aria-label="Update address" style="box-sizing: border-box; height: {field_h}px; '
        f'padding: {"4px 10px" if small else "7px 11px"}; border: 1px solid var(--line); border-radius: 8px; '
        f'background: var(--card); --ko: var(--card); {MONO}; line-height: 20px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">'
        f'{CUSTOM_ADDR}</div></div>'
    )
    key_field = (
        f'<div style="min-width: 0">'
        f'<span style="display: flex; align-items: center; gap: 1px; margin-bottom: {3 if small else 4}px; {SMALL}; {B}">Public key{info("Public key")}</span>'
        f'<div role="textbox" aria-label="Public key" style="box-sizing: border-box; height: {field_h}px; '
        f'padding: {"4px 10px" if small else "7px 11px"}; border: 1px solid var(--line); border-radius: 8px; '
        f'background: var(--card); --ko: var(--card); {MONO}; line-height: 20px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">'
        f'{CUSTOM_PUBKEY}</div></div>'
    )
    where_note = (
        f'Whoever has that key decides what runs on this Mac. <span style="{MUT}">Must use https; signatures stay on.</span>'
        if small else
        f'Whoever has that key decides what runs on this Mac. <span style="{MUT}">Signatures cannot be turned off, and the address must use https.</span>'
    )
    where_sec = (
        f'<li style="padding: {"9px 13px 10px" if small else "14px 16px 14px"}">'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px">'
        f'<div style="flex: 1; min-width: 180px; line-height: 1.35">'
        f'<span style="font-size: {14 if small else 15}px; font-weight: 700">Where new versions come from</span>'
        f'<span style="margin-left: 8px; {SMALL}; {B}">Changed</span>'
        f'</div>'
        f'{rad(p, "Where new versions come from", "Another address", "This project’s page", "Another address", pad=8 if small else 10)}'
        f'</div>'
        f'<p style="margin: {4 if small else 6}px 0 {6 if small else 10}px; {SMALL}; line-height: 1.4; color: var(--ink); text-wrap: pretty">'
        f'{where_note}</p>'
        f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: {10 if small else 12}px">{addr_field}{key_field}</div>'
        f'</li>'
    )

    # 3 & 4. Folded under More options (2), opened so all four settings can be inspected
    fold_bar = fold(
        p, "More options", 2,
        "Putting a new version in, and backup before an update.",
        open_=True,
        pad=13 if small else 16,
    ).replace("min-height: 43px", "min-height: 32px" if small else "min-height: 38px")

    put_in_sub = (
        f'<span style="color: var(--ink)">Something may look different when you come back.</span>'
        if small else
        f'At first you press, because agents may be at work. <span style="color: var(--ink)">Something may look different when you come back.</span>'
    )
    put_in_row = (
        f'<li style="display: flex; align-items: center; gap: {10 if small else 14}px; '
        f'padding: {"6px 13px 7px 36px" if small else "10px 16px 11px 41px"}; border-top: 1px solid var(--line)">'
        f'<span style="flex: 1; min-width: 0; line-height: 1.35">'
        f'<span style="display: block; {B}">Putting a new version in</span>'
        f'<span style="display: block; {SMALL}; {MUT}">{put_in_sub}</span>'
        f'</span>'
        f'<span style="flex: none">{rad(p, "Putting a new version in", "I press", "I press", "When I quit", "When nobody is at work", pad=7 if small else 9)}</span>'
        f'</li>'
    )
    backup_sub = (
        f'<span style="color: var(--ink)">If the update goes wrong, there is no way back.</span>'
        if small else
        f'On at first, because it is the only way back. <span style="color: var(--ink)">Without one, there is no way back.</span>'
    )
    backup_row = (
        f'<li style="display: flex; align-items: center; gap: {10 if small else 14}px; '
        f'padding: {"6px 13px 7px 36px" if small else "10px 16px 11px 41px"}; border-top: 1px solid var(--line)">'
        f'<span style="flex: 1; min-width: 0; line-height: 1.35">'
        f'<span style="display: block; {B}">Backup before an update</span>'
        f'<span style="display: block; {SMALL}; {MUT}">{backup_sub}</span>'
        f'</span>'
        f'<span style="flex: none">{rad(p, "Backup before an update", "Always first", "Always first", "Go on without one", pad=7 if small else 9)}</span>'
        f'</li>'
    )
    more_sec = f'<li style="border-top: 1px solid var(--line)">{fold_bar}<ul aria-label="More version options" style="{UL}">{put_in_row}{backup_row}</ul></li>'
    second_card = f'<div style="margin-top: {8 if small else 12}px">{card([where_sec, more_sec], "Update source and more options")}</div>'

    return crumb + look_card + second_card + older_link_row(small)

def VersionSettings(small=False):
    """Preferences, Version with its four settings: Look for new versions (in sight, off at first with reason
    and what can happen, one press changes it), Where new versions come from (in sight, showing another address
    and its public key), and Putting a new version in + Backup before an update under More options (opened),
    plus Go back to an older version."""
    p = Page()
    return page(
        "Preferences, Version: all four settings",
        p,
        pref_shell(p, version_settings_inner(p, small=small), small=small, wide=692 if small else 840, pad=18),
        small,
    )

# ------------------------------------------------ 7. VersionOlder (1440 x 900)
# Consistent with 0.3.0 released December 17 and today December 18, 2026.
OLDER_BACKUPS = [
 ("0.2.0", "Before updating to 0.3.0", "December 17 at 5:10 PM", "2.1 GB", "2 new issues, 9 comments and 18 other changes since then aren’t in it."),
 ("0.1.9", "Before updating to 0.2.0", "November 24 at 4:05 PM", "1.9 GB", "19 new issues and 94 comments since then aren’t in it."),
 ("0.1.8", "Before updating to 0.1.9", "November 3 at 8:40 AM", "1.7 GB", "34 new issues and 160 comments since then aren’t in it."),
]

def VersionOlder():
    """Go back to an older version: picking the backup made right before an update,
    saying what happened since then is not in it."""
    p = Page()
    bg = pref_shell(p, version_settings_inner(p, small=False, ver=NEW_VER), wide=840, pad=18)

    def backup_option(ver, label, when, size, missing, on=False, first=False):
        since = (
            f'<span style="display: block; margin-top: 4px; {SMALL}; color: var(--ink); font-weight: 500">{missing}</span>'
            if on else ""
        )
        return (
            f'<div role="radio" aria-checked="{"true" if on else "false"}" tabindex="{0 if on else -1}" '
            f'style="display: flex; align-items: flex-start; gap: 11px; padding: 11px 14px 12px'
            f'{"" if first else "; border-top: 1px solid var(--line)"}'
            f'{"; background: var(--soft); --ko: var(--soft)" if on else ""}">'
            f'<span style="display: flex; padding-top: 2px">{ring(on)}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
            f'<div style="display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap">'
            f'<strong style="font-size: 15px">Nonlinear {ver}</strong>'
            f'<span style="{SMALL}; {MUT}">{label}</span>'
            f'<span style="flex: 1"></span>'
            f'<span style="{SMALL}; {MUT}; {NUM}; white-space: nowrap">{when} · {size}</span></div>'
            f'{since}</div></div>'
        )

    picker = (
        f'<div><span style="display: block; margin-bottom: 6px; {B}">Pick the backup from before the update</span>'
        f'<div role="radiogroup" aria-label="Backups made before an update" style="border: 1px solid var(--line); border-radius: 10px; overflow: hidden">'
        f'{"".join(backup_option(*b, on=(i == 0), first=(i == 0)) for i, b in enumerate(OLDER_BACKUPS))}'
        f'</div></div>'
    )

    def fact_li(ic, text_html, right=""):
        return (
            f'<li style="display: flex; align-items: flex-start; gap: 11px; padding: 6px 0; line-height: 1.45">'
            f'<span style="display: flex; padding-top: 2px; {MUT}">{p.ic(ic, 17)}</span>'
            f'<span style="flex: 1; min-width: 0; {SMALL}">{text_html}</span>{right}</li>'
        )
    facts_box = (
        f'<ul style="{UL}; padding: 8px 14px; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well)">'
        f'{fact_li("undo", "<strong>What happened since the update isn’t in it.</strong> You can look inside the 0.2.0 backup first without changing anything.", f"<a href=\"LookInside.dc.html\" style=\"{LINK}; {SMALL}; align-self: center\">Look inside</a>")}'
        f'{fact_li("check", f"<strong>You can come back to {NEW_VER}.</strong> Nonlinear makes a backup of your board as it is now before switching.")}'
        f'{fact_li("crew", "<strong>3 agents are working now.</strong> Merino, Shetland and Madder finish their current step, and Nonlinear starts again on 0.2.0.")}'
        f'</ul>'
    )

    body = f'<div style="padding: 15px 20px 18px; display: flex; flex-direction: column; gap: 14px">{picker}{facts_box}</div>'
    d = dialog(
        "Go back to an older version",
        640,
        title("Go back to an older version",
              "An older version cannot open a board changed by a newer one. Going back restores both the older app and the backup saved right before that update.")
        + body
        + footer(f"Your {NEW_VER} board is backed up first.", "Cancel", f'<button style="{PRIM}">Go back to 0.2.0</button>'),
    )
    return page("Go back to an older version", p, bg + veil(d, 126))

# ------------------------------------------------ 8. LeaveMac (+ Small, + Dark)
# Items Nonlinear put on this Mac: ticked at first (name, full_place, small_place, count, info_tip)
PUT_ON_MAC = [
 ("Hooks in Claude Code and Codex", "Only Nonlinear’s lines are taken out. Everything else stays byte for byte.", "Only Nonlinear’s lines are removed", "4 lines", ""),
 ("The command non", "~/.local/bin/non", "~/.local/bin/non", "1 link", ""),
 ("Start at login", "Removed from your Mac’s Login Items.", "Removed from Login Items", "1 item", ""),
 ("Nonlinear’s items in the Keychain", "Door keys and saved service keys created by Nonlinear.", "Door keys and saved service keys", "5 items", "Keychain"),
 ("Window places and app settings", "~/Library/Preferences · Window sizes and open tabs.", "~/Library/Preferences", "48 KB", ""),
]
# Owner's work and folders: ALWAYS unticked at first (name, small_name, path, full_desc, small_desc, size)
YOUR_WORK = [
 ("Data folder", "Data folder", "~/Library/Application Support/Nonlinear",
  "All issues, comments, attachments and local backups. Moves to Trash last, after Nonlinear quits.",
  "Issues, comments, attachments and local backups. Moves to Trash last.", "2.1 GB"),
 ("Second backup folder", "Second backup folder", "iCloud Drive › Nonlinear Backups",
  "Your second copy of backups stays safe unless you tick this.",
  "Your off-Mac backups stay safe unless you tick this.", "2.1 GB"),
 ("Added folders for extra AI accounts", "Extra AI account folders", "~/Library/Application Support/Nonlinear/accounts",
  "Sign-ins and old conversations for Claude, account 2 and Codex, account 2.",
  "Sign-ins and old conversations for Claude, account 2 and Codex, account 2.", "1.2 GB"),
]

def LeaveMac(small=False, mode="Light"):
    """Take Nonlinear off this Mac: lists what Nonlinear put on this Mac ticked, with data folder,
    backups, and added folders unticked at first, plus Save everything as files."""
    p = Page()
    crumb = crumb_bar(p, [("General", "PreferencesEasy.dc.html"), ("Take Nonlinear off this Mac", "")], small=small)

    save_first = (
        f'<div style="display: flex; align-items: center; gap: 12px; margin-bottom: {8 if small else 14}px; '
        f'padding: {"7px 12px" if small else "10px 16px"}; border: 1px solid var(--line); border-radius: 10px; '
        f'background: var(--well); --ko: var(--well)">'
        f'{p.ic("folder", 18, "color: var(--acc)")}'
        f'<span style="flex: 1; min-width: 0; {SMALL if small else ""}; line-height: 1.4">'
        f'<strong>Keep a readable copy first.</strong> '
        f'<span style="{MUT}">{"Save issues, docs and files as plain folders first." if small else "Save all issues, comments, docs and attachments as plain folders and Markdown before taking anything off."}</span>'
        f'</span>'
        f'<button style="{SEC}; height: {28 if small else 32}px; padding: 0 12px; {SMALL if small else ""}">Save everything as files…</button>'
        f'</div>'
    )

    pad_r = "8px 14px 9px 16px"
    tick_sz = 16 if small else 17

    def mac_row(i, name, full_place, small_place, count, tip):
        label_html = f'{name}{info(tip)}' if tip else name
        place = small_place if small else full_place
        place_html = f'<span style="{MONO}">{place}</span>' if place.startswith("~") else place
        if small:
            return (
                f'<li style="display: flex; align-items: center; gap: 10px; min-height: 33px; padding: 0 12px 0 14px'
                f'{"" if i == 0 else "; border-top: 1px solid var(--line)"}">'
                f'{realtick(p, True, f"Remove {name}", tick_sz)}'
                f'<span style="flex: 1; min-width: 0; display: flex; align-items: center; gap: 6px; overflow: hidden">'
                f'<span style="display: inline-flex; align-items: center; gap: 1px; flex: none; font-size: 14px; {B}">{label_html}</span>'
                f'<span style="{SMALL}; {MUT}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">· {place_html}</span>'
                f'</span>'
                f'<span style="{SMALL}; {MUT}; {NUM}; white-space: nowrap">{count}</span>'
                f'</li>'
            )
        return (
            f'<li style="display: flex; align-items: center; gap: 11px; padding: {pad_r}'
            f'{"" if i == 0 else "; border-top: 1px solid var(--line)"}">'
            f'{realtick(p, True, f"Remove {name}", tick_sz)}'
            f'<span style="flex: 1; min-width: 0; line-height: 1.35">'
            f'<span style="display: flex; align-items: center; gap: 1px; font-size: 14.5px; {B}">{label_html}</span>'
            f'<span style="display: block; {SMALL}; {MUT}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{place_html}</span>'
            f'</span>'
            f'<span style="{SMALL}; {MUT}; {NUM}; white-space: nowrap">{count}</span>'
            f'</li>'
        )

    def work_row(i, name, small_name, path_t, full_desc, small_desc, size):
        shown_name = small_name if small else name
        desc = small_desc if small else full_desc
        return (
            f'<li style="display: flex; align-items: center; gap: 11px; padding: {"6px 12px 7px 14px" if small else "9px 14px 10px 16px"}'
            f'{"" if i == 0 else "; border-top: 1px solid var(--line)"}">'
            f'{realtick(p, False, f"Move {name} to Trash", tick_sz)}'
            f'<span style="flex: 1; min-width: 0; line-height: 1.36">'
            f'<span style="display: flex; align-items: baseline; gap: 7px; overflow: hidden">'
            f'<span style="flex: none; font-size: {14 if small else 14.5}px; {B}">{shown_name}</span>'
            f'<span style="{MONO}; {MUT}; font-weight: 400; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{path_t}</span>'
            f'</span>'
            f'<span style="display: block; {SMALL}; {MUT}; text-wrap: pretty">{desc}</span>'
            f'</span>'
            f'<span style="{SMALL}; {B}; {NUM}; white-space: nowrap">{size}</span>'
            f'</li>'
        )

    h1 = (
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin: 0 0 {5 if small else 6}px">'
        f'<h3 style="margin: 0; font-size: {14 if small else 15}px; font-weight: 700">What Nonlinear put on this Mac</h3>'
        f'<span style="{SMALL}; {MUT}">Ticked · Nonlinear made these itself</span></div>'
    )
    card1 = card([mac_row(i, *r) for i, r in enumerate(PUT_ON_MAC)], "What Nonlinear put on this Mac")

    h2 = (
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin: {9 if small else 16}px 0 {5 if small else 6}px">'
        f'<h3 style="margin: 0; font-size: {14 if small else 15}px; font-weight: 700">Your work and folders</h3>'
        f'<span style="{SMALL}; {B}">Unticked at first · Moves to Mac’s Trash only if ticked</span></div>'
    )
    card2 = card([work_row(i, *r) for i, r in enumerate(YOUR_WORK)], "Your work and folders")

    active_note = (
        f'<p style="margin: {7 if small else 10}px 2px 0; {SMALL}; line-height: 1.44; {MUT}">'
        f'<strong>Still running:</strong> '
        f'{"Merino, Shetland and Madder, plus " if not small else "3 agents and "}'
        f'<a href="HowItGets.dc.html" style="{LINK}; {SMALL}">Your Cloudflare account</a>. '
        f'{"Ticked folders move to Trash, never deleted for good." if small else "Nothing is deleted for good; ticked folders go to the Mac’s Trash and are gone only when you empty it."}</p>'
    )
    bar = (
        f'<div style="display: flex; align-items: center; gap: 10px; margin-top: {9 if small else 14}px; '
        f'padding-top: {8 if small else 12}px; border-top: 1px solid var(--line)">'
        f'<span style="flex: 1; min-width: 0; {SMALL}; {MUT}">'
        f'{"5 items ticked. Your work stays." if small else "5 items ticked. Your data, backups and added folders stay. Drag Nonlinear from Applications to Trash afterwards."}'
        f'</span>'
        f'<a href="PreferencesEasy.dc.html" style="{SEC}; {"height: 30px" if small else ""}">Cancel</a>'
        f'<button style="{PRIM}; {"height: 30px" if small else ""}">Take these back</button>'
        f'</div>'
    )
    inner = crumb + save_first + h1 + card1 + h2 + card2 + active_note + bar
    return page(
        "Take Nonlinear off this Mac",
        p,
        pref_shell(p, inner, small=small, wide=696 if small else 840, pad=16),
        small,
        extra_css=TICKS,
        mode=mode,
    )

# ------------------------------------------------ 9. ReportTrouble (1440 x 900)
# Fixed non-personal preview text: NO account name, NO file path, NO certificate name.
REPORT_PREVIEW = (
    "Nonlinear: 0.2.0 (signed copy)\n"
    "macOS: 26.4\n"
    "Chip: Apple silicon\n"
    "Programs found: claude 2.1.4, codex 0.149.0, git 2.49.0\n"
    "Issues: 100 to 1,000\n"
    "Recent troubles (kinds only):\n"
    "  2026-12-18 14:10  backup.disk_not_found\n"
    "  2026-12-16 09:42  update.no_internet\n"
    "  2026-12-14 18:05  hook.timed_out"
)
OPTIONAL_LOGS = [
 ("Error texts", "Messages from programs or macOS. May include folder names."),
 ("Last 40 lines of the log", "Keys and sign-ins are taken out first. Pick Other… for another length."),
 ("Issue titles in recent troubles", "Only titles from the troubles listed below."),
 ("Exact counts", "Exact counts of issues, projects and accounts instead of ranges."),
]

def ReportTrouble():
    """Report trouble: fixed non-personal facts, unticked checkboxes for optional logs,
    preview of the exact text, Copy, and Open page."""
    p = Page()
    crumb = crumb_bar(p, [("General", "PreferencesEasy.dc.html"), ("Report trouble", "")])
    lead = (
        f'<p style="margin: 0 0 14px; font-size: 15px; line-height: 1.5; max-width: 78ch; {MUT}; text-wrap: pretty">'
        f'Nothing is sent by itself. Check every word below, copy it, and paste it yourself if you open the page.</p>'
    )

    fixed_row = (
        f'<li style="display: flex; align-items: flex-start; gap: 12px; padding: 12px 16px 13px">'
        f'<span style="display: flex; padding-top: 2px; color: var(--done)">{p.ic("seal", 19)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.45">'
        f'<span style="display: block; font-size: 15px; font-weight: 700">What is always in it</span>'
        f'<span style="display: block; {SMALL}; {MUT}; max-width: 74ch; text-wrap: pretty">'
        f'Nothing about you or your work: app version, macOS version, chip, program versions, rough issue count, and kinds of recent troubles.</span>'
        f'</div></li>'
    )
    def opt_check(name, sub):
        return (
            f'<label style="display: flex; align-items: flex-start; gap: 10px; padding: 6px 8px; border-radius: 7px">'
            f'<span style="display: flex; padding-top: 2px">{realtick(p, False, "", 16)}</span>'
            f'<span style="flex: 1; min-width: 0; line-height: 1.38">'
            f'<span style="display: block; {B}">{name}</span>'
            f'<span style="display: block; {SMALL}; {MUT}">{sub}</span>'
            f'</span></label>'
        )
    opt_row = (
        f'<li style="padding: 12px 16px 13px; border-top: 1px solid var(--line)">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: 6px">'
        f'<span style="font-size: 14px; font-weight: 700">What you can add</span>'
        f'<span style="{SMALL}; color: var(--ink); font-weight: 500">Everybody can read what stands on that page. Off again next time.</span>'
        f'</div>'
        f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 4px 14px; margin: 0 -8px">'
        f'{"".join(opt_check(*o) for o in OPTIONAL_LOGS)}</div>'
        f'</li>'
    )
    choices_card = card([fixed_row, opt_row], "What goes into the report")

    preview_head = (
        f'<div style="display: flex; align-items: center; gap: 10px; padding: 9px 16px; '
        f'border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'<h3 style="margin: 0; font-size: 14px; font-weight: 700">Exact text that will be copied</h3>'
        f'<span style="flex: 1"></span>'
        f'<span style="{SMALL}; {MUT}; {NUM}">9 lines · Nothing personal included</span>'
        f'</div>'
    )
    preview_pre = (
        f'<pre style="margin: 0; padding: 13px 16px; {MONO}; font-size: 13.5px; line-height: 1.55; '
        f'white-space: pre-wrap; color: var(--ink)">{REPORT_PREVIEW}</pre>'
    )
    preview_acts = (
        f'<div style="display: flex; align-items: center; gap: 10px; padding: 11px 16px; '
        f'border-top: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'<span style="flex: 1; min-width: 0; {SMALL}; {MUT}">Opening the page carries no text in its address. Paste the copied text yourself.</span>'
        f'<button style="{PRIM}; height: 34px; padding: 0 16px">Copy</button>'
        f'<a role="link" tabindex="0" style="{SEC}; height: 34px; padding: 0 14px">{p.ic("link", 15, MUT)}Open page</a>'
        f'</div>'
    )
    preview_card = (
        f'<section aria-label="Preview of the exact text" style="margin-top: 14px; border: 1.5px solid var(--acc); '
        f'border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'{preview_head}{preview_pre}{preview_acts}</section>'
    )

    sec_note = (
        f'<p style="margin: 12px 2px 0; {SMALL}; line-height: 1.5; {MUT}">'
        f'<strong>Found a security hole?</strong> Don’t post it on the public page. '
        f'Use private reporting on the repository’s Security tab instead.</p>'
    )
    where_row = (
        f'<div style="margin-top: 10px; display: flex; align-items: center; gap: 12px; padding: 10px 16px; '
        f'border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<span style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<span style="{B}">Where “Open page” goes</span> '
        f'<span style="{SMALL}; {MUT}">· This project’s page on GitHub (or copy only)</span></span>'
        f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Change…</button>'
        f'</div>'
    )
    inner = crumb + lead + choices_card + preview_card + where_row + sec_note
    return page("Report trouble", p, pref_shell(p, inner, wide=840, pad=20), extra_css=TICKS)

# ------------------------------------------------ Export rows for build.py (set release)
RL = [
 [("DiskImage", "Disk image: drag Nonlinear into Applications", DiskImage, False),
  ("AppWrongPlace", "Opened from the wrong place", AppWrongPlace, False),
  ("VersionNew", "Preferences, Version: a new version is available", VersionNew, False),
  ("VersionNewDark", "Preferences, Version: a new version is available, dark", lambda: VersionNew("Dark"), False),
  ("VersionDownloading", "Preferences, Version: downloading an update", VersionDownloading, False),
  ("VersionReady", "Preferences, Version: ready to put in while 3 agents work", VersionReady, False),
  ("VersionReadyDark", "Preferences, Version: ready to put in while 3 agents work, dark", lambda: VersionReady("Dark"), False)],
 [("VersionSettings", "Preferences, Version: all four settings", VersionSettings, False),
  ("VersionSettingsSmall", "Preferences, Version: all four settings, small window", lambda: VersionSettings(True), True),
  ("VersionOlder", "Go back to an older version", VersionOlder, False),
  ("LeaveMac", "Take Nonlinear off this Mac", LeaveMac, False),
  ("LeaveMacDark", "Take Nonlinear off this Mac, dark", lambda: LeaveMac(mode="Dark"), False),
  ("LeaveMacSmall", "Take Nonlinear off this Mac, small window", lambda: LeaveMac(True), True),
  ("ReportTrouble", "Report trouble", ReportTrouble, False)],
]
RL = [[(name, title_, _release_told(draw), small) for name, title_, draw, small in row] for row in RL]
