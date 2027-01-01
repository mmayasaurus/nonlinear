"""The workbench (stage 11): the code of an issue. What changed and who changed it, notes on lines, writing by hand,
the terminal, the running app, tests, a chat beside the code, and all of it in words for somebody who doesn't read code.
Never more than three areas and the pane at the bottom. What was closed stays closed."""
import re
from kit import *
from accounts import MONO, QUIET
from board import ISS, issue_link
from chats import SMALL, chat, edge, has, said, step, tool
from daily import CARET, DOWN, dark, page, seg, switch
from issue import scene, still
from needs_you import HIDDEN, work
from screens import MUT

# ------------------------------------------------ Code as text, with its colors
WORDS = {"--merg": r"\b(?:pub|fn|let|mut|if|else|match|return|enum|struct|impl|use|for|in|assert|const|export|function|import|from|async|await)\b", "--rev": r"\b(?:[A-Z]\w*|\d[\d_]*)\b"}
PARTS = re.compile(r"(?P<c>//.*$)|(?P<s>\"[^\"]*\"?|“[^”]*”)|(?P<k>" + WORDS["--merg"] + r")|(?P<t>" + WORDS["--rev"] + ")")
INKS = {"c": "--mut", "s": "--done", "k": "--merg", "t": "--rev"}
TINT = {"+": ("--done", .11), "-": ("--stuck", .10), "you": ("--acc", .09)}
def ground(k): return f"color-mix(in srgb, var({TINT[k][0]}) {TINT[k][1] * 100:.0f}%, var(--card))"
def too_faint():
    """Every color of code on every ground that it stands on, in every theme."""
    bad = []
    for n, v in T.items():
        t = {f"--{k}": c for k, c in zip(KEYS, v.split())}
        for g, (over, much) in TINT.items():
            bad += [(n, ink, "code " + g, round(c, 2)) for ink in ("--ink", *INKS.values()) if (c := contrast(t[ink], mixed(t[over], t["--card"], much))) < 4.5]
    return bad
def esc(t): return t.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
def paint(t):
    if re.match(r"\s*(<p>|<strong>|Take )", t): return esc(t)  # words that the app shows, not words of the language
    out, at = "", 0
    for m in PARTS.finditer(t):
        out += esc(t[at:m.start()]) + f'<span style="color: var({INKS[m.lastgroup]})">{esc(m[0])}</span>'; at = m.end()
    return out + esc(t[at:])
def num(n, wide=36): return f'<span aria-hidden="true" style="flex: none; width: {wide}px; box-sizing: border-box; padding-right: 9px; text-align: right; {MUT}">{n or ""}</span>'
FADE = "-webkit-mask-image: linear-gradient(to right, #000 calc(100% - 34px), transparent); mask-image: linear-gradient(to right, #000 calc(100% - 34px), transparent)"  # a long line that goes on
def row(t, nums, kind=" ", more="", right="", end="", fade=False):
    """One line. `right`: who is at it, at its end. `end`: what stands right after the text. `fade`: in a narrow place."""
    look = f"background: {ground(kind)}" if kind in TINT else ""
    sign = {"+": '<span style="color: var(--done)">+</span>', "-": '<span style="color: var(--stuck)">−</span>'}.get(kind, "")
    return f'<span style="position: relative; display: flex; height: 21px; {look}; {more}">{"".join(num(n) for n in nums)}<span style="flex: none; width: 17px; font-weight: 700">{sign}</span><span style="flex: 1; min-width: 0; white-space: pre; overflow: hidden{"; " + FADE if fade else ""}">{paint(t)}{end}</span>{right}</span>'
def sheet_(inner, label="Code", extra=""): return f'<div role="region" aria-label="{label}" tabindex="0" style="flex: 1; min-width: 0; min-height: 0; overflow: hidden; box-sizing: border-box; padding: 7px 0; background: var(--card); --ko: var(--card); {MONO}; line-height: 21px; {extra}">{inner}</div>'
def same(n): return f'<button style="display: flex; align-items: center; gap: 8px; width: 100%; height: 30px; margin: 4px 0; padding: 0 0 0 16px; border: 0; background: var(--well); font-family: \'Atkinson Hyperlegible Next\', system-ui, sans-serif; {SMALL}; {MUT}">{n} lines are the same. <span style="font-weight: 600; text-decoration: underline">Show them</span></button>'
def at_it(who, t="", c="--acc"): return f'<span style="flex: none; align-self: center; display: inline-flex; align-items: center; height: 18px; margin-right: 10px; padding: 0 7px; border-radius: 5px; background: var({c}); color: var({"--onacc" if c == "--acc" else "--panel"}); font-family: \'Atkinson Hyperlegible Next\', system-ui, sans-serif; font-size: 13px; font-weight: 600; line-height: 18px">{who}{" " + t if t else ""}</span>'
WRITES = '<span aria-hidden="true" style="display: inline-block; width: 8px; height: 16px; margin-left: 1px; vertical-align: -3px; border-radius: 1px; background: var(--prog)"></span>'

# A piece of a changed file: the first letter of a line says whether it is new, gone or the same.
WHY = """ /// Why an agent didn’t get an issue.
 pub enum Refused {
-    AlreadyTaken,
+    HasIt {
+        who: String,
+        since: Time,
+        free: Option<IssueId>,
+    },
 }"""
CLAIM = """-/// Gives an issue to an agent.
+/// Gives an issue to an agent. The first one wins.
 pub fn claim(
     store: &Store,
     issue: IssueId,
     agent: &Agent,
 ) -> Result<Claim, Refused> {
-    let owner = store.owner_of(issue)?;
-    if owner.is_none() {
-        store.set_owner(issue, agent)?;
-        return Ok(Claim::new(issue, agent));
+    // One step: the database says who was first.
+    match store.take(issue, agent)? {
+        Taken::Yes(claim) => Ok(claim),
+        Taken::No(owner) => Err(Refused::HasIt {
+            who: owner.name,
+            since: owner.since,
+            free: store.next_free(agent)?,
+        }),
     }
-    Err(Refused::AlreadyTaken)
 }"""
STORE = """ /// Writes down who has an issue.
-pub fn set_owner(
+pub fn take(
     &self,
     issue: IssueId,
     agent: &Agent,
-) -> Result<()> {
-    self.db.execute(
-        "UPDATE issues SET owner = ?1 WHERE id = ?2",
-        (agent.id, issue),
-    )?;
-    Ok(())
+) -> Result<Taken> {
+    let rows = self.db.execute(
+        "INSERT OR IGNORE INTO claims VALUES (?1, ?2, ?3)",
+        (issue, agent.id, Time::now()),
+    )?;
+    if rows == 1 {
+        return Ok(Taken::Yes(Claim::new(issue, agent)));
+    }
+    Ok(Taken::No(self.owner_of(issue)?))
 }
 
 /// Who has an issue right now, if anybody has it."""
ANSWER = """ export function Refused({ answer }: Props) {
   return (
     <Note mark={<Face of={answer.who} />}>
-      <p>This issue is already taken.</p>
+      <strong>{answer.who} has this issue.</strong>
+      <p>For {ago(answer.since)}.</p>
+      {answer.free && (
+        <Button onPress={take(answer.free)}>
+          Take {answer.free} instead
+        </Button>
+      )}
     </Note>
   );
 }"""
def lines(piece, old, new):
    """(kind, number in the old text, number in the new one, text)"""
    out = []
    for raw in piece.split("\n"):
        k, t = raw[:1] or " ", raw[1:]
        out.append((k, old if k != "+" else 0, new if k != "-" else 0, t))
        old += k != "+"; new += k != "-"
    return out
def below(ls, marked=(), after=None, more=None):
    """The old lines above the new ones. `marked`: new lines that are chosen. `after`: {new line: what stands below it}. `more`: {new line: what is at its end}."""
    out = ""
    for k, a, b, t in ls:
        on = b in marked and k != "-"
        end, right = (more or {}).get(b, ("", "")) if k != "-" else ("", "")
        out += row(t, (a, b), k, "box-shadow: inset 3px 0 0 var(--acc); background: var(--soft)" if on else "", right, end)
        if after and k != "-" and b in after: out += after[b]
    return out
def beside(ls):
    """The old lines at the left, the new ones at the right, each across from its other."""
    pairs, gone, new = [], [], []
    def put():
        for i in range(max(len(gone), len(new))): pairs.append((gone[i] if i < len(gone) else None, new[i] if i < len(new) else None))
        gone.clear(); new.clear()
    for l in ls:
        if l[0] == "-": gone.append(l)
        elif l[0] == "+": new.append(l)
        else: put(); pairs.append((l, l))
    put()
    empty = '<span style="display: block; height: 21px; background: repeating-linear-gradient(135deg, var(--well) 0 5px, var(--card) 5px 10px)"></span>'
    left = "".join(row(a[3], (a[1],), a[0]) if a else empty for a, _ in pairs)
    right = "".join(row(b[3], (b[2],), b[0]) if b else empty for _, b in pairs)
    return left, right

# ------------------------------------------------ Around the code
SIGNS = {"terminal": '<path d="M4.300 5.200c5-.3 10.200-.3 15.400 0 .2 4.500.2 9.100 0 13.600-5.200.3-10.400.3-15.400 0-.3-4.500-.3-9.100 0-13.600z"></path><path d="M7.800 9.300l2.900 2.700-2.900 2.700M12.800 15h3.500"></path>',
         "code": '<path d="M8.700 7.200L4 12l4.700 4.800M15.300 7.200L20 12l-4.700 4.800"></path>', "again": '<path d="M19 12a7 7 0 1 1-2.200-5.100M17.300 3.600l-.2 3.600-3.600-.2"></path>'}
def sign(n, size=16, c=""): return f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex: none; {c}">{fixnum(SIGNS[n])}</svg>'
def opens(inner, t, on=False, bare=False):
    """What can be opened beside the code. `bare`: only its mark, in the small window."""
    return f'<button aria-pressed="{"true" if on else "false"}"{f" aria-label=\"{t}\" title=\"{t}\"" if bare else ""} style="display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 9px; border: 0; border-radius: 7px; background: {"var(--sel); --ko: var(--sel); font-weight: 600" if on else "none; font-weight: 500; " + MUT}; {SMALL}; white-space: nowrap">{inner}{"" if bare else t}</button>'
def head(p, on=(), small=False, words=False, n=14):
    """The head of an issue, with its two pages, and what can be opened beside the code."""
    tab = lambda t, here, href: f'<a href="{href}.dc.html" {"aria-current=\"page\"" if here else ""} style="display: inline-flex; align-items: center; height: 30px; padding: 0 11px; border-radius: 7px; {"background: var(--sel); font-weight: 600" if here else MUT + "; font-weight: 500"}">{t}</a>'
    where = "" if small else f'<a href="FlagsBoard.dc.html" style="{MUT}">Claims and status</a><span style="display: flex; {MUT}">{p.ic("chevron", 14)}</span>'
    name = "" if small else f'<span style="font-weight: 600; white-space: nowrap">{ISS[n][2]}</span>'
    show = f'<a href="{"Code" if words else "ShowMe"}.dc.html" style="{SEC}; height: 30px; {SMALL}">{sign("code", 16) + "Show the code" if words else p.ic("proof", 16) + "Show me what changed"}</a>'
    acts = "" if words else opens(p.ic("comment", 16), "Chat", "chat" in on, small) + opens(p.ic("start", 16), "App", "app" in on, small) + opens(p.ic("todo", 16), "Tests", "tests" in on, small) + opens(sign("terminal"), "Terminal", "pane" in on, small)
    return f'<header style="flex: none; display: flex; align-items: center; gap: 8px; height: 48px; box-sizing: border-box; padding: 0 10px 0 18px; border-bottom: 1px solid var(--line)">{where}<span style="flex: none; {MUT if name else "font-weight: 600"}">NON-{n}</span>{name}<nav aria-label="Pages of the issue" style="display: flex; gap: 2px; margin-left: {6 if small else 10}px">{tab("Issue", False, "IssuePage")}{tab("Code", True, "Code")}</nav><span style="flex: 1"></span>{acts}{show}</header>'

# Its files: (name, folder, who, when, new lines, lines that are gone, what is said instead)
count = lambda *pieces: tuple(sum(l[:1] == k for piece in pieces for l in piece.split("\n")) for k in "+-")
FILES = [("claims.rs", "crates/core/src", "Merino", "writing now", *count(WHY, CLAIM)), ("store.rs", "crates/core/src", "Merino", "2 min ago", *count(STORE)),
         ("two_at_once.rs", "crates/core/tests", "Merino", "a new file, 4 min ago", 61, 0), ("Refused.tsx", "web/src/parts", "Distaff", "1:02 PM", *count(ANSWER)), ("how-claims-work.md", "docs", "Fred", "1:47 PM", 3, 1)]
def filelist(p, on="claims.rs", follow=True, said_=None, wide=262):
    """What changed since the work began, by folder. `said_`: other words for a file's second line, with a color."""
    out, folder = "", ""
    for name, where, who, when, new, gone in FILES:
        if where != folder: out += f'<h3 style="margin: {10 if folder else 2}px 0 3px; padding: 0 10px; {SMALL}; font-weight: 500; {MUT}">{where}</h3>'; folder = where
        here = name == on
        when, c = (said_ or {}).get(name, (f'{"You" if who == "Fred" else who}, {when}', "--mut"))
        live = '<span role="img" aria-label="Being written now" style="flex: none; width: 8px; height: 8px; border-radius: 4px; background: var(--prog)"></span>' if "now" in when and c == "--mut" else ""
        counts = f'<span style="flex: none; {SMALL}; font-weight: 600; font-variant-numeric: tabular-nums; color: var({"--ink" if here else "--done"})">+{new}</span>' + (f'<span style="flex: none; {SMALL}; font-weight: 600; color: var({"--ink" if here else "--stuck"})">−{gone}</span>' if gone else "")
        out += f'<a href="Code.dc.html" {"aria-current=\"true\"" if here else ""} style="display: flex; align-items: center; gap: 9px; min-height: 46px; box-sizing: border-box; padding: 4px 10px; border-radius: 8px; line-height: 1.3; {"background: var(--sel); --ko: var(--sel)" if here else ""}">{p.av(who, 22)}<span style="flex: 1; min-width: 0"><span style="display: flex; align-items: center; gap: 6px"><span style="flex: 1; min-width: 0; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{name}</span>{counts}</span><span style="display: flex; align-items: center; gap: 6px; {SMALL}; color: var({"--ink" if here and c != "--mut" else c}); font-weight: {400 if c == "--mut" else 600}">{live}{when}</span></span></a>'
    quiet = lambda ic, t, r="": f'<div style="display: flex; align-items: center; gap: 9px; min-height: 30px; padding: 2px 10px; {SMALL}; {MUT}">{p.ic(ic, 16)}<span style="flex: 1; min-width: 0; line-height: 1.35">{t}</span>{r}</div>'
    show = '<button style="border: 0; padding: 0; background: none; font-size: 13px; font-weight: 600; text-decoration: underline; white-space: nowrap">Show</button>'
    show_anyway = '<button style="border: 0; padding: 0; background: none; font-size: 13px; font-weight: 600; text-decoration: underline; white-space: nowrap">Show it anyway</button>'
    foot = f'<div style="margin-top: 10px; padding-top: 8px; border-top: 1px solid var(--line)">{quiet("file", "Cargo.lock, written by a tool", show)}{quiet("key", ".env may hold passwords.", show_anyway)}</div>'
    top = f'<div style="display: flex; align-items: center; padding: 0 2px 7px 10px"><button aria-haspopup="menu" style="display: flex; align-items: center; gap: 5px; height: 28px; margin-left: -6px; padding: 0 6px; border: 0; border-radius: 7px; background: none; font-weight: 600; white-space: nowrap">Since the work began{DOWN(p, 12)}</button><span style="flex: 1"></span><button aria-label="Find a file or a word" title="Find a file or a word" style="width: 28px; height: 28px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("search", 16)}</button></div>'
    end = f'<div style="margin-top: auto; padding: 8px 4px 0; border-top: 1px solid var(--line)">{switch(True, "Follow Merino")}<p style="margin: 0; padding: 0 6px 2px; {SMALL}; line-height: 1.4; {MUT}">The page goes along to where Merino writes.</p></div>' if follow else ""
    return f'<section aria-label="Changed files" style="--ko: var(--panel); flex: 0 0 {wide}px; min-height: 0; overflow: hidden; box-sizing: border-box; padding: 10px 8px 12px; border-right: 1px solid var(--line); display: flex; flex-direction: column">{top}{out}{foot}{end}</section>'
def filehead(p, name="claims.rs", how="Below", right=None, folded=False, about="", small=False, notes=0, new=0):
    """`folded`: the list of files is closed, and the name opens it. `notes`: how many there are, a press shows them all. `new`: so many new lines, if not as in the list."""
    f = next((f for f in FILES if f[0] == name), None)
    title = f'<button aria-haspopup="listbox" title="All changed files" style="display: flex; align-items: center; gap: 6px; height: 30px; margin-left: -8px; padding: 0 8px; border: 0; border-radius: 7px; background: none; font-size: 15px; font-weight: 700">{name}<span style="{SMALL}; font-weight: 400; {MUT}">{[x[0] for x in FILES].index(name) + 1} of {len(FILES)}</span>{DOWN(p, 12)}</button>' if folded else f'<h2 style="margin: 0; font-size: 15px; font-weight: 700">{name}</h2>'
    counts = f'<span style="{SMALL}; font-weight: 600; white-space: nowrap"><span style="color: var(--done)">{new or f[4]} new</span>{f"<span style=\"color: var(--stuck); margin-left: 8px\">{f[5]} gone</span>" if f[5] else ""}</span>' if f and not about else f'<span style="min-width: 0; {SMALL}; {MUT}; white-space: nowrap">{about}</span>'
    right = right if right is not None else (seg(p, how, "Beside", "Below") if not small else "") + f'<button style="{SEC}; height: 30px; padding: 0 10px; {SMALL}">{p.ic("write", 15)}Edit</button>'
    if notes: counts += f'<button aria-pressed="true" style="display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 9px; border: 0; border-radius: 7px; background: var(--sel); --ko: var(--sel); {SMALL}; font-weight: 600">{p.ic("point", 15)}{notes} notes</button>'
    return f'<div style="flex: none; display: flex; align-items: center; gap: 12px; min-height: 48px; box-sizing: border-box; padding: 0 12px 0 16px; border-bottom: 1px solid var(--line)">{title}{counts}<span style="flex: 1"></span>{right}</div>'
def does(p, t, who="Merino", right=""):
    """What this change does, in one plain sentence. The one who made the change writes it."""
    return f'<div style="flex: none; display: flex; align-items: flex-start; gap: 11px; box-sizing: border-box; padding: 11px 16px 12px; border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well)">{p.av(who, 22)}<p style="flex: 1; margin: 1px 0 0; font-size: 15px; line-height: 1.45; text-wrap: pretty">{t}</p>{right}</div>'
def area(*parts): return f'<div style="flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column">{"".join(parts)}</div>'
def across(*parts): return f'<div style="flex: 1; min-height: 0; display: flex">{"".join(parts)}</div>'
FIRST = "<strong>What this does:</strong> The first agent gets the issue. The second one is told who has it, since when, and what else is free."

# ------------------------------------------------ Looking on
def Code(small=False):
    """While Merino writes. The old lines stand above the new ones."""
    p = Page()
    ls = lines(WHY, 12, 12); two = lines(CLAIM, 30, 34)
    now = {46: (WRITES, at_it("Merino", "writes here", "--prog"))}
    if small:
        body = area(filehead(p, folded=True, small=True), does(p, FIRST), sheet_(below(two, more=now)))
        return page("The code of an issue, smallest window", p, sidebar(p, "board", True) + main(head(p, small=True) + body), True)
    body = area(filehead(p), does(p, FIRST), sheet_(below(ls) + same(14) + below(two, more=now)))
    return page("The code of an issue, while an agent works", p, sidebar(p, "board") + main(head(p) + across(filelist(p), body)))
def CodeBeside():
    p = Page()
    a, b = beside(lines(WHY, 12, 12)); c, d = beside(lines(CLAIM, 30, 34))
    cap = lambda t, s: f'<div style="flex: none; display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 16px; border-bottom: 1px solid var(--line); {SMALL}"><span style="font-weight: 600">{t}</span><span style="{MUT}">{s}</span></div>'
    side = lambda t, s, inner, line_="": f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; {line_}">{cap(t, s)}{sheet_(inner, t)}</div>'
    body = area(filehead(p, how="Beside"), does(p, FIRST), across(side("Before", "when the work began", a + same(14) + c), side("Now", "14 new, 7 gone", b + same(14) + d, "border-left: 1px solid var(--line)")))
    return page("One changed file, old and new beside each other", p, sidebar(p, "board") + main(head(p) + across(filelist(p, follow=False), body)))
def CodeBelow():
    p = Page()
    t = "<strong>What this does:</strong> Asking and taking are one step now. The database takes only the first claim and says no to every other one, even in the same second."
    body = area(filehead(p, "store.rs"), does(p, t), sheet_(below(lines(STORE, 84, 88)) + same(57)))
    return page("One changed file, one below the other", p, sidebar(p, "board") + main(head(p) + across(filelist(p, "store.rs", False), body)))

# ------------------------------------------------ Notes on lines
UI = "font-family: 'Atkinson Hyperlegible Next', 'Segoe UI', system-ui, sans-serif; font-size: 14px; line-height: 1.45; white-space: normal"
def under(inner, wide=560): return f'<div style="{UI}; margin: 7px 0 9px 72px; width: {wide}px; box-sizing: border-box; border: 1px solid var(--line); border-radius: 10px; background: var(--panel); --ko: var(--panel); box-shadow: 0 6px 20px rgba(10, 14, 20, .10)">{inner}</div>'
def CodeNote():
    """Lines are marked, and a note is being written."""
    p = Page()
    to = f'<button aria-haspopup="menu" style="display: flex; align-items: center; gap: 6px; height: 30px; padding: 0 8px; border: 0; border-radius: 7px; background: none; {SMALL}; font-weight: 600">{p.av("Merino", 20)}To Merino{DOWN(p, 11)}</button>'
    box = under(f'<div style="display: flex; align-items: center; gap: 8px; padding: 9px 14px 0; {SMALL}; {MUT}">{p.ic("comment", 15)}A note on lines 43 to 46</div><div role="textbox" aria-label="Your note" style="padding: 5px 14px 14px; font-size: 15px; line-height: 1.5; min-height: 46px">Why does it look for a free issue here? Could that make every “no” slow?{CARET}</div><div style="display: flex; align-items: center; gap: 6px; padding: 7px 8px 8px; border-top: 1px solid var(--line)">{to}<span style="flex: 1"></span><button style="{QUIET}; height: 30px">Cancel</button><button style="{PRIM}; height: 30px">{p.ic("send", 15)}Send</button></div>')
    tip = f'<p style="{UI}; font-size: 13px; margin: -3px 0 9px 74px; {MUT}">Merino reads it before the next step. The note stays with these lines, wherever they move.</p>'
    body = area(filehead(p), does(p, FIRST), sheet_(below(lines(CLAIM, 30, 34), marked=range(43, 47), after={46: box + tip})))
    return page("Marking lines and writing a note", p, sidebar(p, "board") + main(head(p) + across(filelist(p, follow=False), body)))
CLAIM2 = CLAIM.replace("+            free: store.next_free(agent)?,\n", "")
def CodeNotes():
    """The answer stands where the note is. All notes at the right."""
    p = Page()
    line_ = lambda who, name, when, t: f'<div style="display: flex; gap: 10px; padding: 11px 14px 0">{p.av(who, 24)}<div style="flex: 1; min-width: 0"><span style="font-weight: 700">{name}</span> <span style="{SMALL}; {MUT}">{when}</span><p style="margin: 1px 0 0; font-size: 15px; line-height: 1.5; text-wrap: pretty">{t}</p></div></div>'
    did = f'<div style="margin: 9px 14px 0 48px; display: flex; align-items: center; gap: 8px; min-height: 32px; padding: 0 11px; border-radius: 8px; background: var(--well); --ko: var(--well); {SMALL}">{p.ic("file", 15, MUT)}<span style="flex: 1">Changed these lines because of your note</span><button style="border: 0; padding: 0; background: none; {SMALL}; font-weight: 600; color: var(--acc)">Show the change</button></div>'
    foot = f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 12px; padding: 8px 8px 8px 14px; border-top: 1px solid var(--line)"><span role="textbox" aria-label="Write back" style="flex: 1; {MUT}">Write back</span><button style="{SEC}; height: 30px">{p.ic("check", 15)}Settled</button></div>'
    box = under(line_("Fred", "You", "4 min ago", "Why does it look for a free issue here? Could that make every “no” slow?") + line_("Merino", "Merino", "Just now", "Yes, it could. 200 agents would each start a search. I took it out. The second agent gets its “no” at once, and looks for a free issue afterwards, only if it wants one.") + did + foot, 600)
    sheet = sheet_(below(lines(CLAIM2, 30, 34), marked=range(43, 46), after={45: box}))
    body = area(filehead(p, right=seg(p, "Below", "Beside", "Below"), notes=3, new=13), does(p, "<strong>What this does:</strong> The first agent gets the issue. The second one is told who has it, and since when."), sheet)
    def note(c, state, where, t, old="", on=False, act=""):
        code_ = f'<code style="display: block; margin-top: 7px; padding: 6px 9px; border-radius: 7px; background: {ground("-")}; {MONO}; white-space: pre; overflow: hidden">{paint(old)}</code>' if old else ""
        return f'<li style="padding: 11px 12px 12px; border: 1px solid var({"--acc" if on else "--line"}); border-radius: 9px; {"background: var(--soft); --ko: var(--soft)" if on else ""}"><div style="display: flex; align-items: center; gap: 7px; {SMALL}"><span style="flex: 1; {"" if on else MUT}">{where}</span><span style="font-weight: 600; color: var({"--ink" if on else c})">{state}</span></div><p style="margin: 4px 0 0; line-height: 1.45">{t}</p>{code_}{act}</li>'
    b = lambda t: f'<button style="{SEC}; height: 28px; padding: 0 9px; {SMALL}">{t}</button>'
    sure = f'<p style="margin: 7px 0 8px; {SMALL}; line-height: 1.4; {MUT}">These lines moved, and look a little different now. Is it still the right place?</p><div style="display: flex; gap: 7px">{b("Yes")}{b("No, I’ll show you")}</div>'
    gone = f'<p style="margin: 7px 0 0; {SMALL}; line-height: 1.4; {MUT}">This is how they looked. The note stays until you say it is settled.</p>'
    items = note("--done", "Answered", "claims.rs, lines 43 to 45", "Why does it look for a free issue here?", on=True) + note("--prog", "Moved", "store.rs, line 99", "What if the Mac’s clock is wrong?", act=sure) + note("--mut", "Lines are gone", "claims.rs", "Two steps. Isn’t that the mistake?", "store.set_owner(issue, agent)?;", act=gone)
    side = f'<aside aria-label="Notes" style="--ko: var(--panel); flex: 0 0 290px; box-sizing: border-box; padding: 13px 14px; border-left: 1px solid var(--line)"><div style="display: flex; align-items: center; margin-bottom: 11px"><h2 style="flex: 1; margin: 0; font-size: 15px; font-weight: 700">3 notes</h2>{tool(p, "close", "Close the notes")}</div><ul style="list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 9px">{items}</ul></aside>'
    return page("The agent’s answer, right at the lines", p, sidebar(p, "board") + main(head(p) + across(body, side)))

# ------------------------------------------------ Several agents at work, beside each other
DROP = """ export function Column(props: Props) {
+  const { over, drop } = useDrop(props.status);
+
   return (
-    <section className="column">
+    <section
+      className={over ? "column over" : "column"}
+      onDrop={drop}
+    >
       {props.cards.map((card) => (
         <Card key={card.id} card={card} />
       ))}
+      {over && <Gap height={over.height} />}
     </section>
   );
 }"""
LATER = """ /// Sends what waited for the internet.
 pub async fn catch_up(
     store: &Store,
 ) -> Result<Sent> {
     let waiting = store.not_sent_yet()?;
-    send_all(waiting).await?;
+    // The oldest first: nothing overtakes.
+    for change in waiting {
+        if !send(&change).await? {
+            break;
+        }
+        store.mark_sent(&change)?;
+    }
     Ok(Sent::now())
 }"""
def CodeAgents():
    p = Page()
    one = lambda ls, more=None: "".join(row(t, (b or a,), k, "", *reversed((more or {}).get(b, ("", ""))), fade=True) for k, a, b, t in ls)
    def column(who, n, pr, checks, name, new, gone, code_, now, c, line_="", asks=""):
        top = f'<div style="flex: none; display: flex; align-items: center; gap: 11px; padding: 12px 10px 11px 14px">{p.av(who, 34)}<div style="flex: 1; min-width: 0; line-height: 1.35"><h2 style="margin: 0; font-size: 15px; font-weight: 700">{who}</h2><span style="{SMALL}; font-weight: {400 if c == "--mut" else 600}; color: var({c})">{now}</span></div>{tool(p, "comment", f"Write to {who}")}{tool(p, "close", "Put away. The work goes on")}</div>'
        work_ = f'<div style="flex: none; display: flex; align-items: center; gap: 8px; min-height: 36px; padding: 0 14px; border-top: 1px solid var(--line); {SMALL}">{p.st(ISS[n][0], 16)}<a {issue_link(n)} style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600">NON-{n} <span style="font-weight: 500">{ISS[n][2]}</span></a></div><div style="flex: none; display: flex; align-items: center; gap: 8px; min-height: 32px; padding: 0 14px 4px; {SMALL}">{p.ic("pr", 16, "color: var(--rev)")}<span style="font-weight: 600">Pull request {pr}</span><span style="{MUT}">{checks}</span></div>'
        file_ = f'<div style="flex: none; display: flex; align-items: center; gap: 10px; height: 38px; padding: 0 14px; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well)"><span style="flex: 1; min-width: 0; font-weight: 600">{name}</span><span style="{SMALL}; font-weight: 600; color: var(--done)">+{new}</span><span style="{SMALL}; font-weight: 600; color: var(--stuck)">−{gone}</span></div>'
        foot = f'<div style="flex: none; padding: 11px 14px 13px; border-top: 1px solid var(--line); line-height: 1.45; min-height: 104px; box-sizing: border-box">{line_}</div>'
        return f'<section aria-label="{who}" style="flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; border: 1px solid var({"--ask" if asks else "--line"}); border-radius: 10px; overflow: hidden; background: var(--panel); --ko: var(--panel)">{top}{work_}{file_}{sheet_(code_, name)}{foot}</section>'
    did = lambda ic, t, r="": f'<div style="display: flex; align-items: center; gap: 9px; min-height: 26px; {SMALL}">{p.ic(ic, 15, MUT)}<span style="flex: 1; min-width: 0">{t}</span><span style="{MUT}">{r}</span></div>'
    bar = f'<div style="display: flex; align-items: center; gap: 9px; min-height: 26px; {SMALL}">{p.ic("start", 15, MUT)}<span>38 of 52 tests ran</span><span aria-hidden="true" style="flex: 1; height: 6px; border-radius: 3px; background: color-mix(in srgb, var(--rev) 18%, var(--panel))"><span style="display: block; width: 73%; height: 6px; border-radius: 3px; background: var(--rev)"></span></span></div>'
    ask = f'<div style="display: flex; align-items: flex-start; gap: 9px">{p.ic("waiting", 18, "color: var(--ask)")}<p style="margin: 0; text-wrap: pretty"><strong>May a change wait longer than a day?</strong> If yes, I keep it. If no, I tell you after a day.</p></div><div style="display: flex; gap: 7px; margin: 9px 0 0 27px"><a href="WaitingAsk.dc.html" style="{PRIM}; height: 28px; {SMALL}">Answer</a></div>'
    m = lines(CLAIM, 30, 34)
    cols = column("Merino", 14, 33, "5 of 6 checks passed", "claims.rs", *count(WHY, CLAIM), one(m[:-3], {46: (WRITES, "")}), "Writing now", "--prog", did("docs", "Read store.rs", "2 min ago") + did("file", "Changed claims.rs", "1 min ago") + did("write", "Writes the refusal with a name in it", "now"))
    cols += column("Shetland", 12, 31, "all checks passed", "Column.tsx", *count(DROP), one(lines(DROP, 21, 21)), "Running tests", "--rev", did("file", "Changed Column.tsx", "3 min ago") + did("film", "Filmed a card that moves", "1 min ago") + bar)
    cols += column("Madder", 28, 36, "no checks yet", "sync.rs", *count(LATER), one(lines(LATER, 58, 58)), "Waiting on you", "--ask", ask, "yes")
    top = f'<header style="flex: none; display: flex; align-items: center; gap: 12px; height: 56px; box-sizing: border-box; padding: 0 14px 0 18px; border-bottom: 1px solid var(--line)"><h1 style="margin: 0; font-size: 17px; font-weight: 700">At work</h1><span style="{MUT}">3 agents, live. A press on a file opens its code.</span><span style="flex: 1"></span><button style="{SEC}">{p.ic("plus", 16)}Show another agent{DOWN(p, 12)}</button></header>'
    return page("Several agents at work, beside each other", p, sidebar(p, "work") + main(top + f'<div style="flex: 1; min-height: 0; display: flex; gap: 10px; padding: 12px 14px 14px; background: var(--well)">{cols}</div>'))

# ------------------------------------------------ Writing by hand
HAND = [(39, " ", ") -> Result<Claim, Refused> {"), (40, " ", "    // One step: the database says who was first."), (41, " ", "    match store.take(issue, agent)? {"), (42, " ", "        Taken::Yes(claim) => Ok(claim),"),
        (43, " ", "        Taken::No(owner) => Err(Refused::HasIt {"), (44, " ", "            who: owner.name,"), (45, "you", "            // In plain words, like “12 min”."), (46, "you", "            for_how_long: owner.since.ago()"),
        (47, " ", "        }),"), (48, " ", "    }"), (49, " ", "}"), (50, " ", ""), (51, " ", "/// Lets an issue go, with a note for the next one."), (52, " ", "pub fn let_go("), (53, " ", "    store: &Store,"), (54, " ", "    claim: Claim,"), (55, "it", "    note: &str,"),
        (56, " ", ") -> Result<()> {"), (57, "it", "    if note.trim().is_empty() {"), (58, "it", "        return Err(Refused::NoNote);"), (59, "it", "    }"), (60, "it", "    store.write_note(claim.issue, note)?;"), (61, " ", "    store.free(claim)"), (62, " ", "}"), (63, " ", ""),
        (64, " ", "/// Ends claims of agents that went quiet."), (65, " ", "pub fn end_quiet(store: &Store) -> Result<usize> {")]
def typed(rows, tags, at=0, end=""):
    """The text of a file while somebody writes in it. A bar at a line says whose it is."""
    bar = {"you": "--acc", "it": "--prog"}
    return "".join(row(t, (n,), " ", (f"box-shadow: inset 4px 0 0 var({bar[k]}); " if k in bar else "") + (f"background: var(--soft)" if n == at else ""), tags.get(n, ""), end if n == at else "") for n, k, t in rows)
def savebar(p, t, right=""): return f'<div style="flex: none; display: flex; align-items: center; gap: 9px; min-height: 38px; box-sizing: border-box; padding: 5px 12px 5px 16px; border-top: 1px solid var(--line); {SMALL}; {MUT}">{t}<span style="flex: 1"></span>{right}</div>'
UNSAVED = '<span role="img" aria-label="Not saved" style="flex: none; width: 9px; height: 9px; border-radius: 5px; background: var(--acc)"></span>'
def CodeEdit():
    """You write, and Merino writes in the same file, on other lines."""
    p = Page()
    right = f'<button style="{QUIET}; height: 30px; {SMALL}">{p.ic("undo", 15)}&nbsp; Undo</button><button style="{PRIM}; height: 30px">Save <span style="font-weight: 500">⌘S</span></button>'
    joined = f'<div role="status" style="flex: none; display: flex; align-items: center; gap: 12px; padding: 11px 12px 12px 16px; border-bottom: 1px solid var(--line); background: var(--soft); --ko: var(--soft)">{p.av("Merino", 28)}<p style="flex: 1; margin: 0; line-height: 1.45"><strong>Merino changed this file while you were writing.</strong><br>You: lines 45 and 46. Merino: 55, and 57 to 60. Both are in here, nothing is lost.</p><button style="{SEC}; height: 30px; {SMALL}">Show Merino’s lines</button><button style="{QUIET}; height: 30px; {SMALL}">Take them out</button></div>'
    tags = {45: at_it("You"), 55: at_it("Merino", "", "--prog"), 57: at_it("Merino", "", "--prog")}
    body = area(filehead(p, right=right, about=f'<span style="display: inline-flex; align-items: center; gap: 7px">{UNSAVED}Not saved yet</span>'), joined, sheet_(typed(HAND, tags, 46, CARET + '<span>,</span>')),
                savebar(p, f'{p.ic("check", 15)}What you write is kept as a draft, even if the Mac loses power.', "Merino is told which lines you changed."))
    who = {"claims.rs": ("You and Merino, now", "--mut")}
    return page("Writing by hand, while an agent writes too", p, sidebar(p, "board") + main(head(p) + across(filelist(p, follow=False, said_=who), body)))
def CodeGone():
    """Merino wrote the whole file again, from an older text, and your saved lines are no longer in it."""
    p = Page()
    said_ = f'<div role="status" style="flex: none; display: flex; align-items: center; gap: 12px; padding: 11px 12px 12px 16px; border-bottom: 1px solid var(--line); background: var(--soft); --ko: var(--soft)">{p.av("Merino", 28)}<p style="flex: 1; margin: 0; line-height: 1.45"><strong>Merino’s last write took two of your lines out.</strong><br>You saved them 3 min ago. They are kept here. Shall they go back in?</p><button style="{PRIM}; height: 30px">Put them back</button><button style="{SEC}; height: 30px; {SMALL}">Leave them out</button></div>'
    out = ""
    for n, k, t in HAND:
        if n in (45, 46):
            out += row(t + ("," if n == 46 else ""), (0,), "-", "box-shadow: inset 4px 0 0 var(--stuck)", at_it("Yours, taken out", "", "--stuck") if n == 45 else ""); continue
        out += row(t, (n - 2 if n > 46 else n,), " ", "box-shadow: inset 4px 0 0 var(--prog)" if k == "it" else "")
    right = f'<button style="{QUIET}; height: 30px; {SMALL}">{p.ic("away", 15)}&nbsp; Earlier versions</button><button style="{SEC}; height: 30px; padding: 0 10px; {SMALL}">{p.ic("write", 15)}Edit</button>'
    body = area(filehead(p, right=right, about="Merino wrote it 10 sec ago"), said_, sheet_(out), savebar(p, f'{p.ic("check", 15)}Every version that you save here is kept.', "If you put them back, Merino is told."))
    who = {"claims.rs": ("2 of your lines are out", "--ask")}
    return page("An agent’s write took your lines out", p, sidebar(p, "board") + main(head(p) + across(filelist(p, follow=False, said_=who), body)))
def CodeBoth(proposal=False, stale=False):
    """Both changed the same lines. Nothing is written until each place is picked."""
    p = Page()
    pickb = lambda t, prim=False: f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">{t}</button>'
    def place(rows, foot, chosen=None):
        look = {None: "border-color: var(--acc); background: " + ground("you"), True: "border-color: var(--done); background: " + ground("+"), False: "border-color: var(--line); background: none"}[chosen]
        inner = "".join(row(t, (n,)) for n, t in rows)
        return f'<div style="margin: 3px 8px 3px 6px; border: 1.5px solid; border-radius: 8px; {look}"><div style="margin-left: -7px; padding: 4px 0 2px; {"opacity: .62" if chosen is False else ""}">{inner}</div><div style="{UI}; display: flex; align-items: center; gap: 7px; min-height: 40px; box-sizing: border-box; padding: 4px 8px 7px 45px">{foot}</div></div>'
    plain_ = lambda *rows: "".join(row(t, (n,)) for n, t in rows)
    a = plain_((41, "    match store.take(issue, agent)? {"), (42, "        Taken::Yes(claim) => Ok(claim),"), (43, "        Taken::No(owner) => Err(Refused::HasIt {"), (44, "            who: owner.name,"))
    mid = lambda n: plain_((n, "        }),"), (n + 1, "    }"), (n + 2, "}"), (n + 3, ""), (n + 4, "/// Lets an issue go, with a note for the next one."), (n + 5, "pub fn let_go("), (n + 6, "    store: &Store,"), (n + 7, "    claim: Claim,"))
    done = lambda t: f'{p.ic("check", 16, "color: var(--done)")}<span style="font-weight: 600; {SMALL}">{t}</span>'
    left = a + place([(45, "            since: owner.since,"), (46, "            free: store.next_free(agent)?,")], pickb("Take Merino’s")) + mid(47) + place([(55, "    note: Option<&str>,")], f'<span style="{SMALL}; {MUT}">Not taken</span>', False) + plain_((56, ") -> Result<()> {"), (57, "    store.free(claim)"), (58, "}"))
    right = a + place([(45, "            // In plain words, like “12 min”."), (46, "            for_how_long: owner.since.ago(),")], pickb("Take mine") + pickb("Take both")) + mid(47) + place([(55, "    note: &str,")], done("Yours is taken") + f'<span style="flex: 1"></span><button style="{QUIET}; height: 28px; {SMALL}">Change that</button>', True) + plain_((56, ") -> Result<()> {"), (57, "    store.free(claim)"), (58, "}"))
    cap = lambda who, t, s: f'<div style="flex: none; display: flex; align-items: center; gap: 10px; height: 46px; padding: 0 16px; border-bottom: 1px solid var(--line)">{p.av(who, 26)}<span style="line-height: 1.3"><span style="font-weight: 700">{t}</span><br><span style="{SMALL}; {MUT}">{s}</span></span></div>'
    side = lambda who, t, s, inner, line_="": f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; {line_}">{cap(who, t, s)}{sheet_(inner, t)}</div>'
    say = f'<div role="status" style="flex: none; display: flex; align-items: center; gap: 12px; padding: 11px 16px 12px; border-bottom: 1px solid var(--line); background: var(--soft); --ko: var(--soft)">{p.ic("same", 22, "color: var(--acc)")}<p style="flex: 1; margin: 0; line-height: 1.45"><strong>You and Merino changed the same lines.</strong><br>Pick what stays, for each place. Until then nothing is written, and both texts are kept.</p><a href="CodeJoinProposal.dc.html" style="{SEC}; height: 30px; {SMALL}">Ask Merino to join them</a></div>'
    save = f'<button aria-disabled="true" style="{PRIM}; height: 30px; opacity: .42">Save</button>'
    label, note = "Yours", "Not saved yet"
    if proposal:
        label, note = "Merino’s proposal", "Both versions are kept. Nothing has been saved."
        # Each place is decided in it: there is nothing left to pick before saving.
        left = left.replace(pickb("Take Merino’s"), f'<span style="{SMALL}; {MUT}">In the proposal, too</span>')
        right = a + place([(45, "            since: owner.since,"), (46, "            for_how_long: owner.since.ago(),"),
                           (47, "            free: store.next_free(agent)?,")],
                          done("Both are taken"), True) + mid(48) + place([(56, "    note: &str,")], done("Yours is taken"), True) + plain_((57, ") -> Result<()> {"), (58, "    store.free(claim)"), (59, "}"))
        message = "This proposal is old. The file changed. Ask again." if stale else "Compare the proposal with the file as it is now."
        say = (f'<div role="status" style="display: flex; align-items: center; padding: 14px 16px; background: var(--soft)">'
               f'<strong style="flex: 1">{message}</strong><a href="CodeBoth.dc.html" style="{SEC}">Back to both edits</a></div>')
        save = (f'<a href="CodeJoinProposal.dc.html" style="{SEC}">Ask again</a>' if stale else
                f'<button style="{PRIM}">Save this</button>')
    about = "Proposal · not saved" if proposal else "1 of 2 places is left"
    if not proposal:
        save = f'<button style="{QUIET}; height: 30px; {SMALL}">Back to writing</button>' + save
    body = area(filehead(p, right=save, about=f'<span style="display: inline-flex; align-items: center; gap: 7px">{UNSAVED}{about}</span>'),
                say, across(side("Merino", "File now", "Merino’s edit, 20 sec ago", left),
                            side("Merino" if proposal else "Fred", label, note, right, "border-left: 1px solid var(--line)")))
    who = {"claims.rs": ("You both, not saved yet" if proposal else "You both, 1 place left", "--ask")}
    return page("You and an agent changed the same lines", p, sidebar(p, "board") + main(head(p) + across(filelist(p, follow=False, said_=who), body)))

# ------------------------------------------------ The pane: what starts programs. Nonlinear draws it itself, in a frame of its own
def pane(p, on, high, inner, foot="", tools=""):
    t = lambda k, ic, state="": f'<button role="tab" aria-selected="{"true" if k == on else "false"}" style="display: inline-flex; align-items: center; gap: 7px; height: 28px; padding: 0 11px; border: 0; border-radius: 7px; {SMALL}; {"background: var(--card); --ko: var(--card); box-shadow: 0 0 0 1px var(--line); font-weight: 600" if k == on else "background: none; font-weight: 500; " + MUT}">{ic}{k}{state}</button>'
    runs = '<span role="img" aria-label="Running" style="width: 8px; height: 8px; border-radius: 4px; background: var(--done)"></span>'
    row_ = f'<div style="flex: none; display: flex; align-items: center; gap: 4px; height: 42px; padding: 0 8px 0 10px"><div role="tablist" aria-label="The pane" style="display: flex; gap: 3px">{t("Terminal", sign("terminal"))}{t("App", p.ic("start", 15), runs)}{t("Tests", p.ic("todo", 15))}</div><span style="margin-left: 10px; display: flex; align-items: center; gap: 6px; {SMALL}; {MUT}">{p.ic("folder", 15)}nonlinear/.worktrees/non-14</span><span style="flex: 1"></span>{tools}{tool(p, "close", "Close the pane. What runs goes on")}</div>'
    end = f'<div style="flex: none; display: flex; align-items: center; gap: 8px; min-height: 36px; padding: 0 12px 0 14px; {SMALL}; {MUT}">{foot}</div>' if foot else ""
    return f'<section aria-label="Terminal, app and tests" style="--ko: var(--side); flex: 0 0 {high}px; min-height: 0; box-sizing: border-box; margin: 0 8px 8px; border: 1.5px solid var(--mut); border-radius: 10px; overflow: hidden; background: var(--side); display: flex; flex-direction: column">{row_}<div style="flex: 1; min-height: 0; overflow: hidden; background: var(--card); --ko: var(--card); border-top: 1px solid var(--line); {"border-bottom: 1px solid var(--line)" if foot else ""}">{inner}</div>{end}</section>'
def CodeTerminal():
    p = Page()
    at = '<span style="color: var(--acc); font-weight: 700">non-14 $</span> '
    ok = lambda t: f'test {t} ... <span style="color: var(--done)">ok</span>'
    said_ = [at + "cargo test -p nonlinear-core claims", f'<span style="color: var(--done)">    Finished</span> in 3.1 s', ok("the_second_agent_hears_who_has_it"), ok("a_claim_survives_a_closed_app"), ok("letting_go_needs_a_note"),
             f'test result: <span style="color: var(--done)">ok</span>. 14 passed; 0 failed; finished in 0.42 s', at + "git status --short", *(f' <span style="color: var(--prog)">M</span> {f}' for f in ("crates/core/src/claims.rs", "crates/core/src/store.rs", "docs/how-claims-work.md", "web/src/parts/Refused.tsx")), '<span style="color: var(--prog)">??</span> crates/core/tests/two_at_once.rs', at + WRITES.replace("--prog", "--ink")]
    text = f'<div role="log" aria-label="Terminal" tabindex="0" style="padding: 9px 14px; {MONO}; line-height: 20px; white-space: pre">' + "".join(f'<div style="height: 20px">{t}</div>' for t in said_) + "</div>"
    foot = f'{p.ic("seal", 16)}<span>A program that you start here can do whatever you can. Agents don’t see what stands here.</span><span style="flex: 1"></span><button style="border: 0; padding: 0; background: none; font-weight: 600; color: var(--acc)">Send it to the issue…</button>'
    body = area(filehead(p), does(p, FIRST), sheet_(below(lines(CLAIM, 30, 34)), extra="padding-bottom: 0").replace("<div role", "<div data-cut role", 1))
    left = f'<div style="flex: 1; min-height: 0; display: flex; border-bottom: 1px solid var(--line); margin-bottom: 8px">{filelist(p, follow=False)}{body}</div>'
    return page("The terminal below the code", p, sidebar(p, "board") + main(head(p, ("pane",)) + left + pane(p, "Terminal", 358, text, foot, tool(p, "plus", "Another terminal"))))

# ------------------------------------------------ The running app beside the code
def picture(p, after=True, high=330, face="Shetland"):
    """The app that is being built, as somebody sees it who wants an issue that is taken."""
    bar = lambda w, c="--line": f'<span style="display: block; width: {w}; height: 8px; border-radius: 4px; background: var({c})"></span>'
    rail = f'<div aria-hidden="true" style="flex: 0 0 23%; box-sizing: border-box; padding: 15px 13px; background: var(--side); border-right: 1px solid var(--line); display: flex; flex-direction: column; gap: 12px">{bar("80%")}{bar("62%")}{bar("74%", "--mut").replace("background: var(--mut)", "background: var(--mut); opacity: .5")}{bar("55%")}{bar("68%")}</div>'
    if after: note = f'<div style="display: flex; gap: 12px; padding: 14px 15px; border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well)">{p.av("Merino", 38)}<div style="line-height: 1.45"><strong style="font-size: 15px">Merino has this issue.</strong><br>For 12 min.<br><span style="{SEC}; height: 30px; margin-top: 9px; {SMALL}">Take NON-17 instead</span></div></div>'
    else: note = f'<div style="padding: 14px 15px; border: 1px solid var(--line); border-radius: 10px; background: var(--well)">This issue is already taken.</div>'
    return f'<div style="height: {high}px; box-sizing: border-box; border: 1px solid var(--line); border-radius: 10px; overflow: hidden; display: flex; background: var(--card); --ko: var(--card)">{rail}<div style="flex: 1; min-width: 0; padding: 18px 20px; display: flex; flex-direction: column; gap: 11px"><span style="{SMALL}; {MUT}">NON-14</span><strong style="font-size: 17px; line-height: 1.25">{ISS[14][2]}</strong>{bar("92%")}{bar("71%")}<div style="margin: 5px 0 9px">{note}</div>{"".join(bar(w) for w in ("88%", "94%", "63%", "79%", "41%")) if high > 400 else ""}</div></div>'
def CodeApp():
    p = Page()
    t = "<strong>What this does:</strong> Instead of “already taken”, the app says who has the issue and for how long, and offers another one."
    code_ = area(filehead(p, "Refused.tsx", folded=True, right=f'<button style="{SEC}; height: 30px; padding: 0 10px; {SMALL}">{p.ic("write", 15)}Edit</button>'), does(p, t, "Distaff"), sheet_("".join(row(t_, (b or a,), k) for k, a, b, t_ in lines(ANSWER, 9, 9))))
    ib = lambda inner, label: f'<button aria-label="{label}" title="{label}" style="flex: none; width: 28px; height: 28px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; {MUT}">{inner}</button>'
    bar = f'<div style="flex: none; display: flex; align-items: center; gap: 6px; height: 48px; box-sizing: border-box; padding: 0 10px 0 14px; border-bottom: 1px solid var(--line)"><span role="img" aria-label="Running" style="flex: none; width: 9px; height: 9px; border-radius: 5px; background: var(--done)"></span><h2 style="margin: 0 4px 0 2px; font-size: 15px; font-weight: 700; white-space: nowrap">The app, running</h2><span style="flex: 1; min-width: 0; {SMALL}; {MUT}">localhost:5173</span>{ib(sign("again"), "Load it again")}{ib(p.ic("mac", 16), "As wide as a phone, or a Mac")}<button style="{SEC}; height: 30px; padding: 0 10px; {SMALL}">Stop</button></div>'
    fresh = f'<p role="status" style="margin: 0; display: flex; align-items: center; gap: 8px; {SMALL}">{p.av("Merino", 20)}<span style="flex: 1">Merino saved a file 5 sec ago. The app shows it already.</span></p>'
    say = f'<button style="{SEC}; align-self: flex-start; height: 30px; {SMALL}">{p.ic("point", 16)}Point at something and write a note</button>'
    sealed = f'<div style="margin-top: auto; display: flex; gap: 9px; padding-top: 11px; border-top: 1px solid var(--line); {SMALL}; line-height: 1.45; {MUT}">{p.ic("seal", 16)}<span>This is your app, not a picture. It runs by itself in here, and can’t reach your issues or your keys.</span></div>'
    app = f'<section aria-label="The running app" style="flex: 0 0 640px; min-width: 0; display: flex; flex-direction: column; border-left: 1px solid var(--line)">{bar}<div style="flex: 1; min-height: 0; box-sizing: border-box; padding: 16px 18px; display: flex; flex-direction: column; gap: 13px; background: var(--well); --ko: var(--well)">{picture(p, high=590)}{fresh}{say}{sealed}</div></section>'
    return page("The running app beside the code", p, sidebar(p, "board") + main(head(p, ("app",)) + across(code_, app)))

# ------------------------------------------------ Tests, in plain words
TWICE = """+/// 200 claims at once give exactly one owner each.
+#[test]
+fn only_one_gets_it() {
+    for round in 1..=200 {
+        let issue = new_issue();
+        let got = ask_at_once(200, issue);
+        assert_eq!(got.len(), 1, "round {round}");
+    }
+}
+
+/// The second one is told who has it.
+#[test]
+fn the_second_one_hears_who() {
+    let issue = new_issue();
+    claim(issue, "agent-a");
+    let no = claim(issue, "agent-b");
+    assert_eq!(no.who, "agent-a");
+}"""
def send_result(p, editor=False, passed=False):
    from accounts import footer, title
    from agent_choices import choice
    command = "cargo check" if editor else "cargo test --test two_at_once"
    path = "claims.rs · line 46" if editor else "two_at_once.rs · line 14"
    evidence = ("error: no field ‘sinse’ on type ‘Owner’" if editor else
                "200 claims at once give exactly one owner each … FAILED<br>Round 137 · expected 1 owner, found 2")
    who = choice(p, "Merino · on this issue", work=True, target="AgentsPickOne")
    if passed:
        who = f'{p.st("done", 18)}<strong>Passed since</strong> · Merino replied on this line'
    body = (title("Note on " + path, "NON-14 · Replies stay with the code.") +
            f'<div style="padding: 14px 20px"><div style="display: flex; align-items: center; gap: 8px">{who}</div>'
            f'<p>Command and last 200 lines</p><div style="border: 1px solid var(--line); border-radius: 8px; padding: 12px">'
            f'<code style="{MONO}; line-height: 1.6">{command}<br>{evidence}</code>'
            f'<details style="margin-top: 12px"><summary>Show earlier lines</summary><code style="{MONO}">Compiling nonlinear-core</code></details></div>'
            + ('<p>I fixed the claim and ran the test again. This time only one agent got the issue.</p>' if passed else
               '<p>Can you look at this and tell me what went wrong?</p>') + '</div>' +
            footer("The note stays on this version.", "Close" if passed else "Cancel",
                   "" if passed else f'<button style="{PRIM}">Send note</button>'))
    return veil(dialog("Note on code", 560, body), 190)


def CodeTests(send=False, passed=False):
    p = Page()
    link_ = lambda t: f'<button style="border: 0; padding: 0; background: none; {SMALL}; font-weight: 600; color: var(--acc)">{t}</button>'
    def r(ok, t, note, more="", first=False, right=""):
        if ok: return f'<li style="display: flex; align-items: center; gap: 12px; min-height: 42px; padding: 0 16px; border-top: 1px solid var(--line)">{p.st("done", 20)}<span style="font-weight: 600">{t}</span><span style="flex: 1; {SMALL}; {MUT}">{note}</span><span style="{SMALL}; {MUT}">{right}</span></li>'
        return f'<li style="display: flex; gap: 12px; padding: 11px 16px 12px; {"" if first else "border-top: 1px solid var(--line)"}"><span style="display: flex; padding-top: 1px">{p.st("done" if ok else "stuck", 20)}</span><div style="flex: 1; min-width: 0; line-height: 1.45"><span style="font-weight: {600 if ok else 700}; font-size: {14 if ok else 15}px">{t}</span><br><span style="{MUT if ok else ""}; {SMALL if ok else ""}">{note}</span>{more}</div><span style="flex: none; {SMALL}; {MUT}">{right}</span></li>'
    acts = f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 10px"><a href="CodeSendResult.dc.html" style="{PRIM}; height: 30px">{p.ic("send", 15)}Ask Merino to look at it</a><button style="{SEC}; height: 30px">Show the line</button><button style="{QUIET}; height: 30px; {SMALL}">In the program’s own words</button></div>'
    body = f'<ul style="list-style: none; margin: 0; padding: 0">{r(False, "200 claims at once give exactly one owner each", "In round 137 two agents got the same issue. There should be one. The 136 rounds before it went well.", acts, True, "two_at_once.rs, line 14")}{r(True, "The second agent is refused, with the owner’s name", "Worked. Shows line 1 of “Done means”.", right="0.1 sec")}{r(True, "A claim is saved even if the app closes mid-way", "Worked. Shows line 2 of “Done means”.", right="1.2 sec")}{r(True, "26 more", "All of them worked.", right=link_("Show them"))}</ul>'
    sum_ = f'<div style="display: flex; align-items: center; gap: 11px; padding: 11px 16px; border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well)"><strong style="font-size: 15px">29 tests ran. 28 worked, 1 didn’t.</strong><span style="{SMALL}; {MUT}">Just now, in 4 seconds</span></div>'
    foot = f'<span>Each test says in words what it tries. The words stand above the test, in the code.</span>'
    code_ = area(filehead(p, "two_at_once.rs"), sheet_(below(lines(TWICE, 0, 8), marked=(), more={14: ("", at_it("Here it went wrong", "", "--stuck"))})))
    left = f'<div style="flex: 1; min-height: 0; display: flex; border-bottom: 1px solid var(--line); margin-bottom: 8px">{filelist(p, "two_at_once.rs", False, {"two_at_once.rs": ("1 test didn’t work", "--stuck")})}{code_}</div>'
    again = f'<button style="{SEC}; height: 28px; padding: 0 10px; margin-right: 4px; {SMALL}">{p.ic("start", 14)}Try again</button>'
    return page("Tests that ran, in plain words", p, sidebar(p, "board") + main(head(p, ("tests",)) + left + pane(p, "Tests", 366, sum_ + body, foot, again)) + (send_result(p, passed=passed) if send else ""))

# ------------------------------------------------ A chat beside the code, with what the agent has
def CodeChat():
    p = Page()
    at = f'<span style="display: inline-flex; align-items: center; gap: 6px; margin-bottom: 5px; padding: 1px 8px; border: 1px solid var(--line); border-radius: 6px; background: var(--card); --ko: var(--card); {SMALL}; font-weight: 600">{p.ic("file", 14, MUT)}claims.rs, lines 41 to 46</span><br>'
    items = [said(p, "you", at + "What does this part do? I don’t read code."), said(p, "it", "It’s the answer that the second agent gets. Before, it was only “no”. Now it says who has the issue, since when, and which one is free."),
             said(p, "you", "Can two agents still both get it?"), said(p, "it", "Not that I know of. I’m trying it with 200 at once right now, to be sure."), step(p, "start", "Runs two_at_once.rs", "round 88 of 200"), said(p, "you", "Tell me when it’s through."), said(p, "it", "I will. If two get it, I tell you before I change anything.")]
    talk = f'<div style="flex: 0 0 392px; min-width: 0; display: flex; border-left: 1px solid var(--line)">{chat(p, "merino", items, "Asks before it runs something new.", small=True)}</div>'
    code_ = area(filehead(p, folded=True, right=f'<button style="{SEC}; height: 30px; padding: 0 10px; {SMALL}">{p.ic("write", 15)}Edit</button>'), does(p, FIRST), sheet_("".join(row(t, (b or a,), k, "box-shadow: inset 3px 0 0 var(--acc); background: var(--soft)" if 41 <= b <= 46 else "") for k, a, b, t in lines(CLAIM, 30, 34))))
    return page("A chat beside the code, with the agent’s issues and pull requests", p, sidebar(p, "board") + main(head(p, ("chat",)) + across(code_, talk, f'<div style="flex: none; display: flex; border-left: 1px solid var(--line)">{work(p, "Merino", wide=296)}</div>')))

# ------------------------------------------------ Finding a file or a word
def CodeFind():
    p = Page()
    hit = lambda t: re.sub("(refused)", r'<mark style="background: color-mix(in srgb, var(--prog) 24%, var(--card)); color: inherit; border-radius: 3px; font-weight: 700">\1</mark>', esc(t), flags=re.I)
    lab = lambda t, r="": f'<div style="display: flex; padding: 11px 18px 4px; {SMALL}; {MUT}"><span style="flex: 1; font-weight: 600">{t}</span>{r}</div>'
    f = lambda name, where, note, on=False: f'<div role="option" aria-selected="{"true" if on else "false"}" style="display: flex; align-items: center; gap: 10px; min-height: 36px; margin: 0 8px; padding: 0 10px; border-radius: 7px; {"background: var(--sel); --ko: var(--sel)" if on else ""}">{p.ic("file", 17, MUT)}<span style="font-weight: 600">{hit(name)}</span><span style="flex: 1; {SMALL}; {MUT}">{where}</span><span style="{SMALL}; {MUT}">{note}</span></div>'
    l = lambda name, n, t, say="": f'<div role="option" aria-selected="false" style="display: flex; align-items: center; gap: 12px; min-height: 32px; margin: 0 8px; padding: 0 10px"><span style="flex: 0 0 152px; {SMALL}; {MUT}; white-space: nowrap">{name}, {n}</span><code style="flex: 1; min-width: 0; {MONO}; white-space: pre; overflow: hidden">{hit(t)}</code><span style="{SMALL}; {MUT}">{say}</span></div>'
    find = f'<div style="display: flex; align-items: center; gap: 11px; height: 54px; padding: 0 14px 0 18px; border-bottom: 1px solid var(--line); font-size: 16px">{p.ic("search", 18, MUT)}<span role="combobox" aria-label="Find a file or a word" aria-expanded="true" tabindex="0" style="flex: 1">refused{CARET}</span>{seg(p, "Everywhere", "Changed files", "Everywhere")}{kbd("esc")}</div>'
    files_ = lab("Files", "2") + f("Refused.tsx", "web/src/parts", "changed today", True) + f("refused-claims.md", "docs", "")
    in_ = lab("In the code", "14 places in 5 files") + l("claims.rs", 13, "pub enum Refused {", "where it is made") + l("claims.rs", 39, ") -> Result<Claim, Refused> {") + l("claims.rs", 43, "Taken::No(owner) => Err(Refused::HasIt {") + l("Refused.tsx", 9, "export function Refused({ answer }: Props) {") + l("board.tsx", 212, "if (answer.refused) show(<Refused answer={answer} />);") + l("answers.rs", 77, 'Refused::NoNote => "Write a note for the next one first.",') + f'<div style="padding: 3px 18px 5px 188px"><button style="border: 0; padding: 0; background: none; {SMALL}; font-weight: 600; color: var(--acc)">Show 8 more</button></div>'
    say = lab("On the issue") + f'<div role="option" aria-selected="false" style="display: flex; align-items: center; gap: 10px; min-height: 34px; margin: 0 8px; padding: 0 10px">{p.st("progress", 17)}<span style="{SMALL}; {MUT}">Done means</span><span style="flex: 1; font-weight: 500">{hit("The second agent is refused, with the owner’s name")}</span></div>'
    foot = f'<div style="display: flex; align-items: center; gap: 9px; margin-top: 9px; padding: 10px 18px; border-top: 1px solid var(--line); {SMALL}; {MUT}">{p.ic("key", 15)}<span style="flex: 1">1 file that may hold passwords was left out.</span>{kbd("↑", "↓")} choose {kbd("⏎")} open</div>'
    d = dialog("Find a file or a word", 800, find + files_ + in_ + say + foot)
    under_ = area(filehead(p), does(p, FIRST), sheet_(below(lines(WHY, 12, 12)) + same(14) + below(lines(CLAIM, 30, 34))))
    return page("Finding a file or a word", p, sidebar(p, "board") + main(head(p) + across(filelist(p, follow=False), under_)) + veil(d, 96))

# ------------------------------------------------ An error, explained where it is
def CodeError(send=False, stale=False):
    p = Page()
    wrong = '            for_how_long: owner.<span style="text-decoration: underline wavy var(--stuck); text-decoration-thickness: 1px; text-underline-offset: 1px">sinse</span>.ago(),'
    rows = [r for r in HAND if r[0] < 59]
    out = ""
    for n, k, t in rows:
        if n == 46:
            line_ = row("@@", (n,), " ", f"background: {ground('-')}; box-shadow: inset 4px 0 0 var(--stuck)").replace("@@", wrong)
            say = f'<div style="display: flex; gap: 11px; padding: 13px 16px 0">{p.st("stuck", 20)}<div style="flex: 1; line-height: 1.5"><strong style="font-size: 15px">An owner has no “sinse”.</strong><br>It has <strong>name</strong>, <strong>since</strong> and <strong>issue</strong>. Rust suggests <code>owner.<del>sinse</del> <ins>since</ins>.ago()</code>.<br>⌘Z undoes the change. It won’t save the file.</div></div>'
            acts = f'<div style="display: flex; align-items: center; gap: 8px; padding: 11px 16px 13px 47px"><button style="{PRIM}; height: 30px">Change it to “since”</button><a href="CodeSendRemark.dc.html" style="{SEC}; height: 30px">Ask Merino</a></div>'
            if stale:
                acts = '<p role="status" style="margin-left: 47px">The file changed. Ask again.</p>'
            own = f'<div style="display: flex; align-items: center; gap: 9px; padding: 8px 16px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); border-radius: 0 0 9px 9px; {SMALL}"><span style="flex: none; {MUT}">In Rust’s own words</span><code style="{MONO}; min-width: 0; overflow: hidden; white-space: nowrap">no field `sinse` on type `Owner`</code></div>'
            out += line_ + under(say + acts + own, 600).replace("margin: 7px 0 9px 72px", "margin: 7px 0 9px 54px"); continue
        out += row(t, (n,), " ", "box-shadow: inset 4px 0 0 var(--acc)" if k == "you" else "")
    right = f'<button style="{QUIET}; height: 30px; {SMALL}">{p.ic("undo", 15)}&nbsp; Undo</button><button style="{PRIM}; height: 30px">Save <span style="font-weight: 500">⌘S</span></button>'
    bad = f'<div role="status" style="flex: none; display: flex; align-items: center; gap: 10px; min-height: 42px; padding: 0 12px 0 16px; border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well)">{p.st("stuck", 18)}<span style="flex: 1"><strong>1 error.</strong> The app can’t be built until it is put right. Saving works all the same.</span></div>'
    body = area(filehead(p, right=right, about=f'<span style="display: inline-flex; align-items: center; gap: 7px">{UNSAVED}Not saved yet</span>'), bad, sheet_(out), savebar(p, f'{p.ic("check", 15)}What you write is kept as a draft.', "The other 212 files have no errors."))
    who = {"claims.rs": ("1 error", "--stuck")}
    return page("An error, with its explanation", p, sidebar(p, "board") + main(head(p) + across(filelist(p, follow=False, said_=who), body)) + (send_result(p, editor=True) if send else ""))

# ------------------------------------------------ For somebody who doesn't read code
def ShowMe(small=False):
    """What changed, in words and pictures."""
    p = Page()
    def told(who, t, note, c="--done", ok=True):
        return f'<div style="display: flex; align-items: center; gap: 11px; padding: 9px 12px; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card)">{p.av(who, 30)}<span style="flex: 1; min-width: 0; line-height: 1.35"><strong>{t}</strong><br><span style="{SMALL}; {MUT}">{note}</span></span>{p.st("done", 18) if ok else p.st("stuck", 18)}</div>'
    def scene_(t, say, *cards, now=False):
        both = f'<div style="display: flex; flex-direction: column; gap: 8px">{"".join(cards)}</div>'
        issue_ = f'<div style="display: flex; align-items: center; gap: 9px; padding: 0 2px 10px; {SMALL}"><span style="{MUT}">NON-14</span><span>is wanted by two at the same moment</span></div>'
        return f'<figure style="flex: 1; min-width: 0; margin: 0; box-sizing: border-box; padding: 14px 15px 15px; border: 1.5px solid var({"--acc" if now else "--line"}); border-radius: 12px; background: var(--well); --ko: var(--well)"><h3 style="margin: 0 0 8px; font-size: 15px; font-weight: 700">{t}</h3>{issue_}{both}<figcaption style="margin-top: 11px; line-height: 1.45; text-wrap: pretty">{say}</figcaption></figure>'
    arrow = f'<span aria-hidden="true" style="flex: none; align-self: center; display: flex; {MUT}">{p.ic("chevron", 20)}</span>'
    pics = f'<div style="display: flex; gap: {8 if small else 10}px">{scene_("Before", "Both believed that it was theirs, and did the same work twice.", told("Merino", "“It’s mine.”", "Starts to work"), told("Shetland", "“It’s mine.”", "Starts to work too", ok=False))}{arrow}{scene_("Now", "The first one gets it. The other one knows at once why not.", told("Merino", "“It’s mine.”", "Was first"), told("Shetland", "“Merino has it.”", "For 12 min. NON-17 is free."), now=True)}</div>'
    link_ = lambda t="Show the code": f'<a href="Code.dc.html" style="flex: none; {SMALL}; font-weight: 600; color: var(--acc); white-space: nowrap">{t}</a>'
    def part(n, t, d, first=False): return f'<li style="display: flex; align-items: flex-start; gap: 13px; padding: {"9px 0" if small else "12px 0"}; {"" if first else "border-top: 1px solid var(--line)"}"><span style="flex: none; width: 24px; height: 24px; display: grid; place-items: center; border-radius: 12px; background: var(--soft); {SMALL}; font-weight: 700">{n}</span><span style="flex: 1; min-width: 0; line-height: 1.45"><strong style="font-size: 15px">{t}</strong>{"" if small else f"<br>{d}"}</span>{link_()}</li>'
    parts = f'<section><h2 style="margin: 0 0 2px; font-size: 16px; font-weight: 700">Three things are different</h2><ol style="list-style: none; margin: 0; padding: 0">{part(1, "Asking and taking are one step", "Before, there was a moment in between, and a second agent could slip in. That moment is gone.", True)}{part(2, "A “no” helps now", "It says who has the issue and for how long, and names one that is free.")}{part(3, "A test plays the worst case", "200 agents ask for the same issue in the same second. Only one may get it.")}</ol></section>'
    snip = lambda t, inner, now=False: f'<figure style="flex: 1; min-width: 0; margin: 0"><figcaption style="margin-bottom: 6px; {SMALL}; {MUT}">{t}</figcaption><div style="box-sizing: border-box; height: 92px; display: flex; align-items: center; gap: 10px; padding: 0 13px; border: 1px solid var({"--acc" if now else "--line"}); border-radius: 10px; background: var(--card); --ko: var(--card); line-height: 1.4">{inner}</div></figure>'
    looks = f'<section><h2 style="margin: 0 0 7px; font-size: 16px; font-weight: 700">What the second one sees in the app</h2><div style="display: flex; gap: 40px">{snip("Before", "This issue is already taken.")}{snip("Now", f"{p.av('Merino', 36)}<span style='flex: 1; white-space: nowrap'><strong>Merino has this issue.</strong><br>For 12 min.</span><span style='{SEC}; height: 30px; {SMALL}'>Take NON-17 instead</span>", True)}</div></section>'
    size = 21 if small else 25
    by = f'<p style="margin: {5 if small else 7}px 0 0; display: flex; align-items: center; gap: 8px; {SMALL}; {MUT}">{p.av("Merino", 20)}Merino wrote this 2 min ago, about 5 files. The pictures are drawn by Nonlinear.</p>'
    top = f'<div><h1 style="margin: 0; font-size: {size}px; line-height: 1.25; font-weight: 700; text-wrap: balance">The first agent gets the issue. The second is told who has it.</h1>{by}</div>'
    from routing import INFO, TIPS, info
    INFO["Your reply"] = "Both replies are comments on NON-14 about version a41f90c. Merino hears now if working or at the start of its next turn. Neither is an approval."
    help_ = info("Your reply")
    del INFO["Your reply"]
    good = f'<button style="{PRIM}; height: {32 if small else 36}px; justify-content: center">{p.ic("check", 16)}Looks right to me</button>'
    odd = f'<button style="{SEC}; height: {32 if small else 36}px; justify-content: center">{p.ic("comment", 16)}Something is odd…</button>'
    if small:
        foot = f'<div style="flex: none; display: flex; align-items: center; gap: 8px; padding: 10px 20px; border-top: 1px solid var(--line)"><span style="flex: 1; display: flex; align-items: center; gap: 7px; {SMALL}">{p.st("progress", 16)}2 of 3 things are shown to work</span>{help_}{odd}{good}</div>'
        body = f'<article style="flex: 1; min-height: 0; overflow: hidden; box-sizing: border-box; padding: 16px 20px 4px; display: flex; flex-direction: column; gap: 13px">{top}{pics}{parts}</article>{foot}'
        return page("What changed, in words and pictures, smallest window", p, sidebar(p, "board", True) + main(head(p, small=True, words=True) + body), True, extra_css=TIPS)
    tried = lambda ok, t, d: f'<li style="display: flex; gap: 10px; padding: 7px 0; line-height: 1.4"><span style="display: flex; padding-top: 1px">{p.st("done" if ok else "todo", 18)}</span><span style="font-weight: 500">{t}<br><span style="{SMALL}; font-weight: 400; {MUT}">{d}</span></span></li>'
    h = lambda t: f'<h2 style="margin: 0 0 5px; font-size: 15px; font-weight: 700">{t}</h2>'
    aside = f'<aside aria-label="Is it right?" style="--ko: var(--panel); flex: 0 0 316px; box-sizing: border-box; padding: 24px 20px 20px; border-left: 1px solid var(--line); display: flex; flex-direction: column; gap: 20px"><section>{h("Was it tried?")}<ul style="list-style: none; margin: 0 0 9px; padding: 0">{tried(True, "The second agent is refused, with the owner’s name", "Shown 9 min ago")}{tried(True, "A claim is saved even if the app closes mid-way", "Filmed 6 min ago")}{tried(False, "200 claims at once give exactly one owner each", "Merino is trying it now")}</ul>{still(p, "app-closes-mid-claim.mov", "0:14", scene(), 136)}</section><section>{h("What to know " + help_)}<p style="margin: 0; line-height: 1.5; text-wrap: pretty">The last of the three isn’t shown yet. Until it is, two could still get the same issue.</p></section><div style="margin-top: auto; display: flex; flex-direction: column; gap: 8px">{good}{odd}<p style="margin: 2px 0 0; text-align: center; {SMALL}; line-height: 1.4; {MUT}">Comment on NON-14 · a41f90c<br>Neither reply approves the work.</p></div></aside>'
    article = f'<article style="flex: 1; min-width: 0; overflow: hidden; box-sizing: border-box; padding: 26px 34px 18px; display: flex; flex-direction: column; gap: 20px">{top}{pics}{parts}{looks}</article>'
    return page("What changed, in words and pictures", p, sidebar(p, "board") + main(head(p, words=True) + across(article, aside)), extra_css=TIPS)

G = [
 [("Code", "The code of an issue, live while an agent works", Code, False), ("CodeBeside", "One changed file: old and new beside each other", CodeBeside, False), ("CodeBelow", "One changed file: one below the other", CodeBelow, False), ("CodeDark", "The code of an issue, dark", dark("Code", "The code of an issue, dark"), False), ("CodeSmall", "The code of an issue, smallest window", lambda: Code(True), True)],
 [("CodeNote", "Marking lines and writing a note", CodeNote, False), ("CodeNotes", "The agent’s answer, right at the lines", CodeNotes, False), ("CodeAgents", "Several agents at work, beside each other", CodeAgents, False), ("CodeChat", "A chat beside the code, with the agent’s issues and pull requests", CodeChat, False)],
 [("CodeEdit", "Writing by hand, while an agent writes in the same file", CodeEdit, False), ("CodeBoth", "You both changed the same lines", CodeBoth, False), ("CodeGone", "An agent’s write took your lines out", CodeGone, False)],
 [("CodeFind", "Finding a file or a word", CodeFind, False), ("CodeError", "An error, with its explanation", CodeError, False)],
 [("CodeTerminal", "The terminal below", CodeTerminal, False), ("CodeApp", "The running app beside the code", CodeApp, False), ("CodeTests", "Tests that ran, in plain words", CodeTests, False)],
 [("ShowMe", "Show me what changed: in words and pictures", ShowMe, False), ("ShowMeDark", "Show me what changed, dark", dark("ShowMe", "Show me what changed, dark"), False), ("ShowMeSmall", "Show me what changed, smallest window", lambda: ShowMe(True), True)],
]
