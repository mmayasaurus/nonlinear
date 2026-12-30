"""Missing screens of "Where work is saved" and "Where it runs" (set saved):
another folder with a network drive, cloud app folder refusal and disk away at start;
backups at another place (locked), the recovery page, coming back on a new Mac;
the copy in a database (up to date, behind, full) and changes that come back with a refused wish;
Supabase asleep after a week; month's allowance nearly used; the phone after a move;
a project with a way of its own; what hangs on the makers; "This project lives with Tomas now";
a lent model on both sides; the home on a server (how it is, moving there, its settings);
and four guided ways that fail side by side."""
from kit import *
import phone
import settings_list  # registers earlier INFO entries in order
from accounts import MONO, QUIET
from accounts_more import AWAY, LINK, gauge, thumb
from chats import SMALL, UL, purpose
from daily import DOWN, page, pick
from gets_there import CF_ADDR, SRV_ADDR, WAYS, extlink, five_lines, pill, rad
from keys import NUM
from needs_you import TICKS, realtick
from places import BILL, DRIVE, FREE_GB, MAC, R2, USED_GB, select
from profiles import pic
from release import nl_icon
from rest import saved
from routing import B, INFO, card, changed, column, far, flip, fold, info, intro, named, told
from screens import MUT
from settings_list import _fold_row, settings_frame
from teams import write
from together import face, faces
from walks import prog_pill, stuck_pill

# Today is Friday, December 18, 2026. All dates follow that calendar.
SB_ADDR = "xyzboard.supabase.example"
COPY_ADDR = "board-copy.supabase.example"
TOMAS_ADDR = "tomas-home.example.net"
HOME_ADDR = "home-box.example.net"
R2_BUCKET = "r2.example.com/nonlinear-backups"
SIGN_FP = "4a9f:12c8:7e03:b154"
SERVER_WAY = next(w for w in WAYS if w[0] == "server")
RED_PRIM = PRIM.replace("var(--acc)", "var(--stuck)").replace("var(--onacc)", "var(--panel)")

SAVED_INFO = {
 "Write-ahead log": "How SQLite lets agents and the window read while one writes, without getting in each other’s way. SQLite’s makers say it does not work safely over a network drive.",
 "Signing key": "A key that stays only in this Mac’s Keychain. Each backup is signed with it, so a new Mac refuses any backup that somebody else made.",
 "Session pooler": "Supabase’s shared database address. It works on every Mac’s internet connection, unlike the direct address which needs the newer kind of internet address.",
 "Schema": "A named corner of your database (nonlinear) so Nonlinear’s tables stay separate from your other tables.",
 "Database wishes": "A table in your database copy. When another program writes a row there, Nonlinear checks what stood there before and whether that key’s rights allow the change.",
 "Home number": "A number that goes up each time the home moves to another computer. Lower numbers are refused, so an old backup can never wake up as the home.",
 "Tailnet": "Your private Tailscale network of Macs and phones. Only devices signed in to the same network can reach it.",
 "Update public key": "The public half of a signing key. It checks that an update really came from whoever holds the private half, and never lets anybody sign one.",
}
assert all(len(t) <= 240 for t in SAVED_INFO.values()), [k for k, t in SAVED_INFO.items() if len(t) > 240]

def _saved_told(draw):
    """Adds this file's tooltip entries only while drawing, keeping every other file's numbering untouched."""
    def run():
        added = [k for k in SAVED_INFO if k not in INFO]
        INFO.update({k: SAVED_INFO[k] for k in added})
        try:
            return draw()
        finally:
            for k in added:
                del INFO[k]
    return newest(told(run))

# ------------------------------------------------ Shared helpers
def sub_settings_frame(p, area, active, trail, body, right="", small=False, show_thumb=None, main_thumb=None, scroll_up=0):
    """Uses the approved settings_frame with a calm breadcrumb in the header bar."""
    leaf = trail[-1][0]
    html = settings_frame(
        p, area, active, leaf, body, right=right, small=small,
        scroll_up=scroll_up, show_thumb=show_thumb, main_thumb=main_thumb,
    )
    if len(trail) == 1:
        return html
    chev = f'<span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span>'
    fs = 15 if small else 16
    bits = []
    for label, href in trail[:-1]:
        if href:
            bits.append(f'<a href="{href}" style="font-size: {fs}px; font-weight: 500; {MUT}; white-space: nowrap">{label}</a>')
        else:
            bits.append(f'<span style="font-size: {fs}px; font-weight: 500; {MUT}; white-space: nowrap">{label}</span>')
    prefix = chev.join(bits) + chev
    return html.replace("<h1 ", prefix + "<h1 ", 1)

def sec_head(title_t, right="", top=14, small=False):
    return (
        f'<div style="display: flex; align-items: baseline; gap: 10px; margin: {top}px 0 {5 if small else 7}px">'
        f'<h2 style="margin: 0; font-size: {14 if small else 15}px; font-weight: 700">{title_t}</h2>'
        f'<span style="flex: 1"></span>{right}</div>'
    )

def quiet_bar(p, ic, text_html, right_html="", tone="well", col="--acc", pad="10px 15px"):
    bg = f"background: var(--{tone}); --ko: var(--{tone})"
    border = "border: 1px solid var(--acc)" if tone == "soft" else "border: 1px solid var(--line)"
    return (
        f'<div role="note" style="display: flex; align-items: center; gap: 12px; padding: {pad}; {border}; border-radius: 10px; {bg}">'
        f'<span style="display: flex; flex: none; color: var({col})">{p.ic(ic, 18)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.45">{text_html}</div>'
        f'{right_html}</div>'
    )

def num_badge(n):
    return (
        f'<span aria-hidden="true" style="flex: none; width: 21px; height: 21px; margin-top: 1px; '
        f'display: grid; place-items: center; border-radius: 11px; background: var(--well); --ko: var(--well); '
        f'box-shadow: 0 0 0 1px var(--line); {SMALL}; {B}">{n}</span>'
    )

# ------------------------------------------------ 1. DataFolderDrive: another folder with a network drive
def DataFolderDrive():
    """Preferences > Where work is saved > Where Nonlinear's data lies:
    network drive picked, SQLite write-ahead log fact, safer choices offered, and Use it anyway."""
    p = Page()
    now_card = card([
        f'<li style="display: flex; align-items: center; gap: 13px; padding: 12px 16px">'
        f'<span style="display: flex; {MUT}">{p.ic("mac", 21)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.42">'
        f'<div style="display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap">'
        f'<span style="font-size: 15px; font-weight: 700">Now on this Mac</span>'
        f'<span style="{MONO}; {MUT}">~/Library/Application Support/Nonlinear</span></div>'
        f'<span style="display: block; {SMALL}; {MUT}">2.1 GB · Nothing written during a move is lost. Your old folder stays until you say so.</span>'
        f'</div></li>',
    ], "Current data folder")

    picked = (
        f'<div style="margin-top: 16px">'
        f'<span style="display: block; margin-bottom: 6px; font-size: 14px; font-weight: 700">Chosen folder</span>'
        f'<div style="display: flex; align-items: center; gap: 9px">'
        f'<div role="textbox" aria-label="Chosen data folder" style="flex: 1; min-width: 0; display: flex; align-items: center; gap: 9px; '
        f'box-sizing: border-box; height: 40px; padding: 0 13px; border: 1.5px solid var(--prog); border-radius: 8px; '
        f'background: var(--card); --ko: var(--card)">'
        f'{p.ic("folder", 17, "color: var(--prog)")}'
        f'<span style="flex: 1; min-width: 0; {MONO}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">/Volumes/StudioDrive/Nonlinear</span>'
        f'{prog_pill("Network drive")}'
        f'</div>'
        f'<button style="{PRIM}; height: 40px">Choose another…</button>'
        f'</div></div>'
    )

    def alt_row(ic, heading, sub, btn_label, href, first=False):
        return (
            f'<li style="display: flex; align-items: center; gap: 12px; padding: 11px 14px 12px 16px'
            f'{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'<span style="display: flex; color: var(--acc)">{p.ic(ic, 19)}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
            f'<span style="display: block; {B}">{heading}</span>'
            f'<span style="display: block; {SMALL}; {MUT}; max-width: 64ch; text-wrap: pretty">{sub}</span>'
            f'</div>'
            f'<a href="{href}" style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">{btn_label}</a></li>'
        )

    fact_card = (
        f'<section role="alert" aria-label="This folder is on a network drive" style="margin-top: 14px; '
        f'border: 1.5px solid var(--prog); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'<div style="display: flex; align-items: flex-start; gap: 12px; padding: 14px 16px 13px; background: var(--well); --ko: var(--well)">'
        f'<span style="display: flex; padding-top: 2px; color: var(--prog)">{p.ic("flag", 19)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.48">'
        f'<h3 style="margin: 0; font-size: 16px; font-weight: 700">This folder is on a network drive</h3>'
        f'<p style="margin: 5px 0 0; max-width: 72ch; text-wrap: pretty">'
        f'SQLite’s makers say its {named("write-ahead log", "Write-ahead log")} does not work over a network drive, '
        f'and Nonlinear needs it so agents and the window can work together. Putting the running database there can break it.</p>'
        f'<p style="margin: 6px 0 0; display: flex; align-items: center; gap: 10px; {SMALL}; {MUT}">'
        f'{extlink(p, "Read SQLite’s note")}<span>Checked December 18</span></p>'
        f'</div></div>'
        f'<div style="padding: 12px 16px 14px">'
        f'<h4 style="margin: 0 0 8px; font-size: 14px; font-weight: 700">What works safely on StudioDrive instead</h4>'
        + card([
            alt_row("folder", "Keep backups on StudioDrive", "Your board stays fast on this Mac, and every hourly backup copies safely to StudioDrive.", "Set up backups…", "BackupsLocked.dc.html", True),
            alt_row("link", "Run the home on that server instead", "Keeps the database on StudioDrive’s own computer, with no network drive in between.", "Move home to a server…", "ServerHomeMove.dc.html"),
        ], "Safer ways to use this drive")
        + f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; margin-top: 14px; padding-top: 13px; border-top: 1px solid var(--line)">'
        f'<button style="{SEC}; height: 34px; padding: 0 14px">Use it anyway</button>'
        f'<span style="{SMALL}; color: var(--ink); font-weight: 500">It can break the database.</span>'
        f'<span style="flex: 1"></span>'
        f'<a href="Places.dc.html" style="{QUIET}">Cancel</a>'
        f'</div></div></section>'
    )

    foot = (
        f'<p style="margin: 12px 2px 0; {SMALL}; line-height: 1.5; max-width: 76ch; {MUT}; text-wrap: pretty">'
        f'A second disk plugged into this Mac works well. If that disk is away when Nonlinear opens, '
        f'Nonlinear waits for it instead of starting an empty board. Folders synced by a cloud app can break while writing, so they hold backups or finished files instead.</p>'
    )

    body = sub_settings_frame(
        p, "prefs", "saved",
        [("Where work is saved", "Places.dc.html"), ("Where Nonlinear’s data lies", "")],
        column(now_card + picked + fact_card + foot, wide=840, pad=20),
        right=saved(p),
    )
    return page("Another folder: a network drive", p, body)

# ------------------------------------------------ 2. DataFolderCloud: cloud app folder & disk away at start
def DataFolderCloud():
    """Two side-by-side states from Task 10: choosing a folder of a cloud app (refused as a fact,
    with backups and files offered instead), and the disk isn't there when Nonlinear starts."""
    p = Page()

    # Left: Cloud app folder refusal inside Preferences dialog/card
    cloud_path = (
        f'<div style="display: flex; align-items: center; gap: 9px; padding: 9px 12px; '
        f'border: 1.5px solid var(--stuck); border-radius: 8px; background: var(--card); --ko: var(--card)">'
        f'{p.ic("cloud", 17, "color: var(--stuck)")}'
        f'<span style="flex: 1; min-width: 0; {MONO}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">iCloud Drive / Nonlinear</span>'
        f'{stuck_pill("Synced folder")}</div>'
    )
    cloud_fact = (
        f'<div role="alert" style="margin-top: 12px; padding: 14px 16px; border: 1px solid var(--line); '
        f'border-radius: 10px; background: var(--well); --ko: var(--well); line-height: 1.5">'
        f'<div style="display: flex; align-items: center; gap: 9px; margin-bottom: 6px">'
        f'{p.st("stuck", 19)}<h3 style="margin: 0; font-size: 16px; font-weight: 700">This folder can’t hold the running database</h3></div>'
        f'<p style="margin: 0; max-width: 58ch; text-wrap: pretty">'
        f'SQLite’s makers say a copy made in the middle of a change can be broken. '
        f'iCloud Drive, Google Drive, Dropbox, OneDrive and Box sync files while Nonlinear writes, so the running database never lies in one.</p>'
        f'<p style="margin: 8px 0 0; {SMALL}; {MUT}; text-wrap: pretty">'
        f'Git’s own page also warns against keeping a git repository inside a synced cloud folder.</p>'
        f'</div>'
    )
    offer_row = lambda ic, t, sub, btn, href, first=False: (
        f'<li style="display: flex; align-items: center; gap: 11px; padding: 11px 14px'
        f'{"" if first else "; border-top: 1px solid var(--line)"}">'
        f'<span style="display: flex; color: var(--acc)">{p.ic(ic, 18)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<span style="display: block; {B}">{t}</span>'
        f'<span style="display: block; {SMALL}; {MUT}">{sub}</span></div>'
        f'<a href="{href}" style="{SEC}; height: 30px; padding: 0 10px; {SMALL}">{btn}</a></li>'
    )
    cloud_offers = (
        f'<h4 style="margin: 16px 0 7px; font-size: 14px; font-weight: 700">Use iCloud Drive safely instead</h4>'
        + card([
            offer_row("seal", "Keep backups in iCloud Drive", "Checked copies go there every hour, never mid-write.", "Set up backups…", "BackupsLocked.dc.html", True),
            offer_row("file", "Save finished files there", "Agents’ files and documents go to iCloud Drive, while the board stays on this Mac.", "Choose a files folder…", "Places.dc.html"),
        ], "Safe ways to use iCloud Drive")
    )
    left_win = (
        f'<section aria-label="Folder of a cloud app" style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10px">'
        f'<h2 style="margin: 0; padding: 0 2px; font-size: 16px; font-weight: 700">1. Choosing a folder of a cloud app</h2>'
        f'<div style="flex: 1; border: 1px solid var(--line); border-radius: 12px; background: var(--panel); --ko: var(--panel); '
        f'display: flex; flex-direction: column; overflow: hidden">'
        f'<div style="padding: 13px 20px; border-bottom: 1px solid var(--line); display: flex; align-items: center; justify-content: space-between">'
        f'<span style="font-size: 15px; font-weight: 700">Where Nonlinear’s data lies</span>'
        f'<span style="{SMALL}; {MUT}">Preferences</span></div>'
        f'<div style="flex: 1; padding: 20px 22px 18px; display: flex; flex-direction: column">'
        f'{cloud_path}{cloud_fact}{cloud_offers}'
        f'<div style="margin-top: 22px; padding-top: 16px; border-top: 1px solid var(--line); display: flex; align-items: center; gap: 10px">'
        f'<button style="{PRIM}">Choose another folder…</button>'
        f'<button style="{QUIET}">Cancel</button>'
        f'</div></div></div></section>'
    )

    # Right: The disk isn't there at the start (standalone start-refused window, same hand as StoppedMissing in rest.py)
    step_li = lambda n, t: (
        f'<li style="display: flex; align-items: center; gap: 11px">'
        f'{num_badge(n)}<span style="font-size: 15px; line-height: 1.45">{t}</span></li>'
    )
    right_win = (
        f'<section aria-label="Disk isn’t there at the start" style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10px">'
        f'<h2 style="margin: 0; padding: 0 2px; font-size: 16px; font-weight: 700">2. When the disk isn’t there at the start</h2>'
        f'<div style="flex: 1; border: 1px solid var(--line); border-radius: 12px; background: var(--panel); --ko: var(--panel); '
        f'display: flex; flex-direction: column; justify-content: center; padding: 34px 44px">'
        f'<div style="max-width: 520px">'
        f'<span style="display: flex; margin: 0 0 16px -4px">{MARK.replace(chr(34) + "24" + chr(34), chr(34) + "38" + chr(34))}</span>'
        f'<h3 style="margin: 0; font-size: 25px; line-height: 1.2; font-weight: 700">Connect the disk “Work”</h3>'
        f'<p style="margin: 10px 0 0; font-size: 15px; line-height: 1.55; text-wrap: pretty">'
        f'Nonlinear’s data folder lives on the disk “Work” (<span style="{MONO}">/Volumes/Work/Nonlinear</span>), '
        f'and that disk isn’t connected right now.</p>'
        f'<div role="status" style="margin-top: 14px; padding: 11px 14px; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well); display: flex; align-items: center; gap: 10px">'
        f'{p.st("done", 18)}<span style="font-weight: 600">Nonlinear has changed nothing and started no empty board.</span></div>'
        f'<ol style="{UL}; margin-top: 18px; display: flex; flex-direction: column; gap: 9px">'
        f'{step_li(1, "Connect the disk “Work” to this Mac.")}'
        f'{step_li(2, "Press <strong>Try again</strong>.")}'
        f'</ol>'
        f'<div style="margin-top: 22px; display: flex; align-items: center; gap: 9px">'
        f'<button style="{PRIM}; height: 36px; padding: 0 16px">Try again</button>'
        f'<button style="{SEC}; height: 36px">Quit</button>'
        f'</div>'
        f'<p style="margin: 22px 0 0; padding-top: 14px; border-top: 1px solid var(--line); {SMALL}; line-height: 1.5; {MUT}">'
        f'Your agents can keep working locally until Nonlinear opens again.<br>'
        f'Is the disk lost or broken? <a href="NewMacRestore.dc.html" style="{LINK}; {SMALL}">Restore from a backup…</a></p>'
        f'</div></div></section>'
    )

    head = (
        f'<header><h1 style="margin: 0; font-size: 22px; line-height: 1.2; font-weight: 700">Another folder: cloud app folder, and disk away at start</h1>'
        f'<p style="margin: 4px 0 0; font-size: 15px; {MUT}">Cloud-synced folders can break a live database; a missing disk never starts an empty board.</p></header>'
    )
    sheet = f'<main style="flex: 1; min-height: 0; display: flex; flex-direction: column; justify-content: center; gap: 22px">{head}<div style="display: flex; align-items: stretch; gap: 22px">{left_win}{right_win}</div></main>'
    return wrap(
        "Another folder: cloud app folder and disk away at start",
        sheet, p, 1440, 900,
        "box-sizing: border-box; height: 100vh; overflow: hidden; padding: 34px 36px; display: flex; flex-direction: column",
    )

# ------------------------------------------------ 3. BackupsLocked (+ Small, + Dark)
def backups_locked_body(p, small=False):
    """Preferences > Backups with locked backups at Cloudflare R2, Free/billing gauge,
    lock choice in sight, and More options (opened on desktop, folded on small)."""
    pad_row = "9px 12px 10px 14px" if small else "12px 14px 13px 16px"

    status_strip = (
        f'<div style="display: flex; align-items: center; gap: 11px; margin-bottom: {10 if small else 14}px; '
        f'padding: {"8px 12px" if small else "10px 15px"}; border: 1px solid var(--line); border-radius: 10px; '
        f'background: var(--well); --ko: var(--well)">'
        f'{p.st("done", 20)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
        f'<strong style="font-size: {14 if small else 15}px">Backups are working.</strong> '
        f'<span style="{SMALL if small else ""}; {MUT}; {NUM}">Last backup #412, today at 2:10 PM.</span></div>'
        f'<button style="{SEC}; height: {28 if small else 32}px; padding: 0 11px; {SMALL if small else ""}">Back up now</button>'
        f'<a href="LookInside.dc.html" style="{SEC}; height: {28 if small else 32}px; padding: 0 11px; {SMALL if small else ""}">{"Look inside…" if small else "Look inside a backup…"}</a>'
        f'</div>'
    )

    def simple_row(mark, name, sub, right_html, first=False):
        return (
            f'<li style="display: flex; align-items: center; gap: 12px; padding: {pad_row}'
            f'{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'<span style="display: flex; flex: none">{mark}</span>'
            f'<span style="flex: 1; min-width: 0; line-height: 1.38">'
            f'<span style="display: block; font-size: {14 if small else 15}px; font-weight: 700">{name}</span>'
            f'<span style="display: block; {SMALL}; {MUT}">{sub}</span></span>'
            f'{right_html}</li>'
        )

    r2_pct = round(USED_GB / FREE_GB * 100)
    r2_acts = (
        f'<div style="display: flex; align-items: center; gap: 7px; flex: none">'
        f'<a href="RecoveryPage.dc.html" style="{SEC}; height: {28 if small else 30}px; padding: 0 10px; {SMALL}">Recovery page…</a>'
        f'<button style="{QUIET}; height: {28 if small else 30}px; {SMALL}">Stop</button></div>'
    )
    r2_row = (
        f'<li style="padding: {pad_row}; border-top: 1px solid var(--line); background: var(--soft); --ko: var(--soft)">'
        f'<div style="display: flex; align-items: flex-start; gap: 12px">'
        f'<span style="display: flex; padding-top: 2px">{p.st("done", 19)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<div style="display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px">'
        f'<span style="font-size: {14 if small else 15}px; font-weight: 700">{R2}</span>'
        f'{pill("Locked", "acc", "height: 21px; padding: 0 8px")}'
        f'<span style="{SMALL}; {MUT}; {NUM}">Backup #412 arrived today at 2:10 PM</span></div>'
        f'<p style="margin: 3px 0 0; {SMALL}; color: var(--ink); max-width: 68ch; text-wrap: pretty">'
        f'<strong>Without your recovery page nobody can open them, you neither.</strong> '
        f'Signed on this Mac with your signing key.{info("Signing key")}</p>'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; margin-top: {6 if small else 8}px">'
        f'<span style="display: inline-flex; align-items: center; gap: 7px; {SMALL}; {NUM}">'
        f'{gauge(r2_pct, "68px")}<strong>{USED_GB} of {FREE_GB} free GB used</strong></span>'
        f'<span style="{SMALL}; color: var(--ink)">{BILL}</span>'
        f'</div>'
        f'</div>{r2_acts}</div></li>'
    )

    places_card = card([
        simple_row(p.st("done", 18), "On this Mac", "78 backups · 3.4 GB · Oldest from October 31", f'<button style="{QUIET}; height: 28px; {SMALL}">Show in Finder</button>', True),
        simple_row(p.st("done", 18), "In iCloud Drive", "Second folder · Backup #412 from today at 2:10 PM · Not locked", f'<button style="{QUIET}; height: 28px; {SMALL}">Choose another…</button>'),
        r2_row,
    ], "Where backups are kept")

    # Lock setting in sight (rights)
    lock_row = (
        f'<div style="margin-top: {9 if small else 12}px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; '
        f'padding: {"9px 13px" if small else "11px 16px"}; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<div style="flex: 1; min-width: 220px; line-height: 1.38">'
        f'<span style="display: block; {B}">Lock backups at {R2}</span>'
        f'<span style="display: block; {SMALL}; {MUT}">Not locked: whoever has that place can read your whole board.</span>'
        f'</div>'
        f'{rad(p, "Lock backups at Cloudflare R2", "Locked", "Locked", "Not locked", pad=9 if small else 11)}'
        f'</div>'
    )

    # Folded More options: opened on desktop so "For good", "Other…", "All of them" are in sight; folded on Small
    if small:
        more_card = (
            f'<div style="margin-top: 9px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
            f'{_fold_row(p, "More options", 2, "Keep at Cloudflare R2 (For good), and thinning on this Mac.", pad=14, small=True)}</div>'
        )
    else:
        fold_bar = fold(p, "More options", 2, "How long backups stay. You don’t need these.", open_=True, pad=16).replace("min-height: 43px", "min-height: 38px")
        r_keep_r2 = (
            f'<li style="display: flex; align-items: center; gap: 14px; padding: 10px 16px 11px 41px; border-top: 1px solid var(--line)">'
            f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
            f'<span style="display: block; {B}">How long backups stay at {R2}</span>'
            f'<span style="display: block; {SMALL}; {MUT}">For good fills it up. Nonlinear removes nothing there until you pick a limit.</span></div>'
            f'{rad(p, "How long backups stay at Cloudflare R2", "For good", "For good", "30 days", "1 year", "Other…", pad=9)}</li>'
        )
        r_keep_local = (
            f'<li style="display: flex; align-items: center; gap: 14px; padding: 10px 16px 11px 41px; border-top: 1px solid var(--line)">'
            f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
            f'<span style="display: block; {B}">On this Mac and second folder</span>'
            f'<span style="display: block; {SMALL}; {MUT}">24 hourly, 30 daily and 12 monthly stay at first.</span></div>'
            f'{rad(p, "How many local backups stay", "24 / 30 / 12", "24 / 30 / 12", "All of them", "Other…", pad=9)}</li>'
        )
        more_card = (
            f'<div style="margin-top: 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">'
            f'{fold_bar}<ul aria-label="Backup retention" style="{UL}">{r_keep_r2}{r_keep_local}</ul></div>'
        )

    # Compact recent backups footer list
    def bk_row(num, when, where, first=False):
        return (
            f'<li style="display: flex; align-items: center; gap: 10px; min-height: {34 if small else 38}px; '
            f'padding: 0 {14 if small else 16}px{"" if first else "; border-top: 1px solid var(--line)"}; {SMALL}">'
            f'{p.ic("away", 15, MUT)}'
            f'<span style="font-weight: 600; {NUM}">#{num}</span>'
            f'<span style="flex: 1; min-width: 0">{when} <span style="{MUT}">· {where}</span></span>'
            f'<a href="LookInside.dc.html" style="{LINK}; {SMALL}">Look inside</a></li>'
        )
    recent_rows = [bk_row(412, "Today, 2:10 PM", f"This Mac, iCloud Drive, {R2}", True), bk_row(411, "Today, 1:10 PM", f"This Mac, iCloud Drive, {R2}")]
    if not small:
        recent_rows.append(bk_row(403, "Yesterday, 11:10 PM", f"This Mac, iCloud Drive, {R2}"))
    recent = sec_head("Go back to an earlier time", f'<a href="NewMacRestore.dc.html" style="{LINK}; {SMALL}">Restore on a new Mac…</a>', top=10 if small else 16, small=small) + card(recent_rows, "Recent backups")

    out = column(status_strip + places_card + lock_row + more_card + recent, small, wide=692 if small else 840, pad=10 if small else 18)
    if small:
        out = out.replace("padding: 16px 24px 0", "padding: 10px 16px 0")
    return out

def BackupsLocked(small=False, mode="Light"):
    p = Page()
    body = settings_frame(
        p, "prefs", "backups", "Backups",
        backups_locked_body(p, small),
        right=saved(p),
        small=small,
        show_thumb=(4, 240) if small else None,
    )
    return page("Backups: locked at another place", p, body, small, mode=mode)

# ------------------------------------------------ 4. RecoveryPage: the page to keep with the way back in
def RecoveryPage():
    """Step 2 of locked backups: the printable recovery page to keep, naming where backups lie,
    stating the storage sign-in is NOT on it, and confirming one word before uploading."""
    p = Page()
    head = (
        f'<header style="flex: none; display: flex; align-items: center; gap: 10px; min-height: 54px; '
        f'box-sizing: border-box; padding: 10px 24px; border-bottom: 1px solid var(--line)">'
        f'{MARK}'
        f'<a href="BackupsLocked.dc.html" style="{MUT}; font-weight: 500; white-space: nowrap">Backups</a>'
        f'<span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span>'
        f'<h1 style="margin: 0; font-size: 17px; font-weight: 700; white-space: nowrap">Save your recovery page</h1>'
        f'{pill("Shown once", "acc")}'
        f'<span style="flex: 1"></span>'
        f'<button style="{SEC}; height: 32px">{p.ic("docs", 15)}Print page…</button>'
        f'<button style="{SEC}; height: 32px">{p.ic("file", 15)}Save as PDF…</button>'
        f'</header>'
    )

    lead = (
        f'<p style="margin: 0 0 14px; font-size: 15px; line-height: 1.5; max-width: 74ch; text-wrap: pretty">'
        f'Print this page or keep it somewhere safe off this Mac. Nothing goes up to {R2} until you confirm you have it. '
        f'<strong>Without this page nobody can open your locked backups, you neither.</strong></p>'
    )

    # Printable paper sheet
    words = [
        ("1 to 4", "linen · harbor · cedar · anvil"),
        ("5 to 8", "pebble · mortar · clover · dusk"),
        ("9 to 12", "thistle · brass · meadow · spool"),
        ("13 to 16", "birch · lantern · garnet · brook"),
    ]
    word_grid = (
        f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px 18px; margin-top: 8px; '
        f'padding: 12px 14px; border: 1px solid var(--line); border-radius: 8px; background: var(--well); --ko: var(--well)">'
        + "".join(
            f'<div style="display: flex; align-items: baseline; gap: 10px">'
            f'<span style="width: 56px; {SMALL}; {MUT}; {NUM}; white-space: nowrap">{idx}</span>'
            f'<span style="{MONO}; font-size: 14px; font-weight: 600; color: var(--ink)">{grp}</span></div>'
            for idx, grp in words
        )
        + '</div>'
    )

    meta_row = lambda k, v: f'<dt style="{SMALL}; {MUT}; font-weight: 500">{k}</dt><dd style="margin: 0; {SMALL}; color: var(--ink)">{v}</dd>'
    sheet_meta = (
        f'<dl style="margin: 14px 0 0; padding-top: 13px; border-top: 1px solid var(--line); '
        f'display: grid; grid-template-columns: 168px minmax(0, 1fr); gap: 6px 14px; line-height: 1.45">'
        f'{meta_row("Where your backups lie", f"<strong>{R2}</strong> · <span style=\"{MONO}\">{R2_BUCKET}</span>")}'
        f'{meta_row("Signed by this Mac", f"<span style=\"{MONO}\">{SIGN_FP}</span>{info("Signing key")}")}'
        f'{meta_row("Made on", "December 18, 2026")}'
        f'</dl>'
    )

    not_on = (
        f'<div style="margin-top: 14px; padding: 11px 14px; border: 1px solid var(--line); border-radius: 9px; '
        f'background: var(--well); --ko: var(--well); display: flex; gap: 11px; align-items: flex-start; {SMALL}; line-height: 1.48">'
        f'<span style="display: flex; padding-top: 2px; color: var(--prog)">{p.ic("key", 17)}</span>'
        f'<div style="flex: 1; min-width: 0">'
        f'<strong>Your {R2} sign-in is not on this page.</strong> '
        f'To restore on a new Mac, you also need access to {R2}: sign in there to make a storage key, '
        f'or download the newest backup file in any browser and choose “Open a backup file”.'
        f'</div></div>'
    )

    how_back = (
        f'<div style="margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--line)">'
        f'<h3 style="margin: 0 0 7px; font-size: 14px; font-weight: 700">How to come back on a new Mac</h3>'
        f'<ol style="{UL}; display: flex; flex-direction: column; gap: 5px; {SMALL}; line-height: 1.45">'
        f'<li style="display: flex; gap: 9px">{num_badge(1)}<span>Install Nonlinear and pick <strong>Restore from a backup</strong>.</span></li>'
        f'<li style="display: flex; gap: 9px">{num_badge(2)}<span>Sign in at {R2} (or open the newest backup file you downloaded in a browser).</span></li>'
        f'<li style="display: flex; gap: 9px">{num_badge(3)}<span>Enter the 16 words above, and compare the backup number with your phone.</span></li>'
        f'</ol></div>'
    )

    paper = (
        f'<section aria-label="Recovery page" style="padding: 18px 22px 19px; border: 1.5px solid var(--line); '
        f'border-radius: 12px; background: var(--card); --ko: var(--card); box-shadow: 0 6px 20px rgba(10, 14, 20, .06)">'
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">'
        f'<div style="display: flex; align-items: center; gap: 9px">{MARK}<h2 style="margin: 0; font-size: 17px; font-weight: 700">Nonlinear Recovery Page</h2></div>'
        f'<span style="{SMALL}; {MUT}">Sample words for this drawing</span></div>'
        f'{word_grid}{sheet_meta}{not_on}{how_back}'
        f'</section>'
    )

    # Confirm one word before first upload
    confirm_box = (
        f'<div style="margin-top: 14px; padding: 12px 16px; border: 1.5px solid var(--acc); border-radius: 10px; '
        f'background: var(--soft); --ko: var(--soft); display: flex; align-items: center; gap: 14px; flex-wrap: wrap">'
        f'<div style="flex: 1; min-width: 240px; line-height: 1.4">'
        f'<strong style="font-size: 14px">Check that you have it</strong>'
        f'<span style="display: block; {SMALL}; color: var(--ink)">Type word 4 from your recovery page before your first backup goes up.</span></div>'
        f'<div style="display: flex; align-items: center; gap: 9px">'
        f'<div role="textbox" aria-label="Word 4 from your recovery page" style="box-sizing: border-box; width: 150px; height: 34px; '
        f'padding: 5px 11px; border: 1px solid var(--acc); border-radius: 8px; background: var(--card); --ko: var(--card); '
        f'{MONO}; font-size: 14px; font-weight: 600; line-height: 22px">anvil</div>'
        f'<span style="display: inline-flex; align-items: center; gap: 5px; {SMALL}; font-weight: 600; color: var(--ink)">{p.st("done", 16)}Matches</span>'
        f'</div></div>'
    )

    mid = (
        f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; justify-content: center; padding: 20px 36px 0">'
        f'<div style="width: 820px; max-width: 100%">{lead}{paper}{confirm_box}</div></div>'
    )
    foot = (
        f'<div style="flex: none; border-top: 1px solid var(--line); padding: 12px 36px; display: flex; justify-content: center">'
        f'<div style="width: 820px; max-width: 100%; display: flex; align-items: center; gap: 10px">'
        f'<a href="BackupsLocked.dc.html" style="{SEC}; height: 34px">Cancel</a>'
        f'<button style="{QUIET}; height: 34px">Make a new page</button>'
        f'<span style="flex: 1"></span>'
        f'<a href="BackupsLocked.dc.html" style="{PRIM}; height: 36px; padding: 0 18px">I have it, back up now</a>'
        f'</div></div>'
    )
    outer = main(head + mid + foot).replace("margin: 8px 8px 8px 0", "margin: 8px").replace("flex: 999 1 560px", "flex: 1")
    return page("Locked backups: recovery page to keep", p, outer)

# ------------------------------------------------ 5. NewMacRestore: coming back on a new Mac
def NewMacRestore():
    """Restoring a locked backup on a new Mac: signature verified, day and number shown,
    with the honest sentence 'Nonlinear can't know whether a newer one was held back.'"""
    p = Page()
    step_chip = lambda n, label, done=False, cur=False: (
        f'<span style="display: inline-flex; align-items: center; gap: 7px; {SMALL}; '
        f'{"font-weight: 700; color: var(--ink)" if cur else MUT}">'
        f'{p.st("done", 16) if done else f"<span style=\"width: 20px; height: 20px; border-radius: 10px; background: var(--acc); color: var(--onacc); display: grid; place-items: center; font-weight: 700\">{n}</span>"}'
        f'{label}</span>'
    )
    head = (
        f'<header style="flex: none; display: flex; align-items: center; gap: 16px; min-height: 54px; '
        f'box-sizing: border-box; padding: 10px 24px; border-bottom: 1px solid var(--line)">'
        f'{MARK}<h1 style="margin: 0; font-size: 17px; font-weight: 700; white-space: nowrap">Restore on a new Mac</h1>'
        f'<span style="flex: 1"></span>'
        f'<div style="display: flex; align-items: center; gap: 16px">'
        f'{step_chip(1, "Storage", done=True)}'
        f'{step_chip(2, "Recovery page", done=True)}'
        f'{step_chip(3, "Check backup", cur=True)}'
        f'</div></header>'
    )

    hero = (
        f'<div style="display: flex; align-items: flex-start; gap: 14px; margin-bottom: 16px">'
        f'<span style="display: flex; padding-top: 2px">{p.st("done", 28)}</span>'
        f'<div style="flex: 1; min-width: 0">'
        f'<h2 style="margin: 0; font-size: 24px; line-height: 1.2; font-weight: 700">Backup #412 is ready to restore</h2>'
        f'<p style="margin: 4px 0 0; font-size: 15px; {MUT}">Signed by your old Mac’s key, and every piece matches byte for byte.</p>'
        f'</div></div>'
    )

    meta = lambda k, v: f'<dt style="{SMALL}; {MUT}; font-weight: 500">{k}</dt><dd style="margin: 0; font-size: 14px; color: var(--ink)">{v}</dd>'
    bk_card = (
        f'<section aria-label="Backup details" style="padding: 15px 18px 16px; border: 1px solid var(--line); '
        f'border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<dl style="margin: 0; display: grid; grid-template-columns: 164px minmax(0, 1fr); gap: 7px 14px; line-height: 1.45">'
        f'{meta("Backup number", "<strong style=\"" + NUM + "\">#412</strong>")}'
        f'{meta("Made on", "<strong>Friday, December 18, 2026 at 2:10 PM</strong>")}'
        f'{meta("From", f"{R2} · <span style=\"{MONO}; {MUT}\">{R2_BUCKET}</span>")}'
        f'{meta("Signature", f"<span style=\"display: inline-flex; align-items: center; gap: 6px; color: var(--done); font-weight: 600\">{p.ic("check", 15)}Verified</span> <span style=\"{MONO}; {MUT}; margin-left: 6px\">{SIGN_FP}</span>")}'
        f'{meta("Contains", "142 issues, 28 pages, 94 attached files (2.1 GB)")}'
        f'</dl></section>'
    )

    # Honest security notice from Task 11
    check_row = lambda ic, col, heading, body_t, right_t="", first=False: (
        f'<li style="display: flex; align-items: flex-start; gap: 11px; padding: 11px 14px'
        f'{"" if first else "; border-top: 1px solid var(--line)"}">'
        f'<span style="display: flex; padding-top: 2px; color: var({col})">{ic}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.44">'
        f'<span style="display: block; {B}">{heading}</span>'
        f'<span style="display: block; {SMALL}; {MUT}; text-wrap: pretty">{body_t}</span></div>'
        f'{right_t}</li>'
    )
    honest_box = (
        f'<section role="alert" aria-label="Check whether this is the newest backup" style="margin-top: 16px; '
        f'border: 1.5px solid var(--prog); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'<div style="display: flex; align-items: flex-start; gap: 12px; padding: 14px 18px 13px; background: var(--well); --ko: var(--well)">'
        f'<span style="display: flex; padding-top: 2px; color: var(--prog)">{p.ic("away", 20)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.48">'
        f'<h3 style="margin: 0; font-size: 16px; font-weight: 700">Nonlinear can’t know whether a newer one was held back.</h3>'
        f'<p style="margin: 4px 0 0; max-width: 72ch; text-wrap: pretty">'
        f'Because this Mac is new, it has no earlier backup number to compare. Whoever holds {R2} could hand back an older signed backup. '
        f'Two ways to check before you restore:</p>'
        f'</div></div>'
        f'<div style="padding: 12px 18px 14px">'
        + card([
            check_row(p.ic("person", 18), "--acc", "Compare with your phone",
                      "Open Nonlinear on Fred’s iPhone › This phone. Check that Last backup says #412, December 18 at 2:10 PM.",
                      f'<span style="flex: none; {SMALL}; {B}; {NUM}; white-space: nowrap">#412 · 2:10 PM</span>', True),
            check_row(p.st("done", 18), "--done", "The online copy knows of none newer",
                      f"Checked {CF_ADDR}: last recorded backup is #412 (December 18, 2:10 PM). It could hold something back, too.",
                      pill("Checked", "well")),
        ], "Ways to check the newest backup")
        + '</div></section>'
    )

    after_note = (
        f'<p style="margin: 14px 2px 0; {SMALL}; line-height: 1.5; max-width: 76ch; {MUT}; text-wrap: pretty">'
        f'Once your board is back, this new Mac makes a signing key and a new recovery page of its own. '
        f'Older backups still open with your old recovery page.</p>'
    )

    mid = (
        f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; justify-content: center; padding: 28px 36px 0">'
        f'<div style="width: 820px; max-width: 100%">{hero}{bk_card}{honest_box}{after_note}</div></div>'
    )
    foot = (
        f'<div style="flex: none; border-top: 1px solid var(--line); padding: 13px 36px; display: flex; justify-content: center">'
        f'<div style="width: 820px; max-width: 100%; display: flex; align-items: center; gap: 10px">'
        f'<button style="{SEC}; height: 34px">Open a backup file instead…</button>'
        f'<span style="flex: 1"></span>'
        f'<a href="BackupsLocked.dc.html" style="{SEC}; height: 34px">Cancel</a>'
        f'<button style="{PRIM}; height: 36px; padding: 0 18px">Restore backup #412</button>'
        f'</div></div>'
    )
    outer = main(head + mid + foot).replace("margin: 8px 8px 8px 0", "margin: 8px").replace("flex: 999 1 560px", "flex: 1")
    return page("Coming back on a new Mac", p, outer)

# ------------------------------------------------ 6. DatabaseCopy (+ Small, + Dark)
def database_copy_body(p, small=False):
    """Preferences > Where work is saved > Copy in my database: up to date, ticks, honest warning,
    Free/Paid plan, Also for my apps there, and folded More options."""
    pad_s = "9px 13px" if small else "12px 16px"

    # Card 1: Status + Plan (Free/Paid in sight)
    addr_meta = (
        f'<span style="{MONO}">{COPY_ADDR}</span> · Schema <span style="{MONO}">nonlinear</span>'
        if small else
        f'<span style="{MONO}">{COPY_ADDR}</span> · {named("Session pooler", "Session pooler")} · '
        f'Schema <span style="{MONO}">nonlinear</span> · User <span style="{MONO}">nonlinear_copy</span>'
    )
    top_row = (
        f'<li style="display: flex; align-items: center; gap: 12px; padding: {pad_s}">'
        f'{p.st("done", 20)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
        f'<div style="display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 9px">'
        f'<strong style="font-size: {14 if small else 15}px">Up to date · up to 2:46 PM</strong>'
        f'<span style="{SMALL}; {MUT}; {NUM}">142 issues on both sides</span></div>'
        f'<span style="display: block; {SMALL}; {MUT}">{addr_meta}</span>'
        f'</div>'
        f'<div style="display: flex; align-items: center; gap: 7px; flex: none">'
        f'<button style="{SEC}; height: {28 if small else 30}px; padding: 0 11px; {SMALL}">Sync now</button>'
        f'<button style="{QUIET}; height: {28 if small else 30}px; {SMALL}">Stop…</button></div></li>'
    )
    plan_row = (
        f'<li style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; padding: {"8px 13px" if small else "10px 16px"}; '
        f'border-top: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'<span style="display: inline-flex; align-items: center; gap: 8px; {SMALL}; {NUM}">'
        f'{gauge(10, "64px")}<strong>48 of 500 free MB used</strong></span>'
        f'<span style="flex: 1; min-width: 120px; {SMALL}; {MUT}">{"Free needs no card." if small else "Free needs no card. With Paid, Supabase can bill you."}</span>'
        f'{rad(p, "Your plan at Supabase", "Free", "Free", "Paid", pad=8 if small else 10)}'
        f'</li>'
    )
    status_card = card([top_row, plan_row], "Database copy status")

    # Honest warning always in sight
    warn_bar = (
        f'<div style="margin-top: {9 if small else 12}px">'
        + quiet_bar(
            p, "flag",
            f'<strong>Supabase can read this copy, and so can whoever opens it there.</strong> '
            f'<span style="{SMALL}; {MUT}">Never copied: items marked “Only&nbsp;me”, keys, and folders on this Mac.</span>',
            col="--prog", pad="8px 13px" if small else "10px 15px",
        )
        + '</div>'
    )

    # Ticks for what goes along (2-column calm grid)
    kinds = [
        (True, "Issues", "142 issues, statuses and due dates", ""),
        (True, "Comments", "618 comments and handoffs", ""),
        (True, "Projects and labels", "4 projects, 11 labels", ""),
        (True, "Pages", "28 project pages", ""),
        (False, "Conversations", "", "Conversations can hold keys."),
        (False, "Attachments", "Names and links only, never files", ""),
    ]
    def tick_item(on, label, sub, warn_t):
        line2 = (
            f'<span style="display: block; {SMALL}; color: var(--ink); font-weight: 500">{warn_t}</span>'
            if warn_t else
            f'<span style="display: block; {SMALL}; {MUT}">{sub}</span>'
        )
        return (
            f'<label style="display: flex; align-items: flex-start; gap: 10px; padding: {"4px 8px" if small else "8px 10px"}; '
            f'border-radius: 8px; {"background: var(--well); --ko: var(--well)" if warn_t else ""}">'
            f'<span style="display: flex; padding-top: 2px">{realtick(p, on, label, 16)}</span>'
            f'<span style="min-width: 0; line-height: 1.32"><span style="display: block; {B}">{label}</span>{line2}</span></label>'
        )
    ticks_card = (
        f'<section aria-label="What goes into the copy" style="margin-top: {7 if small else 12}px; '
        f'padding: {"8px 11px 8px" if small else "12px 14px 13px"}; border: 1px solid var(--line); '
        f'border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 10px; padding: 0 4px {4 if small else 7}px">'
        f'<h3 style="margin: 0; font-size: {14 if small else 15}px; font-weight: 700">What goes into the copy</h3>'
        f'<span style="{SMALL}; {MUT}">Readable by other programs in schema <span style="{MONO}">nonlinear</span>{info("Schema")}</span></div>'
        f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: {2 if small else 5}px 12px">'
        f'{"".join(tick_item(*k) for k in kinds)}</div></section>'
    )

    # Two rights rows always in sight
    apps_sub = (
        "Lets signed-in users of that project read this schema."
        if small else
        "Lets signed-in people of that Supabase project read this schema through its app interface."
    )
    r_apps = (
        f'<li style="display: flex; align-items: center; gap: 14px; padding: {"7px 13px" if small else "10px 16px"}">'
        f'<span style="flex: 1; min-width: 0; line-height: 1.36">'
        f'<span style="display: block; {B}">Also for my apps there</span>'
        f'<span style="display: block; {SMALL}; {MUT}">{apps_sub}</span></span>'
        f'<span style="flex: none; margin-right: -6px">{flip(False, "Also for my apps there")}</span></li>'
    )
    r_back = (
        f'<li style="display: flex; align-items: center; gap: 14px; padding: {"7px 13px" if small else "10px 16px"}; border-top: 1px solid var(--line)">'
        f'<span style="flex: 1; min-width: 0; line-height: 1.36">'
        f'<span style="display: block; {B}">Changes there come back <span style="font-weight: 400; {MUT}">· Off</span></span>'
        f'<span style="display: block; {SMALL}; {MUT}">This is a copy. What you change there doesn’t come back.</span></span>'
        f'<a href="DatabaseWishes.dc.html" style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Set up…</a></li>'
    )
    rights_card = f'<div style="margin-top: {7 if small else 12}px">{card([r_apps, r_back], "Copy access and writing back")}</div>'

    more_card = (
        f'<div style="margin-top: {7 if small else 12}px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'{_fold_row(p, "More options", 3, "How often (As it happens), Make it anew, and text to remove it. You don’t need these.", pad=14 if small else 16, small=small)}</div>'
    )

    out = column(status_card + warn_bar + ticks_card + rights_card + more_card, small, wide=692 if small else 840, pad=10 if small else 18)
    if small:
        out = out.replace("padding: 16px 24px 0", "padding: 10px 16px 0")
    return out

def DatabaseCopy(small=False, mode="Light"):
    p = Page()
    body = sub_settings_frame(
        p, "prefs", "saved",
        [("Where work is saved", "Places.dc.html"), ("Copy in my database", "")],
        database_copy_body(p, small),
        right=saved(p),
        small=small,
        show_thumb=(4, 240) if small else None,
    )
    return page("Copy in a database: up to date", p, body, small, extra_css=TICKS, mode=mode)

# ------------------------------------------------ 7. DatabaseCopyStates: behind & full side by side
def DatabaseCopyStates():
    """Copy in a database: Behind (catching up after 2 days) and Full (500 of 500 MB) side by side."""
    p = Page()

    # Left: Behind
    prog_bar = (
        f'<div role="progressbar" aria-valuenow="63" aria-valuemin="0" aria-valuemax="100" '
        f'style="width: 100%; height: 8px; border-radius: 4px; background: color-mix(in srgb, var(--rev) 20%, var(--card)); overflow: hidden">'
        f'<div style="width: 63%; height: 100%; border-radius: 4px; background: var(--rev)"></div></div>'
    )
    cmp_row = lambda k, v, first=False: (
        f'<li style="display: flex; align-items: center; justify-content: space-between; gap: 12px; '
        f'min-height: 38px; padding: 0 14px{"" if first else "; border-top: 1px solid var(--line)"}; {SMALL}">'
        f'<span style="{MUT}">{k}</span><strong style="{NUM}">{v}</strong></li>'
    )
    left_panel = (
        f'<section aria-label="Copy is behind" style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10px">'
        f'<h2 style="margin: 0; padding: 0 2px; font-size: 16px; font-weight: 700">1. Behind, catching up</h2>'
        f'<div style="flex: 1; border: 1px solid var(--line); border-radius: 12px; background: var(--panel); --ko: var(--panel); '
        f'display: flex; flex-direction: column; overflow: hidden">'
        f'<div style="padding: 13px 20px; border-bottom: 1px solid var(--line); display: flex; align-items: center; justify-content: space-between">'
        f'<span style="font-size: 15px; font-weight: 700">Copy in my database</span>{prog_pill("Behind by 2 days")}</div>'
        f'<div style="flex: 1; padding: 20px 22px 18px; display: flex; flex-direction: column; gap: 16px">'
        f'<div role="status" style="padding: 15px 17px; border: 1.5px solid var(--prog); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<div style="display: flex; align-items: center; gap: 10px">'
        f'{p.ic("away", 20, "color: var(--prog)")}'
        f'<h3 style="margin: 0; font-size: 16px; font-weight: 700">Catching up to today</h3></div>'
        f'<p style="margin: 6px 0 0; line-height: 1.48; text-wrap: pretty">'
        f'Your Supabase project was paused for two days, so the copy stands at <strong>December 16, 4:10 PM</strong>. '
        f'Nobody on this Mac waits for it.</p>'
        f'<div style="margin-top: 12px">{prog_bar}'
        f'<div style="display: flex; justify-content: space-between; margin-top: 5px; {SMALL}; {MUT}; {NUM}">'
        f'<span>24 of 38 changes copied</span><span>63%</span></div></div>'
        f'<div style="display: flex; align-items: center; gap: 9px; margin-top: 13px">'
        f'<button style="{SEC}; height: 32px">Pause catching up</button>'
        f'<button style="{QUIET}; height: 32px">Make it anew</button></div></div>'
        + card([
            cmp_row("On this Mac", "142 issues · 618 comments", True),
            cmp_row("In Supabase right now", "139 issues · 594 comments"),
            cmp_row("Address", f'<span style="{MONO}">{COPY_ADDR}</span>'),
            cmp_row("Room used", "48 of 500 free MB"),
        ], "Comparison while catching up")
        + f'<p style="margin: 2px 2px 0; {SMALL}; line-height: 1.5; {MUT}">'
        f'Each step updates “up to” and its rows together, so other programs reading the copy never see half a change.</p>'
        f'</div></div></section>'
    )

    # Right: Full
    choice_row = lambda n, heading, sub, btn_t, prim=False, first=False: (
        f'<li style="display: flex; align-items: center; gap: 11px; padding: 11px 14px'
        f'{"" if first else "; border-top: 1px solid var(--line)"}">'
        f'{num_badge(n)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<span style="display: block; {B}">{heading}</span>'
        f'<span style="display: block; {SMALL}; {MUT}; text-wrap: pretty">{sub}</span></div>'
        f'<button style="{PRIM if prim else SEC}; height: 30px; padding: 0 11px; {SMALL}">{btn_t}</button></li>'
    )
    right_panel = (
        f'<section aria-label="Database is full" style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10px">'
        f'<h2 style="margin: 0; padding: 0 2px; font-size: 16px; font-weight: 700">2. Database is full</h2>'
        f'<div style="flex: 1; border: 1px solid var(--line); border-radius: 12px; background: var(--panel); --ko: var(--panel); '
        f'display: flex; flex-direction: column; overflow: hidden">'
        f'<div style="padding: 13px 20px; border-bottom: 1px solid var(--line); display: flex; align-items: center; justify-content: space-between">'
        f'<span style="font-size: 15px; font-weight: 700">Copy in my database</span>{stuck_pill("Full · 500 of 500 MB")}</div>'
        f'<div style="flex: 1; padding: 20px 22px 18px; display: flex; flex-direction: column; gap: 16px">'
        f'<div role="alert" style="padding: 15px 17px; border: 1.5px solid var(--stuck); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<div style="display: flex; align-items: center; gap: 10px">'
        f'{p.st("stuck", 20)}<h3 style="margin: 0; font-size: 16px; font-weight: 700">Your Supabase database is full</h3></div>'
        f'<p style="margin: 6px 0 0; line-height: 1.48; text-wrap: pretty">'
        f'The free plan holds 500 MB (here with Conversations ticked), and 14 changes wait on this Mac. '
        f'<strong>Your board on this Mac goes on as usual. Nothing is lost, and nothing is billed.</strong></p>'
        f'<div style="display: flex; align-items: center; gap: 10px; margin-top: 11px">'
        f'{gauge(100, "140px")}<span style="{SMALL}; font-weight: 600; color: var(--stuck); {NUM}">500 of 500 free MB used</span></div>'
        f'</div>'
        f'<div><h4 style="margin: 0 0 7px; font-size: 14px; font-weight: 700">Ways to go on</h4>'
        + card([
            choice_row(1, "Copy less to stay free", "Untick Conversations (310 MB) or Pages (110 MB) to make room.", "Choose what goes…", True, True),
            choice_row(2, "Move to a Postgres of your own", "Keep the copy in a database with more room.", "Change database…"),
            choice_row(3, "Move to Supabase’s paid plan", "Your choice. Supabase can bill you above 500 MB.", "Open Supabase…"),
        ], "Ways to free room")
        + '</div>'
        f'<p style="margin: 2px 2px 0; {SMALL}; line-height: 1.5; {MUT}">'
        f'You can also stop the copy at any time; your board on this Mac isn’t touched.</p>'
        f'</div></div></section>'
    )

    head = (
        f'<header><h1 style="margin: 0; font-size: 22px; line-height: 1.2; font-weight: 700">Copy in my database: behind, and full</h1>'
        f'<p style="margin: 4px 0 0; font-size: 15px; {MUT}">Your Mac never waits on the external database, and nothing is billed on the free plan.</p></header>'
    )
    sheet = f'<main style="flex: 1; min-height: 0; display: flex; flex-direction: column; justify-content: center; gap: 22px">{head}<div style="display: flex; align-items: stretch; gap: 22px">{left_panel}{right_panel}</div></main>'
    return wrap(
        "Copy in a database: behind and full",
        sheet, p, 1440, 900,
        "box-sizing: border-box; height: 100vh; overflow: hidden; padding: 34px 36px; display: flex; flex-direction: column",
    )

# ------------------------------------------------ 8. DatabaseWishes: what comes back, with a refused wish
def DatabaseWishes():
    """Task 12b: Changes in the copy come back (off at first), showing the active key's rights
    and recent wishes including a refused wish (missing proof + key rights) and a stale-value refusal."""
    p = Page()
    top_card = card([
        f'<li style="display: flex; align-items: flex-start; gap: 14px; padding: 13px 16px 14px">'
        f'<div style="flex: 1; min-width: 0; line-height: 1.44">'
        f'<div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">'
        f'<span style="font-size: 15px; font-weight: 700">Changes in the copy come back</span>'
        f'{pill("Off at first", "well", "height: 22px; padding: 0 8px")}</div>'
        f'<p style="margin: 3px 0 0; color: var(--ink); font-weight: 500">Whoever can write there can change your board.</p>'
        f'<p style="margin: 3px 0 0; {SMALL}; {MUT}; max-width: 68ch; text-wrap: pretty">'
        f'Changes in schema <span style="{MONO}">nonlinear</span> become rows in wishes.{info("Database wishes")} '
        f'Text arriving from there is marked outside text (“from my database”) for agents.</p>'
        f'</div>'
        f'<span style="flex: none; padding-top: 2px; margin-right: -6px">{flip(True, "Changes in the copy come back")}</span></li>',
        f'<li style="display: flex; align-items: center; gap: 14px; padding: 11px 16px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'{p.ic("key", 18, "color: var(--acc)")}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<span style="display: block"><strong>Rights of key: Reports script</strong> <span style="{MUT}">·</span> <span style="{MONO}; {MUT}">Ends in 3810</span></span>'
        f'<span style="display: block; {SMALL}; {MUT}">May create issues and comment. May not accept proof, claim issues, or empty trash.</span>'
        f'</div>'
        f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Change key…</button></li>',
    ], "Changes that come back")

    def wish_row(state, issue_id, title_t, change_t, by_t, when_t, reason_html, highlight=False, first=False):
        if state == "refused":
            mark = p.st("stuck", 19)
            tag = stuck_pill("Refused")
        elif state == "stale":
            mark = p.ic("away", 19, "color: var(--prog)")
            tag = prog_pill("Refused · moved on")
        else:
            mark = p.st("done", 19)
            tag = pill("Applied", "done")
        bg = "; background: var(--soft); --ko: var(--soft)" if highlight else ""
        return (
            f'<li style="padding: 13px 16px 14px{"" if first else "; border-top: 1px solid var(--line)"}{bg}">'
            f'<div style="display: flex; align-items: flex-start; gap: 12px">'
            f'<span style="display: flex; padding-top: 2px">{mark}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.42">'
            f'<div style="display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px">'
            f'<strong style="font-size: 15px">{issue_id}</strong>'
            f'<span style="font-weight: 600">{title_t}</span>'
            f'<span style="flex: 1"></span>{tag}</div>'
            f'<div style="margin-top: 2px; {SMALL}; {MUT}">'
            f'Wanted: <strong style="color: var(--ink)">{change_t}</strong> · by <span style="{MONO}">{by_t}</span> · {when_t}</div>'
            f'{reason_html}'
            f'</div></div></li>'
        )

    r1_reason = (
        f'<div style="margin-top: 8px; padding: 9px 12px; border: 1px solid var(--stuck); border-radius: 8px; '
        f'background: var(--card); --ko: var(--card); {SMALL}; line-height: 1.48">'
        f'<strong style="color: var(--stuck)">Refused:</strong> '
        f'NON-14 still has 1 unchecked line in “Done means”, and the key <strong>Reports script</strong> may not accept proof. '
        f'The copy was set back to <strong>In progress</strong>.'
        f'</div>'
    )
    r2_reason = (
        f'<p style="margin: 6px 0 0; {SMALL}; line-height: 1.45; color: var(--ink); text-wrap: pretty">'
        f'<strong>Nothing changed:</strong> priority is already <strong>High</strong> (changed by Merino at 2:30 PM), '
        f'not <strong>Medium</strong> as the wish expected.</p>'
    )
    r3_reason = (
        f'<p style="margin: 5px 0 0; {SMALL}; line-height: 1.45; {MUT}">'
        f'Added to Claims and status, marked as outside text (“from my database”).</p>'
    )

    wishes_sec = (
        sec_head("Recent wishes from your database", f'<span style="{SMALL}; {MUT}">Every rule of the board still holds</span>', top=18)
        + card([
            wish_row("refused", "NON-14", "Two agents can’t claim the same issue", "Status: In progress → Done", "reporting_bot", "4 min ago", r1_reason, highlight=True, first=True),
            wish_row("stale", "NON-12", "Drag a card between columns", "Priority: Medium → Low (expected Medium)", "reporting_bot", "18 min ago", r2_reason),
            wish_row("done", "NON-39", "Export weekly counts as CSV", "New issue in Claims and status", "reporting_bot", "1 hr ago", r3_reason),
        ], "Recent database wishes")
    )

    foot = (
        f'<p style="margin: 12px 2px 0; {SMALL}; line-height: 1.5; max-width: 76ch; {MUT}; text-wrap: pretty">'
        f'Turn this switch off at any time: unanswered wishes stay unanswered and are listed here, and your database goes back to read-only. '
        f'Every applied change stands in the issue’s history with the database user’s name.</p>'
    )

    body = sub_settings_frame(
        p, "prefs", "saved",
        [("Where work is saved", "Places.dc.html"), ("Copy in my database", "DatabaseCopy.dc.html"), ("Changes that come back", "")],
        column(top_card + wishes_sec + foot, wide=840, pad=20),
        right=saved(p),
    )
    return page("Copy in a database: changes that come back, with a refused wish", p, body)

# ------------------------------------------------ 9. SupabaseAsleep: Supabase paused after a week
def SupabaseAsleep():
    """Preferences > How it gets there > Your Supabase project: paused after a week without this Mac."""
    p = Page()
    hero = (
        f'<section role="alert" aria-label="Your Supabase project is asleep" style="display: flex; gap: 14px; '
        f'padding: 16px 18px 17px; border: 1.5px solid var(--prog); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<span style="display: flex; padding-top: 2px; color: var(--prog)">{p.ic("moon", 22)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.48">'
        f'<div style="display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap">'
        f'<h2 style="margin: 0; font-size: 17px; font-weight: 700">Your Supabase project is asleep</h2>'
        f'<span style="{SMALL}; font-weight: 600; color: var(--prog)">Paused since December 11 (7 days without this Mac)</span></div>'
        f'<p style="margin: 6px 0 0; max-width: 72ch; text-wrap: pretty">'
        f'Supabase pauses free projects after a week without a request. Your project <span style="{MONO}">{SB_ADDR}</span> '
        f'went to sleep while this Mac was off. <strong>Nothing is lost for a year.</strong></p>'
        f'<p style="margin: 6px 0 0; font-weight: 600; color: var(--ink)">One press at Supabase wakes it. Open your project there and press Resume project.</p>'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 9px; margin-top: 13px">'
        f'<a role="link" tabindex="0" style="{PRIM}; height: 34px; padding: 0 15px">{p.ic("link", 15)}Open Supabase…</a>'
        f'<button style="{SEC}; height: 34px">Try again now</button>'
        f'<a href="HowItGetsMove.dc.html" style="{SEC}; height: 34px">Move to another way…</a>'
        f'</div></div></section>'
    )

    def st_row(ic, heading, sub, state, col, first=False):
        return (
            f'<li style="display: flex; align-items: flex-start; gap: 12px; padding: 11px 16px 12px'
            f'{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'<span style="flex: none; display: flex; padding-top: 2px">{ic}</span>'
            f'<span style="flex: 1; min-width: 0; line-height: 1.4"><span style="{B}">{heading}</span>'
            f'<span style="display: block; {SMALL}; {MUT}">{sub}</span></span>'
            f'<span style="flex: none; {SMALL}; font-weight: {500 if col == "--mut" else 600}; color: var({col}); white-space: nowrap">{state}</span></li>'
        )
    works = sec_head("What works right now", top=18) + card([
        st_row(p.st("done", 18), "Your board, backups and agents on this Mac", "Everything is saved here first.", "Works as usual", "--mut", True),
        st_row(p.st("done", 18), "Reading on phones and other computers", "Fred’s iPhone and 8 people keep what they had on December 11.", "Works as usual", "--mut"),
        st_row(p.ic("away", 18, "color: var(--prog)"), "Sending news out and taking answers in", "5 changes wait on this Mac and go out by themselves once Supabase wakes.", "Waiting since December 11", "--prog"),
        st_row(p.ic("blocked", 18, MUT), "Live pages and live rooms", "Paused while Supabase sleeps.", "Paused", "--mut"),
    ], "What works while Supabase is asleep")

    why_box = (
        f'<div style="margin-top: 16px">'
        + quiet_bar(
            p, "mac",
            f'<strong>Why this doesn’t happen day to day.</strong> '
            f'<span style="{SMALL}; {MUT}">While this Mac is awake, Nonlinear sends a small sign of life each day so Supabase stays awake. '
            f'Supabase on a server of your own never sleeps.</span>',
            col="--mut",
        )
        + '</div>'
    )

    body = sub_settings_frame(
        p, "prefs", "getsthere",
        [("How it gets there", "HowItGets.dc.html"), ("Your Supabase project", "")],
        column(hero + works + why_box, wide=840, pad=20),
        right=f'<a href="HowItGetsEnd.dc.html" style="{QUIET}; color: var(--stuck); {SMALL}">End this way…</a>',
    )
    return page("Supabase asleep after a week", p, body)

# ------------------------------------------------ 10. AllowanceNearly: month's allowance nearly used
def AllowanceNearly():
    """Preferences > How it gets there > Your Supabase project: month's free allowance nearly used,
    counted as 'about', slowed pace, live editing paused, Free/Paid choice, and More options open."""
    p = Page()
    top_status = card([
        f'<li style="display: flex; align-items: center; gap: 13px; padding: 11px 16px 12px">'
        f'{p.ic("away", 20, "color: var(--stuck)")}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<div style="display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 9px">'
        f'<strong style="font-size: 15px; color: var(--stuck)">December’s free allowance is nearly used</strong>'
        f'<span style="{MONO}; {MUT}">{SB_ADDR}</span></div>'
        f'<span style="display: block; {SMALL}; {MUT}">Phone app files lie at <span style="{MONO}">{CF_ADDR}</span> (checked 22 min ago).</span>'
        f'</div>'
        f'<button style="{SEC}; height: 30px; padding: 0 12px; {SMALL}">Try it</button></li>',
    ], "Supabase status")

    def allow_row(label, detail, pct, warn_sub="", first=False):
        sub_h = f'<span style="display: block; margin-top: 2px; {SMALL}; color: var(--ink)">{warn_sub}</span>' if warn_sub else ""
        pct_col = "color: var(--stuck); font-weight: 700" if pct >= 85 else B
        return (
            f'<li style="display: flex; align-items: center; gap: 14px; padding: 10px 16px{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
            f'<span><span style="{B}">{label}</span> <span style="{SMALL}; {MUT}; {NUM}">· {detail}</span></span>{sub_h}</div>'
            f'{gauge(pct, "148px")}'
            f'<span style="width: 44px; text-align: right; {pct_col}; {NUM}">{pct}%</span></li>'
        )

    live_paused = (
        f'<li style="display: flex; align-items: center; gap: 12px; padding: 10px 16px; border-top: 1px solid var(--line); '
        f'background: var(--well); --ko: var(--well); {SMALL}">'
        f'<span style="flex: 1; min-width: 0; line-height: 1.44">'
        f'<strong>Live editing is paused to save the month.</strong> '
        f'<span style="{MUT}">Writing live in the same page uses the most. Take turns, or use Cloudflare for live editing.</span></span>'
        f'<a href="HowItGetsMove.dc.html" style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Move to Cloudflare…</a></li>'
    )
    allow_card = (
        sec_head("December’s free allowance", f'<span style="{SMALL}; {MUT}">Resets January 1 · Counted by this Mac (“about”)</span>', top=14)
        + card([
            allow_row("Data going out", "About 4.6 of 5 GB", 92, "Going out fills up first. Nonlinear slowed updates to every 2 minutes 40 so December lasts.", True),
            allow_row("Messages", "About 1.08 of 2 million", 54),
            allow_row("Database room", "156 of 500 MB", 31),
            live_paused,
        ], "December’s free allowance")
    )

    plan_card = (
        f'<div style="margin-top: 12px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; '
        f'padding: 11px 16px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<div style="flex: 1; min-width: 240px; line-height: 1.4">'
        f'<span style="display: block; {B}">Your plan at Supabase</span>'
        f'<span style="display: block; {SMALL}; {MUT}">Free needs no card; if the month runs out, phones wait until January 1. With Paid, Supabase can bill you.</span>'
        f'</div>'
        f'{rad(p, "Your plan at Supabase", "Free", "Free", "Paid", pad=11)}'
        f'</div>'
    )

    fold_bar = fold(p, "More options", 2, "How much Nonlinear may use, and wait time. You don’t need these.", open_=True, pad=16).replace("min-height: 43px", "min-height: 38px")
    r_share = (
        f'<li style="display: flex; align-items: center; gap: 14px; padding: 10px 16px 11px 41px; border-top: 1px solid var(--line)">'
        f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
        f'<span style="display: block; {B}">How much of the month Nonlinear may use</span>'
        f'<span style="display: block; {SMALL}; {MUT}">With No limit, it may stop until the next month.</span></div>'
        f'{rad(p, "How much of the month Nonlinear may use", "Half, then slower", "Half, then slower", "80%", "Other…", "No limit", pad=8)}</li>'
    )
    r_wait = (
        f'<li style="display: flex; align-items: center; gap: 14px; padding: 10px 16px 11px 41px; border-top: 1px solid var(--line)">'
        f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
        f'<span style="display: block; {B}">How long this Mac waits for an answer</span>'
        f'<span style="display: block; {SMALL}; {MUT}">With a longer time you hear later that it isn’t there.</span></div>'
        f'{rad(p, "How long this Mac waits", "10 sec", "10 sec", "30 sec", "Other…", "No limit", pad=8)}</li>'
    )
    more_card = (
        f'<div style="margin-top: 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'{fold_bar}<ul aria-label="More allowance options" style="{UL}">{r_share}{r_wait}</ul></div>'
    )

    body = sub_settings_frame(
        p, "prefs", "getsthere",
        [("How it gets there", "HowItGets.dc.html"), ("Your Supabase project", "")],
        column(top_status + allow_card + plan_card + more_card, wide=840, pad=18),
        right=f'<a href="HowItGetsEnd.dc.html" style="{QUIET}; color: var(--stuck); {SMALL}">End this way…</a>',
    )
    return page("Month’s free allowance nearly used", p, body)

# ------------------------------------------------ 11. PhoneMoved (390 x 844): "Scan once more"
def PhoneMoved():
    """On the phone right after the Mac moves to another carrier: waiting items sent first,
    old copy stays readable, and 'Scan once more' at the bottom where the thumb is."""
    p = Page()
    row_li = lambda mark, strong_t, sub_t, first=False: (
        f'<li style="display: flex; align-items: flex-start; gap: 12px; padding: 12px 0'
        f'{"" if first else "; border-top: 1px solid var(--line)"}">'
        f'<span style="display: flex; padding-top: 2px">{mark}</span>'
        f'<span style="flex: 1; min-width: 0; line-height: 1.38">'
        f'<strong style="display: block; font-size: 16px">{strong_t}</strong>'
        f'<span style="display: block; font-size: 15px; {MUT}">{sub_t}</span></span></li>'
    )
    status_box = (
        f'<ul style="{UL}; padding: 2px 16px; border-radius: 16px; background: var(--well); --ko: var(--well)">'
        f'{row_li(p.st("done", 21), "2 waiting items sent first", "Your answer on NON-15 and comment on NON-14 reached your Mac before the move.", True)}'
        f'{row_li(p.ic("away", 21, "color: var(--acc)"), "Old copy stays readable until then", "Everything as of today at 2:44 PM is still here on this phone.")}'
        f'</ul>'
    )
    body = (
        f'<div style="flex: 1; padding: 84px 24px 0; display: flex; flex-direction: column; gap: 18px">'
        f'<div style="display: flex; align-items: center; gap: 14px">'
        f'{nl_icon(58)}'
        f'<div style="min-width: 0">'
        f'<span style="display: block; font-size: 14px; font-weight: 600; color: var(--acc)">Your Mac moved</span>'
        f'{phone.h2("Scan once more", "font-size: 27px; line-height: 1.16")}</div></div>'
        f'<p style="margin: 0; font-size: 17px; line-height: 1.48">'
        f'Your Mac now uses <strong>A server of yours</strong> (<span style="{MONO}; font-size: 15px">{SRV_ADDR}</span>).</p>'
        f'<p style="margin: 0; font-size: 16px; line-height: 1.48; {MUT}">'
        f'This phone’s key belongs to the old address, so it can’t follow by itself. Scan the new picture on your Mac once to go on.</p>'
        f'{status_box}'
        f'{phone.small("On your Mac: Preferences › How it gets there › <strong>Show picture</strong>.")}'
        f'</div>'
    )
    foot = phone.low(
        f'<a href="PhoneScan.dc.html" style="{phone.YES}">Scan once more</a>'
        f'<a href="PhoneWaits.dc.html" style="{phone.OTHER_}">Keep reading old copy</a>',
        False, "12px 16px 36px",
    )
    return phone.screen("after a move, scan once more", p, body + foot)

# ------------------------------------------------ 12. ProjectWay: a project with a way of its own
def ProjectWay():
    """Project settings of Look and feel (newest frame): a project using A server of yours
    while the main way stays Your Cloudflare account."""
    p = Page()
    head = projhead(p, "settings").replace("Claims and status", "Look and feel")
    row_f = lambda label, inner, hint="", first=False: (
        f'<div style="display: flex; align-items: flex-start; gap: 20px; padding: 14px 0'
        f'{"" if first else "; border-top: 1px solid var(--line)"}">'
        f'<span style="flex: none; width: 154px; padding-top: 7px; font-weight: 600">{label}</span>'
        f'<div style="flex: 1; min-width: 0">{inner}'
        f'{f"<p style=\"margin: 6px 0 0; {SMALL}; line-height: 1.45; {MUT}\">{hint}</p>" if hint else ""}</div></div>'
    )

    from_to_row = row_f(
        "From, to",
        f'<div style="display: flex; gap: 7px">{pick(p.ic("calendar", 15), "December 1")}{pick(p.ic("calendar", 15), "No end yet", False)}</div>',
        first=True,
    )
    lead_btn = (
        f'<button style="display: inline-flex; align-items: center; gap: 9px; height: 34px; padding: 0 11px 0 7px; '
        f'border: 1px solid var(--line); border-radius: 7px; background: var(--card); font-weight: 600">'
        f'{p.av("Romney", 22)}Romney{DOWN(p, 14)}</button>'
    )
    lead_row = row_f(
        "Who leads it",
        f'<div style="display: flex; align-items: center; gap: 10px"><span style="flex: none">{lead_btn}</span>'
        f'<span style="{MUT}; white-space: nowrap">called here</span>{write("Romney", "190px", True)}</div>',
        "It can have a name that is used only in this project. If this is empty, it keeps its own.",
    )
    saved_row = row_f(
        "Where work is saved",
        f'<div style="display: flex; align-items: center; gap: 10px">'
        f'<span>Files that agents make</span>{select(p, MAC, p.ic("mac", 15, MUT), label="Files that agents make: This Mac")}'
        f'<span style="flex: 1"></span><a href="ProjectSaves.dc.html" style="{LINK}; {SMALL}">More options (4)</a></div>',
    )

    server_box = (
        f'<div style="margin-top: 11px; border: 1.5px solid var(--acc); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'<div style="display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-bottom: 1px solid var(--line); background: var(--soft); --ko: var(--soft)">'
        f'{p.st("done", 18)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.35">'
        f'<strong style="font-size: 15px">A server of yours</strong> '
        f'<span style="{MONO}; {MUT}; margin-left: 6px">{SRV_ADDR}</span></div>'
        f'<button aria-haspopup="listbox" style="{SEC}; height: 28px; padding: 0 9px; {SMALL}">Change way{DOWN(p, 11)}</button>'
        f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Try it</button></div>'
        f'{five_lines(SERVER_WAY[3])}'
        f'<div style="display: flex; align-items: center; gap: 10px; padding: 9px 14px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}">'
        f'{faces(p, ["Nora", "Tomas"], 20, 4)}'
        f'<span style="flex: 1; {MUT}">Shared over this way with Nora and Tomas. Stays here even if your main way moves.</span>'
        f'</div></div>'
    )

    way_inner = (
        f'<div style="display: flex; align-items: center; gap: 12px; flex-wrap: wrap">'
        f'{rad(p, "How Look and feel connects", "Another way for this project", "As everywhere (Cloudflare)", "Another way for this project", pad=11)}'
        f'</div>'
        f'{server_box}'
        f'<p style="margin: 9px 2px 0; {SMALL}; line-height: 1.48; color: var(--ink)">'
        f'<strong>Your phones always use the main way (Your Cloudflare account).</strong> '
        f'<span style="{MUT}">You can mix any ways across projects and people.</span></p>'
    )
    way_row = row_f("How it gets there", way_inner)

    people_row = row_f(
        "People",
        f'<div style="display: flex; align-items: center; gap: 10px">'
        f'{faces(p, ["Nora", "Tomas"], 22, 4)}'
        f'<span>Shared with Nora and Tomas</span><span style="flex: 1"></span>'
        f'<a href="ProjectPeople.dc.html" style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Manage…</a></div>',
    )
    trash_row = row_f(
        "Trash",
        f'<button style="{SEC}">{p.ic("trash", 16)}Put this project in the trash…</button>',
    )

    body = column(from_to_row + lead_row + saved_row + way_row + people_row + trash_row, wide=860, pad=12)
    return page("A project with a way of its own", p, sidebar(p, "Look and feel") + main(head + body) + thumb(220, 420))

# ------------------------------------------------ 13. HangsOnMakers: what hangs on the makers
def HangsOnMakers():
    """Preferences > New versions > What hangs on the makers: all 7 items from Where it runs,
    why each touches Nonlinear's makers, and the owner's way around each one."""
    p = Page()
    lead = (
        f'<p style="margin: 0 0 14px; font-size: 15px; line-height: 1.5; max-width: 74ch; text-wrap: pretty">'
        f'Your board, backups and messages never run through a server of ours. '
        f'Here are the seven things that still touch Nonlinear’s makers, and your way around each one.</p>'
    )

    items = [
        ("The download and new versions", "Hosted on this project’s GitHub page.",
         f'Use another update address with its own public key, or build it yourself.{info("Update public key")}',
         f'<a href="VersionSettings.dc.html" style="{LINK}; {SMALL}">Change…</a>'),
        ("Apple’s signature", "Made with an Apple developer membership.",
         "Your own build opens on this Mac without one, or sign with your own membership.", ""),
        ("Public file for signing in at some services", "One small file naming Nonlinear at our address.",
         "Type your own app number, or the address of your own file.", ""),
        ("Sign in with ChatGPT", "Needs one registered app at OpenAI.",
         "Register your own app there, or use an API key.", ""),
        ("Where a trouble report goes", "Opens this project’s GitHub page. Nothing is sent by itself.",
         "Set another address in New versions.", f'<a href="ReportTrouble.dc.html" style="{LINK}; {SMALL}">Report…</a>'),
        ("Contact in notices to Apple, and service name", "Uses this project’s public address.",
         "Change the line under More options.", ""),
        ("The container for a server", "Published in this project’s list on GitHub.",
         "Build the container from the source in one step.", ""),
    ]

    cols = "display: grid; grid-template-columns: 312px minmax(0, 1fr) auto; align-items: center; gap: 16px"
    hdr = (
        f'<li style="{cols}; min-height: 34px; padding: 0 16px; background: var(--well); --ko: var(--well); {SMALL}; {B}; {MUT}">'
        f'<span>What and why</span><span>Your way around it</span><span></span></li>'
    )
    rows = [hdr] + [
        f'<li style="{cols}; padding: 10px 16px 11px; border-top: 1px solid var(--line); line-height: 1.4">'
        f'<span style="min-width: 0"><span style="display: block; font-size: 14px; font-weight: 700">{what}</span>'
        f'<span style="display: block; {SMALL}; {MUT}">{why}</span></span>'
        f'<span style="min-width: 0; font-size: 14px; color: var(--ink); text-wrap: pretty">{way}</span>'
        f'<span style="min-width: 54px; text-align: right">{act}</span></li>'
        for what, why, way, act in items
    ]

    honest_foot = (
        f'<div style="margin-top: 14px">'
        + quiet_bar(
            p, "seal",
            f'<strong>With nothing turned on, Nonlinear calls no address on the internet.</strong> '
            f'<span style="{SMALL}; {MUT}">Every address in the program is listed with its reason in <span style="{MONO}">docs/addresses.txt</span>.</span>',
            f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Show all addresses</button>',
            col="--done",
        )
        + '</div>'
    )

    body = sub_settings_frame(
        p, "prefs", "versions",
        [("New versions", "VersionNew.dc.html"), ("What hangs on the makers", "")],
        column(lead + card(rows, "What hangs on the makers") + honest_foot, wide=880, pad=18),
    )
    return page("What hangs on the makers", p, body)

# ------------------------------------------------ 14. ProjectNewHome: "This project lives with Tomas now"
def ProjectNewHome():
    """Task 21 of Where it runs: a shared project handed over to another person's home,
    signed by both homes, with honest warning and one-press join or keep-copy choice."""
    p = Page()
    head = projhead(p, "issues").replace("Claims and status", "Phone app")
    # Remove "New issue" button until Fred chooses whether to join
    idx = head.index(f'<button style="{PRIM}">')
    head = head[:idx] + head[head.index("</button>", idx) + 9:]

    pair_faces = (
        f'<div style="display: flex; align-items: center; gap: 10px; margin-bottom: 14px">'
        f'{pic(p, "Nora", 44)}'
        f'<span style="display: flex; {MUT}">{p.ic("chevron", 18)}</span>'
        f'{pic(p, "Tomas", 44)}'
        f'<div style="margin-left: 6px; line-height: 1.35">'
        f'<span style="display: block; {SMALL}; {MUT}">Project handover · Phone app (19 issues, 6 pages)</span>'
        f'<h2 style="margin: 0; font-size: 24px; line-height: 1.2; font-weight: 700">This project lives with Tomas now</h2>'
        f'</div></div>'
    )

    verified = (
        f'<div style="display: flex; align-items: center; gap: 10px; padding: 10px 14px; '
        f'border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well); {SMALL}; line-height: 1.4">'
        f'{p.st("done", 18)}'
        f'<span style="flex: 1"><strong>Signed by both Nora and Tomas</strong> on December 18 at 2:10 PM. '
        f'Your Nonlinear connects to Tomas’s way (<span style="{MONO}">{TOMAS_ADDR}</span>) without pairing again.</span></div>'
    )

    def fact_row(ic, col, title_t, body_t, first=False):
        return (
            f'<li style="display: flex; align-items: flex-start; gap: 13px; padding: 13px 16px 14px'
            f'{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'<span style="display: flex; padding-top: 2px; color: var({col})">{p.ic(ic, 19)}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.48">'
            f'<span style="display: block; font-size: 15px; font-weight: 700">{title_t}</span>'
            f'<span style="display: block; margin-top: 2px; {MUT}; max-width: 66ch; text-wrap: pretty">{body_t}</span>'
            f'</div></li>'
        )
    facts_card = (
        f'<div style="margin-top: 16px">'
        + card([
            fact_row("person", "--prog", "Tomas can read what you write here from now on",
                     "Phone app now lives on Tomas’s board. Only join if you want Tomas to see your future comments, issues and pages here.", True),
            fact_row("check", "--done", "Your open claims end cleanly first",
                     "Merino and Jacob leave their handoff notes on the issues before the project moves. Nothing you wrote is lost."),
            fact_row("folder", "--mut", "If you don’t join, your copy stays here",
                     "Phone app stays on your board as of December 18, marked “Ended”, and nothing more is sent to Tomas."),
        ], "What joining means")
        + '</div>'
    )

    acts = (
        f'<div style="margin-top: 20px; display: flex; flex-wrap: wrap; align-items: center; gap: 10px">'
        f'<button style="{PRIM}; height: 38px; padding: 0 18px; font-size: 15px">Join at Tomas’s home</button>'
        f'<button style="{SEC}; height: 38px; padding: 0 15px; font-size: 15px">Keep my copy as of December 18</button>'
        f'</div>'
    )
    gone_note = (
        f'<p style="margin: 18px 0 0; padding-top: 14px; border-top: 1px solid var(--line); {SMALL}; line-height: 1.5; max-width: 72ch; {MUT}; text-wrap: pretty">'
        f'<strong>What if a home stops answering for good?</strong> After 30 days without an answer (or your chosen time, or Never), '
        f'whoever was allowed a copy can make their own project and invite others anew. Nobody becomes the home of others by themselves.</p>'
    )

    body = column(pair_faces + verified + facts_card + acts + gone_note, wide=760, pad=36)
    return page("This project lives with Tomas now", p, sidebar(p, "Phone app") + main(head + body))

# ------------------------------------------------ 15. LentModelLender: lent model (lender side)
def LentModelLender():
    """Task 22, lender side: Crew and accounts > Your own models, Fred lending Gemma 27B to Nora
    and Tomas with daily request limits, end date, live Stop, memory warning, and no tools/files."""
    p = Page()
    mac_top = (
        sec_head("On this Mac", f'<span style="{SMALL}; {MUT}; {NUM}">64 GB memory · 18 GB free now</span>', top=0)
        + card([
            f'<li style="display: flex; align-items: center; gap: 12px; padding: 10px 14px 10px 16px">'
            f'{p.ic("mac", 19, "color: var(--acc)")}'
            f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
            f'<span style="font-size: 15px; font-weight: 700">Gemma 27B</span> <span style="{SMALL}; {MUT}">Splash · Running · 16 GB in memory · Shut in</span></div>'
            f'<span style="{SMALL}; {MUT}">Lent to 2 people</span>'
            f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Stop</button></li>',
        ], "Model on this Mac")
    )

    # Hero card: Gemma 27B lent to Nora
    nora_head = (
        f'<div style="display: flex; align-items: center; gap: 12px; padding: 12px 14px 12px 16px; '
        f'border-bottom: 1px solid var(--line); background: var(--soft); --ko: var(--soft)">'
        f'{pic(p, "Nora", 34)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.36">'
        f'<div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">'
        f'<strong style="font-size: 15px">Nora</strong>'
        f'<span style="{SMALL}; {MUT}">uses <strong>Gemma 27B</strong> on this Mac</span></div>'
        f'<span style="display: inline-flex; align-items: center; gap: 6px; {SMALL}; color: var(--ink)">'
        f'{p.st("progress", 15)}<strong>Answering Nora now</strong> · Queued behind your own chats</span>'
        f'</div>'
        f'<div style="display: flex; align-items: center; gap: 8px; flex: none">'
        f'<button style="{RED_PRIM}; height: 30px; padding: 0 12px; {SMALL}">Stop now</button>'
        f'<button style="{SEC}; height: 30px; padding: 0 10px; {SMALL}">Stop lending…</button></div></div>'
    )
    def ctrl_row(label, sub, right_ctrl, first=False):
        return (
            f'<li style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; padding: 10px 16px'
            f'{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'<div style="flex: 1; min-width: 200px; line-height: 1.38">'
            f'<span style="display: block; {B}">{label}</span>'
            f'<span style="display: block; {SMALL}; {MUT}; {NUM}">{sub}</span></div>'
            f'{right_ctrl}</li>'
        )
    nora_ctrls = (
        f'<ul aria-label="Limits for Nora" style="{UL}">'
        f'{ctrl_row("Requests a day", "14 of 50 used today · Resets at midnight", rad(p, "Requests a day for Nora", "50", "25", "50", "200", "Other…", "No limit", pad=8), True)}'
        f'{ctrl_row("Lend until", "Good until January 15", rad(p, "Lend until for Nora", "January 15", "January 15", "30 days", "Other…", "Never", pad=8))}'
        f'</ul>'
    )
    honest_box = (
        f'<div style="padding: 11px 16px 12px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}; line-height: 1.48">'
        f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px 18px">'
        f'<span><strong>It uses this Mac’s memory.</strong> Stops within a second if you press Stop now.</span>'
        f'<span><strong>Words only:</strong> no tool, no file and no folder of yours goes along.</span>'
        f'<span><strong>Private by Nora’s choice:</strong> Nora’s words aren’t kept in your log.</span>'
        f'<span><strong>Over Your Cloudflare account</strong> (about 2% of today). On Supabase, Straight to this Mac is better for this.</span>'
        f'</div></div>'
    )
    nora_card = (
        f'<section aria-label="Gemma 27B lent to Nora" style="border: 1.5px solid var(--acc); border-radius: 10px; '
        f'background: var(--card); --ko: var(--card); overflow: hidden">{nora_head}{nora_ctrls}{honest_box}</section>'
    )

    # Second quiet lent row
    tomas_card = (
        f'<div style="margin-top: 10px">'
        + card([
            f'<li style="display: flex; align-items: center; gap: 12px; padding: 10px 14px 10px 16px">'
            f'{pic(p, "Tomas", 30)}'
            f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
            f'<span style="font-size: 15px; font-weight: 700">Tomas</span> '
            f'<span style="{SMALL}; {MUT}">uses Gemma 27B · Idle · 3 requests today · No daily limit · Never ends</span></div>'
            f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Manage…</button></li>',
        ], "Other lent models")
        + '</div>'
    )

    lent_sec = (
        sec_head("Lent to other people", f'<button style="{PRIM}; height: 30px; padding: 0 12px; {SMALL}">{p.ic("plus", 14)}Lend a model…</button>', top=16)
        + nora_card + tomas_card
    )

    foot = (
        f'<p style="margin: 12px 2px 0; {SMALL}; line-height: 1.5; max-width: 76ch; {MUT}; text-wrap: pretty">'
        f'Nothing is lent before you press for one person and one model. Only your own models can be lent this way, never a model of an AI account.</p>'
    )

    body = settings_frame(
        p, "crew", "own", "Your own models",
        column(mac_top + lent_sec + foot, wide=860, pad=18),
        right=saved(p),
    )
    return page("A lent model: lender side", p, body)

# ------------------------------------------------ 16. LentModelBorrower: lent model (borrower side)
def LentModelBorrower():
    """Task 22, borrower side (Nora's Mac): On Fred's computer in Your own models,
    honest warning always in sight, sleeping lender card, and how it appears in a chat."""
    p = Page()
    lead = (
        f'<p style="margin: 0 0 12px; font-size: 14px; line-height: 1.45; {MUT}; max-width: 74ch">'
        f'Models that people you share with lent to you over your sealed line. Costs nothing to you.</p>'
    )

    # Card 1: On Fred's computer (ready)
    fred_head = (
        f'<div style="display: flex; align-items: center; gap: 12px; padding: 12px 14px 12px 16px; '
        f'border-bottom: 1px solid var(--line); background: var(--soft); --ko: var(--soft)">'
        f'{face(p, "Fred", 34)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
        f'<div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">'
        f'<strong style="font-size: 15px">On Fred’s computer</strong>'
        f'{pill("Gemma 27B", "acc", "height: 21px; padding: 0 8px")}'
        f'<span style="{SMALL}; {MUT}; {NUM}">14 of 50 requests used today · Good until January 15</span></div>'
        f'<span style="display: inline-flex; align-items: center; gap: 6px; {SMALL}; color: var(--ink)">'
        f'{p.st("done", 15)}<strong>Ready</strong> · Over your sealed line · Costs nothing</span></div>'
        f'<div style="display: flex; align-items: center; gap: 8px; flex: none">'
        f'<button style="{PRIM}; height: 30px; padding: 0 12px; {SMALL}">Start a chat…</button>'
        f'<button style="{QUIET}; height: 30px; {SMALL}">Stop using</button></div></div>'
    )
    fred_warn = (
        f'<div style="display: flex; align-items: center; gap: 10px; padding: 10px 16px; '
        f'border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'{p.ic("flag", 17, "color: var(--prog)")}'
        f'<span style="flex: 1; font-size: 14px"><strong>Fred’s computer reads what you write.</strong> '
        f'<span style="{SMALL}; {MUT}">Words only: no files or tools on either computer.</span></span>'
        f'<span style="display: inline-flex; align-items: center; gap: 1px; {SMALL}; {MUT}; white-space: nowrap">Chats only{info("Chats only")}</span></div>'
    )
    fred_log = (
        f'<div style="display: flex; align-items: center; gap: 14px; padding: 10px 16px">'
        f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
        f'<span style="display: block; {B}">Ask Fred’s Mac not to keep my words in its log</span>'
        f'<span style="display: block; {SMALL}; {MUT}">Fred still sees how many requests you used today.</span></div>'
        f'<span style="flex: none; margin-right: -6px">{flip(True, "Ask Fred’s Mac not to keep my words in its log")}</span></div>'
    )
    fred_card = (
        f'<section aria-label="On Fred’s computer" style="border: 1.5px solid var(--acc); border-radius: 10px; '
        f'background: var(--card); --ko: var(--card); overflow: hidden">{fred_head}{fred_warn}{fred_log}</section>'
    )

    # Card 2: Sleeping lender (exact wording from Task 22!)
    tomas_sleep = (
        f'<div style="margin-top: 10px">'
        + card([
            f'<li style="display: flex; align-items: center; gap: 12px; padding: 11px 16px">'
            f'{pic(p, "Tomas", 32)}'
            f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
            f'<div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">'
            f'<strong style="font-size: 15px">On Tomas’s computer</strong>'
            f'<span style="{SMALL}; {MUT}">Llama 70B · Lent by Tomas</span></div>'
            f'<span style="display: inline-flex; align-items: center; gap: 6px; {SMALL}; font-weight: 600; color: var(--prog)">'
            f'{p.ic("moon", 15)}Tomas’s computer isn’t there right now</span> '
            f'<span style="{SMALL}; {MUT}">· Works again when it wakes up.</span></div>'
            f'<button style="{QUIET}; height: 28px; {SMALL}">Stop using</button></li>',
        ], "Sleeping lent model")
        + '</div>'
    )

    # Preview of what Nora sees while chatting with Gemma 27B on Fred's computer
    chat_preview = (
        sec_head("In a chat on Fred’s computer", top=18)
        + f'<section aria-label="Chat using Gemma 27B on Fred’s computer" style="border: 1px solid var(--line); border-radius: 10px; '
        f'background: var(--card); --ko: var(--card); overflow: hidden">'
        f'<div style="display: flex; align-items: center; gap: 9px; padding: 9px 14px; border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}">'
        f'{face(p, "Fred", 20)}<strong>Phone lock screen copy</strong>'
        f'<span style="{MUT}">· Gemma 27B on Fred’s computer</span>'
        f'<span style="flex: 1"></span><span style="{MUT}; {NUM}">14 of 50 today</span></div>'
        f'<div style="padding: 13px 16px; display: flex; flex-direction: column; gap: 10px">'
        f'<div style="align-self: flex-end; max-width: 72%; padding: 8px 12px; border-radius: 11px 11px 3px 11px; background: var(--soft); --ko: var(--soft); font-size: 14px">'
        f'Can you tighten these three lock-screen lines so none wraps on a small iPhone?</div>'
        f'<div style="max-width: 68ch; font-size: 14px; line-height: 1.5">'
        f'Here is a shorter version for each line: “Jacob has a question”, “Merino needs your check”, and “Weld is stuck”. Each fits on one line at 320 pixels.</div>'
        f'<div style="display: flex; align-items: center; gap: 8px; padding: 5px 6px 5px 12px; border: 1px solid var(--line); border-radius: 9px; background: var(--panel); --ko: var(--panel)">'
        f'<span style="flex: 1; {SMALL}; {MUT}">Write to Gemma 27B…</span>'
        f'<span style="{SMALL}; {B}; padding: 3px 8px; border: 1px solid var(--line); border-radius: 6px">Gemma 27B, Fred’s computer</span>'
        f'<button aria-label="Send" style="width: 28px; height: 28px; display: grid; place-items: center; border: 0; border-radius: 7px; background: var(--acc); color: var(--onacc)">{p.ic("send", 14)}</button></div>'
        f'<p style="margin: -2px 2px 0; display: flex; align-items: center; gap: 7px; {SMALL}; color: var(--ink)">'
        f'{p.ic("flag", 14, "color: var(--prog)")}<strong>Fred’s computer reads what you write.</strong> '
        f'<span style="{MUT}">Words only · No cost to you.</span></p>'
        f'</div></section>'
    )

    body = settings_frame(
        p, "crew", "own", "Your own models",
        column(lead + sec_head("On other people’s computers", top=0) + fred_card + tomas_sleep + chat_preview, wide=860, pad=18),
        right=saved(p),
    )
    return page("A lent model: borrower side", p, body)

# ------------------------------------------------ 17. ServerHomeStatus (+ Dark): home on a server, how it is
def ServerHomeStatus(mode="Light"):
    """Part three of Where it runs: how the home on a server looks while running."""
    p = Page()
    right_hdr = pill(f"Home: {HOME_ADDR}", "acc")

    # Top hero status card
    hero = (
        f'<section aria-label="Home on a server status" style="border: 1.5px solid var(--acc); border-radius: 10px; '
        f'background: var(--card); --ko: var(--card); overflow: hidden">'
        f'<div style="display: flex; align-items: center; gap: 13px; padding: 14px 16px; border-bottom: 1px solid var(--line); background: var(--soft); --ko: var(--soft)">'
        f'{p.st("done", 22)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<div style="display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 9px">'
        f'<strong style="font-size: 16px">Your board lives on {HOME_ADDR}</strong>'
        f'<span style="{SMALL}; {MUT}; {NUM}">{named("Home #2", "Home number")} · Linux</span></div>'
        f'<span style="display: block; {SMALL}; color: var(--ink)">Connected over an open line · Always awake · Last backup 14 min ago</span>'
        f'</div>'
        f'<button style="{SEC}; height: 30px; padding: 0 12px; {SMALL}">Try it</button></div>'
        f'<div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; padding: 12px 16px; {NUM}">'
        + "".join(
            f'<div style="line-height: 1.35"><span style="display: block; font-size: 17px; font-weight: 700">{val}</span>'
            f'<span style="display: block; {SMALL}; {MUT}">{lab}</span></div>'
            for val, lab in [("142 issues", "2.1 GB on server"), ("2 phones", "8 people connected"), ("6 agents", "on 2 Macs"), ("2 devices", "signed as owner")]
        )
        + f'</div>'
        f'<div style="display: flex; align-items: center; gap: 10px; padding: 10px 16px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}">'
        f'{p.ic("flag", 17, "color: var(--prog)")}'
        f'<span style="flex: 1"><strong>Whoever runs this server can read everything on it, and its keys.</strong> '
        f'<span style="{MUT}">People who join see: “This board is on a server that Fred looks after. They can read all of it.”</span></span>'
        f'</div></section>'
    )

    # What runs where
    def where_row(ic, col, title_t, place_t, sub_t, right_t="", first=False):
        return (
            f'<li style="display: flex; align-items: center; gap: 13px; padding: 12px 14px 13px 16px'
            f'{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'<span style="display: flex; color: var({col})">{p.ic(ic, 20)}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
            f'<div><strong style="font-size: 15px">{title_t}</strong> '
            f'<span style="{SMALL}; {MUT}">· {place_t}</span></div>'
            f'<span style="display: block; {SMALL}; {MUT}; max-width: 68ch; text-wrap: pretty">{sub_t}</span>'
            f'</div>{right_t}</li>'
        )
    where_sec = (
        sec_head("What runs where", top=18)
        + card([
            where_row("cloud", "--acc", "Board, claims and backups", f"{HOME_ADDR} (Linux)",
                      "Decides claims, keeps history, and answers phones and people while this Mac sleeps.",
                      f'<span style="{SMALL}; font-weight: 600; color: var(--done); white-space: nowrap">Online</span>', True),
            where_row("mac", "--mut", "Window, git and your agents", "This Mac · Mac helper on",
                      "Merino, Shetland, Jacob and Weld run here on your AI plans through non with a ticket. Your local folders stay here.",
                      f'<a href="ServerHomeSettings.dc.html" style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Tickets (4)</a>'),
            where_row("folder", "--mut", "Old copy on this Mac", "Read-only as of December 16",
                      "Kept untouched so you can look back or bring the home back to this Mac at any time.",
                      f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Bring it back…</button>'),
        ], "What runs where")
    )

    actions = (
        f'<div style="margin-top: 16px; display: flex; flex-wrap: wrap; align-items: center; gap: 10px">'
        f'<a href="ServerHomeSettings.dc.html" style="{SEC}">Server settings…</a>'
        f'<a href="ServerHomeMove.dc.html" style="{SEC}">Move to another server…</a>'
        f'<span style="flex: 1"></span>'
        f'<span style="{SMALL}; {MUT}">This window always shows which home you are looking at above.</span>'
        f'</div>'
    )

    body = sub_settings_frame(
        p, "prefs", "getsthere",
        [("How it gets there", "HowItGets.dc.html"), ("Home on a server", "")],
        column(hero + where_sec + actions, wide=860, pad=20),
        right=right_hdr,
    )
    return page("Home on a server: how it is", p, body, mode=mode)

# ------------------------------------------------ 18. ServerHomeMove: moving the home to a server
def ServerHomeMove():
    """Task 19: Handing the home over from This Mac (#1) to a server (#2)."""
    p = Page()
    lead = intro("Hand your board over to a server of yours so it stays awake while this Mac sleeps. Only one home counts at a time.").replace("margin: 0 0 18px", "margin: 0 0 14px")

    def side_box(tag, name, sub, line2, active=False):
        edge = "border: 1.5px solid var(--acc); background: var(--soft); --ko: var(--soft)" if active else "border: 1px solid var(--line); background: var(--card); --ko: var(--card)"
        return (
            f'<div style="flex: 1; min-width: 0; box-sizing: border-box; padding: 13px 16px; border-radius: 10px; {edge}; line-height: 1.42">'
            f'<span style="{SMALL}; {MUT}">{tag}</span>'
            f'<h3 style="margin: 1px 0 2px; font-size: 16px; font-weight: 700">{name}</h3>'
            f'<span style="display: block; {SMALL}; {MUT}; {NUM}">{sub}</span>'
            f'<span style="display: flex; align-items: center; gap: 6px; margin-top: 6px; {SMALL}">{line2}</span></div>'
        )
    pair = (
        f'<div style="display: flex; align-items: center; gap: 11px; margin-bottom: 16px">'
        f'{side_box("From", "This Mac", "Home #1 · 142 issues, 2.1 GB", "4 agents working · 2 phones, 8 people")}'
        f'<span style="display: flex; flex: none; {MUT}">{p.ic("chevron", 20)}</span>'
        f'{side_box("To", HOME_ADDR, "Home #2 · Linux · 84 GB free", p.st("done", 16) + "<strong>Checked · Owner paired (417 082)</strong>", True)}'
        f'</div>'
    )

    def step_row(n, heading, sub, first=False):
        return (
            f'<li style="display: flex; align-items: flex-start; gap: 12px; padding: 11px 16px 12px'
            f'{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'{num_badge(n)}'
            f'<div style="flex: 1; min-width: 0; line-height: 1.44">'
            f'<span style="display: block; {B}">{heading}</span>'
            f'<span style="display: block; {SMALL}; {MUT}; max-width: 70ch; text-wrap: pretty">{sub}</span></div></li>'
        )
    steps_card = (
        sec_head("What happens when you hand it over", top=0)
        + card([
            step_row(1, "This Mac pauses writes and makes a final checked backup",
                     "Live claims stay live, and nothing written in between is lost.", True),
            step_row(2, f"Keys travel sealed to {HOME_ADDR}",
                     f"Only after the server checks every byte does it become Home #2.{info('Home number')} Old backups (#1) are refused from then on."),
            step_row(3, "Phones, agents and 8 people follow without pairing again",
                     "Your Mac stays connected as a window and runs local agents with tickets."),
            step_row(4, "This Mac keeps a read-only copy",
                     "You can press “Bring it back” at any time after stopping the server."),
        ], "Handover steps")
    )

    honest = (
        f'<div style="margin-top: 14px">'
        + quiet_bar(
            p, "flag",
            f'<strong>Whoever runs {HOME_ADDR} can read everything on it, and these keys.</strong>'
            f'<span style="display: block; margin-top: 2px; {SMALL}; {MUT}">'
            f'Nora and 7 others will see: “This board is on a server that Fred looks after. They can read all of it.”</span>',
            col="--prog",
        )
        + '</div>'
    )

    bar = (
        f'<div style="display: flex; align-items: center; gap: 10px; margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--line)">'
        f'<span style="flex: 1; {SMALL}; {MUT}">You can break this off at any point before the final sign-off.</span>'
        f'<a href="ServerHomeStatus.dc.html" style="{SEC}; height: 34px">Cancel</a>'
        f'<a href="ServerHomeStatus.dc.html" style="{PRIM}; height: 34px; padding: 0 16px">Hand the home over</a></div>'
    )

    body = sub_settings_frame(
        p, "prefs", "getsthere",
        [("How it gets there", "HowItGets.dc.html"), ("Move home to a server", "")],
        column(lead + pair + steps_card + honest + bar, wide=840, pad=18),
    )
    return page("Moving the home to a server", p, body)

# ------------------------------------------------ 19. ServerHomeSettings: its settings
def ServerHomeSettings():
    """Tasks 15, 16, 17, 19: Settings of the home on a server (keys without Keychain,
    owner devices, Mac agent helper & tickets, and folded More options)."""
    p = Page()

    # 1. Keys on the server (Task 15)
    key_choices = (
        f'<div role="radiogroup" aria-label="How keys are kept on the server" style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 8px">'
        f'{purpose(True, "Private folder on the server", "Readable only by the server user. Comes back by itself after a power cut.")}'
        f'{purpose(False, "Password at each start", "Keys stay locked on disk. You type the password after every restart, so it won’t wake by itself.")}'
        f'</div>'
    )
    keys_card = (
        f'<section aria-label="Keys on the server" style="padding: 13px 16px 14px; border: 1px solid var(--line); '
        f'border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 10px">'
        f'<h2 style="margin: 0; font-size: 15px; font-weight: 700">Keys on {HOME_ADDR}</h2>'
        f'<span style="{SMALL}; {MUT}">Linux has no Mac Keychain</span></div>'
        f'{key_choices}'
        f'<p style="margin: 9px 2px 0; {SMALL}; color: var(--ink); font-weight: 500">'
        f'Whoever runs this server can read everything on it, and these keys. Keys are never in the database or a backup.</p>'
        f'</section>'
    )

    # 2. Owner devices (Task 15)
    dev_row = lambda ic, name, sub, right_h, first=False: (
        f'<li style="display: flex; align-items: center; gap: 12px; padding: 10px 14px 10px 16px'
        f'{"" if first else "; border-top: 1px solid var(--line)"}">'
        f'{p.ic(ic, 18, MUT)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
        f'<span style="{B}">{name}</span> <span style="{SMALL}; {MUT}">· {sub}</span></div>'
        f'{right_h}</li>'
    )
    owners_sec = (
        sec_head("Owner devices", f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">{p.ic("plus", 14)}Add a device…</button>', top=14)
        + card([
            dev_row("mac", "Fred’s MacBook Pro", "This Mac · Paired December 16", pill("Owner", "acc", "height: 22px; padding: 0 8px"), True),
            dev_row("mac", "Fred’s Mac Studio", "Paired December 17 · Needs an owner’s yes to add more", f'<button style="{QUIET}; height: 28px; {SMALL}">Remove</button>'),
            f'<li style="padding: 8px 16px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}; {MUT}">'
            f'All owner devices lost? Run <code style="{MONO}; color: var(--ink)">nonlinear-server new-owner</code> on the server itself.</li>',
        ], "Owner devices")
    )

    # 3. Agents on this Mac (Task 17)
    agents_sec = (
        sec_head("Agents on this Mac", top=14)
        + card([
            f'<li style="display: flex; align-items: center; gap: 14px; padding: 10px 16px">'
            f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
            f'<span style="display: block; {B}">Mac helper for local git, gh and AI programs</span>'
            f'<span style="display: block; {SMALL}; {MUT}">Starts agents and watches folders on this Mac, then reports to {HOME_ADDR}.</span></div>'
            f'<span style="flex: none; margin-right: -6px">{flip(True, "Mac helper")}</span></li>',
            f'<li style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; padding: 10px 16px; border-top: 1px solid var(--line)">'
            f'<div style="flex: 1; min-width: 200px; line-height: 1.38">'
            f'<span style="display: block; {B}">Agent tickets (4 active)</span>'
            f'<span style="display: block; {SMALL}; {MUT}">New tickets expire after:</span></div>'
            f'{rad(p, "Agent ticket lifetime", "Never", "Never", "30 days", "Other…", pad=9)}'
            f'<button style="{SEC}; height: 30px; padding: 0 10px; {SMALL}">New ticket…</button></li>',
        ], "Agents on this Mac")
    )

    # 4. Folded More options
    more_card = (
        f'<div style="margin-top: 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'{_fold_row(p, "More options", 3, "Bring the home back to this Mac, tunnel from another network, and how long server backups stay (For good).", pad=16)}</div>'
    )

    body = sub_settings_frame(
        p, "prefs", "getsthere",
        [("How it gets there", "HowItGets.dc.html"), ("Home on a server", "ServerHomeStatus.dc.html"), ("Settings", "")],
        column(keys_card + owners_sec + agents_sec + more_card, wide=860, pad=18),
        right=saved(p),
    )
    return page("Home on a server: settings", p, body)

# ------------------------------------------------ 20. WalksFailedFour: four WalkFailed side by side
def WalksFailedFour():
    """Four representative guided-way failures side by side in small windows (2 from Where it runs,
    2 from Where work is saved), each with the real reason, real next step, and copyable raw answer."""
    p = Page()

    def fail_window(walk_name, plan_tag, step_label, heading, pill_text, probably, try_first, raw_text, prim_btn, sec_btn):
        hdr = (
            f'<div style="display: flex; align-items: center; gap: 8px; padding: 9px 13px; '
            f'border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
            f'{MARK.replace(chr(34) + "24" + chr(34), chr(34) + "18" + chr(34))}'
            f'<strong style="font-size: 14px; white-space: nowrap">{walk_name}</strong>'
            f'<span style="{SMALL}; {MUT}; white-space: nowrap">· {step_label}</span>'
            f'<span style="flex: 1"></span>'
            f'<span style="{SMALL}; {MUT}; white-space: nowrap">{plan_tag}</span></div>'
        )
        alert_top = (
            f'<div style="display: flex; align-items: center; gap: 9px; padding: 9px 12px; '
            f'border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
            f'{p.st("stuck", 17)}'
            f'<h3 style="margin: 0; flex: 1; min-width: 0; font-size: 15px; font-weight: 700">{heading}</h3>'
            f'{stuck_pill(pill_text)}</div>'
        )
        alert_body = (
            f'<div style="padding: 10px 12px 11px; display: flex; flex-direction: column; gap: 7px; font-size: 13.5px; line-height: 1.44">'
            f'<dl style="margin: 0; display: grid; grid-template-columns: 112px minmax(0, 1fr); gap: 6px 10px">'
            f'<dt style="{MUT}; font-weight: 600">What it is</dt><dd style="margin: 0; text-wrap: pretty">{probably}</dd>'
            f'<dt style="color: var(--ink); font-weight: 700">Try this first</dt><dd style="margin: 0; text-wrap: pretty"><strong>{try_first}</strong></dd>'
            f'</dl>'
            f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 7px; margin-top: 3px; padding-top: 8px; border-top: 1px solid var(--line)">'
            f'<button style="{PRIM}; height: 28px; padding: 0 11px; {SMALL}">{prim_btn}</button>'
            f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">{sec_btn}</button>'
            f'<a href="WalkAsk.dc.html" style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Ask an agent</a>'
            f'</div></div>'
        )
        alert_box = (
            f'<div role="alert" style="border: 1.5px solid var(--stuck); border-radius: 9px; '
            f'background: var(--card); --ko: var(--card); overflow: hidden">{alert_top}{alert_body}</div>'
        )
        raw_box = (
            f'<div style="margin-top: auto; border: 1px solid var(--line); border-radius: 8px; background: var(--card); --ko: var(--card); overflow: hidden">'
            f'<div style="display: flex; align-items: center; gap: 8px; padding: 5px 9px 5px 11px; border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}">'
            f'<strong style="color: var(--ink)">Exact answer</strong>'
            f'<span style="flex: 1; {MUT}">Key never copied</span>'
            f'<button style="{SEC}; height: 24px; padding: 0 8px; {SMALL}">Copy</button></div>'
            f'<pre style="margin: 0; padding: 7px 11px; {MONO}; line-height: 1.42; white-space: pre-wrap; overflow-wrap: anywhere; color: var(--ink)">{raw_text}</pre>'
            f'</div>'
        )
        return (
            f'<section aria-label="{walk_name}: {heading}" style="min-width: 0; border: 1px solid var(--line); '
            f'border-radius: 12px; background: var(--panel); --ko: var(--panel); display: flex; flex-direction: column; overflow: hidden">'
            f'{hdr}<div style="flex: 1; padding: 12px 13px; display: flex; flex-direction: column; gap: 10px">'
            f'{alert_box}{raw_box}</div></section>'
        )

    w1 = fail_window(
        "supabase", "Where it runs", "Step 2 of 6",
        "That is your secret key", "Blocked on this Mac",
        "You pasted a secret key, which opens everything in that Supabase project. Nonlinear refused it before saving or sending anything.",
        "Open Project Settings › API Keys at Supabase, copy the Publishable key instead, and paste it here.",
        "Blocked before sending: secret key (sb_secret_…) is never accepted. Memory cleared.",
        "Open Supabase keys", "Paste again",
    )
    w2 = fail_window(
        "straight-tailscale", "Where it runs", "Step 2 of 4",
        "Certificates aren’t turned on in Tailscale", "Check failed",
        f"Certificates are still off for your tailnet.{info('Tailnet')} Turning them on puts this Mac’s Tailscale name into a public list.",
        "Open Tailscale’s settings page, turn on certificates for your network, then press Look again.",
        "tailscale cert: https certificates are not enabled for your tailnet",
        "Open Tailscale settings", "Look again",
    )
    w3 = fail_window(
        "place-storage", "Where work is saved", "Step 4 of 4",
        "This key can only read", "Check failed",
        "Nonlinear couldn’t write the small test file to nonlinear-backups because this Cloudflare R2 key only has read permission.",
        "Open R2 API Tokens at Cloudflare, make a key that can read and write this bucket, and paste it in step 3.",
        "Status 403 from r2.example.com · AccessDenied: PutObject not allowed for this token",
        "Open R2 tokens", "Back to step 3",
    )
    w4 = fail_window(
        "copy-supabase", "Where work is saved", "Step 4 of 5",
        "This is the direct database address", "Check failed",
        "Supabase’s direct address works only with the newer kind of internet address, which this Mac’s network doesn’t have.",
        "In Supabase, open Connect, choose Session pooler, copy that address and paste it above. No project password needed.",
        f"connect db.{COPY_ADDR}:5432: no route to host (ipv6 only)",
        "Open Supabase Connect", "Paste again",
    )

    head = (
        f'<header><h1 style="margin: 0; font-size: 22px; line-height: 1.2; font-weight: 700">Four guided ways when a step fails</h1>'
        f'<p style="margin: 4px 0 0; font-size: 15px; {MUT}">Two from Where it runs and two from Where work is saved: plain reason, real next step, and exact answer without any key.</p></header>'
    )
    grid = f'<div style="flex: 1; min-height: 0; display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; gap: 16px">{w1}{w2}{w3}{w4}</div>'
    sheet = f'<main style="flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 16px">{head}{grid}</main>'
    return wrap(
        "Four guided ways when a step fails",
        sheet, p, 1440, 900,
        "box-sizing: border-box; height: 100vh; overflow: hidden; padding: 24px 28px; display: flex; flex-direction: column",
    )

# ------------------------------------------------ Export rows for build.py (set saved)
SV = [
 [
  ("DataFolderDrive", "Another folder: a network drive and Use it anyway", DataFolderDrive, False),
  ("DataFolderCloud", "Another folder: cloud app folder and disk away at start", DataFolderCloud, False),
  ("BackupsLocked", "Backups: locked at Cloudflare R2", BackupsLocked, False),
  ("RecoveryPage", "Locked backups: recovery page to keep", RecoveryPage, False),
  ("NewMacRestore", "Coming back on a new Mac", NewMacRestore, False),
  ("BackupsLockedSmall", "Backups: locked at Cloudflare R2, small window", lambda: BackupsLocked(small=True), True),
  ("BackupsLockedDark", "Backups: locked at Cloudflare R2, dark", lambda: BackupsLocked(mode="Dark"), False),
 ],
 [
  ("DatabaseCopy", "Copy in a database: up to date, with ticks", DatabaseCopy, False),
  ("DatabaseCopyStates", "Copy in a database: behind and full", DatabaseCopyStates, False),
  ("DatabaseWishes", "Copy in a database: changes that come back, with a refused wish", DatabaseWishes, False),
  ("DatabaseCopySmall", "Copy in a database: up to date, small window", lambda: DatabaseCopy(small=True), True),
  ("DatabaseCopyDark", "Copy in a database: up to date, dark", lambda: DatabaseCopy(mode="Dark"), False),
 ],
 [
  ("SupabaseAsleep", "Supabase asleep after a week", SupabaseAsleep, False),
  ("AllowanceNearly", "Month’s free allowance nearly used", AllowanceNearly, False),
  ("ProjectWay", "A project with a way of its own", ProjectWay, False),
  ("HangsOnMakers", "What hangs on the makers", HangsOnMakers, False),
  ("ProjectNewHome", "This project lives with Tomas now", ProjectNewHome, False),
 ],
 [
  ("LentModelLender", "A lent model: lender side", LentModelLender, False),
  ("LentModelBorrower", "A lent model: borrower side", LentModelBorrower, False),
  ("ServerHomeStatus", "Home on a server: how it is", ServerHomeStatus, False),
  ("ServerHomeMove", "Home on a server: moving there", ServerHomeMove, False),
  ("ServerHomeSettings", "Home on a server: its settings", ServerHomeSettings, False),
  ("WalksFailedFour", "Four guided ways when a step fails", WalksFailedFour, False),
  ("ServerHomeStatusDark", "Home on a server: how it is, dark", lambda: ServerHomeStatus(mode="Dark"), False),
 ],
]
SVP = [
 [
  ("PhoneMoved", "Phone after a move: Scan once more", PhoneMoved, phone.SIZE),
 ],
]

SV = [[(name, title_, _saved_told(draw), small) for name, title_, draw, small in row] for row in SV]
SVP = [[(name, title_, _saved_told(draw), small) for name, title_, draw, small in row] for row in SVP]
