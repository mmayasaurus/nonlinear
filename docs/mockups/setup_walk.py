"""Stage 13, Part 3: the big setup at the first start, first half (set setup1).
First page ("How do you want to begin?"), "How much of it" and "What do you want to do with it?",
a chapter's page (a setting to change, something to try, something that is missing),
the list of chapters with some left for later, the six examples and one opened,
a setup file from somebody else with its texts to tick, "How do you like to work?" in one's
own words and everything it would set with "Only you can turn these on", and the end."""
import re
from kit import *
from accounts import MONO, QUIET
from accounts_more import CODEX, LINK, ONE, thumb
from chats import SMALL, UL, purpose, ring
from daily import CARET, DOWN, page, switch
from easy import TELL as EASY_TELL
from gets_there import pill, rad
from needs_you import TICKS, realtick
from routing import B, INFO, card, column, far, flip, fold, info, intro, named, told
from screens import MUT
from settings_list import _back_chevron, _fold_row
from walks import prog_pill, walk_footer

# Today is in the middle of December (December 18, 2026). All dates match that calendar.
SETUP_INFO = {
 "Issue": "One piece of work to track, from a small fix to a feature. It holds what “done” means, files and comments.",
 "Pull request": "A set of code changes sent to GitHub for review before it joins the main branch.",
 "Repository": "A project’s code folder on GitHub. Linking one lets Nonlinear watch pull requests and checks.",
 "Practice": "A window and database of its own, filled with twelve made-up issues or a copy from Linear. Nothing in it touches your real work or AI plans.",
 "Way of working": "The steps each issue goes through, such as building, running checks, reviewing and merging.",
 "Hook": "A small command an AI program runs while an agent works, so Nonlinear knows it is busy.",
 "Setup file": "A plain file ending in .nonlinear-setup that saves settings, ways of working and chosen instructions. Never holds keys or passwords.",
 "Unseen characters": "Hidden formatting marks or control characters inside text from outside. Nonlinear marks them so nothing slips past unseen.",
 "gh": "GitHub’s own free command-line tool. Nonlinear uses it to read repositories and pull requests without holding your password.",
}
assert all(len(t) <= 240 for t in SETUP_INFO.values()), [k for k, t in SETUP_INFO.items() if len(t) > 240]

def _setup_told(draw_fn):
    """Adds SETUP_INFO only while this file's drawings render, keeping INFO numbering untouched elsewhere."""
    def run():
        added = [k for k in SETUP_INFO if k not in INFO]
        INFO.update({k: SETUP_INFO[k] for k in added})
        try:
            return draw_fn()
        finally:
            for k in added:
                del INFO[k]
    return told(run)

# ------------------------------------------------ Shared frames and small pieces
def setup_bar(p, left_html, right_html="", small=False):
    h = 44 if small else 52
    pad = "7px 16px" if small else "9px 22px"
    return (
        f'<header style="flex: none; display: flex; align-items: center; gap: 10px; min-height: {h}px; '
        f'box-sizing: border-box; padding: {pad}; border-bottom: 1px solid var(--line)">'
        f'{left_html}<span style="flex: 1"></span>{right_html}</header>'
    )

def back_link(p, label, href):
    return (
        f'<a href="{href}" style="display: inline-flex; align-items: center; gap: 5px; height: 28px; '
        f'padding: 0 8px 0 4px; border-radius: 6px; {SMALL}; font-weight: 500; {MUT}; white-space: nowrap">'
        f'{_back_chevron(p, 13)}<span>{label}</span></a>'
    )

def setup_sheet(p, left_html, right_html, mid_html, foot_html="", wide=820, pad="28px 36px 0", small=False, main_thumb=None):
    """Full-window setup panel (like WalkOneSheet) for start, choices, examples, setup file and Set it up for me."""
    hdr = setup_bar(p, left_html, right_html, small)
    mid = (
        f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; justify-content: center; padding: {pad}">'
        f'<div style="width: {wide}px; max-width: 100%">{mid_html}</div></div>'
    )
    outer = main(hdr + mid + foot_html).replace("margin: 8px 8px 8px 0", "margin: 8px").replace("flex: 999 1 560px", "flex: 1")
    return outer + (thumb(*main_thumb) if main_thumb else "")

def depth_switch(p, active, small=False):
    """Lets the person switch how detailed the setup is on any chapter page."""
    return (
        f'<div style="flex: none; display: inline-flex; align-items: center; gap: 8px">'
        f'{"" if small else f"<span style=\"{SMALL}; {MUT}; white-space: nowrap\">How much</span>"}'
        f'{rad(p, "How much of the setup to show", active, "Basics", "Useful", "Everything", pad=7 if small else 9)}'
        f'</div>'
    )

def chapter_rail(p, groups, current_id, foot_link=("All chapters", "SetupChapters.dc.html", ""), foot_note="", small=False):
    """Left rail for chapter pages and the end screen, matching setup.py and walks.py.
    Each item is (id, label, state, href) where state is 'done' | 'current' | 'later' | 'todo'."""
    nav_w = 204 if small else 246
    pad = "11px 9px 10px" if small else "15px 11px 12px"
    row_py = "4px" if small else "5px"

    def item(cid, label, state, href):
        cur = cid == current_id
        if state == "done":
            mark = p.st("done", 15 if small else 16)
            sub = ""
        elif state == "current":
            mark = p.st("progress", 15 if small else 16)
            sub = ""
        elif state == "later":
            mark = p.ic("away", 15 if small else 16, "color: var(--prog)")
            sub = f'<span style="display: block; {SMALL}; {MUT}">Left for later</span>' if not small else ""
        else:
            mark = p.st("todo", 15 if small else 16)
            sub = ""
        bg = "background: var(--sel); --ko: var(--sel); font-weight: 600" if cur else "" if state != "todo" else MUT
        attr = f'href="{href}"' if href else 'role="link" tabindex="0"'
        return (
            f'<li><a {attr}{" aria-current=\"step\"" if cur else ""} '
            f'style="display: flex; align-items: flex-start; gap: 8px; padding: {row_py} 8px; border-radius: 7px; '
            f'font-size: {13 if small else 14}px; line-height: 1.32; {bg}">'
            f'<span style="display: flex; padding-top: 2px">{mark}</span>'
            f'<span style="min-width: 0"><span style="display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{label}</span>{sub}</span></a></li>'
        )

    grp_blocks = []
    for gname, rows in groups:
        hdr = f'<p style="margin: 0 0 3px; padding: 0 8px; {SMALL}; font-weight: 500; {MUT}">{gname}</p>' if gname else ""
        grp_blocks.append(f'<div>{hdr}<ol style="{UL}; display: flex; flex-direction: column; gap: 1px">{"".join(item(*r) for r in rows)}</ol></div>')

    fl_label, fl_href, fl_meta = foot_link
    overview = (
        f'<div style="padding-top: 8px; border-top: 1px solid var(--line)">'
        f'<a href="{fl_href}" style="display: flex; align-items: center; gap: 8px; height: {28 if small else 32}px; '
        f'padding: 0 8px; border-radius: 7px; {SMALL}; font-weight: 600; color: var(--acc)">'
        f'{p.ic("list", 15)}<span style="flex: 1; min-width: 0; white-space: nowrap">{fl_label}</span>'
        f'{f"<span style=\"{MUT}; font-weight: 400; white-space: nowrap\">{fl_meta}</span>" if fl_meta else ""}'
        f'</a></div>'
    ) if fl_label else ""

    note = foot_note or "You can change all of this later."
    return (
        f'<nav aria-label="Setup chapters" style="--ko: var(--side); flex: 0 0 {nav_w}px; width: {nav_w}px; '
        f'box-sizing: border-box; padding: {pad}; display: flex; flex-direction: column; gap: {10 if small else 14}px; '
        f'min-height: 0; overflow: hidden">'
        f'<div style="display: flex; align-items: center; gap: 8px; height: 28px; padding: 0 8px">{MARK}'
        f'<span style="font-size: {15 if small else 16}px; font-weight: 700; white-space: nowrap">Nonlinear</span></div>'
        f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; flex-direction: column; gap: {8 if small else 12}px">'
        f'{"".join(grp_blocks)}</div>'
        f'{overview}'
        f'<p style="margin: 0 8px 2px; {SMALL}; line-height: 1.4; {MUT}; text-wrap: pretty">{note}</p></nav>'
    )

def chapter_shell(rail_html, mid_html, foot_html, wide=820, pad="24px 36px 0", small=False):
    mid = (
        f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; justify-content: center; padding: {pad}">'
        f'<div style="width: {wide}px; max-width: 100%">{mid_html}</div></div>'
    )
    return rail_html + main(mid + foot_html).replace("flex: 999 1 560px", "flex: 1")

def badge_tag(text, tone="well"):
    if tone == "prog":
        return prog_pill(text)
    return pill(text, tone)

def sec_heading(text, right="", top=14, small=False):
    return (
        f'<div style="display: flex; align-items: center; gap: 10px; margin: {top}px 0 {5 if small else 7}px">'
        f'<h2 style="margin: 0; font-size: {14 if small else 15}px; font-weight: 700">{text}</h2>'
        f'<span style="flex: 1"></span>{right}</div>'
    )

# ------------------------------------------------ 1. SetupBegin (+ Small, + Dark)
def SetupBegin(small=False, mode="Light"):
    """First page of the setup: "How do you want to begin?" Three main ways, plus Another Mac and Skip."""
    p = Page()
    left = (
        f'<div style="display: flex; align-items: center; gap: 8px">{MARK}'
        f'<span style="font-size: {15 if small else 16}px; font-weight: 700">Nonlinear</span></div>'
    )
    right = f'<span style="{SMALL}; {MUT}">First start</span>'

    hero = (
        f'<div style="margin-bottom: {14 if small else 24}px">'
        f'<h1 style="margin: 0; font-size: {23 if small else 28}px; line-height: 1.2; font-weight: 700">How do you want to begin?</h1>'
        f'<p style="margin: {5 if small else 8}px 0 0; font-size: {14 if small else 16}px; line-height: 1.5; max-width: 74ch; {MUT}; text-wrap: pretty">'
        f'Everything already has a setting that works. Pick any way below, or mix them later.</p>'
        f'</div>'
    )

    def main_way(ic, title_t, desc, href, act_label, featured=False):
        pad = "11px 14px 12px" if small else "16px 18px 17px"
        border = "border: 1.5px solid var(--acc)" if featured else "border: 1px solid var(--line)"
        bg = "background: var(--soft); --ko: var(--soft)" if featured else "background: var(--card); --ko: var(--card)"
        btn_style = PRIM if featured else SEC
        return (
            f'<a href="{href}" style="display: flex; align-items: center; gap: {12 if small else 16}px; '
            f'padding: {pad}; {border}; border-radius: 11px; {bg}">'
            f'<span style="flex: none; width: {34 if small else 40}px; height: {34 if small else 40}px; '
            f'display: grid; place-items: center; border-radius: 9px; '
            f'background: var({"--card" if featured else "--well"}); --ko: var({"--card" if featured else "--well"}); '
            f'color: var({"--acc" if featured else "--ink"})">{p.ic(ic, 19 if small else 21)}</span>'
            f'<span style="flex: 1; min-width: 0; line-height: 1.44">'
            f'<span style="display: block; font-size: {15 if small else 16}px; font-weight: 700">{title_t}</span>'
            f'<span style="display: block; margin-top: 2px; {SMALL if small else "font-size: 14px"}; max-width: 64ch; '
            f'{"color: var(--ink)" if featured else MUT}; text-wrap: pretty">{desc}</span>'
            f'</span>'
            f'<span style="{btn_style}; flex: none; min-width: {104 if small else 118}px; box-sizing: border-box; justify-content: center; height: {30 if small else 34}px; padding: 0 {11 if small else 14}px; {SMALL if small else ""}">{act_label}</span>'
            f'</a>'
        )

    ways = (
        f'<div style="display: flex; flex-direction: column; gap: {8 if small else 11}px">'
        + main_way(
            "comment",
            "Set it up for me",
            "Add your AI accounts, or none, and write in your own words how you like to work. One page shows everything it would set before anything changes.",
            "SetupForMe.dc.html",
            "Start",
            featured=False,
        )
        + main_way(
            "list",
            "Start from an example",
            "Six ready setups, each with one sentence for whom it is. You can review every change or open a setup file from somebody else.",
            "SetupExamples.dc.html",
            "See examples",
            featured=False,
        )
        + main_way(
            "start",
            "Walk me through it",
            "Shows what Nonlinear does chapter by chapter, with the real settings beside it. You choose how much of it you want.",
            "SetupHowMuch.dc.html",
            "Begin",
            featured=True,
        )
        + '</div>'
    )

    def quiet_way(ic, title_t, desc, href, act_label, first=False):
        pad = "9px 14px" if small else "12px 16px"
        top_b = "" if first else "; border-top: 1px solid var(--line)"
        return (
            f'<li style="{top_b}"><a href="{href}" style="display: flex; align-items: center; gap: {11 if small else 13}px; padding: {pad}">'
            f'<span style="display: flex; {MUT}">{p.ic(ic, 18)}</span>'
            f'<span style="flex: 1; min-width: 0; line-height: 1.38">'
            f'<span style="display: block; font-size: {14 if small else 15}px; font-weight: 600">{title_t}</span>'
            f'<span style="display: block; {SMALL}; {MUT}; text-wrap: pretty">{desc}</span>'
            f'</span>'
            f'<span style="{SMALL}; font-weight: 600; color: var(--acc); white-space: nowrap">{act_label}</span>'
            f'{far(p)}</a></li>'
        )

    secondary = (
        f'<div style="margin-top: {12 if small else 20}px">'
        + card([
            quiet_way(
                "mac",
                "I have Nonlinear on another Mac already",
                "Bring its setup over as a file, or connect this Mac to the one with your board.",
                "SetupFile.dc.html",
                "Bring or connect",
                first=True,
            ),
            quiet_way(
                "board",
                "Skip this and start",
                "Go straight to your board. Every setting already works as it is.",
                "FlagsBoard.dc.html",
                "Skip",
            ),
        ], "Other ways to begin")
        + '</div>'
    )

    foot_note = (
        f'<p style="margin: {10 if small else 16}px 2px 0; {SMALL}; line-height: 1.48; {MUT}; max-width: 78ch">'
        f'Everything stays on this Mac unless you say otherwise. Open this setup again from Preferences any time.</p>'
    )

    body = setup_sheet(
        p, left, right,
        hero + ways + secondary + foot_note,
        wide=740 if small else 780,
        pad="18px 24px 0" if small else "48px 36px 0",
        small=small,
    )
    return page("Setup: how do you want to begin?", p, body, small, mode=mode)

# ------------------------------------------------ 2. SetupHowMuch
def SetupHowMuch():
    """Walk me through it, step 1: How much of it do you want? No unmeasured duration claims."""
    p = Page()
    left = (
        f'{back_link(p, "Back to start", "SetupBegin.dc.html")}'
        f'<span style="{MUT}" aria-hidden="true">·</span>'
        f'<span style="font-size: 15px; font-weight: 700">Walk me through it</span>'
    )
    right = pill("Step 1 of 2", "well")

    hero = (
        f'<div style="margin-bottom: 22px">'
        f'<h1 style="margin: 0; font-size: 26px; line-height: 1.2; font-weight: 700">How much of it do you want?</h1>'
        f'<p style="margin: 7px 0 0; font-size: 15px; line-height: 1.5; max-width: 68ch; {MUT}; text-wrap: pretty">'
        f'You can switch between these on any page, and nothing you already set is asked again.</p>'
        f'</div>'
    )

    def depth_card(on, title_t, desc, meta_pill, extra=""):
        border = "border: 1.5px solid var(--acc)" if on else "border: 1px solid var(--line)"
        bg = "background: var(--soft); --ko: var(--soft)" if on else "background: var(--card); --ko: var(--card)"
        ex = f'<span style="display: block; margin-top: 5px; {SMALL}; {MUT}; text-wrap: pretty">{extra}</span>' if extra else ""
        return (
            f'<div role="radio" aria-checked="{"true" if on else "false"}" tabindex="{0 if on else -1}" '
            f'style="display: flex; align-items: flex-start; gap: 13px; padding: 15px 18px 16px; '
            f'{border}; border-radius: 10px; {bg}">'
            f'{ring(on)}'
            f'<div style="flex: 1; min-width: 0; line-height: 1.48">'
            f'<div style="display: flex; align-items: center; gap: 9px; flex-wrap: wrap">'
            f'<span style="font-size: 16px; font-weight: 700">{title_t}</span>'
            f'{pill(meta_pill, "acc" if on else "well")}</div>'
            f'<span style="display: block; margin-top: 4px; max-width: 64ch; {"color: var(--ink)" if on else MUT}; text-wrap: pretty">{desc}</span>'
            f'{ex}</div></div>'
        )

    radios_box = (
        f'<div role="radiogroup" aria-label="How much of the setup to walk through" '
        f'style="display: flex; flex-direction: column; gap: 11px">'
        + depth_card(
            False,
            "The basics",
            "Your name, one AI account or none, what your agents may do, and one job from start to finish on a practice project.",
            "4 pages",
            "Everything else waits under Later. Without an AI account, this is three pages and skips what agents may do.",
        )
        + depth_card(
            True,
            "The basics and what is useful",
            "Adds the chapters that fit what you plan to do: projects and GitHub, backups, notices, how work is done, tools and more.",
            "Tailored to your ticks",
            "Next you tick what you want to do, and chapters that don’t fit stay folded under “Also there”.",
        )
        + depth_card(
            False,
            "Everything",
            "Walks through all 21 chapters, including every folded setting, local models, sharing with other people and where files are saved.",
            "21 chapters",
        )
        + '</div>'
    )

    note = (
        f'<p style="margin: 16px 2px 0; {SMALL}; line-height: 1.5; {MUT}; max-width: 78ch">'
        f'Every page has “Later” beside “Next”, so you can skip any chapter and come back any time.</p>'
    )

    foot = walk_footer(
        f'<a href="SetupBegin.dc.html" style="{SEC}; height: 34px">Back</a>',
        "Nothing leaves this Mac while you choose.",
        f'<a href="SetupWants.dc.html" style="{PRIM}; height: 36px; padding: 0 18px">Continue</a>',
        wide=760,
    )
    body = setup_sheet(p, left, right, hero + radios_box + note, foot, wide=760, pad="44px 36px 0")
    return page("Setup: how much of it do you want?", p, body)

# ------------------------------------------------ 3. SetupWants
WANTS_ITEMS = [
 ("agents", True, "crew", "Work with AI agents",
  lambda: f'AI accounts, ways of working, tools, what agents may do, and hooks.{info("Hook")}'),
 ("code", True, "pr", "Write code and use GitHub",
  lambda: f'Automatic checks, finished worktrees, repositories{info("Repository")} and pull requests.{info("Pull request")}'),
 ("phone", True, "cloud", "Check in from my phone",
  lambda: "Connect an iPhone, pick how it gets there, and set quiet notices at night."),
 ("people", False, "person", "Work with other people",
  lambda: "Your profile, who can see what, and inviting somebody to share a project."),
 ("models", False, "mac", "Run models on this Mac",
  lambda: "Local models that stay on this Mac and work without the internet."),
 ("old", False, "inbox", "Bring old work along",
  lambda: "Move issues from Linear or GitHub, and bring in old conversations."),
]

def SetupWants():
    """Walk me through it, step 2: What do you want to do with it? Six ticks matching Want in Task 9."""
    p = Page()
    left = (
        f'{back_link(p, "Back", "SetupHowMuch.dc.html")}'
        f'<span style="{MUT}" aria-hidden="true">·</span>'
        f'<span style="font-size: 15px; font-weight: 700">Walk me through it</span>'
    )
    right = pill("Step 2 of 2", "well")

    hero = (
        f'<div style="margin-bottom: 20px">'
        f'<h1 style="margin: 0; font-size: 26px; line-height: 1.2; font-weight: 700">What do you want to do with it?</h1>'
        f'<p style="margin: 7px 0 0; font-size: 15px; line-height: 1.5; max-width: 70ch; {MUT}; text-wrap: pretty">'
        f'Tick what fits you. Chapters that don’t fit stay folded under “Also there” and are always one press away.</p>'
        f'</div>'
    )

    def want_tile(key, on, ic, title_t, desc_fn):
        border = "border: 1.5px solid var(--acc)" if on else "border: 1px solid var(--line)"
        bg = "background: var(--soft); --ko: var(--soft)" if on else "background: var(--card); --ko: var(--card)"
        return (
            f'<label style="display: flex; align-items: flex-start; gap: 12px; padding: 14px 16px 15px; '
            f'{border}; border-radius: 10px; {bg}; cursor: pointer">'
            f'<span style="padding-top: 2px">{realtick(p, on, title_t, 17)}</span>'
            f'<span style="flex: 1; min-width: 0; line-height: 1.44">'
            f'<span style="display: flex; align-items: center; gap: 7px">'
            f'{p.ic(ic, 17, "color: var(--acc)" if on else MUT)}'
            f'<span style="font-size: 15px; font-weight: 700">{title_t}</span></span>'
            f'<span style="display: block; margin-top: 4px; {SMALL}; {"color: var(--ink)" if on else MUT}; text-wrap: pretty">{desc_fn()}</span>'
            f'</span></label>'
        )

    grid = (
        f'<div role="group" aria-label="What you want to do with Nonlinear" '
        f'style="display: grid; grid-template-columns: 1fr 1fr; gap: 11px">'
        + "".join(want_tile(*w) for w in WANTS_ITEMS)
        + '</div>'
    )

    preview = (
        f'<div role="status" style="margin-top: 16px; display: flex; align-items: center; gap: 12px; '
        f'padding: 12px 16px; border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well)">'
        f'{p.ic("list", 18, "color: var(--acc)")}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.42">'
        f'<strong style="font-size: 14px">12 chapters ready for you</strong> '
        f'<span style="{SMALL}; {MUT}">· The 4 basics first, then 8 chapters that fit your ticks.</span>'
        f'<span style="display: block; {SMALL}; {MUT}">9 other chapters stay folded under “Also there”. Leave all unticked to walk through all 21.</span>'
        f'</div>'
        f'<a href="SetupChapters.dc.html" style="{LINK}; {SMALL}">See list</a>'
        f'</div>'
    )

    foot = walk_footer(
        f'<a href="SetupHowMuch.dc.html" style="{SEC}; height: 34px">Back</a>',
        "3 ticked · You can change this at any time.",
        f'<a href="SetupChapter.dc.html" style="{PRIM}; height: 36px; padding: 0 18px">Begin the basics</a>',
        wide=820,
    )
    body = setup_sheet(p, left, right, hero + grid + preview, foot, wide=820, pad="36px 36px 0")
    return page("Setup: what do you want to do with it?", p, body, extra_css=TICKS)

# ------------------------------------------------ 4. SetupChapter (+ Small, + Dark): a setting to change
def _rail_for_chapter(p, current_id, small=False):
    basics = [
        ("you", "You, and how it looks", "done", ""),
        ("ai", "AI accounts", "done", ""),
        ("may", "What your agents may do", "done" if current_id != "may" else "current", "SetupChapterTry.dc.html"),
        ("job", "Your first job", "todo" if current_id == "may" else "done", ""),
    ]
    if current_id == "may":
        return chapter_rail(
            p,
            [("The basics", basics)],
            current_id,
            foot_link=("All chapters", "SetupChapters.dc.html", "21"),
            foot_note="More chapters wait under Later once the basics are done.",
            small=small,
        )
    useful = [
        ("backups", "Backups", "later", "SetupChapters.dc.html"),
        ("wrong", "If something goes wrong", "done" if current_id in ("tells", "github", "end") else "todo", ""),
        ("tells", "What it tells you", "current" if current_id == "tells" else ("done" if current_id in ("github", "end") else "todo"), "SetupChapter.dc.html"),
        ("github", "Projects and GitHub", "current" if current_id == "github" else ("later" if current_id == "end" else "todo"), "SetupChapterMissing.dc.html"),
        ("work", "How work is done", "done" if current_id == "end" else "todo", ""),
        ("tools", "Tools and skills", "done" if current_id == "end" else "todo", ""),
        ("phone", "Your phone", "later" if current_id == "end" else "todo", "WalkBefore.dc.html"),
        ("leaves", "What leaves this Mac", "done" if current_id == "end" else "todo", "SettingsSeeWhat.dc.html"),
    ]
    if current_id == "end":
        useful.append(("end", "Finish", "current", "SetupEnd.dc.html"))
    later_count = sum(1 for _, _, st, _ in useful if st == "later")
    meta = f"{later_count} later" if later_count else ""
    return chapter_rail(
        p,
        [("The basics", basics), ("Useful", useful)],
        current_id,
        foot_link=("All chapters", "SetupChapters.dc.html", meta),
        foot_note="Changes save right away.",
        small=small,
    )

def SetupChapter(small=False, mode="Light"):
    """A chapter's page with a real setting to change: "What it tells you", using the same
    Mac notices switches, info icons and folded More options as Preferences, Notices."""
    p = Page()
    rail = _rail_for_chapter(p, "tells", small)

    top_row = (
        f'<div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: {10 if small else 16}px">'
        f'<div style="min-width: 0">'
        f'<p style="margin: 0 0 3px; {SMALL}; font-weight: 600; {MUT}">Chapter 7 of 12 · Useful</p>'
        f'<h1 style="margin: 0; font-size: {20 if small else 24}px; line-height: 1.2; font-weight: 700">What it tells you</h1>'
        f'<p style="margin: {4 if small else 5}px 0 0; font-size: {13 if small else 15}px; line-height: 1.46; max-width: 64ch; {MUT}; text-wrap: pretty">'
        f'Choose what this Mac tells you while Nonlinear isn’t in front. Inbox and Waiting on you always show all of it.</p>'
        f'</div>'
        f'{depth_switch(p, "Useful", small)}'
        f'</div>'
    )

    # Small schematic of a Mac notice using theme tokens only
    pic_pad = "8px 12px" if small else "12px 15px"
    sample_notice = (
        f'<div style="display: flex; align-items: center; gap: {10 if small else 14}px; margin-bottom: {10 if small else 16}px; '
        f'padding: {pic_pad}; border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well)">'
        f'<div aria-label="Example Mac notice" style="flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; '
        f'padding: {"6px 10px" if small else "9px 12px"}; border: 1px solid var(--line); border-radius: 9px; '
        f'background: var(--card); --ko: var(--card)">'
        f'{p.av("Jacob", 26 if small else 30)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.32">'
        f'<div style="display: flex; align-items: baseline; gap: 8px">'
        f'<strong style="font-size: {13 if small else 14}px; white-space: nowrap">Jacob asks a question</strong>'
        f'<span style="{SMALL}; {MUT}; margin-left: auto; white-space: nowrap">now</span></div>'
        f'<span style="display: block; {SMALL}; {MUT}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">'
        f'NON-15 · Should answered questions stay in the inbox for a day?</span>'
        f'</div></div>'
        f'<button style="{SEC}; flex: none; height: {28 if small else 32}px; padding: 0 {10 if small else 12}px; {SMALL}">Try a Mac notice</button>'
        f'</div>'
    )

    # Real settings part: same rows and fold as Preferences, Notices / easy.py
    in_sight = [t for t, first_on, sight in EASY_TELL if sight]
    folded_rest = [(t, first_on) for t, first_on, sight in EASY_TELL if not sight]
    on_folded = [t for t, is_on in folded_rest if is_on]
    row_h = 40 if small else 48
    pad_x = "12px" if small else "16px"

    card_head = (
        f'<li style="display: flex; align-items: center; gap: 10px; min-height: {34 if small else 40}px; '
        f'padding: 0 {pad_x}; background: var(--well); --ko: var(--well); {SMALL}">'
        f'<strong style="color: var(--ink)">Tell me on this Mac</strong>'
        f'<span style="{MUT}">· Same settings as Preferences, Notices</span>'
        f'<span style="flex: 1"></span>'
        f'<span style="display: inline-flex; align-items: center; gap: 5px; color: var(--done); font-weight: 600; white-space: nowrap">'
        f'{p.ic("check", 14)}Saved</span></li>'
    )
    notice_rows = [
        f'<li style="display: flex; align-items: center; gap: 12px; min-height: {row_h}px; '
        f'padding: 0 {pad_x}; border-top: 1px solid var(--line)">'
        f'<span style="flex: 1; min-width: 0; display: inline-flex; align-items: center; gap: 2px; '
        f'font-size: {14 if small else 15}px; {B}">{name}{info(name)}</span>'
        f'<span style="flex: none; margin-right: -6px">{flip(True, name)}</span></li>'
        for name in in_sight
    ]
    more_says = f"On: {', '.join(on_folded)}. You don’t need these."
    more_row = (
        f'<li style="border-top: 1px solid var(--line)">'
        f'{_fold_row(p, "More options", len(folded_rest), more_says, pad=12 if small else 16, small=small)}</li>'
    )
    notices_card = card([card_head, *notice_rows, more_row], "Tell me on this Mac")

    # Notices at night (phone) — shows "Off" and "Other..." so every time setting has a Never and Other...
    night_card = (
        f'<div style="margin-top: {9 if small else 14}px">'
        + card([
            f'<li style="display: flex; align-items: center; gap: 12px; padding: {"9px 12px" if small else "12px 16px"}">'
            f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
            f'<span style="display: block; font-size: {14 if small else 15}px; font-weight: 700">Notices at night</span>'
            f'<span style="display: block; {SMALL}; {MUT}">Quiets phone notices while you sleep. Off at first.</span>'
            f'</div>'
            f'{rad(p, "Notices at night", "Off", "Off", "10 PM to 7 AM", "Other…", pad=8 if small else 10)}</li>'
        ], "Notices at night")
        + '</div>'
    )

    foot_hint = (
        "" if small else
        f'<p style="margin: 11px 2px 0; display: flex; align-items: center; flex-wrap: wrap; gap: 5px; {SMALL}; line-height: 1.45; {MUT}">'
        f'<span>Anything you change here is saved right away and shows in Preferences too. Press</span>{kbd("⌘", "Z")}<span>to undo a single setting.</span></p>'
    )

    wide = 696 if small else 800
    foot = walk_footer(
        f'<div style="display: flex; align-items: center; gap: 6px">'
        f'<a href="SetupChapters.dc.html" style="{SEC}; height: {30 if small else 34}px">Later</a>'
        f'<a href="SetupChapterTry.dc.html" style="{QUIET}; height: {30 if small else 34}px">Back</a></div>',
        "Saved as you go.",
        f'<a href="SetupChapterMissing.dc.html" style="{PRIM}; height: {30 if small else 34}px; padding: 0 {13 if small else 16}px">Next: Projects and GitHub</a>',
        wide=wide,
        small=small,
    )
    body = chapter_shell(
        rail,
        top_row + sample_notice + notices_card + night_card + foot_hint,
        foot,
        wide=wide,
        pad="12px 18px 0" if small else "26px 36px 0",
        small=small,
    )
    return page("Setup chapter: a setting to change", p, body, small, mode=mode)

# ------------------------------------------------ 5. SetupChapterTry: something to try
def SetupChapterTry():
    """A chapter's page with something to try: "What your agents may do" (The basics),
    with the three oversight choices and made-up "Agent one" wanting to run a command on TRY-4."""
    p = Page()
    rail = _rail_for_chapter(p, "may", False)

    top_row = (
        f'<div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; margin-bottom: 16px">'
        f'<div style="min-width: 0">'
        f'<p style="margin: 0 0 3px; {SMALL}; font-weight: 600; {MUT}">Chapter 3 of 4 · The basics</p>'
        f'<h1 style="margin: 0; font-size: 24px; line-height: 1.2; font-weight: 700">What your agents may do</h1>'
        f'<p style="margin: 5px 0 0; font-size: 15px; line-height: 1.48; max-width: 64ch; {MUT}; text-wrap: pretty">'
        f'Choose when an agent pauses to ask you before running commands or changing files.</p>'
        f'</div>'
        f'{depth_switch(p, "Basics")}'
        f'</div>'
    )

    first_tag = f'<span style="margin-left: 7px; {SMALL}; font-weight: 500; {MUT}">At first</span>'
    suggest_tag = f'<span style="margin-left: 7px">{pill("We suggest this", "acc", "height: 22px")}</span>'
    choices = (
        f'<div role="radiogroup" aria-label="What your agents may do" style="display: flex; flex-direction: column; gap: 8px">'
        + purpose(
            False,
            f"Ask me before anything{first_tag}",
            "Every command waits for your yes, including reading folders and running tests.",
        )
        + purpose(
            False,
            f"Ask me for the risky things{suggest_tag}",
            "Reading files and running tests go ahead. Deleting files, sending things out or adding packages waits for you.",
        )
        + purpose(
            False,
            "Go ahead",
            "Runs commands in this project without asking. What can happen: a bad command can change or delete project files.",
        )
        + '</div>'
    )

    # Interactive practice trial — opens Practice in a window of its own, no sample names, no filled answer button
    cmd_line = 'curl -X POST https://example.test/upload --data @notes.txt'
    try_box = (
        f'<section aria-label="Try it in Practice" style="margin-top: 16px; '
        f'border: 1.5px solid var(--acc); border-radius: 11px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'<div style="display: flex; align-items: center; gap: 9px; padding: 10px 16px; '
        f'border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'{p.ic("start", 17, "color: var(--acc)")}'
        f'<h2 style="margin: 0; font-size: 15px; font-weight: 700">Try it in Practice</h2>'
        f'{pill("Practice · Made up", "acc")}'
        f'<span style="flex: 1"></span>'
        f'<span style="{SMALL}; {MUT}">Opens in its own window</span></div>'
        f'<div style="padding: 14px 18px 15px">'
        f'<div style="display: flex; align-items: center; gap: 10px; margin-bottom: 9px">'
        f'<span style="flex: none; width: 28px; height: 28px; border-radius: 8px; display: grid; place-items: center; '
        f'background: var(--soft); --ko: var(--soft); color: var(--acc); font-weight: 700; {SMALL}">A1</span>'
        f'<div style="line-height: 1.35">'
        f'<strong style="font-size: 15px">Agent one</strong> '
        f'<span style="{SMALL}; {MUT}">(Made up) wants to run a command on <strong>TRY-4</strong>, Check empty titles</span>'
        f'</div></div>'
        f'<div style="padding: 9px 13px; border: 1px solid var(--line); border-radius: 8px; '
        f'background: var(--well); --ko: var(--well); {MONO}; line-height: 1.5; color: var(--ink)">{cmd_line}</div>'
        f'<p style="margin: 8px 0 0; font-size: 14px; line-height: 1.48; max-width: 68ch">'
        f'<strong>What this command does:</strong> sends a file from Practice’s folder to another computer. '
        f'<span style="{MUT}">Try answering it in Practice to see how Nonlinear pauses and asks.</span></p>'
        f'<div style="display: flex; align-items: center; gap: 9px; margin-top: 12px; padding-top: 11px; border-top: 1px solid var(--line)">'
        f'<a href="PracticeBoard.dc.html" style="{PRIM}; height: 34px; padding: 0 15px">Try it in Practice…</a>'
        f'<span style="{SMALL}; {MUT}">Opens Practice in a window of its own. Your real board is never touched.</span>'
        f'</div></div></section>'
    )

    foot = walk_footer(
        f'<div style="display: flex; align-items: center; gap: 6px">'
        f'<a href="SetupChapters.dc.html" style="{SEC}; height: 34px">Later</a>'
        f'<a href="SetupBegin.dc.html" style="{QUIET}; height: 34px">Back</a></div>',
        "Each project can have its own setting later.",
        f'<a href="SetupChapter.dc.html" style="{SEC}; height: 36px; padding: 0 16px">Next: Your first job</a>',
        wide=800,
    )
    body = chapter_shell(rail, top_row + choices + try_box, foot, wide=800, pad="26px 36px 0")
    return page("Setup chapter: something to try", p, body)

# ------------------------------------------------ 6. SetupChapterMissing: something that is missing
def SetupChapterMissing():
    """A chapter's page where something is missing: "Projects and GitHub" when gh isn't installed yet,
    opening the shared guided walk right here while keeping local projects working and Later available."""
    p = Page()
    rail = _rail_for_chapter(p, "github", False)

    top_row = (
        f'<div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; margin-bottom: 16px">'
        f'<div style="min-width: 0">'
        f'<p style="margin: 0 0 3px; {SMALL}; font-weight: 600; {MUT}">Chapter 8 of 12 · Useful</p>'
        f'<h1 style="margin: 0; font-size: 24px; line-height: 1.2; font-weight: 700">Projects and GitHub</h1>'
        f'<p style="margin: 5px 0 0; font-size: 15px; line-height: 1.48; max-width: 66ch; {MUT}; text-wrap: pretty">'
        f'Link a repository{info("Repository")} to watch checks, review comments and pull requests{info("Pull request")} beside your issues.{info("Issue")}</p>'
        f'</div>'
        f'{depth_switch(p, "Useful")}'
        f'</div>'
    )

    works_now = card([
        f'<li style="display: flex; align-items: center; gap: 13px; padding: 12px 16px">'
        f'{p.st("done", 19)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<strong style="font-size: 15px">Your first project works without GitHub</strong>'
        f'<span style="display: block; {SMALL}; {MUT}">Claims and status · Saved on this Mac · Ready for issues and agents.</span>'
        f'</div>'
        f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Rename…</button></li>'
    ], "Projects on this Mac")

    missing_card = (
        f'<section aria-label="GitHub program not found" style="margin-top: 16px; '
        f'border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'<div style="display: flex; align-items: flex-start; gap: 12px; padding: 14px 16px; '
        f'border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'<span style="display: flex; padding-top: 2px; color: var(--prog)">{p.ic("away", 20)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.42">'
        f'<div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">'
        f'<h2 style="margin: 0; font-size: 15px; font-weight: 700">GitHub’s program (gh) isn’t on this Mac</h2>'
        f'{info("gh")}{pill("Optional", "well")}</div>'
        f'<p style="margin: 4px 0 0; {SMALL}; max-width: 68ch; {MUT}; text-wrap: pretty">'
        f'Nonlinear uses GitHub’s own free tool so it never sees your GitHub password. '
        f'Everything else in Nonlinear works without it.</p>'
        f'</div></div>'
        f'<div style="padding: 15px 16px 16px">'
        f'<div style="display: flex; align-items: center; gap: 14px; padding: 13px 15px; '
        f'border: 1px solid var(--line); border-radius: 9px; background: var(--soft); --ko: var(--soft)">'
        f'<span style="display: flex; color: var(--acc)">{p.ic("pr", 22)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.42">'
        f'<span style="display: block; {SMALL}; font-weight: 600; color: var(--acc)">Guided setup · 3 steps</span>'
        f'<strong style="display: block; font-size: 15px">Set up GitHub</strong>'
        f'<span style="display: block; {SMALL}; {MUT}">1. Install gh · 2. Sign in at GitHub · 3. Pick a repository. Same steps as Team settings.</span>'
        f'</div>'
        f'<a href="WalkBefore.dc.html" style="{PRIM}; height: 34px; padding: 0 15px">Set up GitHub…</a>'
        f'</div>'
        f'<div style="display: flex; align-items: center; gap: 12px; margin-top: 12px">'
        f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">I installed it, look again</button>'
        f'<span style="{SMALL}; {MUT}">No internet right now? Leave this for later and come back when you are online.</span>'
        f'</div></div></section>'
    )

    waiting_preview = (
        f'<div style="margin-top: 14px; padding: 12px 16px; border: 1px dashed var(--line); border-radius: 10px; '
        f'background: var(--well); --ko: var(--well); {SMALL}; line-height: 1.48; {MUT}">'
        f'<strong style="color: var(--ink)">Waiting for GitHub:</strong> who may merge pull requests, automatic checks, '
        f'two-way GitHub issues, and clearing finished worktrees. They appear here as soon as GitHub is connected.'
        f'</div>'
    )

    foot = walk_footer(
        f'<div style="display: flex; align-items: center; gap: 6px">'
        f'<a href="SetupChapters.dc.html" style="{SEC}; height: 34px">Later</a>'
        f'<a href="SetupChapter.dc.html" style="{QUIET}; height: 34px">Back</a></div>',
        "You can connect GitHub any time under Team settings.",
        f'<a href="SetupChapters.dc.html" style="{SEC}; height: 34px; padding: 0 15px">Next: How work is done</a>',
        wide=800,
    )
    body = chapter_shell(rail, top_row + works_now + missing_card + waiting_preview, foot, wide=800, pad="26px 36px 0")
    return page("Setup chapter: something is missing", p, body)

# ------------------------------------------------ 7. SetupChapters: list of chapters with some left for later
def SetupChapters():
    """Overview of all setup chapters: left for later (with Backups first), up next, done,
    and folded 'Also there' for chapters that didn't fit the person's ticks."""
    p = Page()
    left = (
        f'{back_link(p, "Back to chapter", "SetupChapter.dc.html")}'
        f'<span style="{MUT}" aria-hidden="true">·</span>'
        f'<h1 style="margin: 0; font-size: 16px; font-weight: 700">All chapters</h1>'
    )
    right = (
        f'<div style="display: flex; align-items: center; gap: 10px">'
        f'{depth_switch(p, "Useful")}'
        f'<a href="SetupEnd.dc.html" style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Finish setup</a>'
        f'</div>'
    )

    # Progress bar strip
    pct = 50
    prog_bar = (
        f'<span role="img" aria-label="6 of 12 done" style="flex: none; width: 150px; height: 7px; border-radius: 4px; '
        f'background: color-mix(in srgb, var(--rev) 20%, var(--well)); overflow: hidden">'
        f'<span style="display: block; width: {pct}%; height: 100%; border-radius: 4px; background: var(--rev)"></span></span>'
    )
    summary = (
        f'<div style="display: flex; align-items: center; gap: 14px; padding: 11px 16px; '
        f'border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well)">'
        f'<strong style="font-size: 14px">6 of 12 chapters done</strong>'
        f'<span style="{SMALL}; {MUT}">3 left for later · 3 still to look at</span>'
        f'<span style="flex: 1"></span>'
        f'{prog_bar}'
        f'<a href="SetupWants.dc.html" style="{LINK}; {SMALL}">Change ticks…</a></div>'
    )

    def ch_row(first, mark, name, desc, right_html, href=""):
        top_b = "" if first else "; border-top: 1px solid var(--line)"
        return (
            f'<li style="display: flex; align-items: center; gap: 12px; padding: 10px 14px 10px 16px{top_b}">'
            f'<span style="display: flex; flex: none">{mark}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
            f'<strong style="font-size: 14px">{name}</strong>'
            f'<span style="display: block; {SMALL}; {MUT}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{desc}</span>'
            f'</div>{right_html}</li>'
        )

    # Left for later: Backups stands first until there is one!
    act_w = "min-width: 80px; box-sizing: border-box; justify-content: center"
    later_sec = sec_heading("Left for later", f'<span style="{SMALL}; {MUT}">3 chapters</span>', top=14) + card([
        ch_row(
            True,
            p.ic("away", 18, "color: var(--prog)"),
            "Backups",
            "No second backup folder yet. Without one, losing this Mac loses everything.",
            f'{prog_pill("Left for later")}<a href="Backups.dc.html" style="{PRIM}; {act_w}; height: 28px; padding: 0 12px; {SMALL}">Set up…</a>',
        ),
        ch_row(
            False,
            p.ic("away", 18, "color: var(--prog)"),
            "Projects and GitHub",
            "GitHub’s program (gh) isn’t on this Mac yet.",
            f'{prog_pill("Left for later")}<a href="SetupChapterMissing.dc.html" style="{SEC}; {act_w}; height: 28px; padding: 0 11px; {SMALL}">Open</a>',
        ),
        ch_row(
            False,
            p.ic("away", 18, "color: var(--prog)"),
            "Your phone",
            "Connect an iPhone and choose how locked messages reach it.",
            f'{prog_pill("Left for later")}<a href="WalkBefore.dc.html" style="{SEC}; {act_w}; height: 28px; padding: 0 11px; {SMALL}">Open</a>',
        ),
    ], "Left for later")

    up_next_sec = sec_heading("Up next", f'<span style="{SMALL}; {MUT}">3 chapters</span>', top=14) + card([
        ch_row(True, p.st("todo", 17), "How work is done", "Who checks an agent’s work, who does what, and a way of working.",
               f'<a href="SetupWordInfo.dc.html" style="{SEC}; {act_w}; height: 28px; padding: 0 11px; {SMALL}">Open</a>'),
        ch_row(False, p.st("todo", 17), "Tools and skills", "What your AI accounts already have, and bringing skills in.",
               f'<a href="ToolsUpdated.dc.html" style="{SEC}; {act_w}; height: 28px; padding: 0 11px; {SMALL}">Open</a>'),
        ch_row(False, p.st("todo", 17), "What leaves this Mac", "One honest list of what goes to which company right now.",
               f'<a href="SettingsSeeWhat.dc.html" style="{SEC}; {act_w}; height: 28px; padding: 0 11px; {SMALL}">Open</a>'),
    ], "Up next")

    done_items = [
        ("You, and how it looks", "Fred · Fleece"),
        ("AI accounts", "Claude, account 1 · Codex"),
        ("What your agents may do", "Ask me for the risky things"),
        ("Your first job", "Done in Practice"),
        ("If something goes wrong", "Tried undo and stop"),
        ("What it tells you", "3 Mac notices on"),
    ]
    done_grid = (
        f'<ul aria-label="Done chapters" style="{UL}; display: grid; grid-template-columns: 1fr 1fr; '
        f'border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">'
        + "".join(
            f'<li style="display: flex; align-items: center; gap: 9px; padding: 8px 14px; '
            f'{"border-top: 1px solid var(--line); " if i >= 2 else ""}'
            f'{"border-left: 1px solid var(--line); " if i % 2 else ""}">'
            f'{p.st("done", 15)}'
            f'<span style="flex: 1; min-width: 0; font-size: 13px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{n}</span>'
            f'<span style="{SMALL}; {MUT}; white-space: nowrap">{v}</span></li>'
            for i, (n, v) in enumerate(done_items)
        )
        + '</ul>'
    )
    done_sec = sec_heading("Done", f'<span style="{SMALL}; {MUT}">6 chapters</span>', top=14) + done_grid

    also_there = (
        f'<div style="margin-top: 12px; border: 1px solid var(--line); border-radius: 10px; '
        f'background: var(--card); --ko: var(--card)">'
        f'{_fold_row(p, "Also there", 9, "Your agents, People, Models on this Mac, Finding things, Bring your old things, Where work is saved, Money and keys, What the Mac asks, Where things are.", pad=16)}'
        f'</div>'
    )

    foot = walk_footer(
        f'<a href="SetupChapter.dc.html" style="{SEC}; height: 34px">Back to chapter</a>',
        "Chapters left for later appear once quietly in Preferences, never in Inbox.",
        f'<button style="{SEC}; height: 34px">Show all 21 chapters</button>',
        wide=860,
    )
    body = setup_sheet(
        p, left, right,
        summary + later_sec + up_next_sec + done_sec + also_there,
        foot, wide=860, pad="16px 36px 0",
    )
    return page("Setup: list of chapters with some left for later", p, body)

# ------------------------------------------------ 8. SetupExamples: the six ready setups
EXAMPLES = [
 ("Just me and one agent", "person",
  "You work with one AI, on one thing at a time.",
  "Usual way of working · Notices for questions, stuck work and checks · Rooms wait for later",
  ""),
 ("Many agents side by side", "crew",
  "Several agents work at once, and you want to keep the overview.",
  "Who checks: another kind of model · Board first · Careful for features and bugs, Quick for docs",
  "SetupExampleOpen.dc.html"),
 ("Nothing without my OK", "seal",
  "You want to see everything before it counts.",
  "You check every type of work · Asks before every merge · Plans wait for your yes",
  ""),
 ("Explain as you go", "comment",
  "You want your agents to say in plain words what they do, and why.",
  "Adds an instruction for all agents · Shows each piece before a pull request · Suggests Practice",
  ""),
 ("Only issues, no AI", "mine",
  "You want a list of work for yourself.",
  "No agent, no account, no hooks · You mark things done yourself · Skips agent chapters",
  ""),
 ("With other people", "rooms",
  "Several people, each with a Nonlinear of their own.",
  "Starts like Just me and one agent · Offers Save as an example and inviting somebody at the end",
  ""),
]

def SetupExamples():
    """Start from an example: the six ready setups from Task 10, plus opening a setup file."""
    p = Page()
    left = (
        f'{back_link(p, "Back to start", "SetupBegin.dc.html")}'
        f'<span style="{MUT}" aria-hidden="true">·</span>'
        f'<span style="font-size: 15px; font-weight: 700">Start from an example</span>'
    )
    right = f'<span style="{SMALL}; {MUT}">6 ready setups</span>'

    hero = (
        f'<div style="margin-bottom: 18px">'
        f'<h1 style="margin: 0; font-size: 26px; line-height: 1.2; font-weight: 700">Start from an example</h1>'
        f'<p style="margin: 6px 0 0; font-size: 15px; line-height: 1.5; max-width: 78ch; {MUT}; text-wrap: pretty">'
        f'Each changes only what differs from the first settings, and nothing saves until you look it over.</p>'
        f'</div>'
    )

    def ex_card(name, ic, for_whom, sets_line, href):
        picked = bool(href)
        border = "border: 1.5px solid var(--acc)" if picked else "border: 1px solid var(--line)"
        bg = "background: var(--soft); --ko: var(--soft)" if picked else "background: var(--card); --ko: var(--card)"
        attr = f'href="{href}"' if href else 'href="SetupExampleOpen.dc.html"'
        return (
            f'<a {attr} style="display: flex; flex-direction: column; gap: 7px; padding: 15px 17px 14px; '
            f'{border}; border-radius: 10px; {bg}">'
            f'<div style="display: flex; align-items: center; gap: 9px">'
            f'{p.ic(ic, 18, "color: var(--acc)" if picked else MUT)}'
            f'<h2 style="margin: 0; flex: 1; font-size: 15px; font-weight: 700">{name}</h2>'
            f'{far(p)}</div>'
            f'<p style="margin: 0; font-size: 14px; line-height: 1.44; color: var(--ink); text-wrap: pretty">{for_whom}</p>'
            f'<p style="margin: auto 0 0; padding-top: 6px; border-top: 1px solid var(--line); {SMALL}; line-height: 1.42; {MUT}; text-wrap: pretty">{sets_line}</p>'
            f'</a>'
        )

    grid = (
        f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px">'
        + "".join(ex_card(*e) for e in EXAMPLES)
        + '</div>'
    )

    file_strip = (
        f'<div style="margin-top: 16px; display: flex; align-items: center; gap: 13px; padding: 12px 16px; '
        f'border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well)">'
        f'{p.ic("file", 19, MUT)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.42">'
        f'<span style="display: inline-flex; align-items: center; gap: 2px; font-size: 14px; font-weight: 700">'
        f'Have a setup file from somebody else?{info("Setup file")}</span>'
        f'<span style="display: block; {SMALL}; {MUT}">Every rule or instruction inside a file is shown whole and unticked until you review it.</span>'
        f'</div>'
        f'<a href="SetupFile.dc.html" style="{SEC}; height: 32px">Open a setup file…</a>'
        f'</div>'
    )

    foot = walk_footer(
        f'<a href="SetupBegin.dc.html" style="{SEC}; height: 34px">Back</a>',
        "You can also walk through any example page by page.",
        f'<a href="SetupExampleOpen.dc.html" style="{PRIM}; height: 36px; padding: 0 16px">Open “Many agents side by side”</a>',
        wide=860,
    )
    body = setup_sheet(p, left, right, hero + grid + file_strip, foot, wide=860, pad="26px 36px 0")
    return page("Setup: start from an example", p, body)

# ------------------------------------------------ 9. SetupExampleOpen: one example opened
def SetupExampleOpen():
    """One example opened ("Many agents side by side"): per-team ticks, every setting it changes,
    nothing set before Use these, and Walk through it page by page."""
    p = Page()
    left = (
        f'{back_link(p, "Examples", "SetupExamples.dc.html")}'
        f'<span style="{MUT}" aria-hidden="true">·</span>'
        f'<span style="font-size: 15px; font-weight: 700">Many agents side by side</span>'
    )
    right = f'<a href="SetupChapter.dc.html" style="{SEC}; height: 32px">Walk through it page by page</a>'

    hero = (
        f'<div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; margin-bottom: 14px">'
        f'<div><h1 style="margin: 0; font-size: 24px; line-height: 1.2; font-weight: 700">Many agents side by side</h1>'
        f'<p style="margin: 5px 0 0; font-size: 15px; line-height: 1.48; max-width: 66ch; {MUT}; text-wrap: pretty">'
        f'Several agents work at once, and you want to keep the overview.</p></div>'
        f'{pill("6 changes · 38 stay as they are", "well")}'
        f'</div>'
    )

    teams_bar = (
        f'<div style="display: flex; align-items: center; gap: 16px; margin-bottom: 14px; padding: 10px 16px; '
        f'border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well); {SMALL}">'
        f'<span style="{B}">Apply team settings to:</span>'
        f'<label style="display: inline-flex; align-items: center; gap: 7px; font-weight: 500; cursor: pointer">'
        f'{realtick(p, True, "Apply to NON, Nonlinear", 15)}<span><strong>NON</strong> · Nonlinear</span></label>'
        f'<label style="display: inline-flex; align-items: center; gap: 7px; font-weight: 500; cursor: pointer">'
        f'{realtick(p, True, "Apply to WEB, Website", 15)}<span><strong>WEB</strong> · Website</span></label>'
        f'<span style="flex: 1"></span>'
        f'<span style="{MUT}">Untick any team to leave it untouched.</span>'
        f'</div>'
    )

    def grp_hdr(name, first=False):
        return (
            f'<li style="padding: 6px 16px; {"" if first else "border-top: 1px solid var(--line); "}'
            f'background: var(--well); --ko: var(--well); {SMALL}; font-weight: 600; {MUT}">{name}</li>'
        )

    def chg_row(name, before, after, target, why, tip=""):
        tip_h = info(tip) if tip else ""
        return (
            f'<li style="display: flex; align-items: flex-start; gap: 12px; padding: 10px 14px 11px 16px; border-top: 1px solid var(--line)">'
            f'<span style="padding-top: 2px">{realtick(p, True, name, 16)}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
            f'<div style="display: flex; align-items: center; flex-wrap: wrap; gap: 6px 9px">'
            f'<span style="display: inline-flex; align-items: center; gap: 1px; font-size: 14px; font-weight: 700">{name}{tip_h}</span>'
            f'<span style="{SMALL}; {MUT}">{before} → <strong style="color: var(--ink)">{after}</strong></span>'
            f'{pill(target, "well")}</div>'
            f'<span style="display: block; margin-top: 2px; {SMALL}; {MUT}; max-width: 68ch">{why}</span>'
            f'</div>'
            f'<button style="{SEC}; flex: none; height: 28px; padding: 0 10px; {SMALL}">Change</button></li>'
        )

    rows = [
        grp_hdr("How work is done", True),
        chg_row("Who checks an agent’s work", "Only me", "Another kind of model", "NON, WEB",
                "Another kind of model checks finished issues and pull requests before they come to you."),
        chg_row("Way of working: Features and bugs", "Usual", "Careful", "NON, WEB",
                "Adds adversarial review and a second opinion before merging.", tip="Way of working"),
        chg_row("Way of working: Docs", "Usual", "Quick", "NON, WEB",
                "Skips extra review rounds for small documentation updates."),
        grp_hdr("What it tells you"),
        chg_row("An issue needs somebody (Mac notice)", "Off", "On", "This Mac",
                "Tells you when an issue is ready and nobody has picked it up."),
        grp_hdr("Where things are"),
        chg_row("First view on projects", "List", "Board", "All projects",
                "Shows columns side by side so you can see what each agent holds."),
        chg_row("Show how long an issue has waited", "Off", "On", "All projects",
                "Shows a quiet clock beside issues that have sat in one status."),
    ]
    changes_card = card(rows, "What this example would set")

    safe_note = (
        f'<p style="margin: 11px 2px 0; {SMALL}; line-height: 1.5; {MUT}">'
        f'38 other settings stay as they are. Nothing in this example costs money, adds a key, or gives a right away.</p>'
    )

    foot = walk_footer(
        f'<a href="SetupExamples.dc.html" style="{SEC}; height: 34px">Back</a>',
        "6 ticked · Nothing is set yet. One press takes all of it back afterwards.",
        f'<a href="SetupEnd.dc.html" style="{PRIM}; height: 36px; padding: 0 18px">Use these</a>',
        wide=860,
    )
    body = setup_sheet(p, left, right, hero + teams_bar + changes_card + safe_note, foot, wide=860, pad="22px 36px 0")
    return page("Setup: one example opened", p, body, extra_css=TICKS)

# ------------------------------------------------ 10. SetupFile (+ Small): opening a setup file with texts to tick
def SetupFile(small=False):
    """Opening a .nonlinear-setup file from somebody else: all rules/instructions shown whole and unticked
    at first, unseen characters and line breaks made visible, command confirmed in Mac pane,
    per-team settings, unknown setting named, no keys, and Only you can turn these on."""
    p = Page()
    left = (
        f'{back_link(p, "Setup", "SetupExamples.dc.html")}'
        f'<span style="{MUT}" aria-hidden="true">·</span>'
        f'<h1 style="margin: 0; font-size: {15 if small else 16}px; font-weight: 700; white-space: nowrap">Open a setup file</h1>'
        f'{pill("team-careful.nonlinear-setup · 14 KB", "well")}'
    )
    right = "" if small else f'<span style="{SMALL}; {MUT}; white-space: nowrap">Saved December 14 · Nonlinear 0.4</span>'

    pad_r = "5px 11px 6px" if small else "10px 16px 11px"
    # Section 1: Words from this file (all unticked at first!)
    words_head = sec_heading(
        "Words from this file",
        f'<div style="display: flex; align-items: center; gap: 10px">'
        f'<span style="{SMALL}; {MUT}">0 of 3 ticked</span>'
        f'<button style="{SEC}; height: {24 if small else 28}px; padding: 0 10px; {SMALL}">Tick all</button></div>',
        top=0,
        small=small,
    )
    warn_row = (
        f'<li style="display: flex; align-items: center; gap: 9px; padding: {"5px 11px" if small else "9px 16px"}; '
        f'background: var(--well); --ko: var(--well); {SMALL}">'
        f'{p.ic("seal", 16, "color: var(--prog)")}'
        f'<span style="color: var(--ink)"><strong>A sentence in there can lead your agents.</strong> '
        f'Nothing is ticked beforehand. Read each one whole before ticking it.</span></li>'
    )

    def quote_box(html):
        return (
            f'<div style="margin-top: {3 if small else 6}px; padding: {"4px 8px" if small else "8px 12px"}; '
            f'border: 1px solid var(--line); border-radius: 7px; background: var(--well); --ko: var(--well); '
            f'{SMALL}; line-height: {"1.38" if small else "1.48"}; color: var(--ink); max-width: 74ch">{html}</div>'
        )

    mark_chip = lambda text, warn=False: (
        f'<span style="display: inline-flex; align-items: center; padding: 0 6px; margin: 0 3px; '
        f'border-radius: 4px; border: 1px solid var({"--stuck" if warn else "--line"}); '
        f'background: var(--card); --ko: var(--card); color: var({"--stuck" if warn else "--mut"}); '
        f'{MONO}; font-weight: 600">{text}</span>'
    )

    row_inst = (
        f'<li style="display: flex; align-items: flex-start; gap: 11px; padding: {pad_r}; border-top: 1px solid var(--line)">'
        f'<span style="padding-top: 2px">{realtick(p, False, "Tick instruction for all agents", 16)}</span>'
        f'<div style="flex: 1; min-width: 0">'
        f'<div style="display: flex; align-items: center; gap: 8px">'
        f'<strong style="font-size: 14px">Instruction for all agents</strong></div>'
        f'{quote_box("Before opening a pull request, write two plain sentences saying what changed and how you checked it.")}'
        f'</div></li>'
    )
    row_rule = (
        f'<li style="display: flex; align-items: flex-start; gap: 11px; padding: {pad_r}; border-top: 1px solid var(--line)">'
        f'<span style="padding-top: 2px">{realtick(p, False, "Tick rule for all projects", 16)}</span>'
        f'<div style="flex: 1; min-width: 0">'
        f'<div style="display: flex; align-items: center; flex-wrap: wrap; gap: 6px 8px">'
        f'<strong style="font-size: 14px">Rule for all projects</strong>'
        f'<span style="display: inline-flex; align-items: center; gap: 2px">{prog_pill("1 unseen character shown")}{info("Unseen characters")}</span></div>'
        f'{quote_box("Always run the test suite before finishing an issue." + mark_chip("Line break") + mark_chip("Zero-width space (U+200B)", True) + "Never skip failing tests.")}'
        f'</div></li>'
    )
    row_cmd = (
        f'<li style="display: flex; align-items: flex-start; gap: 11px; padding: {pad_r}; border-top: 1px solid var(--line)">'
        f'<span style="padding-top: 2px">{realtick(p, False, "Tick check command", 16)}</span>'
        f'<div style="flex: 1; min-width: 0">'
        f'<div style="display: flex; align-items: center; flex-wrap: wrap; gap: 6px 8px">'
        f'<strong style="font-size: 14px">Check command · Before pull request</strong>'
        f'<span style="{SMALL}; {MUT}">Confirmed once more in a Mac window before saving</span></div>'
        f'{quote_box(f"<code style=\"{MONO}\">npm run check &amp;&amp; npm test</code>")}'
        f'</div></li>'
    )
    words_card = card([warn_row, row_inst, row_rule, row_cmd], "Words from this file")

    # Section 2: Settings in this file (per-team + unknown setting named + no keys)
    sets_head = sec_heading("Settings in this file", f'<span style="{SMALL}; {MUT}">3 ready · 1 unknown</span>', top=7 if small else 15, small=small)
    s_row = lambda first, label, vals, target: (
        f'<li style="display: flex; align-items: center; gap: 10px; padding: {"4px 11px" if small else "9px 16px"}'
        f'{"" if first else "; border-top: 1px solid var(--line)"}">'
        f'{realtick(p, True, label, 15)}'
        f'<span style="flex: 1; min-width: 0; font-size: {13 if small else 14}px"><strong>{label}</strong> '
        f'<span style="{SMALL}; {MUT}">{vals}</span></span>'
        f'{pill(target, "well", "height: 21px" if small else "")}</li>'
    )
    extra_strip = (
        f'<li style="display: flex; flex-wrap: wrap; align-items: center; gap: 4px 16px; '
        f'padding: {"5px 11px" if small else "9px 16px"}; border-top: 1px solid var(--line); '
        f'background: var(--well); --ko: var(--well); {SMALL}; {MUT}">'
        f'<span style="display: inline-flex; align-items: center; gap: 6px">'
        f'{p.ic("away", 15)}<span><strong style="color: var(--ink)">1 setting isn’t known here:</strong> '
        f'<code style="{MONO}">canvas.grid_snap</code> (left out, the rest works)</span></span>'
        f'<span style="display: inline-flex; align-items: center; gap: 6px">'
        f'{p.ic("key", 15)}<span><strong style="color: var(--ink)">No keys in this file</strong> (Anthropic, OpenAI empty)</span></span>'
        f'</li>'
    )
    sets_card = card([
        s_row(True, "You check features and bugs", "Agents → You", "NON · Nonlinear"),
        s_row(False, "You check features and bugs", "Agents → You", "WEB · Website"),
        s_row(False, "At most 400 changed lines in a pull request", "Off → On", "All teams"),
        extra_strip,
    ], "Settings in this file")

    # Section 3: Only you can turn these on
    only_head = sec_heading(
        "Only you can turn these on",
        f'<span style="{SMALL}; {MUT}">Never set by a file</span>',
        top=7 if small else 15,
        small=small,
    )
    only_card = card([
        f'<li style="display: flex; align-items: center; gap: 11px; padding: {"6px 11px" if small else "10px 16px"}">'
        f'{p.ic("seal", 17, "color: var(--done)")}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.32">'
        f'<div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">'
        f'<strong style="font-size: {13 if small else 14}px">Merge pull requests by itself (Docs)</strong>'
        f'{pill("Gives a right away", "well", "height: 21px" if small else "")}</div>'
        f'<span style="display: block; {SMALL}; {MUT}">What can happen: an agent merges docs changes before you read them.</span>'
        f'</div>'
        f'<span style="flex: none; margin-right: -6px">{flip(False, "Merge pull requests by itself")}</span></li>'
    ], "Only you can turn these on")

    wide = 880 if small else 860
    foot = walk_footer(
        f'<a href="SetupExamples.dc.html" style="{SEC}; height: {30 if small else 34}px">Cancel</a>',
        "3 settings ready · 0 of 3 items ticked. Nothing is set yet.",
        f'<a href="SetupEnd.dc.html" style="{PRIM}; height: {30 if small else 34}px; padding: 0 {14 if small else 18}px">Use these</a>',
        wide=wide,
        small=small,
    )
    body = setup_sheet(
        p, left, right,
        words_head + words_card + sets_head + sets_card + only_head + only_card,
        foot,
        wide=wide,
        pad="8px 18px 0" if small else "16px 36px 0",
        small=small,
    )
    return page("Setup: opening a setup file with its texts to tick", p, body, small, extra_css=TICKS)

# ------------------------------------------------ 11. SetupForMe: "How do you like to work?"
def SetupForMe():
    """Set it up for me, step 1: accounts (or none), free-text box, three sample buttons,
    which company the text goes to, and the optional tick for team and project names."""
    p = Page()
    left = (
        f'{back_link(p, "Back to start", "SetupBegin.dc.html")}'
        f'<span style="{MUT}" aria-hidden="true">·</span>'
        f'<span style="font-size: 15px; font-weight: 700">Set it up for me</span>'
    )
    right = (
        f'<span style="display: inline-flex; align-items: center; gap: 6px; {SMALL}; {MUT}">'
        f'<strong style="color: var(--ink)">1. Accounts and words</strong>'
        f'{p.ic("chevron", 11)}<span>2. Review</span></span>'
    )

    # Accounts first, or none
    acct_head = sec_heading(
        "Your AI accounts",
        f'<a href="AddCompany.dc.html" style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">{p.ic("plus", 15)}Add an account…</a>',
        top=0,
    )
    acct_row = lambda first, name, sub, right_t: (
        f'<li style="display: flex; align-items: center; gap: 12px; padding: 10px 16px'
        f'{"" if first else "; border-top: 1px solid var(--line)"}">'
        f'{p.st("done", 18)}'
        f'<span style="flex: 1; min-width: 0"><strong>{name}</strong> '
        f'<span style="{SMALL}; {MUT}">· {sub}</span></span>'
        f'<span style="{SMALL}; {MUT}; white-space: nowrap">{right_t}</span></li>'
    )
    acct_foot = (
        f'<li style="padding: 8px 16px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}; {MUT}">'
        f'You sign in with each program itself. You can also continue with no account: Nonlinear then picks the closest example on this Mac.</li>'
    )
    acct_card = card([
        acct_row(True, ONE, "Signed in with a plan", "Found on this Mac"),
        acct_row(False, CODEX, "Signed in with a plan", "Found on this Mac"),
        acct_foot,
    ], "Your AI accounts")

    # How do you like to work?
    prompt_text = (
        "I work mostly on my own with two or three agents. Have them explain what changed before "
        "opening a pull request, and never merge without me on Nonlinear. Only bother me on this "
        "Mac when somebody is stuck or needs my check. Start Nonlinear when this Mac starts, and "
        "let agents merge docs pull requests on Website by themselves."
    )
    work_head = (
        f'<div style="margin: 22px 0 9px">'
        f'<h1 style="margin: 0; font-size: 22px; line-height: 1.25; font-weight: 700">How do you like to work?</h1>'
        f'<p style="margin: 4px 0 0; font-size: 14px; line-height: 1.48; max-width: 78ch; {MUT}; text-wrap: pretty">'
        f'Write in your own words. Say how much oversight you want, what this Mac should tell you, or what to skip.</p>'
        f'</div>'
    )
    text_box = (
        f'<div role="textbox" aria-multiline="true" aria-label="How do you like to work?" '
        f'style="box-sizing: border-box; min-height: 112px; padding: 13px 15px; '
        f'border: 1.5px solid var(--acc); border-radius: 10px; background: var(--card); --ko: var(--card); '
        f'font-size: 15px; line-height: 1.55; color: var(--ink); text-wrap: pretty">{prompt_text}{CARET}</div>'
    )

    samples = [
        "Explain what you do as you go",
        "Never merge without me",
        "As fast as possible, I trust the checks",
    ]
    sample_row = (
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 7px; margin-top: 10px">'
        f'<span style="{SMALL}; {MUT}; margin-right: 2px">Try an example:</span>'
        + "".join(
            f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}; font-weight: 500">{s}</button>'
            for s in samples
        )
        + '</div>'
    )

    # Where the text goes + optional team/project names tick (Task 13)
    where_card = (
        f'<div style="margin-top: 16px">'
        + card([
            f'<li style="display: flex; align-items: center; gap: 12px; padding: 11px 16px">'
            f'{p.ic("cloud", 18, MUT)}'
            f'<div style="flex: 1; min-width: 0; line-height: 1.42">'
            f'<span style="font-size: 14px">Your text goes to <strong>Anthropic</strong> ({ONE}) to suggest settings.</span>'
            f'<span style="display: block; {SMALL}; {MUT}">No tools, no files, and not kept as a chat. Our own code handles what it knows first.</span>'
            f'</div>'
            f'<button aria-haspopup="listbox" style="{SEC}; flex: none; height: 30px; padding: 0 10px 0 12px; {SMALL}; font-weight: 500">'
            f'{ONE}{DOWN(p, 11)}</button></li>',
            f'<li style="display: flex; align-items: flex-start; gap: 11px; padding: 10px 16px; border-top: 1px solid var(--line); '
            f'background: var(--well); --ko: var(--well)">'
            f'<span style="padding-top: 2px">{realtick(p, False, "Tell it the names of my teams and projects, too", 16)}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
            f'<strong style="font-size: 14px">Tell it the names of my teams and projects, too</strong>'
            f'<span style="display: block; {SMALL}; {MUT}">Off at first. Without this, team settings apply to each team unless you name one above.</span>'
            f'</div></li>',
        ], "Where your text goes")
        + '</div>'
    )

    foot = walk_footer(
        f'<a href="SetupBegin.dc.html" style="{SEC}; height: 34px">Back</a>',
        "Nothing is set before you look over every line.",
        f'<a href="SetupForMeAll.dc.html" style="{PRIM}; height: 36px; padding: 0 18px">Show what it would set</a>',
        wide=820,
    )
    body = setup_sheet(
        p, left, right,
        acct_head + acct_card + work_head + text_box + sample_row + where_card,
        foot, wide=820, pad="24px 36px 0",
    )
    return page("Setup: how do you like to work?", p, body, extra_css=TICKS)

# ------------------------------------------------ 12. SetupForMeAll (+ Small, + Dark): everything it would set
def SetupForMeAll(small=False, mode="Light"):
    """Everything "Set it up for me" would set, grouped by chapter, with reason and Change on each line,
    "38 things stay as they are", and "Only you can turn these on" with off switches right there."""
    p = Page()
    left = (
        f'{back_link(p, "Words", "SetupForMe.dc.html")}'
        f'<span style="{MUT}" aria-hidden="true">·</span>'
        f'<h1 style="margin: 0; font-size: {15 if small else 16}px; font-weight: 700; white-space: nowrap">What this would set</h1>'
    )
    right = (
        f'<div style="display: flex; align-items: center; gap: 8px">'
        f'{"" if small else f"<span style=\"{SMALL}; {MUT}; white-space: nowrap\">Used less than 1% of {ONE}</span>"}'
        f'<button style="{SEC}; height: {28 if small else 30}px; padding: 0 10px; {SMALL}">Ask once more</button>'
        f'<a href="SetupChapter.dc.html" style="{SEC}; height: {28 if small else 30}px; padding: 0 10px; {SMALL}">Walk through it</a>'
        f'</div>'
    )

    intro_line = (
        f'<p style="margin: 0 0 {8 if small else 12}px; font-size: {13 if small else 14}px; line-height: 1.44; max-width: 78ch; {MUT}">'
        f'Nothing is set yet. Untick anything you don’t want, or press Change to edit it right here.</p>'
    )

    def grp(name, first=False):
        return (
            f'<li style="padding: {"3px 12px" if small else "6px 16px"}; {"" if first else "border-top: 1px solid var(--line); "}'
            f'background: var(--well); --ko: var(--well); {SMALL}; font-weight: 600; {MUT}">{name}</li>'
        )

    def prop_row(name, change_html, target, why):
        pad = "5px 11px 6px" if small else "10px 14px 10px 16px"
        return (
            f'<li style="display: flex; align-items: flex-start; gap: {9 if small else 12}px; padding: {pad}; border-top: 1px solid var(--line)">'
            f'<span style="padding-top: 2px">{realtick(p, True, name, 15 if small else 16)}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.32">'
            f'<div style="display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px">'
            f'<strong style="font-size: {13 if small else 14}px">{name}</strong>'
            f'<span style="{SMALL}; {MUT}">{change_html}</span>'
            f'{pill(target, "well", "height: 21px" if small else "")}</div>'
            f'<span style="display: block; margin-top: 1px; {SMALL}; {MUT}; max-width: 70ch; '
            f'{"white-space: nowrap; overflow: hidden; text-overflow: ellipsis" if small else ""}">{why}</span>'
            f'</div>'
            f'<button style="{SEC}; flex: none; height: {24 if small else 28}px; padding: 0 9px; {SMALL}">Change</button></li>'
        )

    stay_row = (
        f'<li style="display: flex; align-items: center; gap: 10px; padding: {"5px 12px" if small else "9px 16px"}; '
        f'border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}; {MUT}">'
        f'<span style="flex: 1">38 things stay as they are.</span>'
        f'<button style="{LINK}; {SMALL}">See all 38</button></li>'
    )

    sets_card = card([
        grp("How work is done", True),
        prop_row(
            "Instruction for all agents",
            'Added: <strong style="color: var(--ink)">Explain what changed before a pull request</strong>',
            "All agents",
            "Why: you asked agents to explain what changed before opening a pull request.",
        ),
        prop_row(
            "Who may merge pull requests",
            'Agents → <strong style="color: var(--ink)">Only me</strong>',
            "NON · Nonlinear",
            "Why: you wrote “never merge without me on Nonlinear”.",
        ),
        prop_row(
            "Who checks an agent’s work",
            'Only me → <strong style="color: var(--ink)">Another kind of model</strong>',
            "NON, WEB",
            "Why: another kind of model checks finished issues and pull requests while agents run side by side.",
        ),
        grp("What it tells you"),
        prop_row(
            "An agent asks me something (Mac notice)",
            'On → <strong style="color: var(--ink)">Off</strong>',
            "This Mac",
            "Why: you asked for Mac notices only when somebody is stuck or needs a check.",
        ),
        stay_row,
    ], "Proposed settings")

    # Only you can turn these on — off switches right there, reason + what can happen
    only_head = (
        f'<div style="display: flex; align-items: center; gap: 9px; padding: {"6px 12px" if small else "10px 16px"}; '
        f'border-bottom: 1px solid var(--line); background: var(--soft); --ko: var(--soft)">'
        f'{p.ic("seal", 17, "color: var(--done)")}'
        f'<h2 style="margin: 0; font-size: {14 if small else 15}px; font-weight: 700">Only you can turn these on</h2>'
        f'<span style="flex: 1"></span>'
        f'<span style="{SMALL}; color: var(--ink); white-space: nowrap">'
        f'{"Each stays off until you press it" if small else "Held back from automatic setup. Each switch stays off until you press it."}</span></div>'
    )

    def only_row(first, name, target, reason, happen):
        pad = "6px 12px" if small else "11px 16px"
        top_b = "" if first else "; border-top: 1px solid var(--line)"
        return (
            f'<li style="display: flex; align-items: center; gap: 12px; padding: {pad}{top_b}">'
            f'<div style="flex: 1; min-width: 0; line-height: 1.32">'
            f'<div style="display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px">'
            f'<strong style="font-size: {13 if small else 14}px">{name}</strong>'
            f'{pill(target, "well", "height: 21px" if small else "")}'
            f'<span style="{SMALL}; font-weight: 600; color: var(--ink)">{reason}</span></div>'
            f'<span style="display: block; margin-top: 1px; {SMALL}; {MUT}; max-width: 72ch">{happen}</span>'
            f'</div>'
            f'<span style="flex: none; margin-right: -6px">{flip(False, name)}</span></li>'
        )

    only_box = (
        f'<section aria-label="Only you can turn these on" style="margin-top: {8 if small else 16}px; '
        f'border: 1.5px solid var(--acc); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'{only_head}'
        f'<ul style="{UL}">'
        + only_row(
            True,
            "Merge pull requests by itself (Docs)",
            "WEB · Website",
            "Gives a right away.",
            "What can happen: an agent merges docs pull requests before you read them.",
        )
        + only_row(
            False,
            "Start Nonlinear when this Mac starts",
            "This Mac",
            "Starts at login.",
            "What can happen: Nonlinear runs in the background after every restart.",
        )
        + '</ul></section>'
    )

    wide = 880 if small else 860
    foot = walk_footer(
        f'<a href="SetupForMe.dc.html" style="{SEC}; height: {30 if small else 34}px">Back</a>',
        "4 ticked · One press takes all of it back afterwards.",
        f'<a href="SetupEnd.dc.html" style="{PRIM}; height: {30 if small else 34}px; padding: 0 {14 if small else 18}px">Use these</a>',
        wide=wide,
        small=small,
    )
    body = setup_sheet(
        p, left, right,
        intro_line + sets_card + only_box,
        foot,
        wide=wide,
        pad="10px 18px 0" if small else "18px 36px 0",
        small=small,
    )
    return page("Setup: everything it would set, with Only you can turn these on", p, body, small, mode=mode, extra_css=TICKS)

# ------------------------------------------------ 13. SetupEnd (+ Small): the end
def SetupEnd(small=False):
    """The end of the setup: what was set (with Save as text, Save as an example, Take all of it back),
    three things to do now, what waits under Later (with A second backup folder first), and where to find it again."""
    p = Page()
    rail = _rail_for_chapter(p, "end", small)

    hero = (
        f'<div style="display: flex; align-items: flex-start; gap: {11 if small else 14}px; margin-bottom: {10 if small else 16}px">'
        f'<span style="display: flex; padding-top: 2px">{p.st("done", 24 if small else 28)}</span>'
        f'<div style="flex: 1; min-width: 0">'
        f'<h1 style="margin: 0; font-size: {20 if small else 24}px; line-height: 1.2; font-weight: 700">You’re ready to start</h1>'
        f'<p style="margin: {3 if small else 4}px 0 0; font-size: {13 if small else 15}px; line-height: 1.44; {MUT}">'
        f'Everything below is saved and working now. You can change any of it later.</p>'
        f'</div></div>'
    )

    # Card 1: What you set
    set_head = (
        f'<li style="display: flex; align-items: center; gap: 8px; padding: {"6px 12px" if small else "9px 16px"}; '
        f'background: var(--well); --ko: var(--well)">'
        f'<strong style="font-size: {13 if small else 14}px">What you set</strong>'
        f'<span style="flex: 1"></span>'
        f'<button style="{SEC}; height: {24 if small else 28}px; padding: 0 9px; {SMALL}">Save as text</button>'
        f'<button style="{SEC}; height: {24 if small else 28}px; padding: 0 9px; {SMALL}">Save as an example…</button>'
        f'<button style="{QUIET}; height: {24 if small else 28}px; padding: 0 7px; {SMALL}">Take all of it back</button></li>'
    )
    summary_rows = [
        ("You", "Fred · Fleece theme, match this Mac"),
        ("AI accounts", f"{ONE} and {CODEX} (both signed in with plans)"),
        ("How work is done", "Ask me for the risky things · Who checks: Another kind of model · Only you merge on Nonlinear"),
        ("What it tells you", "Mac notices for stuck work and checks"),
    ]
    set_rows = [
        f'<li style="display: grid; grid-template-columns: {122 if small else 148}px minmax(0, 1fr); gap: 10px; '
        f'padding: {"5px 12px" if small else "8px 16px"}; border-top: 1px solid var(--line); {SMALL}; line-height: 1.38">'
        f'<span style="{MUT}; font-weight: 600">{k}</span>'
        f'<span style="color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{v}</span></li>'
        for k, v in summary_rows
    ]
    set_card = card([set_head, *set_rows], "What you set")

    # Section 2: Three things to do now
    def next_card(ic, title_t, desc, href):
        pad = "9px 11px" if small else "12px 14px"
        return (
            f'<a href="{href}" style="display: flex; flex-direction: column; gap: 4px; padding: {pad}; '
            f'border: 1px solid var(--line); border-radius: 10px; '
            f'background: var(--card); --ko: var(--card)">'
            f'<div style="display: flex; align-items: center; gap: 7px">'
            f'{p.ic(ic, 16, MUT)}'
            f'<strong style="font-size: {13 if small else 14}px">{title_t}</strong></div>'
            f'<span style="{SMALL}; line-height: 1.38; {MUT}; text-wrap: pretty">{desc}</span>'
            f'</a>'
        )
    three_sec = (
        sec_heading("Three things to do now", top=10 if small else 16, small=small)
        + f'<div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: {8 if small else 10}px">'
        + next_card("board", "Open your board", "Start in Claims and status or write your first issue.", "FlagsBoard.dc.html")
        + next_card("start", "Open Practice", "Try made-up issues in Practice without using your AI plans.", "PracticeBoard.dc.html")
        + next_card("check", "How am I set up?", "See every account and connection live in one list.", "SettingsGeneral.dc.html")
        + '</div>'
    )

    # Section 3: Left for later — second backup folder ALWAYS stands first until there is one!
    act_w = "min-width: 78px; box-sizing: border-box; justify-content: center"
    def later_row(first, ic, ic_col, title_t, desc, btn_t, href):
        pad = "7px 12px" if small else "10px 14px 10px 16px"
        top_b = "" if first else "; border-top: 1px solid var(--line)"
        return (
            f'<li style="display: flex; align-items: center; gap: 11px; padding: {pad}{top_b}">'
            f'{p.ic(ic, 17, f"color: var({ic_col})")}'
            f'<div style="flex: 1; min-width: 0; line-height: 1.34">'
            f'<strong style="font-size: {13 if small else 14}px">{title_t}</strong> '
            f'<span style="{SMALL}; {MUT}">· {desc}</span></div>'
            f'<a href="{href}" style="{SEC}; {act_w}; flex: none; height: {26 if small else 28}px; padding: 0 10px; {SMALL}">{btn_t}</a></li>'
        )
    later_sec = (
        sec_heading("Left for later", f'<span style="{SMALL}; {MUT}">No reminders</span>', top=10 if small else 16, small=small)
        + card([
            later_row(True, "folder", "--prog", "A second backup folder",
                      "Without one, losing this Mac loses everything.", "Set up…", "Backups.dc.html"),
            later_row(False, "pr", "--mut", "Projects and GitHub",
                      "Install gh and link a repository when you are ready.", "Open", "SetupChapterMissing.dc.html"),
            later_row(False, "cloud", "--mut", "Your phone",
                      "Connect an iPhone and set up how it gets there.", "Open", "WalkBefore.dc.html"),
        ], "Left for later")
    )

    where_note = (
        f'<p style="margin: {8 if small else 11}px 2px 0; {SMALL}; line-height: 1.44; {MUT}">'
        f'Come back to this setup any time under Preferences, General, “Go through the setup again”.</p>'
    )

    wide = 700 if small else 820
    foot = walk_footer(
        f'<a href="SettingsGeneral.dc.html" style="{SEC}; height: {30 if small else 34}px">Open Preferences</a>',
        "Nothing else will interrupt you.",
        f'<a href="FlagsBoard.dc.html" style="{PRIM}; height: {30 if small else 34}px; padding: 0 {14 if small else 18}px">Go to Nonlinear</a>',
        wide=wide,
        small=small,
    )
    body = chapter_shell(
        rail,
        hero + set_card + three_sec + later_sec + where_note,
        foot,
        wide=wide,
        pad="12px 18px 0" if small else "24px 36px 0",
        small=small,
    )
    return page("Setup: the end", p, body, small)

# ------------------------------------------------ Canvas rows (21 artboards)
SW = [
 [
  ("SetupBegin", "Setup: how do you want to begin?", SetupBegin, False),
  ("SetupHowMuch", "Setup: how much of it do you want?", SetupHowMuch, False),
  ("SetupWants", "Setup: what do you want to do with it?", SetupWants, False),
  ("SetupBeginSmall", "Setup: how do you want to begin?, small window", lambda: SetupBegin(True), True),
  ("SetupBeginDark", "Setup: how do you want to begin?, dark", lambda: SetupBegin(mode="Dark"), False),
 ],
 [
  ("SetupChapter", "Setup chapter: a setting to change", SetupChapter, False),
  ("SetupChapterTry", "Setup chapter: something to try", SetupChapterTry, False),
  ("SetupChapterMissing", "Setup chapter: something is missing", SetupChapterMissing, False),
  ("SetupChapterSmall", "Setup chapter: a setting to change, small window", lambda: SetupChapter(True), True),
  ("SetupChapterDark", "Setup chapter: a setting to change, dark", lambda: SetupChapter(mode="Dark"), False),
 ],
 [
  ("SetupChapters", "Setup: list of chapters with some left for later", SetupChapters, False),
  ("SetupExamples", "Setup: start from an example", SetupExamples, False),
  ("SetupExampleOpen", "Setup: one example opened", SetupExampleOpen, False),
  ("SetupFile", "Setup: opening a setup file with its texts to tick", SetupFile, False),
  ("SetupFileSmall", "Setup: opening a setup file, small window", lambda: SetupFile(True), True),
 ],
 [
  ("SetupForMe", "Setup: how do you like to work?", SetupForMe, False),
  ("SetupForMeAll", "Setup: everything it would set, with Only you can turn these on", SetupForMeAll, False),
  ("SetupForMeAllSmall", "Setup: everything it would set, small window", lambda: SetupForMeAll(True), True),
  ("SetupForMeAllDark", "Setup: everything it would set, dark", lambda: SetupForMeAll(mode="Dark"), False),
 ],
 [
  ("SetupEnd", "Setup: the end", SetupEnd, False),
  ("SetupEndSmall", "Setup: the end, small window", lambda: SetupEnd(True), True),
 ],
]

SW = [[(name, title_, _setup_told(draw), small) for name, title_, draw, small in row] for row in SW]
