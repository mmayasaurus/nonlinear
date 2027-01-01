"""The bottom of the editor, Stage 7, Task 7. Set foot31."""
import chat_messages as chat
import docs_pages as docs
import held_together as share
import teams_and_agents as tabs
from accounts import QUIET
from accounts_more import swap
from chats import SMALL
from daily import CARET
from kit import POP, Page, newest, page_edit, sidebar
from routing import INFO, info, told
from screens import MUT


def word_details(words, chars):
    lines = [("Words", f"{words:,}"), ("Characters", f"{chars:,}"), ("Reading time", "About 6 minutes")]
    counts = "".join(f'<div style="display: flex; justify-content: space-between; padding: 3px 0">'
                     f'<dt style="{MUT}">{name}</dt><dd style="margin: 0; font-weight: 600">{value}</dd></div>'
                     for name, value in lines)
    return (f'<section id="counts" role="dialog" tabindex="0" aria-label="Word count" style="{POP}; '
            f'position: absolute; bottom: calc(100% + 8px); left: 0; width: 318px; padding: 10px 15px 13px; '
            f'font-size: 14px; line-height: 1.45; color: var(--ink)">'
            f'<dl style="margin: 0">{counts}</dl>'
            f'<p style="margin: 8px 0 0; padding-top: 10px; border-top: 1px solid var(--line); {MUT}">'
            f'An agent that reads the whole page: about 1,900 tokens. Most get only the part they need.</p></section>')


def editing_bar(small, opened, long, selected):
    words, chars = (3240, 19400) if long else (1240, 7310)
    button = f"{QUIET}; {SMALL}; padding: 0 5px"
    changes = (f'<a href="PageVersions.dc.html" aria-label="Compare changes since you started editing, '
               f'120 words added, 34 removed" style="{button}; gap: 5px">'
               f'<span style="color: var(--done)">+120</span><span>−34 words</span></a>')
    count = (f"{selected} of " if selected else "") + f"{words:,} words"
    details = word_details(words, chars) if opened else ""
    control = 'aria-controls="counts"' if opened else ""
    label = (f'<div style="position: relative"><button aria-haspopup="dialog" {control} '
             f'aria-expanded="{str(opened).lower()}" style="{button}; '
             f'{"background: var(--sel); color: var(--ink)" if opened else ""}">{count}</button>{details}</div>')
    extra = ""
    if not small:
        extra = f'<span>· &nbsp;{chars:,} characters</span>'
        if long:
            hint = "Long page: agents see the headings first"
            INFO[hint] = "Agents can then read a section or ask for the whole page."
            try:
                extra += f'<span style="margin-left: 12px">{hint} {info(hint)}</span>'
            finally:
                del INFO[hint]
        else:
            extra += (f'<a href="#when-it-ends" style="{button}; margin-left: 12px">'
                      f'Merino is editing “When it ends”</a>')
    return (f'<footer aria-label="Editing" style="flex: none; display: flex; align-items: center; flex-wrap: wrap; '
            f'gap: 2px; padding: 3px 18px 3px 13px; border-top: 1px solid var(--line); {SMALL}; {MUT}; '
            f'font-variant-numeric: tabular-nums">{"" if small else changes}{label}{extra}'
            f'<span style="margin-left: auto">Saved</span></footer>')


def PageFoot(small=False, mode="Light", opened=False, long=False):
    p = Page()
    opening = docs.FIRST + "is told who has it."
    paragraph = opening + " Ask for a handoff."
    selected = len(paragraph.split()) if opened else 0
    text = (f'<span style="background: var(--sel)">{paragraph}</span>' if opened else
            f'{docs.handle(p)}{paragraph}{CARET}')
    body = docs.whole(p, docs.P_(f"What is still missing: {docs.issue(p, 17)}"))
    body = swap(body, docs.P_(opening), docs.P_(text, "position: relative"))
    body = swap(body, docs.H3_("When it ends"), docs.H3_('<span id="when-it-ends">When it ends</span>'))
    article = docs.article(p, docs.TITLE, docs.state(p, docs.CHECKED), body, small=small,
                           edit=page_edit("you", 41, "just now"))
    article = swap(article, '<article style="', '<article aria-label="Page editor" tabindex="0" style="overflow: auto; ')
    article = swap(article, 'flex: 999 1 480px', 'flex: 1; min-height: 0')
    tree = "" if small else share.nested_tree(p, docs.TITLE)
    page = (docs.head(p, small) + f'<div style="flex: 1; min-height: 0; display: flex">{tree}'
            f'<div style="display: flex; flex-direction: column; flex: 1; min-width: 0">'
            f'{article}{editing_bar(small, opened, long, selected)}</div></div>')
    return chat.window(p, docs.TITLE, page, small, mode, opened=[(p.ic("docs", 17), docs.TITLE, True),
                       tabs.chat_tab(p, "Merino")], side=sidebar(p, "docs", small))


foot31 = [
    [("PageFoot", "Word count while editing", PageFoot, False),
     ("PageFootDark", "Word count while editing, dark", lambda: PageFoot(mode="Dark"), False),
     ("PageFootSmall", "Word count in a narrow window", lambda: PageFoot(True), True)],
    [("PageFootWords", "Selected words and reading time", lambda: PageFoot(opened=True), False),
     ("PageFootLong", "When agents see headings first", lambda: PageFoot(long=True), False)],
]
foot31 = [[(name, label, newest(told(draw)), small) for name, label, draw, small in row] for row in foot31]
