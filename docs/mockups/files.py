"""Group E of stage 1b: the files of an issue: looking at one, its versions, adding some, and what can't be shown or sent.
Nothing in a file ever runs here. Films and sound play on the page, with the controls that the web view brings.
"Open" is there only for what the Mac surely just shows: pictures, PDF, plain text, sound, video."""
from kit import *
from daily import dark, page, seg
from issue import add, controls, head, issue14, scene
from screens import H2, MUT, fchip

MONO = "font-family: ui-monospace, 'SF Mono', Menlo, monospace; font-size: 13px"
def small_button(t, ic="", p=None): return f'<button style="{SEC}; height: 30px; padding: 0 10px">{p.ic(ic, 15) if ic else ""}{t}</button>'
def filepage(p, name, view, versions, small, opens=True, proves="", proved=1, about="", tools="", note="", now=0, n=14):
    """`versions`: (who, when and how big), the newest first. `now`: which of them is looked at. `opens`: the Mac may open a copy."""
    step = f'<span style="{MUT}; display: flex">{p.ic("chevron", 14)}</span>'
    way = "" if small else f'<a href="FlagsBoard.dc.html" style="{MUT}">Claims and status</a>{step}'
    acts = small_button("Save as…") + (small_button("Open") if opens else "") + small_button("Show in Finder")
    more = f'<button aria-label="More" style="width: 30px; height: 30px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none">{p.ic("more")}</button>'
    top_ = f'<header style="flex: none; display: flex; align-items: center; gap: 8px; height: 48px; box-sizing: border-box; padding: 0 10px 0 18px; border-bottom: 1px solid var(--line)">{way}<a href="{"IssueStuck" if n == 21 else "IssuePage"}.dc.html" style="{MUT}">NON-{n}</a>{step}<h1 style="margin: 0; font-size: 14px; font-weight: 600; white-space: nowrap">{name}</h1><span style="flex: 1"></span><span style="display: flex; gap: 6px">{acts}</span>{more}</header>'
    bar = f'<div style="flex: none; display: flex; align-items: center; gap: 12px; min-height: 42px; box-sizing: border-box; padding: 5px 14px 5px 18px; border-bottom: 1px solid var(--line); font-size: 13px; {MUT}"><span style="flex: 1">{about}</span>{tools}</div>'
    said = f'<p role="status" style="flex: none; margin: 0; display: flex; align-items: center; gap: 9px; padding: 9px 18px; border-bottom: 1px solid var(--line); background: var(--soft); --ko: var(--soft); line-height: 1.4">{note}</p>' if note else ""
    def ver(i, who, when):
        n = len(versions) - i
        on = i == now
        return f'<li><a href="FileText.dc.html" {"aria-current=\"true\"" if on else ""} style="display: flex; align-items: center; gap: 10px; padding: 7px 10px; border-radius: 8px; line-height: 1.35; {"background: var(--sel); --ko: var(--sel)" if on else ""}">{p.av(who, 26)}<span style="min-width: 0"><span style="font-weight: 600">Version {n}</span><br><span style="font-size: 13px; {MUT}">{when}</span></span></a></li>'
    vs = f'<section>{H2("Versions" if len(versions) > 1 else "Version", "padding: 0 10px")}<ul style="list-style: none; margin: 6px 0 4px; padding: 0">{"".join(ver(i, *v) for i, v in enumerate(versions))}</ul><div style="padding-left: 2px">{add(p, "Add a new version")}</div></section>'
    why = f'<section style="padding: 0 10px"><h2 style="margin: 0 0 6px; font-size: 13px; font-weight: 500; {MUT}">Version {proved} is the proof for</h2><a href="IssuePage.dc.html" style="display: flex; gap: 9px; line-height: 1.4">{p.st("done", 18)}<span style="font-weight: 600">{proves}</span></a></section>' if proves else ""
    side = f'<aside aria-label="About this file" style="--ko: var(--panel); flex: 0 0 {212 if small else 280}px; box-sizing: border-box; padding: {"16px 6px" if small else "20px 10px"}; border-left: 1px solid var(--line); display: flex; flex-direction: column; gap: 20px">{vs}{why}<p style="margin: auto 10px 0; font-size: 13px; line-height: 1.45; {MUT}">{"Open and Show in Finder give" if opens else "Show in Finder gives"} you a copy. To keep what you change in it, add it as a new version.</p></aside>'
    return sidebar(p, "board", small) + main(top_ + f'<div style="flex: 1; min-height: 0; display: flex"><div style="flex: 1; min-width: 0; display: flex; flex-direction: column">{said}{bar}<div style="flex: 1; min-height: 0; overflow: hidden; background: var(--well); --ko: var(--well)">{view}</div></div>{side}</div>')

# ------------------------------------------------ What can be shown
def sketch(p, small):
    """A picture somebody drew: what an agent sees that comes second."""
    w = 330 if small else 560
    k = w / 560
    return f'''<div style="height: 100%; display: grid; place-items: center"><svg width="{w}" height="{round(350 * k)}" viewBox="0 0 560 350" role="img" aria-label="A drawing of the message for the second agent, with an arrow to the name" style="border: 1px solid var(--line); border-radius: 6px; background: var(--card); color: var(--ink)">
<g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M62 62c140-6 290-5 436-1 4 46 4 92 1 138-146 5-292 5-437 1-4-46-4-92 0-138z"></path><path d="M150 268c-16-14-18-40-4-66" stroke="var(--stuck)"></path><path d="M137 214l9-13 12 10" stroke="var(--stuck)"></path></g>
<g font-family="inherit" fill="currentColor"><text x="150" y="112" font-size="23" font-weight="700">NON-14 is taken</text><text x="150" y="146" font-size="19">Merino has it, since 2:35 PM.</text><text x="150" y="174" font-size="19">Pick something else.</text><text x="164" y="288" font-size="21" font-weight="600" style="fill: var(--stuck)">always say who!</text></g>
<g transform="translate(84 96) scale(1.5)"><rect width="32" height="32" rx="9.600" fill="{AV["Merino"][1]}"></rect>{AV["Merino"][2]}</g></svg></div>'''
def FilePicture(small=False):
    p = Page()
    body = filepage(p, "who-has-it.png", sketch(p, small), [("Fred", "You, 1 hr ago, 84 KB"), ("Fred", "You, yesterday, 79 KB")], small, about="1120 × 700", tools=seg(p, "Fit", "Fit", "Real size"))
    return page("A picture", p, body, small)
def paper(p, small=False):
    line = lambda w: f'<span style="display: block; width: {w}; height: 7px; border-radius: 4px; background: var(--line)"></span>'
    para = lambda *ws: f'<div style="display: flex; flex-direction: column; gap: 9px">{"".join(line(w) for w in ws)}</div>'
    box = lambda t: f'<span style="flex: 1; padding: 9px 0; border: 1.5px solid var(--mut); border-radius: 6px; text-align: center; font-weight: 600">{t}</span>'
    go = f'<span style="display: flex; {MUT}">{p.ic("chevron", 15)}</span>'
    figure = f'<div style="display: flex; align-items: center; gap: 7px; font-size: 13px">{box("Free")}{go}{box("Claimed")}{go}{box("Finished")}</div>'
    sheet = lambda inner, more="": f'<div style="flex: none; width: 520px; box-sizing: border-box; padding: 46px 52px; border: 1px solid var(--line); border-radius: 3px; background: var(--card); box-shadow: 0 2px 10px rgba(10, 14, 20, .1); display: flex; flex-direction: column; gap: 22px; {more}">{inner}</div>'
    one = sheet(para("88%", "94%", "61%") + '<p style="margin: 14px 0 0; font-size: 13px; text-align: center; color: var(--mut)">1</p>', "height: 128px; padding-top: 18px")
    two = sheet(f'<h2 style="margin: 0; font-size: 21px; font-weight: 700">What a claim is</h2>{para("96%", "91%", "98%", "54%")}{figure}{para("93%", "97%", "89%", "95%", "37%")}<h3 style="margin: 4px 0 0; font-size: 16px; font-weight: 700">When it ends</h3>{para("95%", "90%", "97%", "92%", "96%", "48%")}{para("91%", "97%", "72%")}', "height: 680px")
    return f'<div style="display: flex; flex-direction: column; align-items: center; gap: 16px">{one}{two}</div>'
def FilePdf():
    p = Page()
    round_ = lambda t, l: f'<button aria-label="{l}" style="width: 28px; height: 28px; border: 1px solid var(--line); border-radius: 7px; background: var(--card); color: var(--ink); font-size: 16px; line-height: 1">{t}</button>'
    tools = f'<span style="display: flex; align-items: center; gap: 6px">{round_("−", "Smaller")}<span style="min-width: 44px; text-align: center; color: var(--ink)">100%</span>{round_("+", "Bigger")}</span>'
    return page("A PDF", p, filepage(p, "How claims work.pdf", paper(p), [("Fred", "You, Monday, 310 KB")], False, about="Page 2 of 7", tools=tools))
def code(rows, first=1, small=False):
    """Text as it is, with the number of each line."""
    out = "".join(f'<span style="display: flex"><span aria-hidden="true" style="flex: none; width: 44px; padding-right: 16px; text-align: right; {MUT}">{first + i}</span><span style="white-space: pre">{t}</span></span>' for i, t in enumerate(rows))
    return f'<code style="display: block; min-height: 100%; box-sizing: border-box; padding: 14px 0; background: var(--card); {MONO}; line-height: 1.62; color: var(--ink)">{out}</code>'
def tries(n):
    rows = ["agent,try,issue,answer,who_has_it,ms"]
    for i in range(1, n):
        a = (i + 1) // 2
        rows.append(f"agent-{'a' if i % 2 else 'b'},{a},NON-14,{'has it,,' if i % 2 else 'refused,agent-a,'}{(i * 7) % 5 + 3}")
    return rows
def FileText():
    """An older version, while there is a newer one."""
    p = Page()
    note = f'{p.ic("away", 17, "color: var(--acc)")}<span style="flex: 1"><strong>This is version 1.</strong> Version 2 is newer.</span><button style="padding: 0; border: 0; background: none; font-weight: 600; color: var(--acc)">Show the newest</button>'
    body = filepage(p, "claim-test.csv", code(tries(40)), [("Merino", "Merino, 9 min ago, 12 KB"), ("Merino", "Merino, 11 min ago, 9 KB")], False, opens=False, proves="The second agent is refused, with the owner’s name", proved=2, about="401 lines, 9 KB", note=note, now=1)
    return page("Text, and an older version", p, body)

# ------------------------------------------------ What is shown as text, and what can't be shown
def FileHtml():
    p = Page()
    rows = ["&lt;!doctype html&gt;", "&lt;html lang=\"en\"&gt;", "&lt;head&gt;", "  &lt;title&gt;200 claims at once&lt;/title&gt;", "  &lt;style&gt;", "    table { border-collapse: collapse }", "    td.refused { color: #b3372f }", "  &lt;/style&gt;", "&lt;/head&gt;", "&lt;body&gt;", "  &lt;h1&gt;200 claims at once&lt;/h1&gt;", "  &lt;p&gt;One agent got the issue. 199 were told who has it.&lt;/p&gt;", "  &lt;table id=\"tries\"&gt;", "    &lt;tr&gt;&lt;th&gt;Round&lt;/th&gt;&lt;th&gt;Got it&lt;/th&gt;&lt;th&gt;Refused&lt;/th&gt;&lt;/tr&gt;"]
    rows += [f"    &lt;tr&gt;&lt;td&gt;{i}&lt;/td&gt;&lt;td&gt;1&lt;/td&gt;&lt;td class=\"refused\"&gt;199&lt;/td&gt;&lt;/tr&gt;" for i in range(1, 8)] + ["  &lt;/table&gt;", "  &lt;script&gt;", "    document.querySelector(\"#tries\").addEventListener(\"click\", sort)", "  &lt;/script&gt;", "&lt;/body&gt;", "&lt;/html&gt;"]
    note = f'{p.ic("text", 17, "color: var(--acc)")}<span><strong>This is a web page, shown as text.</strong> So nothing in it can run. If you trust it, save it and open it in your browser.</span>'
    return page("A web page is shown as text", p, filepage(p, "claims-report.html", code(rows), [("Merino", "Merino, 4 min ago, 6 KB")], False, opens=False, about="27 lines, 6 KB", note=note))
def FileLong():
    """The smallest window, with a text that is too long to show whole."""
    p = Page()
    rows = [f"2:{41 + i // 9:02d}:{(i * 7) % 60:02d} PM  page 1, row {i * 25 + 1:>4}  ok" for i in range(26)]
    note = f'{p.ic("text", 17, "color: var(--acc)")}<span><strong>This is only the first part.</strong> The whole file has 50 MB. To read all of it, open it or save it.</span>'
    return page("A very long text, smallest window", p, filepage(p, "import-log.txt", code(rows), [("Weld", "Weld, 4 min ago")], True, about="50 MB", note=note, n=21), True)
def FileFilm():
    """It plays on the page. The picture is a moment out of it."""
    p = Page()
    view = f'<div style="height: 100%; display: grid; place-items: center"><figure style="position: relative; width: 780px; height: 488px; margin: 0; border: 1px solid var(--line); border-radius: 10px; overflow: hidden">{scene(True)}<div style="position: absolute; left: 12px; right: 12px; bottom: 12px">{controls("0:05", "0:14", 36, True)}</div></figure></div>'
    return page("A film", p, filepage(p, "app-closes-mid-claim.mov", view, [("Merino", "Merino, 6 min ago, 2.4 MB")], False, proves="A claim is saved even if the app closes mid-way", about="14 seconds, 1280 × 800, 2.4 MB"))
def FileSound():
    p = Page()
    view = f'<div style="height: 100%; display: grid; place-items: center"><div style="width: 400px">{controls("0:00", "0:48", 0, full=False)}</div></div>'
    return page("Sound, smallest window", p, filepage(p, "idea-for-the-inbox.m4a", view, [("Fred", "You, yesterday")], True, about="48 seconds, 0.4 MB"), True)
def FilmElsewhere(big=False):
    """A film that the web view can't play. `big`: more than 200 MB. The Mac's own player has it."""
    p = Page()
    t, d = ("This film is too big to play here", "It has 340 MB, and here a film can have 200 MB at most. The Mac’s own player can show it.") if big else ("This film can’t be played here", "It is made in a way that this window doesn’t know. The Mac’s own player may show it.")
    view = f'<div style="display: flex; justify-content: center; padding-top: {150 if big else 90}px"><div style="width: {420 if big else 370}px"><span style="display: flex; margin: 0 0 12px -3px">{p.ic("film", 34, "color: var(--acc)")}</span><h2 style="margin: 0; font-size: 22px; line-height: 1.25; font-weight: 700">{t}</h2><p style="margin: 8px 0 20px; font-size: 15px; line-height: 1.55">{d}</p><button style="{PRIM}">Open it</button></div></div>'
    name, who, size = ("whole-morning.mov", "Shetland", "340 MB") if big else ("stops-after-page-1.mov", "Weld", "46 MB")
    return page(t, p, filepage(p, name, view, [(who, f"{who}, 1 hr ago, {size}" if big else f"{who}, 30 min ago")], not big, about=size, n=14 if big else 21), not big)
def FileOther():
    """An archive."""
    p = Page()
    view = f'<div style="display: flex; justify-content: center; padding-top: 150px"><div style="width: 420px"><span style="display: flex; margin: 0 0 12px -3px">{p.ic("file", 34, "color: var(--acc)")}</span><h2 style="margin: 0; font-size: 22px; line-height: 1.25; font-weight: 700">This kind of file can’t be shown</h2><p style="margin: 8px 0 20px; font-size: 15px; line-height: 1.55">Nonlinear shows pictures, films, PDF and text, and plays sound. This one is an archive, and nobody can see from here what is in it. Save it, or look at it in the Finder.</p><div style="display: flex; gap: 8px"><button style="{SEC}">Save as…</button><button style="{SEC}">Show in Finder</button></div></div></div>'
    return page("A file that can’t be shown", p, filepage(p, "old-board.zip", view, [("Shetland", "Shetland, Tuesday, 3 MB")], False, opens=False, about="3 MB"))

# ------------------------------------------------ Adding files
def FilesDrop():
    """Files over the page, before you let go."""
    p = Page()
    over = f'<div role="status" style="position: absolute; z-index: 3; left: 244px; top: 8px; right: 8px; bottom: 8px; display: grid; place-items: center; border: 2px dashed var(--acc); border-radius: 10px; background: color-mix(in srgb, var(--soft) 96%, transparent); --ko: var(--soft)"><div style="width: 420px; text-align: center"><span style="display: flex; justify-content: center; margin-bottom: 10px">{p.ic("clip", 36, "color: var(--acc)")}</span><h2 style="margin: 0; font-size: 22px; font-weight: 700">Let go, and 4 files go on NON-14</h2><p style="margin: 8px 0 0; font-size: 15px; line-height: 1.5">If a name is there already, the file becomes its new version.<br>A file can have 500 MB at most.</p></div></div>'
    return page("Dropping files on an issue", p, issue14(p) + over)
def sending(p, small):
    """Four files on their way: attached, going, waiting, too big."""
    def row(ic, name, note, right, bar="", c="--mut"):
        return f'<li style="display: flex; align-items: center; gap: 12px; min-height: 48px; box-sizing: border-box; padding: 6px 4px 7px 2px; border-top: 1px solid var(--line)">{ic}<span style="flex: 1; min-width: 0; line-height: 1.4"><span style="font-weight: 600">{name}</span><br><span style="font-size: 13px; color: var({c})">{note}</span></span>{bar}{right}</li>'
    stop = lambda what: f'<button aria-label="Stop {what}" style="{SEC}; height: 28px; padding: 0 10px; font-size: 13px">Stop</button>'
    how = lambda v: f'<span role="progressbar" aria-valuenow="{v}" aria-label="{v} percent" style="flex: none; width: {90 if small else 190}px; height: 8px; border-radius: 4px; overflow: hidden; background: var(--sel)"><span style="display: block; width: {v}%; height: 100%; border-radius: 4px; background: var(--acc)"></span></span>'
    ic = lambda k: p.ic(k, 22, "color: var(--acc)")
    rows = [row(ic("table"), "claims-at-once.csv", "Attached, 38 KB", p.st("done", 20)), row(ic("film"), "two-agents.mov", "31 of 120 MB", stop("two-agents.mov"), how(26)), row(ic("proof"), "who-has-it.png", "Comes next, as version 3", stop("who-has-it.png")),
            row(p.st("stuck", 22), "whole-afternoon.mov", "620 MB is too big, so it wasn’t sent. A file can have 500 MB at most. Attach only the part that matters.", f'<button aria-label="Take this line away" style="width: 28px; height: 28px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("close", 15)}</button>', c="--ink")]
    return f'<section>{head("Files", "1 of 3 attached", add(p, "Stop all of them", "close"))}<ul style="list-style: none; margin: 3px 0 10px; padding: 0">{"".join(rows)}</ul><div style="display: flex; flex-wrap: wrap; gap: 9px">{fchip(p, "table", "claim-test.csv", "Version 2, Merino, 9 min ago", "FileText.dc.html")}{fchip(p, "film", "app-closes-mid-claim.mov", "Merino, 6 min ago", "FileFilm.dc.html")}</div></section>'
def FilesSending(small=False):
    p = Page()
    return page("Files on their way", p, issue14(p, small, has_files=sending(p, small), start=2), small)
def FileTrashed():
    """What shows that a line works is in the trash. The line says so."""
    p = Page()
    back = f'<button style="{SEC}; align-self: center; height: 28px; padding: 0 10px; font-size: 13px">{p.ic("undo", 14)}Put it back</button>'
    line = f'<li style="display: flex; gap: 11px; padding: 7px 0 8px; border-top: 1px solid var(--line); line-height: 1.4"><span style="display: flex; padding-top: 1px">{p.st("done", 20)}</span><span style="flex: 1; min-width: 0"><span style="font-weight: 600">A claim is saved even if the app closes mid-way</span><br><span style="display: flex; align-items: center; gap: 6px; font-size: 13px; {MUT}">Shown by Merino, 6 min ago, with <span style="display: inline-flex; align-items: center; gap: 5px; color: var(--prog); font-weight: 600">{p.ic("trash", 15)}a file that is in the trash</span></span></span>{back}</li>'
    some = f'<section>{head("Files", "", add(p, "Attach", "clip"))}<div style="margin-top: 5px; display: flex; flex-wrap: wrap; gap: 9px">{fchip(p, "table", "claim-test.csv", "Version 2, Merino, 9 min ago", "FileText.dc.html")}{fchip(p, "proof", "who-has-it.png", "Version 2, You, 1 hr ago", "FilePicture.dc.html")}</div></section>'
    return page("A proof that is in the trash", p, issue14(p, line=line, has_files=some))

# name: (title on the canvas, how it is drawn, small)
E = [
 [("FilePicture", "A picture, with its versions", FilePicture, False), ("FilePdf", "A PDF", FilePdf, False), ("FileText", "Text, and an older version", FileText, False), ("FilePictureDark", "A picture, dark", dark("FilePicture", "A picture, dark"), False), ("FilePictureSmall", "A picture, smallest window", lambda: FilePicture(True), True)],
 [("FileHtml", "A web page is shown as text, and an SVG too", FileHtml, False), ("FileOther", "A file that can’t be shown", FileOther, False), ("FileLong", "A very long text, smallest window", FileLong, True)],
 [("FileFilm", "A film", FileFilm, False), ("FilmBig", "A film that is too big to play here", lambda: FilmElsewhere(True), False), ("FileFilmDark", "A film, dark", dark("FileFilm", "A film, dark"), False), ("FilmOdd", "A film that can’t be played here, smallest window", FilmElsewhere, True), ("FileSound", "Sound, smallest window", FileSound, True)],
 [("FilesDrop", "Dropping files on an issue", FilesDrop, False), ("FilesSending", "Files on their way, and one that is too big", FilesSending, False), ("FileTrashed", "A proof that is in the trash", FileTrashed, False), ("FilesSendingDark", "Files on their way, dark", dark("FilesSending", "Files on their way, dark"), False), ("FilesSendingSmall", "Files on their way, smallest window", lambda: FilesSending(True), True)],
]
