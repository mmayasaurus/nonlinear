"""The workbench, second part: the question before a command runs, the main copy, reviewing a pull request with the
talks from GitHub, and the code of an issue on the phone.

The question stands always in the same place and in the pane's own frame, which Nonlinear draws itself. What Nonlinear knows
about a command and what an agent says about it are never mixed. No yes is picked in advance, and the Enter key does nothing."""
from kit import *
from accounts import LINK, MONO, QUIET
from board import ISS
from chats import SMALL, tool
from daily import CARET, DOWN, dark, page, seg
from screens import MUT, PH
from workbench import CLAIM, FILES, FIRST, WHY, across, area, below, count, does, esc, filehead, filelist, ground, head, lines, paint, row, sheet_, under

def term(t): return f'<span style="display: inline-block; padding: 0 6px; border: 1px solid var(--line); border-radius: 5px; {SMALL}; font-weight: 400; line-height: 18px; white-space: nowrap; {MUT}">{t}</span>'
LOCK = lambda size=16, c="": f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex: none; {c}"><path d="M5.5 10.8c4.3-.3 8.7-.3 13 0 .3 3 .3 6 0 9-4.3.3-8.7.3-13 0-.3-3-.3-6 0-9zM8 10.6c-.4-4 1.200-6.800 4-6.800s4.400 2.800 4 6.800M12 14.300v2.200"></path></svg>'
ASK = lambda size=18: f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" role="img" aria-label="Not known" style="flex: none; color: var(--prog)"><circle cx="12" cy="12" r="9" fill="currentColor"></circle><path d="M9.6 9.7c.3-2.6 5-2.5 4.900.3-.1 1.900-2.500 1.900-2.500 3.700M12 16.600v.1" fill="none" stroke="var(--card)" stroke-width="2" stroke-linecap="round"></path></svg>'

# ------------------------------------------------ The question before a command
def tile(p, name, how, t):
    """What a command reads, changes, or sends out. `how`: "ok", "bad", "odd" (not known), "some"."""
    mark, look = {"ok": (p.st("done", 18), "border: 1px solid var(--line)"), "some": (p.ic("file", 17, MUT), "border: 1px solid var(--line)"), "bad": (p.st("stuck", 18), f"border: 1.5px solid var(--stuck); background: {ground('-')}"), "odd": (ASK(), "border: 1.5px dashed var(--prog)")}[how]
    return f'<li style="flex: 1; min-width: 0; box-sizing: border-box; padding: 8px 11px 9px; border-radius: 9px; {look}; display: flex; gap: 9px"><span style="display: flex; padding-top: 1px">{mark}</span><span style="min-width: 0; line-height: 1.35"><span style="{SMALL}">{name}</span><br><strong>{t}</strong></span></li>'
def tiles(p, reads, changes, sends): return f'<ul aria-label="What it can reach" style="list-style: none; margin: 0; padding: 0; display: flex; gap: 8px">{tile(p, "Reads", *reads)}{tile(p, "Changes", *changes)}{tile(p, "Sends out", *sends)}</ul>'
def cmd(t): return f'<code aria-label="The whole command" style="display: block; padding: 9px 13px; border: 1px solid var(--line); border-radius: 8px; background: var(--well); {MONO}; font-size: 14px; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere">{t}</code>'
def words(t): return f'<p style="margin: 0; font-size: 15px; line-height: 1.5; text-wrap: pretty">{t}</p>'
def about(*rows, wide=372, small=False):
    """Who wants it, where it runs, and what a no does. (name, text)"""
    out = "".join(f'<dt style="{SMALL}; {MUT}">{a}</dt><dd style="margin: 1px 0 {8 if small else 12}px; line-height: 1.42; text-wrap: pretty">{b}</dd>' for a, b in rows)
    return f'<dl style="flex: 0 0 {wide}px; box-sizing: border-box; margin: 0; padding: {"11px 14px 0" if small else "15px 18px 0"}; border-left: 1px solid var(--line); background: var(--panel); --ko: var(--panel)">{out}</dl>'
def wants(p, who, t, quote="", note=""):
    """The agent's own words stand apart, as its words."""
    more = f'<span style="display: block; {SMALL}; {MUT}">{note}</span>' if note else ""
    q = f'<span style="display: block; margin-top: 5px; padding-left: 10px; border-left: 3px solid var(--line)">“{quote}”{more}</span>' if quote else ""
    return f'<span style="display: flex; align-items: center; gap: 8px; font-weight: 700">{p.av(who, 22)}{t}</span>{q}'
def question(p, high, waits, t, left, right, acts, keys, small=False):
    """The pane while it asks. Nothing in it has the keyboard before somebody presses into it. The no is always the first button, at the same place."""
    top = f'<div style="flex: none; display: flex; align-items: center; gap: 9px; height: {38 if small else 42}px; padding: 0 14px"><span style="display: flex; color: var(--acc)">{p.ic("seal", 19)}</span><strong>Nonlinear asks you</strong><span style="{SMALL}; {MUT}">{waits}</span><span style="flex: 1"></span><span style="{SMALL}; {MUT}">{"Only here, in this frame." if small else "Such a question comes only here, in this frame."}</span></div>'
    body = f'<div style="flex: 1; min-height: 0; display: flex; background: var(--card); --ko: var(--card); border-top: 1px solid var(--line); border-bottom: 1px solid var(--line)"><div style="flex: 1; min-width: 0; box-sizing: border-box; padding: {"11px 14px" if small else "15px 18px"}; display: flex; flex-direction: column; gap: {9 if small else 12}px"><h2 style="margin: 0; font-size: {17 if small else 19}px; line-height: 1.25; font-weight: 700">{t}</h2>{left}</div>{right}</div>'
    foot = f'<div style="flex: none; display: flex; align-items: center; gap: 8px; min-height: {50 if small else 56}px; padding: 0 14px">{acts}<span style="flex: 1"></span><span style="display: flex; align-items: center; gap: 6px; {SMALL}; {MUT}">{keys}</span></div>'
    return f'<section role="alertdialog" aria-label="Nonlinear asks you" style="--ko: var(--side); flex: 0 0 {high}px; min-height: 0; box-sizing: border-box; margin: 0 8px 8px; border: 2px solid var(--acc); border-radius: 10px; overflow: hidden; background: var(--side); display: flex; flex-direction: column">{top}{body}{foot}</section>'
KEYS = f'{kbd("esc")} says no. {kbd("⏎")} does nothing here.'
P1 = lambda t: f'<button style="{PRIM}; height: 34px">{t}</button>'
S1 = lambda t, off=False: f'<button {"aria-disabled=\"true\"" if off else ""} style="{SEC}; height: 34px{"; opacity: .45" if off else ""}">{t}</button>'
Q1 = lambda t: f'<button style="{QUIET}; height: 34px">{t}</button>'
beside_ = lambda t: f'<span style="margin-left: 4px; {SMALL}; {MUT}">{t}</span>'
FOLDER = "In the work folder of NON-14, not in your main copy."
def behind(p, small=False):
    """The code stays where it was while the pane asks."""
    code_ = sheet_(below(lines(CLAIM, 30, 34)), extra="padding-bottom: 0")
    inner = area(filehead(p, folded=small, small=small), *([] if small else [does(p, FIRST)]), code_)
    return f'<div style="flex: 1; min-height: 0; display: flex; overflow: hidden; border-bottom: 1px solid var(--line); margin-bottom: 8px">{"" if small else filelist(p, follow=False)}{inner}</div>'
def asks(t, p, q, small=False, on=()): return page(t, p, sidebar(p, "board", small) + main(head(p, on, small=small) + behind(p, small) + q), small)

def AskLook():
    """A command that only reads."""
    p = Page()
    left = cmd('rg -n "AlreadyTaken" crates') + words("It goes through the files of this folder and shows every line with the word <strong>AlreadyTaken</strong>. It only reads.") + tiles(p, ("some", "Files in “crates”"), ("ok", "Nothing"), ("ok", "Nothing"))
    right = about(("Who wants it", wants(p, "Merino", "Merino, for NON-14", "I want to see who still uses the old answer.")), ("Where it runs", FOLDER), ("If you say no", "Merino is told, and looks for another way. Nothing is lost."))
    acts = S1("Don’t allow") + P1("Allow once") + S1("Allow in this chat") + beside_("“In this chat” covers this same command, in this folder.")
    return asks("Before a command that only reads", p, question(p, 350, "Merino waits for your answer.", "Look for a word in the code?", left, right, acts, KEYS))
SAVE = 'git commit -am "The first one wins"'
def AskSend(small=False):
    """It sends something out. That part needs a tick of its own. Small: it is ticked, and only now the yes can be pressed."""
    p = Page()
    def part(ok, c, t, yes=""):
        box = f'<label style="flex: none; align-self: center; display: flex; align-items: center; gap: 9px; min-height: 36px; box-sizing: border-box; padding: 0 12px; border: 1px solid var({"--acc" if small else "--mut"}); border-radius: 8px; {"background: var(--soft); --ko: var(--soft); " if small else ""}font-weight: 600">{tick(p, small, 17)}{yes}</label>' if yes else ""
        return f'<li style="display: flex; gap: 11px; padding: {8 if small else 10}px 0; border-top: 1px solid var(--line)"><span style="display: flex; padding-top: 1px">{p.st("done" if ok else "stuck", 19)}</span><span style="flex: 1; min-width: 0; line-height: 1.42; text-wrap: pretty"><code style="{MONO}; font-weight: 700">{c}</code><br>{t}</span>{box}</li>'
    sends = "Sends that step, and 3 older ones, to GitHub. <strong>This project is public. Everybody can read it there, and what somebody has copied can’t be called back.</strong>"
    parts = f'<ol aria-label="Its parts" style="list-style: none; margin: 0; padding: 0">{part(True, SAVE, "Saves the changes as a step in git, on this Mac. It can be taken back.")}{part(False, "git push origin non-14", sends, "Yes, send it")}</ol>'
    left = cmd(f"{SAVE} &amp;&amp; git push origin non-14") + ("" if small else tiles(p, ("some", "This folder"), ("some", "Adds a step in git"), ("bad", "4 steps, to everybody"))) + parts
    right = about(("Who wants it", wants(p, "Merino", "Merino, for NON-14", "" if small else "I want to show what I have so far.")), ("Where it runs", FOLDER), ("If you say no", "Nothing is saved and nothing is sent. Merino is told, and looks for another way."), wide=212 if small else 340, small=small)
    acts = P1("Don’t allow") + S1("Allow once", not small) + ("" if small else beside_("Tick the part that sends first. Sending is asked every time."))
    return asks("Before a command that sends something out", p, question(p, 386 if small else 452, "Merino waits." if small else "Merino waits for your answer.", "Send work to GitHub, for everybody to read?", left, right, acts, KEYS, small), small)
def AskUnknown(another=False):
    """Nonlinear says that it doesn't know. What the agent says is shown as what the agent says."""
    p = Page()
    left = cmd("./tools/tidy --all") + words(f'“tidy” is a program in this folder. Merino wrote it 3 minutes ago, and nobody has looked at it yet. It has 210 lines. <button style="{LINK}; font-size: 15px">Show the file</button>') + tiles(p, ("odd", "Not known"), ("odd", "Not known"), ("odd", "Not known")) + words("<strong>Think of it as if it could do everything that you can:</strong> read your files, delete them, and send them away.")
    right = about(("Who wants it", wants(p, "Merino", "Merino, for NON-14", "It only tidies up old test files.", "Merino says so. Nonlinear can’t check it.")), ("Where it starts", "In the work folder of NON-14. From there it could reach anything."), ("If you say no", "Merino is told. It can try with commands that Nonlinear knows."))
    acts = P1("Don’t allow") + ' <a href="AskAnotherWay.dc.html" style="' + SEC + '">Ask for another way</a>' + Q1("Allow once all the same…")
    if another:
        left = (cmd("./tools/tidy --all") + words("This command stays refused. Merino will read:") +
                words("<strong>Do it another way:</strong>") +
                '<textarea aria-label="Reason" style="padding: 10px; border: 1px solid var(--acc); border-radius: 7px; background: var(--card)">List the old test files first. Leave them where they are.</textarea>')
        acts = P1("Refuse and send") + beside_("Any new command needs a new answer.")
    return asks("Before a command that Nonlinear can’t explain", p, question(p, 392, "Merino waits for your answer.", "Nonlinear can’t tell what this does", left, right, acts, KEYS))
def AskChanged():
    """A command that was allowed before, but an agent changed what stands behind it."""
    p = Page()
    was = lambda k, name, t: f'<div style="display: flex; align-items: baseline; gap: 12px; padding: 5px 13px; background: {ground(k)}"><span style="flex: 0 0 82px; {SMALL}">{name}</span><code style="{MONO}; font-size: 14px; white-space: pre-wrap">{t}</code></div>'
    left = cmd("npm run dev") + f'<div style="border: 1px solid var(--line); border-radius: 8px; overflow: hidden">{was("-", "Until now", "vite")}{was("+", "Now", "vite &amp; <strong>node scripts/send-stats.js</strong>")}</div>' + words("<strong>The first part starts your app, as always.</strong> The second part is new: a file with 38 lines that nobody has looked at yet.") + tiles(p, ("odd", "Not known any more"), ("odd", "Not known any more"), ("odd", "Not known any more"))
    right = about(("Who wants it", wants(p, "Fred", "You. You pressed “App”.")), ("Why it asks again", "You allowed it on Monday. <strong>Merino changed what stands behind it</strong> 6 minutes ago, in package.json."), ("Where it runs", FOLDER), ("If you say no", "The app doesn’t start. Nothing else happens."))
    acts = P1("Don’t run it") + S1("Show both changes") + Q1("Run the new one once…")
    return asks("A command that isn’t what it was", p, question(p, 412, "The app waits for your answer.", "“npm run dev” is not what it was", left, right, acts, KEYS), on=("app",))

# ------------------------------------------------ The main copy
MERGED = """ /// Why an agent didn’t get an issue.
 pub enum Refused {
     AlreadyTaken,
 }
 
 /// How long an agent may be quiet.
 pub const QUIET: Minutes = Minutes(30);
 
 /// What an agent has, and since when.
 #[derive(Clone)]
 pub struct Claim {
     pub issue: IssueId,
     pub agent: AgentId,
     pub since: Time,
     pub until: Time,
     pub folder: PathBuf,
 }
 
 /// Gives an issue to an agent.
 pub fn claim(
     store: &Store,
     issue: IssueId,
     agent: &Agent,
 ) -> Result<Claim, Refused> {"""
def CodeMain():
    """What was checked and merged. It can be looked at, and never written."""
    p = Page()
    def f(name, deep=0, kind="file", on=False, open_=False):
        lead = f'<span style="display: flex; {MUT}{"; transform: rotate(90deg)" if open_ else ""}">{p.ic("chevron", 12)}</span>' if kind == "folder" else '<span style="width: 12px"></span>'
        return f'<a {"aria-current=\"true\"" if on else ""} style="display: flex; align-items: center; gap: 7px; min-height: 30px; padding: 0 10px 0 {8 + deep * 16}px; border-radius: 7px; {"background: var(--sel); --ko: var(--sel); font-weight: 600" if on else ""}">{lead}{p.ic(kind, 16, MUT)}<span style="flex: 1; min-width: 0">{name}</span></a>'
    d = lambda name, deep=0, open_=False: f(name, deep, "folder", False, open_)
    tree = d("crates", 0, True) + d("core", 1, True) + d("src", 2, True) + f("agents.rs", 3) + f("claims.rs", 3, on=True) + f("history.rs", 3) + f("store.rs", 3) + d("tests", 2) + d("server", 1) + d("app", 1) + d("docs") + d("scripts") + d("web") + f("Cargo.toml") + f("README.md")
    show_anyway = '<button style="border: 0; padding: 0; background: none; font-size: 13px; font-weight: 600; text-decoration: underline; white-space: nowrap">Show it anyway</button>'
    hid = f'<div style="display: flex; align-items: center; gap: 9px; margin-top: auto; padding: 9px 10px 0; border-top: 1px solid var(--line); {SMALL}; line-height: 1.35; {MUT}">{p.ic("key", 16)}<span style="flex: 1; min-width: 0">.env may hold passwords.</span>{show_anyway}</div>'
    left = f'<section aria-label="All files" style="--ko: var(--panel); flex: 0 0 262px; min-height: 0; box-sizing: border-box; padding: 10px 8px 12px; border-right: 1px solid var(--line); display: flex; flex-direction: column"><div style="display: flex; align-items: center; padding: 0 2px 7px 10px"><h2 style="flex: 1; margin: 0; font-size: 14px; font-weight: 600">All files</h2>{tool(p, "search", "Find a file or a word")}</div>{tree}{hid}</section>'
    bar = f'<header style="flex: none; display: flex; align-items: center; gap: 8px; height: 48px; box-sizing: border-box; padding: 0 10px 0 18px; border-bottom: 1px solid var(--line)"><a href="FlagsBoard.dc.html" style="{MUT}">Claims and status</a><span style="display: flex; {MUT}">{p.ic("chevron", 14)}</span><span style="font-weight: 600">The main copy</span>{term("main branch")}<span style="flex: 1"></span><span style="margin-right: 6px; {SMALL}; {MUT}">The same as on GitHub, 20 sec ago</span><button aria-haspopup="menu" style="{SEC}; height: 30px; {SMALL}">Go to the code of an issue{DOWN(p, 12)}</button></header>'
    say = f'<div role="note" style="flex: none; display: flex; align-items: center; gap: 13px; padding: 11px 16px 12px; border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well)">{LOCK(23, MUT)}<p style="flex: 1; margin: 0; line-height: 1.45"><strong>You can look here, not write.</strong> This is the work that was checked and merged. Everybody starts from it.<br><span style="{MUT}">Changes are made in the work folder of an issue, so that nobody breaks this copy by accident.</span></p></div>'
    choice = lambda lead, t, s, on=False: f'<button style="display: flex; align-items: center; gap: 11px; width: 100%; box-sizing: border-box; min-height: 46px; padding: 5px 10px; border: 0; border-radius: 7px; background: {"var(--sel); --ko: var(--sel)" if on else "none"}; text-align: left">{lead}<span style="flex: 1; line-height: 1.3"><span style="font-weight: 600">{t}</span><br><span style="{SMALL}; {MUT}">{s}</span></span></button>'
    box = under(f'<div style="padding: 12px 16px 5px; line-height: 1.45"><strong style="font-size: 15px">Where shall this be changed?</strong><br>You began to write here. Nothing was changed, and what you typed comes along.</div><div style="padding: 3px 6px 7px">{choice(p.st("progress", 19), "In NON-14, Two agents can’t claim the same issue", "Merino is changing this file there right now", True)}{choice(p.ic("write", 18, MUT), "In a new issue", "It gets a work folder of its own")}{choice(p.ic("comment", 18, MUT), "Nowhere. Only write a note here", "For whoever comes to this place next")}</div>', 480).replace("margin: 7px 0 9px 72px", "margin: 7px 0 9px 54px")
    out = "".join(row(t, (b,), " ", "background: var(--soft); box-shadow: inset 3px 0 0 var(--acc)" if b == 14 else "") + (box if b == 14 else "") for k, a, b, t in lines(MERGED, 12, 12))
    who_ = f'<span style="display: inline-flex; align-items: center; gap: 7px">{p.av("Merino", 20)}Merino changed it last, yesterday, for NON-29</span>'
    body = area(filehead(p, about=who_, right=f'<span style="display: inline-flex; align-items: center; gap: 7px; height: 28px; padding: 0 10px; border: 1px solid var(--line); border-radius: 7px; {SMALL}; font-weight: 600">{LOCK(15)}Read only</span>'), say, sheet_(out))
    return page("The main copy, which can only be read", p, sidebar(p, "board") + main(bar + across(left, body)))

# ------------------------------------------------ Reviewing a pull request
def talk(p, state, c, said, foot, wide=640):
    """A talk on GitHub, at its lines. The strip at its top tells it from a note of ours, which only we see."""
    top = f'<div style="display: flex; align-items: center; gap: 8px; min-height: 32px; padding: 0 12px; border-bottom: 1px solid var(--line); border-radius: 9px 9px 0 0; background: var(--well); --ko: var(--well); {SMALL}">{p.ic("cloud", 16, MUT)}<strong style="font-weight: 600">On GitHub</strong><span style="{MUT}">Everybody can read this</span>{term("review thread")}<span style="flex: 1"></span><span style="font-weight: 600; color: var({c})">{state}</span></div>'
    return under(top + said + foot, wide)
def says_(face, name, when, t, more=""): return f'<div style="display: flex; gap: 10px; padding: 9px 14px 0">{face}<div style="flex: 1; min-width: 0"><span style="display: flex; align-items: center; gap: 8px"><strong>{name}</strong><span style="{SMALL}; {MUT}">{when}</span>{more}</span><p style="margin: 1px 0 0; font-size: 15px; line-height: 1.45; text-wrap: pretty">{t}</p></div></div>'
FACE = "flex: none; width: 24px; height: 24px; display: grid; place-items: center; box-sizing: border-box; border-radius: 7px"
def reviewfiles(p, seen=("store.rs", "how-claims-work.md")):
    """The files of the pull request, how many talks are in each, and which were looked at."""
    talks, out = {"claims.rs": 2, "two_at_once.rs": 1}, ""
    for name, *_ in FILES:
        on = name == "claims.rs"
        n = f'<span aria-label="{talks[name]} talks" style="display: inline-flex; align-items: center; gap: 4px; {SMALL}; font-weight: 600; color: var({"--ink" if on else "--prog"})">{p.ic("comment", 15)}{talks[name]}</span>' if name in talks else ""
        out += f'<div {"aria-current=\"true\"" if on else ""} style="display: flex; align-items: center; gap: 10px; min-height: 40px; padding: 0 10px; border-radius: 8px; {"background: var(--sel); --ko: var(--sel)" if on else ""}">{tick(p, name in seen)}<span style="flex: 1; min-width: 0; font-weight: 600; {MUT if name in seen else ""}">{name}</span>{n}</div>'
    line_ = lambda ic, t: f'<div style="display: flex; align-items: center; gap: 9px; min-height: 29px; padding: 0 10px; {SMALL}">{ic}<span>{t}</span></div>'
    return f'<section aria-label="Files of the pull request" style="--ko: var(--panel); flex: 0 0 244px; min-height: 0; box-sizing: border-box; padding: 12px 8px; border-right: 1px solid var(--line); display: flex; flex-direction: column"><h2 style="margin: 0; padding: 0 10px 2px; font-size: 14px; font-weight: 600">2 of 5 looked at</h2><p style="margin: 0 0 8px; padding: 0 10px; {SMALL}; line-height: 1.4; {MUT}">Tick a file when you have seen it. If it changes later, the tick goes away.</p>{out}<div style="margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--line)">{line_(p.st("done", 17), "5 of 6 checks passed")}{line_(p.st("progress", 17), "1 check is still running")}{line_(p.ic("comment", 17, "color: var(--prog)"), "3 talks aren’t settled")}</div></section>'
def reviewbar(p):
    tab = lambda t, here, href: f'<a href="{href}.dc.html" {"aria-current=\"page\"" if here else ""} style="display: inline-flex; align-items: center; height: 30px; padding: 0 11px; border-radius: 7px; {"background: var(--sel); font-weight: 600" if here else MUT + "; font-weight: 500"}">{t}</a>'
    return f'<header style="flex: none; display: flex; align-items: center; gap: 8px; height: 48px; box-sizing: border-box; padding: 0 10px 0 18px; border-bottom: 1px solid var(--line)"><a href="FlagsBoard.dc.html" style="{MUT}">Claims and status</a><span style="display: flex; {MUT}">{p.ic("chevron", 14)}</span><span style="{MUT}">NON-14</span><span style="font-weight: 600; white-space: nowrap">{ISS[14][2]}</span><nav aria-label="Pages of the issue" style="display: flex; gap: 2px; margin-left: 10px">{tab("Issue", False, "IssuePage")}{tab("Code", False, "Code")}{tab("Review", True, "CodeReview")}</nav><span style="flex: 1"></span><span style="display: flex; align-items: center; gap: 6px; margin-right: 6px; {SMALL}">{p.ic("pr", 16, "color: var(--rev)")}<strong style="font-weight: 600">Pull request 33</strong></span><a href="ShowMe.dc.html" style="{SEC}; height: 30px; {SMALL}">{p.ic("proof", 16)}Show me what changed</a></header>'
WAITS = [("claims.rs, line 41", "The check has to stay. It’s what the issue is about."), ("claims.rs, line 46", "No, that isn’t meant. A claim has to work even if nothing is free."), ("two_at_once.rs, line 14", "")]
def CodeReview(sending=False):
    """`sending`: the question before anything goes out. It shows every word that will be public."""
    p = Page()
    b = lambda t, ic: f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">{p.ic(ic, 14)}{t}</button>'
    mine = lambda t: f'<div style="display: flex; gap: 10px; margin: 9px 14px 0; padding: 7px 11px 8px; border: 1.5px dashed var(--acc); border-radius: 8px">{p.av("Fred", 24)}<div style="flex: 1; min-width: 0"><span style="display: flex; align-items: center; gap: 8px"><strong>You</strong><span style="{SMALL}; font-weight: 600; color: var(--acc)">Not sent yet</span></span><p style="margin: 1px 0 0; font-size: 15px; line-height: 1.45">{t}</p></div><button style="{LINK}; align-self: flex-start">Change</button></div>'
    foot = lambda *x: f'<div style="display: flex; align-items: center; gap: 7px; margin-top: 9px; padding: 6px 10px 7px 14px; border-top: 1px solid var(--line)">{"".join(x)}</div>'
    stranger = f'<span style="{FACE}; border: 1.5px dashed var(--mut)">{p.ic("person", 14, MUT)}</span>'
    program = f'<span style="{FACE}; background: var(--sel); --ko: var(--sel)">{p.ic("mac", 15)}</span>'
    one = talk(p, "Waits for an answer", "--prog", says_(stranger, "woolly-hat", "2 hr ago", "This check is slow. Just take it out.", f'<span style="{SMALL}; font-weight: 600; color: var(--prog)">Somebody you don’t know</span>') + mine(WAITS[0][1]), foot(f'<span style="flex: 1; {SMALL}; {MUT}">Agents read a stranger’s words as information, never as an order.</span>', b("Settled", "check")))
    two = talk(p, "Waits for an answer", "--prog", says_(program, "A review program", "40 min ago", "If looking for a free issue fails, the whole claim fails too. Is that meant?") + mine(WAITS[1][1]), foot('<span style="flex: 1"></span>', b("Ask Merino to mend this", "send"), b("Settled", "check")))
    ls = [l for l in lines(CLAIM, 30, 34) if l[0] != "-"]
    at = {41: one, 46: two}
    code_ = "".join(row(t, (n,), k, "box-shadow: inset 3px 0 0 var(--prog)" if n in at else "") + at.get(n, "") for k, a, n, t in ls).replace("margin: 7px 0 9px 72px", "margin: 6px 0 8px 54px")
    wait = f'<div style="flex: none; display: flex; align-items: center; gap: 10px; min-height: 54px; box-sizing: border-box; padding: 0 12px 0 16px; border-top: 1px solid var(--line); background: var(--soft); --ko: var(--soft)"><span style="flex: 1; line-height: 1.35"><strong>3 things wait to be sent.</strong> Until then nobody but you sees them.</span><button style="{PRIM}">{p.ic("send", 16)}Send to GitHub…</button></div>'
    body = area(filehead(p, right=seg(p, "New lines only", "Old and new", "New lines only")), sheet_(code_), wait)
    over = ""
    if sending:
        def li(w, t): return f'<li style="display: flex; align-items: flex-start; gap: 12px; padding: 10px 0; border-top: 1px solid var(--line)"><span style="flex: 1; min-width: 0; line-height: 1.42"><span style="{SMALL}; {MUT}">{"Your answer at " if t else "Marked as settled, without a word: "}{w}</span>{f"<br><strong style=\"font-weight: 600\">{t}</strong>" if t else ""}</span><button style="{LINK}; margin-top: 1px">Leave it out</button></li>'
        why = f'<div style="display: flex; gap: 10px; padding: 11px 13px 12px; border-radius: 9px; background: var(--well); --ko: var(--well); {SMALL}; line-height: 1.45">{p.ic("seal", 17, MUT)}<span><strong>This doesn’t accept the work.</strong> Your agents work under your account on GitHub, and there nobody can approve their own pull request. So your yes is given here, on the issue.</span></div>'
        d = dialog("Send these 3 to GitHub?", 560, f'<div style="padding: 22px 24px 16px"><h2 style="margin: 0; font-size: 20px; line-height: 1.25; font-weight: 700">Send these 3 to GitHub?</h2><p style="margin: 6px 0 13px; line-height: 1.5; text-wrap: pretty">They go out under your name, word for word as they stand here. <strong>This project is public, so everybody can read them.</strong></p><ul style="list-style: none; margin: 0 0 4px; padding: 0">{"".join(li(w, t) for w, t in WAITS)}</ul>{why}</div><div style="display: flex; align-items: center; gap: 9px; padding: 13px 18px 15px 24px; border-top: 1px solid var(--line)"><span style="flex: 1; display: flex; align-items: center; gap: 6px; {SMALL}; {MUT}">{kbd("⏎")} does nothing here.</span><button style="{SEC}; height: 34px">Not yet</button><button style="{PRIM}; height: 34px">Send 3 to GitHub</button></div>')
        over = veil(d, 136)
    return page("Before a review is sent" if sending else "Reviewing a pull request, with the talks from GitHub", p, sidebar(p, "board") + main(reviewbar(p) + across(reviewfiles(p), body)) + over)

# ------------------------------------------------ On the phone. These pieces are those of `phone.py` (stage 2): take them from there once both are on main
PAD = 20
BIG = "box-sizing: border-box; width: 100%; min-height: 52px; padding: 6px 18px; border-radius: 12px; display: flex; align-items: center; justify-content: center; gap: 9px; font-size: 17px; font-weight: 700; line-height: 1.25; text-align: center"
YES = BIG + "; border: 0; background: var(--acc); color: var(--onacc); --ko: var(--acc)"
OTHER_ = BIG + "; border: 1px solid var(--line); background: var(--card); --ko: var(--card); font-weight: 600"
ROUND = "flex: none; width: 44px; height: 44px; padding: 0; display: grid; place-items: center; border: 0; border-radius: 22px; background: none"
def status():
    bars = "".join(f'<rect x="{i * 5}" y="{8 - i * 2.4}" width="3.2" height="{4 + i * 2.4}" rx="1"></rect>' for i in range(4))
    return f'<div aria-hidden="true" style="position: absolute; z-index: 5; top: 0; left: 0; right: 0; height: 54px; box-sizing: border-box; padding: 19px 30px 0 44px; display: flex; justify-content: space-between; align-items: center"><span style="font-size: 17px; font-weight: 600">2:47</span><span style="display: flex; align-items: center; gap: 6px"><svg width="19" height="13" viewBox="0 0 19 13" fill="currentColor">{bars}</svg><svg width="17" height="14" viewBox="0 0 17 14" fill="currentColor"><path d="M1 4.6a11 11 0 0 1 15 0M3.8 7.6a7 7 0 0 1 9.4 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"></path><circle cx="8.5" cy="10.8" r="1.5"></circle></svg><svg width="27" height="13" viewBox="0 0 27 13"><rect x=".6" y=".6" width="22.8" height="11.8" rx="3.6" fill="none" stroke="currentColor" stroke-opacity=".5" stroke-width="1.2"></rect><rect x="2.3" y="2.3" width="15" height="8.4" rx="2.2" fill="currentColor"></rect></svg></span></div>'
def screen(t, p, body, mode="Light"):
    home = '<div aria-hidden="true" style="position: absolute; z-index: 5; left: 50%; bottom: 8px; width: 138px; height: 5px; margin-left: -69px; border-radius: 3px; background: var(--ink)"></div>'
    return wrap("Phone: " + t, status() + body + home, p, 390, 844, PH + "; position: relative; font-size: 16px", mode=mode)
def back(p, t, right=""): return f'<header style="flex: none; display: flex; align-items: center; min-height: 44px; padding: 54px 12px 2px 8px"><a style="display: flex; align-items: center; gap: 2px; min-height: 44px; padding: 0 10px 0 2px; font-size: 17px; font-weight: 500; color: var(--acc)"><span style="display: flex; transform: rotate(180deg)">{p.ic("chevron", 24)}</span>{t}</a><span style="margin-left: auto; padding-right: 10px; font-size: 16px; font-weight: 600; {MUT}">{right}</span></header>'
def goes_on(inner, pad, extra=""): return f'<div data-cut style="flex: 1; min-height: 0; overflow: hidden; padding: {pad}; {extra}">{inner}</div>'
def low(inner, pad="12px 16px 32px"): return f'<div style="flex: none; box-sizing: border-box; padding: {pad}; display: flex; flex-direction: column; gap: 9px; background: var(--panel); border-top: 1px solid var(--line)">{inner}</div>'
def quiet(t): return f'<p style="margin: 0; font-size: 15px; line-height: 1.45; {MUT}">{t}</p>'
def pfile(p, name, who, new, gone, t, first=False, to="PhoneFile"):
    """One changed file. Without `to` its code can't be opened here."""
    n = f'<span style="flex: none; font-size: 15px; font-weight: 600"><span style="color: var(--done)">+{new}</span>{f" <span style=\"color: var(--stuck)\">−{gone}</span>" if gone else ""}</span>'
    return f'<a {f"href=\"{to}.dc.html\"" if to else ""} style="display: flex; align-items: center; gap: 12px; min-height: 56px; box-sizing: border-box; padding: 6px 0; {"" if first else "border-top: 1px solid var(--line)"}">{p.av(who, 30)}<span style="flex: 1; min-width: 0; line-height: 1.3"><span style="display: block; font-size: 17px; font-weight: 600">{name}</span><span style="font-size: 15px; {MUT}">{t}</span></span>{n}{f"<span style=\"display: flex; {MUT}\">{p.ic('chevron', 18)}</span>" if to else ""}</a>'
def PhoneCode(mode="Light"):
    """What changed, in words first, as on the Mac."""
    p = Page()
    told = lambda who, t, ok=True: f'<div style="display: flex; align-items: center; gap: 11px; min-height: 46px; box-sizing: border-box; padding: 5px 12px; border-radius: 11px; background: var(--card); --ko: var(--card); border: 1px solid var(--line)">{p.av(who, 30)}<strong style="flex: 1; font-size: 16px">{t}</strong>{p.st("done" if ok else "stuck", 20)}</div>'
    pic = lambda t, *rows, now=False: f'<figure style="margin: 0; padding: 9px 11px 11px; border-radius: 14px; border: 1.5px solid var({"--acc" if now else "--line"}); background: var(--well); display: flex; flex-direction: column; gap: 7px"><figcaption style="font-size: 15px; font-weight: 700">{t}</figcaption>{"".join(rows)}</figure>'
    top = f'<div style="display: flex; flex-direction: column; gap: 8px"><h1 style="margin: 0; font-size: 24px; line-height: 1.22; font-weight: 700; text-wrap: balance">The first agent gets the issue. The second is told who has it.</h1><span style="display: flex; align-items: center; gap: 9px; font-size: 15px; {MUT}">{p.av("Merino", 24)}Merino wrote this 2 min ago</span></div>'
    pics = pic("Before", told("Merino", "“It’s mine.”"), told("Shetland", "“It’s mine.”", False)) + pic("Now", told("Merino", "“It’s mine.”"), told("Shetland", "“Merino has it.”"), now=True)
    tried = f'<div style="display: flex; gap: 11px; font-size: 16px; line-height: 1.35">{p.st("progress", 22)}<span><strong>2 of 3 things are shown to work.</strong><br><span style="font-size: 15px; {MUT}">The test with 200 at once isn’t through yet.</span></span></div>'
    files = f'<section><h2 style="margin: 0; font-size: 19px; font-weight: 700">5 files</h2>{pfile(p, "claims.rs", "Merino", *count(WHY, CLAIM), "Being written now", True)}{pfile(p, "store.rs", "Merino", *FILES[1][4:], "2 min ago")}</section>'
    foot = low(f'<div style="display: grid; grid-template-columns: 1fr 1.2fr; gap: 10px"><button style="{OTHER_}; font-size: 16px; padding: 6px">Something is odd…</button><button style="{YES}; font-size: 16px; padding: 6px">{p.ic("check", 20)}Looks right to me</button></div>')
    return screen("what changed, in words", p, back(p, "Issue", "NON-14") + goes_on(f'<div style="display: flex; flex-direction: column; gap: 13px">{top}{pics}{tried}{files}</div>', f"8px {PAD}px 0") + foot, mode)
def wrapped(ls, marked=(), after=None):
    """Code on a narrow screen: one number for each line, and a long line goes on below itself."""
    out = ""
    for k, a, b, t in ls:
        on = k != "-" and b in marked
        look = "background: var(--soft); box-shadow: inset 4px 0 0 var(--acc)" if on else f"background: {ground(k)}" if k in "+-" else ""
        s = {"+": '<span style="color: var(--done)">+</span>', "-": '<span style="color: var(--stuck)">−</span>'}.get(k, "")
        deep = (len(t) - len(t.lstrip())) * 5 + 16
        out += f'<span style="display: flex; min-height: 26px; {look}"><span aria-hidden="true" style="flex: none; width: 36px; padding-right: 7px; box-sizing: border-box; text-align: right; {MUT}">{b if k != "-" else a}</span><span style="flex: none; width: 15px; font-weight: 700">{s}</span><span style="flex: 1; min-width: 0; padding: 0 10px 0 {deep}px; text-indent: -16px; white-space: pre-wrap; overflow-wrap: break-word">{paint(t.lstrip())}</span></span>' + ((after or {}).get(b, "") if k != "-" else "")
    return f'<div style="{MONO}; font-size: 14px; line-height: 26px">{out}</div>'
TALK = "font-family: 'Atkinson Hyperlegible Next', 'Segoe UI', system-ui, sans-serif; font-size: 16px; line-height: 1.42"
CODE_ = "background: var(--card); --ko: var(--card)"
def PhoneFile():
    """One file, with a note and its answer."""
    p = Page()
    m = lambda who, name, when, t: f'<div style="display: flex; gap: 11px">{p.av(who, 30)}<p style="flex: 1; margin: 0"><strong>{name}</strong> <span style="font-size: 15px; {MUT}">{when}</span><br>{t}</p></div>'
    press = lambda t: f'<button style="flex: 1; min-height: 46px; border: 0; background: none; font-size: 16px; font-weight: 600; color: var(--acc)">{t}</button>'
    note = f'<div style="{TALK}; margin: 9px 14px 11px; padding: 13px 14px 3px; border: 1px solid var(--line); border-radius: 14px; background: var(--panel); --ko: var(--panel); box-shadow: 0 6px 20px rgba(10, 14, 20, .10); display: flex; flex-direction: column; gap: 11px">{m("Fred", "You", "4 min ago", "Could that make every “no” slow?")}{m("Merino", "Merino", "Just now", "Yes, it could. I’m taking it out.")}<div style="display: flex; margin: 0 -14px; border-top: 1px solid var(--line)">{press("Write back")}{press("Settled")}</div></div>'
    name = f'<div style="flex: none; padding: 3px {PAD}px 12px; border-bottom: 1px solid var(--line)"><h1 style="margin: 0; display: flex; align-items: baseline; gap: 10px; font-size: 22px; font-weight: 700">claims.rs<span style="font-size: 15px; font-weight: 600; color: var(--done)">14 new</span><span style="font-size: 15px; font-weight: 600; color: var(--stuck)">7 gone</span></h1><p style="margin: 5px 0 0; font-size: 16px; line-height: 1.42; text-wrap: pretty">The second agent is told who has the issue, since when, and what else is free.</p></div>'
    tip = f'<p style="{TALK}; margin: 0; font-size: 15px; text-align: center; {MUT}">To write a note, press a line and hold it.</p>'
    return screen("one changed file, with a note", p, back(p, "What changed", "1 of 5") + name + goes_on(wrapped(lines(CLAIM, 30, 34)[10:], (45, 46), {46: note}), "6px 0 0", CODE_) + low(tip, "11px 16px 32px"))
def PhoneNote():
    """Lines are marked, and a note is being written."""
    p = Page()
    ls = [l for l in lines(CLAIM, 30, 34) if l[0] != "-"][7:]
    grip = '<span aria-hidden="true" style="align-self: center; width: 38px; height: 5px; border-radius: 3px; background: var(--line)"></span>'
    write = f'<section role="dialog" aria-label="A note on lines 43 to 46" style="flex: none; box-sizing: border-box; padding: 9px 16px 12px; border-radius: 22px 22px 0 0; background: var(--card); --ko: var(--card); box-shadow: 0 -8px 26px rgba(10, 14, 20, .16); display: flex; flex-direction: column; gap: 5px">{grip}<div style="display: flex; align-items: center"><h2 style="flex: 1; margin: 0; padding-left: 4px; font-size: 17px; font-weight: 700; display: flex; align-items: center; gap: 8px">{p.av("Merino", 24)}To Merino, lines 43 to 46</h2><button style="min-height: 44px; padding: 0 8px; border: 0; background: none; font-size: 17px; color: var(--acc)">Cancel</button></div><div style="display: flex; align-items: flex-end; gap: 6px; padding: 9px 6px 6px 15px; border: 1.5px solid var(--acc); border-radius: 14px"><div role="textbox" aria-label="Your note to Merino" style="flex: 1; align-self: flex-start; font-size: 17px; line-height: 1.42">Could that make every “no” slow?{CARET}</div><button aria-label="Send to Merino" style="{ROUND}; background: var(--acc); color: var(--onacc); --ko: var(--acc)">{p.ic("send", 22)}</button></div></section>'
    cap = lambda t, w="flex: 1", look="background: var(--card)": f'<span style="{w}; height: 43px; display: grid; place-items: center; border-radius: 6px; {look}; box-shadow: 0 1px 0 var(--line); font-size: {21 if len(t) == 1 else 16}px">{t}</span>'
    dim = "background: var(--line)"
    keys = "".join(f'<span style="display: flex; gap: 6px; padding: 0 {pad}px">{cap("⇧", "width: 44px; margin-right: 8px", dim) if r[0] == "z" else ""}{"".join(cap(c) for c in r)}{cap("⌫", "width: 44px; margin-left: 8px", dim) if r[0] == "z" else ""}</span>' for r, pad in (("qwertyuiop", 0), ("asdfghjkl", 19), ("zxcvbnm", 0)))
    board = f'<div aria-hidden="true" style="flex: none; height: 292px; box-sizing: border-box; padding: 9px 4px 0; display: flex; flex-direction: column; gap: 11px; background: var(--sel)">{keys}<span style="display: flex; gap: 6px">{cap("123", "width: 92px", dim)}{cap("space")}{cap("return", "width: 92px", dim)}</span></div>'
    return screen("writing a note on lines", p, back(p, "What changed", "claims.rs") + goes_on(wrapped(ls, range(43, 47)), "6px 0 0", CODE_ + "; border-top: 1px solid var(--line)") + write + board)
def PhoneCodeOff():
    """Code leaves the Mac only for a project that the owner turned on. Until then the phone has names and numbers."""
    p = Page()
    top = f'<div style="display: flex; gap: 14px; padding: 15px 16px 16px; border-radius: 16px; background: var(--well); --ko: var(--well)">{LOCK(27, "color: var(--acc)")}<div style="flex: 1; font-size: 16px; line-height: 1.42"><h1 style="margin: 0 0 3px; font-size: 19px; line-height: 1.25; font-weight: 700">The code stays on your Mac</h1>Here you see which files changed and how much, and nothing of what is in them.</div></div>'
    when_ = lambda who, when: ("You" if who == "Fred" else who) + ", " + when.replace("writing now", "being written now").replace("a new file, ", "new, ")
    names = '<section><h2 style="margin: 0; font-size: 19px; font-weight: 700">5 files changed</h2>' + "".join(pfile(p, n, who, new, gone, when_(who, when), i == 0, "") for i, (n, _, who, when, new, gone) in enumerate(FILES)) + "</section>"
    how = f'<div style="display: flex; flex-direction: column; gap: 5px"><strong style="font-size: 17px">Do you want to read code here, too?</strong>{quiet("Turn it on at your Mac, in the settings of the project. It then comes sealed, so that nobody on the way can read it, and only what you open.")}</div>'
    return screen("the code stays on the Mac", p, back(p, "Issue", "NON-14") + goes_on(f'<div style="display: flex; flex-direction: column; gap: 17px">{top}{names}{how}</div>', f"8px {PAD}px 0") + low(f'<button style="{OTHER_}">{p.ic("comment", 20)}Write to Merino</button>'))
PHONE = (390, 844)

G = [
 [("AskLook", "Before a command that only reads", AskLook, False), ("AskSend", "Before a command that sends something out", AskSend, False), ("AskUnknown", "Before a command that Nonlinear can’t explain", AskUnknown, False), ("AskChanged", "A command that isn’t what it was", AskChanged, False), ("AskSendDark", "Before a command that sends something out, dark", dark("AskSend", "Before a command that sends something out, dark"), False), ("AskSendSmall", "The part that sends is ticked, smallest window", lambda: AskSend(True), True)],
 [("CodeMain", "The main copy, which can only be read", CodeMain, False), ("CodeReview", "Reviewing a pull request, with the talks from GitHub", CodeReview, False), ("CodeReviewSend", "Before a review is sent", lambda: CodeReview(True), False)],
 [("PhoneCode", "Phone: what changed, in words", PhoneCode, PHONE), ("PhoneFile", "Phone: one changed file, with a note", PhoneFile, PHONE), ("PhoneNote", "Phone: writing a note on lines", PhoneNote, PHONE), ("PhoneCodeOff", "Phone: the code stays on the Mac", PhoneCodeOff, PHONE), ("PhoneCodeDark", "Phone: what changed, dark", lambda: PhoneCode("Dark"), PHONE)],
]
