#!/usr/bin/env python3
"""Brings the plans in docs/superpowers/plans into Nonlinear: a project for each plan or part of
one, an issue for each task that isn't finished, what waits for what, and what only the owner can
decide.

    scripts/bring-plans.py                 preview all issues without asking questions or making changes
    scripts/bring-plans.py --projects      the names and goals of the projects, to paste into "Add a project"
    scripts/bring-plans.py --check         check the plans and both lists for errors
    scripts/bring-plans.py --look          compare plans with the board and preview changes
    scripts/bring-plans.py --do            apply the changes

    --only NAME      this project only. Repeat it for each
    --no-questions   skip questions. Run again without this option to ask any missing questions
    --in-turn        ask the owner only what holds up an issue that could begin now. A later run
                     asks the next ones, once what their issues wait for is finished
    --team PREFIX    the team, if the projects of several teams have the same names
    --non PATH       the program `non`, if it isn't the one that the shell finds
    --plans FOLDER   another folder with plans

The owner makes the projects first, because only the owner can. If one is missing, it is named
and nothing is added. The issues and questions are filed by the agent that NONLINEAR_AGENT names,
which has to be on shift. Never by the owner.

It changes Nonlinear by `non create`, `non edit` and `non ask` alone. To see what is there it also
calls `non projects`, `non search` and `non view`, which only look.

Three things are read: the plans; `done.md` beside them, which says what is finished or begun; and
`issues.md`, which has the titles, the order and the questions that a plan doesn't say in a form
that can be read here.

Running it again adds nothing twice. One line in each issue's description has the name of its task
and two short numbers, one for the text above it and one for the rest. So the script finds what it
brought, also when the issue is finished. What stands below that line belongs to whoever wrote it,
and stays. When a plan has changed since:

    the text     above the line is changed on the issue, if nobody else has changed it there. Else
                 it says so
    a new wait   is added to the issue. Also one whose issue was thrown away and came again
    a wait less  is said, each time. Somebody may have put it there, so it stays
    "Done means" is said, each time. Only the owner can change it on an issue that is there
    a new task   becomes an issue
    a task less  is left alone. So is one that `done.md` calls finished by now
    the project  if a task belongs to another one now, its issue goes there, unless somebody has
                 moved it already
    the number   a number is never given to another task. If the words of an issue stand under
                 another number now, the script leaves that issue alone and says what it sees
    the trash    `non` doesn't show what is in it. So an issue that the owner threw away comes again,
                 unless `done.md` has a line for its task that says "left out"
    the line     where a task stands in its plan is no reason to change anything
    a question   has a number in its task, which stands behind its reason. With other words it isn't
                 asked again
    one there    if somebody has filed the same work by hand, neither that task nor what waits for it
    already      is added until a person has said which it is. The script says how

It ends with 1 if it couldn't do all of it for another reason, and says how far it came.
"""

import argparse
import difflib
import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
PLANS = "docs/superpowers/plans"

# The projects, in the order in which the owner sees them listed.
#
# One for each plan. A plan that is split into parts which are finished at different times, with a
# yes of the owner's in between, has one for each part. `tasks` is the first and the last one, in
# the order of the plan. `closes` is the task that ends the part: whatever waits for the whole part
# waits for that one. Without a goal the plan's own one is taken.
#
#   name, plan, tasks, closes, goal
PROJECTS = [
    ("The core and non", "1a", "1-16", "16", ""),
    ("A safe start", "start", "1-1", "1", ""),
    ("The window", "1b", "1-20", "20", ""),
    ("Practice, with a copy from Linear", "1c", "1-7", "7", ""),
    ("The phone", "2", "1-15", "15", ""),
    ("GitHub in full", "3", "1-13", "12", ""),
    ("Make it yours", "4", "1-17", "17", ""),
    ("Rooms and crew", "5", "1-16", "16", ""),
    ("The orchestrator: its chat", "6", "1-8", "7",
     "Every project can have an orchestrator that the owner names. It answers in a chat, puts "
     "issues in order, and makes issues out of notes."),
    ("The orchestrator: goals", "6", "9-23", "23",
     "The orchestrator turns a goal into a plan. After the owner's yes agents carry it out, "
     "checked, within limits, and stopped by one press."),
    ("Who does what", "6c", "25-42", "42",
     "The owner says who does which kind of work, or lets their main agent pick, and writes "
     "the rules for all agents or for some."),
    ("Ways of working and rules", "6d", "43-57", "56", ""),
    ("Pages and docs", "7", "1-13", "13",
     "The owner and their agents write pages together, at the same moment, and nothing that "
     "either of them wrote is lost."),
    ("Folders, tables and files", "7", "14-23", "23",
     "The owner opens and edits notes, texts, tables and code in the app, and no file outside of "
     "Nonlinear is ever changed without a way back."),
    ("The canvas", "8", "1-21", "11", ""),
    ("Planning", "9a", "1-20", "19", ""),
    ("Automation and reports", "9b", "1-21", "20", ""),
    ("Code review", "9c", "1-11", "9", ""),
    ("Requests from people", "9d", "1-10", "10",
     "What other people want from the owner's projects arrives in one place, is tied to the work, "
     "and gets an answer."),
    ("The letterbox on the internet", "9d", "11-20", "17",
     "Somebody without a GitHub account can write to one of the owner's projects. The letterbox "
     "can't read its letters, and no stranger ever gets further than that."),
    ("Connections", "9e", "1-16", "16", ""),
    ("Who can get in", "9f", "1-4", "4",
     "The owner sees on one page everybody and everything that can get in, and in a log what they "
     "did."),
    ("Sharing with people", "9f", "5-13b", "13",
     "Any number of people who each have a Nonlinear can share everything, whole projects, or a "
     "page, a file, a canvas, a room or a chat. Later also people without one."),
    ("Signing in with a company", "9f", "14-17", "17",
     "A group can let its people sign in with their company's account, and they come and go with "
     "it."),
    ("Working at the same time", "9g", "1-6", "6", ""),
    ("The rest of Linear", "9h", "1-38", "38", ""),
    ("What other apps do well", "9i", "1-29", "29", ""),
    ("Agents in the cloud", "10", "1-13", "13", ""),
    ("The workbench", "11", "1-20", "20", ""),
    ("Chats", "12", "1-9d", "9",
     "The owner talks with any model they have, on an AI account, on this Mac or on another "
     "computer of theirs, in as many chats beside each other as they like."),
    ("Chats that work in a project", "12", "10-16", "16",
     "The same chats work in a project, and an agent can hand a small task to one of the owner's "
     "own models."),
    ("A download for everybody", "13", "1-8", "8",
     "Somebody who has never seen Nonlinear can download it, open it and get new versions, and "
     "finds every setting again."),
    ("The setup", "13", "8b-16", "16",
     "Somebody who opens Nonlinear for the first time can choose a setup that fits them, "
     "even by answering a few questions without AI."),
    ("Add-ons", "14", "1-11", "11", ""),
    ("Nonlinear on Windows", "15", "1-10", "10", ""),
    ("Tools and skills", "tools", "1-19", "19", ""),
    ("API keys", "keys", "1-10", "10",
     "The owner puts in API keys for each company whose agents Nonlinear knows. On a key an agent "
     "does all that it does on a plan. What is spent is always in sight, with limits in dollars "
     "or none."),
    ("Runs in a company's cloud", "keys", "11-17", "17",
     "An agent on the owner's key works on a computer of the AI company, and goes on while the "
     "Mac sleeps."),
    ("OpenRouter and other services", "openrouter", "1-7", "7", ""),
    ("More AI programs", "programs", "1-10", "10", ""),
    ("How work gets to the phone and to people", "runs", "1-9", "9",
     "Everybody chooses what carries their sealed pieces: Cloudflare, Supabase, a server of their "
     "own, or nothing in between. Nothing runs through the people who make Nonlinear."),
    ("A home on a server", "runs", "13-22", "20",
     "A Nonlinear can live on a server in place of a Mac, and a project can move from one home to "
     "another without losing anybody."),
    ("Where work is saved", "saved", "10a-12c", "12c", ""),
    ("Finding things", "finding", "1-12", "12", ""),
    ("The guide", "guide", "1-10", "10", ""),
    ("A browser for agents, and what works now", "watching", "1a-10", "10", ""),
    ("No needless rules", "needless", "1-19", "19", ""),
]

# How each plan is called here and in the two lists, its file, and what other plans call it beside
# "stage" and its number.
FILES = {
    "1a": ("2026-12-24-stage-1a-core-and-non.md", ()),
    "start": ("2026-12-25-safe-start.md", ("safe start",)),
    "1b": ("2026-12-26-stage-1b-the-window.md", ()),
    "1c": ("2026-12-26-stage-1c-the-practice-copy.md", ()),
    "2": ("2026-12-26-stage-2-the-phone.md", ()),
    "3": ("2026-12-26-stage-3-github-in-full.md", ()),
    "4": ("2026-12-26-stage-4-make-it-yours.md", ()),
    "5": ("2026-12-26-stage-5-rooms-and-crew.md", ()),
    "6": ("2026-12-26-stage-6-the-orchestrator.md", ()),
    "6c": ("2026-12-27-who-does-what-and-ways-of-working.md", ("who does what",)),
    "6d": ("2026-12-27-ways-of-working-and-rules.md", ("ways of working and rules",)),
    "7": ("2026-12-26-stage-7-files-and-docs.md", ()),
    "8": ("2026-12-26-stage-8-the-canvas.md", ()),
    "9a": ("2026-12-26-stage-9a-planning.md", ()),
    "9b": ("2026-12-26-stage-9b-automation-and-reports.md", ()),
    "9c": ("2026-12-26-stage-9c-code-review.md", ()),
    "9d": ("2026-12-26-stage-9d-customers-and-requests.md", ()),
    "9e": ("2026-12-26-stage-9e-connections.md", ()),
    "9f": ("2026-12-26-stage-9f-people-and-security.md", ()),
    "9g": ("2026-12-27-stage-9g-at-the-same-time.md", ()),
    "9h": ("2026-12-29-stage-9h-the-rest-of-linear.md", ()),
    "9i": ("2026-12-29-stage-9i-what-other-apps-do-well.md", ()),
    "10": ("2026-12-26-stage-10-cloud-agents.md", ()),
    "11": ("2026-12-26-stage-11-the-workbench.md", ()),
    "12": ("2026-12-26-stage-12-chats.md", ()),
    "13": ("2026-12-27-stage-13-for-everybody.md", ()),
    "14": ("2026-12-29-stage-14-add-ons.md", ()),
    "15": ("2026-12-29-stage-15-windows.md", ()),
    "tools": ("2026-12-27-tools-and-skills.md", ("tools and skills", "plan for tools")),
    "keys": ("2026-12-27-api-keys-and-cloud-agents.md",
             ("plan for api keys", "plan for keys", "keys' plan")),
    "openrouter": ("2026-12-27-openrouter-and-other-services.md", ("openrouter",)),
    "programs": ("2026-12-27-more-ai-programs.md", ("more ai programs",)),
    "runs": ("2026-12-27-where-it-runs.md", ("where it runs",)),
    "saved": ("2026-12-27-where-work-is-saved.md", ("where work is saved",)),
    "finding": ("2026-12-27-finding-things.md", ("finding things",)),
    "guide": ("2026-12-29-the-guide.md", ("the guide",)),
    "watching": ("2026-12-29-watching-agents.md", ("watching agents",)),
    "needless": ("2027-01-01-needless-rules.md", ("needless rules",)),
}

# Files in the folder that have no tasks.
NO_TASKS = {"README.md", "done.md", "issues.md", "2026-12-28-one-page-several-plans.md",
            "2026-12-29-one-of-each.md"}

# Parts of plans that others wait for as a whole, and the task that ends each. A whole plan ends
# with the last task that one of its projects names above, but for these.
PARTS = {
    "6a": "6/7", "6b": "6/23", "6": "6/23", "7a": "7/13", "7b": "7/18", "7c": "7/20", "7": "7/13",
    "9d": "9d/10", "9d-1": "9d/10", "9d-2": "9d/17", "9f": "9f/13", "11a": "11/7", "11b": "11/14",
    "11c": "11/15", "11d": "11/20", "12a": "12/9", "12b": "12/16", "12": "12/16", "13": "13/16",
    "tools A": "tools/4", "tools B": "tools/13", "tools C": "tools/17", "tools D": "tools/19",
    "keys": "keys/10", "keys A": "keys/10", "keys B": "keys/17", "runs": "runs/9",
    "finding A": "finding/8", "finding B": "finding/12",
}

MARK = "bringplans"
# What somebody reads who wonders about that line.
ABOUT_THE_MARK = "For the script that brings the plans, so that it finds this issue again. Write below this line, not in it:"
LINES = 8  # At most so many lines of "Done means".
LONG = 300  # A longer line is one that nobody can say yes or no to.
ALL_TESTS = "All other tests that the plan names for this task pass, too."
ALL_STEPS = "All other steps of this task in the plan are done, too."
STATES = ("finished", "begun", "left out")


class Wrong(Exception):
    """Something that has to be mended before anything is added. The words say how."""


class No(Wrong):
    """`non` refused one thing. That needn't stop the others."""

    def __init__(self, words, error):
        super().__init__(words)
        self.stand_down = error.get("stand_down")  # Such as "likely_duplicate", or None.
        self.detail = error.get("detail") or {}

    def is_expected(self):
        """Somebody else has the issue, or has changed what the script read a moment ago."""
        return self.stand_down == "claimed" or "seen" in self.detail or "field" in self.detail


# ---- Reading a plan ----


class Task:
    """One task of a plan, as the plan has it."""

    def __init__(self, plan, number, heading, line):
        self.plan, self.number, self.line = plan, number, line
        self.heading = re.sub(r"\s*\*\([^*]*\)\*", "", heading).strip()
        self.body = []
        self.goal = ""

    @property
    def key(self):
        return f"{self.plan}/{self.number}"

    @property
    def text(self):
        return "\n".join(self.body)

    @property
    def shown(self):
        """The heading as the issue shows it."""
        heading = plain(self.heading).replace("`", "")
        return heading if heading.startswith('"') else f'"{heading}"'

    @property
    def needs_the_owner(self):
        """Whether a step that isn't ticked is the owner's. It is marked with "(owner", wherever that
        stands, or says in words that the owner's yes or word is needed."""
        text = re.sub(r"(?ms)^- \[x\] .*?(?=^- \[|\Z)", "", self.text)
        return bool(re.search(r"\(owner\b|\*The owner's yes,?\*|"
                              r"\b(?:get|by|then|wait for|begins with|on) the owner's (?:yes|word)\b", text, re.I))


def read_plan(plan, text):
    """The goal of a plan and its tasks, in their order."""
    goal, tasks, open_tasks, fenced = "", [], [], False
    for line, words in enumerate(text.split("\n"), 1):
        if words.lstrip().startswith("```"):
            fenced = not fenced
        heading = None if fenced else re.match(r"#{1,4} (.*)", words)
        if heading:
            several = re.match(r"Tasks ([\w, ]+): (.*)", heading[1])
            one = re.match(r"Task (\d+\w?): ?(.*)", heading[1])
            open_tasks = []
            if several:
                numbers = re.findall(r"\d+[a-z]?", several[1])
                open_tasks = [Task(plan, number, several[2], line) for number in numbers]
            elif one:
                open_tasks = [Task(plan, one[1], one[2], line)]
            tasks += open_tasks
            continue
        if not goal and words.startswith("**Goal:**"):
            goal = plain(words[len("**Goal:**"):])
        for task in open_tasks:
            task.body.append(words)
    return goal, tasks


def plain(words):
    """Words without the signs of Markdown."""
    words = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", words)
    words = re.sub(r"~~[^~]*~~|\*\*|(?<!\w)\*(?=\w)|(?<=[\w.)])\*(?!\w)", "", words)
    return " ".join(words.split())


def title_of(task):
    """The line under which the task is saved in git, without what stands before its colon. It
    says in plain words what the task brings. Else the heading."""
    text = task.text
    own = re.search(rf"\*\*Task {task.number}:.*", text)
    found = re.search(r'git commit -m "([^"]+)"', own[0] if own else text)
    words = re.sub(r"^[a-z, -]+: ", "", found[1]) if found else plain(task.heading)
    words = words.replace("`", "").strip().rstrip(".")
    return words[:1].upper() + words[1:]


# Names of tests leave the apostrophes and the capitals out.
SPELLED = {
    "arent": "aren't", "cant": "can't", "couldnt": "couldn't", "didnt": "didn't",
    "doesnt": "doesn't", "dont": "don't", "hasnt": "hasn't", "havent": "haven't", "isnt": "isn't",
    "wasnt": "wasn't", "werent": "weren't", "wont": "won't", "wouldnt": "wouldn't",
    "i": "I", "mac": "Mac", "macs": "Mac's", "github": "GitHub", "githubs": "GitHub's",
    "linear": "Linear", "linears": "Linear's",
}


def spelled(name):
    """The name of a test as words."""
    words = " ".join(SPELLED.get(word, word) for word in name.split("_") if word)
    return re.sub(r"\b(\d+[a-i]?|else)s\b", r"\1's", words)


def outside_brackets(words):
    """A list whose points end with a semicolon, but for one that stands in brackets."""
    pieces, depth = [""], 0
    for letter in words:
        depth += (letter in "([{") - (letter in ")]}")
        if letter == ";" and depth <= 0:
            pieces.append("")
        else:
            pieces[-1] += letter
    return pieces


def tests_of(text):
    """What the task's tests hold, one sentence for each: from their names, or from the list that
    says what they look at. And whether a name was left out, because it is too short to say much."""
    steps = [step for step in re.split(r"(?m)^- \[.\] |(?=\*\*Step \w+)|\*\*Commit|\*\*Task \w+:", text)
             if re.search(r"failing[\w ]*tests?\b", step, re.I)]
    names, listed, too_short = [], [], False
    for step in steps:
        step = re.sub(r"(?m)^ *\|.*$", "", step)
        step = step[re.search(r"failing[\w ]*tests?\b", step, re.I).end():]
        for name, call in re.findall(r"(?<![\w:./-])([a-z0-9]+(?:_[a-z0-9]+){2,})(\(\))?", step):
            if name not in names and (call or name.count("_") >= 3):
                names.append(name)
            too_short |= name not in names
        too_short |= bool(re.search(r"(?<![\w:./-])[a-z0-9]+_[a-z0-9]+(?:\(\)|`)", step))
        # Tests of the window have whole sentences for names.
        for block in re.findall(r"```.*?```", step, re.S):
            for line in block.split("\n"):
                listed += [clean(said) for said in re.findall(r'"([^"]{12,})"', re.sub(r"(?<!:)//.*", "", line))]
        words = step.split(":", 1)[-1]
        words = re.sub(r"```.*?```", " ", words, flags=re.S)
        words = re.sub(r"\b[a-z0-9]+(?:_[a-z0-9]+){3,}\b", lambda name: spelled(name[0]), words)
        listed += [clean(piece) for piece in outside_brackets(plain(words)) if len(piece.strip()) >= 12]
    if names and len(names) >= (max(3, 0.6 * len(listed)) if listed else 1):
        return [clean(spelled(name)) for name in names], too_short
    return listed, False


def steps_of(text):
    """What the steps say, one sentence for each, but for those that only save the work, and those
    that have their tick."""
    said = []
    text = re.sub(r"(?ms)^- \[x\] .*?(?=^- \[|\Z)", "", text)
    for step in re.split(r"(?=\*\*Step \w+)", text)[1:]:
        words = plain(re.sub(r"```.*?```|^\|.*$", " ", step, flags=re.S | re.M))
        begin = re.match(r"Step \w+ ?(?:\(([^)]*)\))?[:.]? ?", words)
        words = re.split(r"(?<=[.:]) (?=[A-Z\-`\"])", words[begin.end():])[0].rstrip(" -:")
        if len(words) > 12 and not re.match(r"(?:Commit|Run\b|Implement\b)", words):
            said.append(clean(f"The owner: {words}" if (begin[1] or "").startswith("owner") else words))
    return said


def clean(words):
    words = words.strip(" .;-").replace("`", "")
    words = re.sub(r'^"([^"]*)"$', r"\1", words)
    return words[:1].upper() + words[1:] + ("" if words.endswith("?") else ".")


def done_means(task):
    """At most eight lines: what the tests hold, or else what the steps ask for."""
    lines, too_short = tests_of(task.text)
    rest = ALL_TESTS if lines else ALL_STEPS
    lines = lines or steps_of(task.text)
    if len(lines) <= LINES and not too_short:
        return lines
    # Without a number, or one more test would look like another meaning of "done".
    return lines[:LINES - 1] + [rest]


# A number says nothing to somebody who has only the issue.
POINTER = re.compile(r"\b(?:decisions?|questions?|steps?|tasks?|stages?) \d+\w*|\(\d+[a-i]\)", re.I)


def wrong_with(line):
    """Why a line of "Done means" can't stay, or nothing. An agent can't change it later."""
    if len(line) > LONG:
        return f"has {len(line)} letters, and more than {LONG} can't be answered with yes or no"
    if line.rstrip(".").endswith("…"):
        return "ends in the middle"
    if POINTER.search(line):
        return f"points to \"{POINTER.search(line)[0]}\", which nobody finds in the issue. Say the thing itself"
    if line.count("(") != line.count(")") or line.count('"') % 2:
        return "has a bracket or a quote without its other half"
    return None


# ---- What a task waits for ----


def named_plan(words, plans):
    """The plan or the part that is called so, or nothing."""
    words = words.lower()
    for plan, (_, names) in FILES.items():
        if words in names:
            return plan
    return words if words in plans or words in PARTS else None


NAMES = "|".join(sorted((re.escape(name) for _, names in FILES.values() for name in names), key=len, reverse=True))
NUMBERS = r"\d+[a-z]?\b(?! ?(?:minutes|hours|days|seconds))"
LIST = rf"{NUMBERS}(?:(?:, and |, or |, | and | or | to ){NUMBERS}(?!'s))*"
WAITS = re.compile(
    rf"(?P<partly>\bfor (?:[\w-]+ ){{0,6}})?(?:"
    rf"(?P<before>[Pp]art (?P<letter_before>[A-D]) of (?:the )?)?"
    rf"(?:(?P<name>{NAMES})|\bstage (?P<stage>\d+[a-i]?)|\b(?P<code>\d+[a-i]?)(?='s)|\b(?P<bare>\d+[a-i]))"
    rf"\"?(?:'s)?(?:,? part (?P<letter>[A-D]))?"
    rf"(?:,? (?:its )?Tasks? (?P<theirs>{LIST}))?"
    rf"|\b(?P<its>its )?Tasks? (?P<listed>{LIST})(?: of (?:the )?(?:plan )?\"?(?:(?P<of_name>{NAMES})|stage (?P<of_stage>\d+[a-i]?)))?"
    rf"|(?P<loose>(?<![\w.]){LIST})"
    rf")", re.I)


def numbers_in(listed, there):
    """`2 to 4 and 6` as the numbers of tasks. What is in between goes by the order of the plan."""
    found = []
    for piece in re.split(r", and |, or |, | and | or ", listed):
        ends = piece.split(" to ")
        if len(ends) == 2 and all(end in there for end in ends):
            found += there[there.index(ends[0]):there.index(ends[1]) + 1]
        else:
            found += ends
    return found


def waits_in(task, words, plans):
    """Which tasks a line "Waits for" names, and what in it couldn't be read. A thing that waits
    "for" something else is only a part of the task, and holds nobody up."""
    words = re.sub(r"\*\*(?:Interfaces|Produces|Consumes|Files|Has to).*", "", words)
    words = re.sub(r"`[^`]*`", " ", plain(re.sub(r"`[^`]*`", " ", words)))
    while re.search(r"\([^()]*\)", words):
        words = re.sub(r"\([^()]*\)", " ", words)
    words = re.sub(r"\b(?:decisions?|questions?|[Ss]teps?) [\d, and]+\w?", " ", words)
    words = re.split(r"\. (?=[A-Z\"\d])|\.\s*$", " ".join(words.split()))[0]
    if re.match(r"nothing\b", words, re.I):
        return [], []
    mine = [one.number for one in plans[task.plan][1]]
    found, unread, before = [], [], None
    for ref in WAITS.finditer(words):
        listed = ref["theirs"] or ref["listed"] or ref["loose"]
        name = ref["name"] or ref["stage"] or ref["code"] or ref["bare"] or ref["of_name"] or ref["of_stage"]
        name = name or (before if ref["its"] else None)
        before = name or before
        if ref["partly"]:
            continue
        if ref["bare"] and not listed and ref["bare"] in mine:
            name, listed = None, ref["bare"]
        if not name:
            found += [task_or_part(task.plan, number, mine) for number in numbers_in(listed, mine)]
            continue
        plan = named_plan(name, plans)
        letter = ref["letter"] or ref["letter_before"]
        if plan and letter:
            plan = f"{plan} {letter.upper()}"
        if listed:
            plan = plan if plan in plans else (PARTS.get(plan) or "?/").split("/")[0]
            theirs = [one.number for one in plans[plan][1]] if plan in plans else []
            found += [task_or_part(plan, number, theirs) for number in numbers_in(listed, theirs)]
        else:
            end = PARTS.get(plan) or closing(plan)
            found += [end] if end else []
            unread += [] if end else [ref[0]]
    return found, unread


def task_or_part(plan, number, there):
    """In "Tasks 4 and 5, and 12b" the last one is no task of that plan, but a part of another."""
    return f"{plan}/{number}" if number in there else PARTS.get(number) or closing(number) or f"{plan}/{number}"


def closing(plan):
    ends = [f"{one[1]}/{one[3]}" for one in PROJECTS if one[1] == plan]
    return ends[-1] if ends else None


def waits_line(task):
    found = re.search(r"\*\*Waits for:?\*\*:?\s*(.*)|\*\*Needs:\*\*\s*(.*)", task.text)
    return (found[1] or found[2]) if found else None


# ---- The two lists beside the plans ----


def rows(text):
    """The rows of all tables whose first cell is the name of a task, each with its line."""
    for line, words in enumerate(text.split("\n"), 1):
        cells = [cell.strip() for cell in words.strip().strip("|").split("|")]
        if words.startswith("|") and re.fullmatch(r"[\w-]+/\d+[a-z]?", cells[0]):
            yield line, cells


def read_done(text):
    """`done.md`: the state of each task that isn't open, its pull requests and what is missing."""
    states = {}
    for line, cells in rows(text):
        if len(cells) != 4 or cells[1] not in STATES:
            raise Wrong(f"done.md, line {line}: a row is | task | state | pull requests | what is missing |, "
                        f"and the state is one of: {', '.join(STATES)}.")
        if cells[0] in states:
            raise Wrong(f"done.md, line {line}: {cells[0]} has two rows. Remove one.")
        states[cells[0]] = cells[1:]
    return states


class Said:
    """What `issues.md` says about one task."""

    def __init__(self):
        self.title, self.waits, self.lines, self.questions, self.purpose = "", None, [], [], ""


def read_issues(text):
    """`issues.md`: a table with titles and what a task waits for, and lists for the rest."""
    said, about = {}, None
    for line, cells in rows(text):
        if len(cells) != 3:
            raise Wrong(f"issues.md, line {line}: a row is | task | title | waits for |.")
        if cells[0] in said:
            raise Wrong(f"issues.md, line {line}: {cells[0]} has two rows. Remove one.")
        one = said[cells[0]] = Said()
        one.title = cells[1]
        if cells[2]:
            one.waits = [] if cells[2] == "nothing" else re.split(r",\s*", cells[2])  # "2/4 to 8" too
    for line, words in enumerate(text.split("\n"), 1):
        heading = re.fullmatch(r"### ([\w-]+/\d+[a-z]?)", words.strip())
        if heading:
            about = said.setdefault(heading[1], Said())
        entry = re.match(r"- (For|Done|Question|Choice|Pick|Because)(?: (\d+))?: (.+)", words)
        if words.startswith("#") and not heading:
            about = None
        if not entry or about is None:
            if entry:
                raise Wrong(f"issues.md, line {line}: this belongs under a heading such as ### 9e/7.")
            # Else a slip of the pen would give the answers of one question to the one before it.
            if about is not None and not heading and words.strip():
                raise Wrong(f"issues.md, line {line}: this can't be read. A line under a task begins with \"- For: \", "
                            "\"- Done: \", \"- Question 1: \", \"- Pick: \", \"- Choice: \" or \"- Because: \".")
            continue
        kind, number, value = entry[1], entry[2], entry[3].strip()
        if (kind == "Question") != bool(number):
            raise Wrong(f"issues.md, line {line}: each question has a number of its own in its task, such as "
                        "\"- Question 2: \", and nothing else has one.")
        if kind == "For":
            about.purpose = value
        elif kind == "Done":
            about.lines.append(value)
        elif kind == "Question":
            if any(one["number"] == number for one in about.questions):
                raise Wrong(f"issues.md, line {line}: there is a question {number} at this task already. A new one "
                            "gets a number that none had before.")
            about.questions.append({"number": number, "question": value, "choices": [], "pick": None, "because": None})
        elif not about.questions:
            raise Wrong(f"issues.md, line {line}: Put the question before its answers.")
        elif kind == "Choice":
            about.questions[-1]["choices"].append(value)
        elif kind == "Pick":
            about.questions[-1]["choices"].insert(0, value)
            about.questions[-1]["pick"] = value
        else:
            about.questions[-1]["because"] = value
    return said


# ---- All of it together ----


class Issue:
    """A task that isn't finished, as it stands on the board."""

    def __init__(self, task, project, title, lines, waits, questions, begun, purpose):
        self.task, self.project, self.title, self.lines = task, project, title, lines
        self.waits, self.questions, self.begun, self.purpose = waits, questions, begun, purpose

    @property
    def key(self):
        return self.task.key

    def text(self, goal):
        """The description above the line of the script."""
        file = FILES[self.task.plan][0]
        said = [self.purpose or f"A part of this: {goal}", "",
                f"How it is done stands in `{PLANS}/{file}`, Task {self.task.number} ({self.task.shown}), "
                f"line {self.task.line}, in the project \"{self.project}\". Its files, names and steps are "
                "there. Read it against today's code first."]
        if self.begun:
            pulls, missing = self.begun
            said += ["", f"It is begun{f' ({pulls})' if pulls else ''}. Still missing: {missing}"]
        if self.questions:
            # Also for a question that isn't asked yet, or somebody could begin without the answer.
            said += ["", "The owner decides first, so don't begin without an answer:"]
            said += [f"- {question['question']}" for question in self.questions]
            said += ["If nobody has asked that here yet, this does: `scripts/bring-plans.py --do --in-turn`"]
        return "\n".join(said)


# What the text of an issue says of its task: the heading and the project of then.
SHOWN = re.compile(r', Task \w+ \((".*)\), line \d+, in the project "([^"\n]+)"\.')


# As in crates/core/src/duplicates.rs, which decides it when an issue is filed.
COMMON = set("a an the and or but of to in on at by for from with as into onto over is are was were be been being "
             "it its this that these those so than then there".split())


def telling(title):
    """The words of a title that say something."""
    words = set(re.findall(r"\w+", title.lower()))
    return words - COMMON or words


def same_work(mine, theirs):
    """Whether two titles share so many words that they are taken for the same work."""
    def has_a_number(words):
        return any(re.search(r"\d", word) for word in words)
    if has_a_number(mine - theirs) and has_a_number(theirs - mine):
        return False
    shared = len(mine & theirs)
    return shared / len(mine | theirs) >= (0.6 if shared in (len(mine), len(theirs)) else 0.75)


class Everything:
    def __init__(self, folder):
        folder = Path(folder)
        self.problems, self.notes = [], []
        self.plans = {}
        for plan, (file, _) in FILES.items():
            if not (folder / file).is_file():
                raise Wrong(f"The plan {file} is missing. If it was renamed, update FILES in this script.")
            self.plans[plan] = read_plan(plan, (folder / file).read_text(encoding="utf-8"))
        known = {file for file, _ in FILES.values()} | NO_TASKS
        for path in sorted(folder.glob("*.md")):
            if path.name not in known:
                self.problems.append(f"{path.name} isn't assigned to a project. Add it to FILES and PROJECTS in "
                                     "scripts/bring-plans.py, or to NO_TASKS if it has no tasks.")
        self.done = read_done((folder / "done.md").read_text(encoding="utf-8"))
        self.said = read_issues((folder / "issues.md").read_text(encoding="utf-8"))
        self.tasks = {}
        for task in (task for _, tasks in self.plans.values() for task in tasks):
            first = self.tasks.setdefault(task.key, task)
            if first is not task:
                self.problems.append(f"{FILES[task.plan][0]}, line {task.line}: there is a Task {task.number} already, "
                                     f"in line {first.line}. Give the newer one a letter, such as {task.number}b.")
        self.goals = {}
        self.where = self.places()
        self.names_are_there()
        self.issues = {}
        for key, task in self.tasks.items():
            if self.done.get(key, [""])[0] not in ("finished", "left out") and key in self.where:
                self.issues[key] = self.issue(task)
        self.no_circles()
        self.different_titles()

    def places(self):
        """Which project each task is in."""
        where = {}
        for name, plan, tasks, closes, goal in PROJECTS:
            self.goals[name] = goal or self.plans[plan][0]
            there = [task.number for task in self.plans[plan][1]]
            first, last = tasks.split("-")
            for number in (first, last, closes):
                if number not in there:
                    raise Wrong(f"The project \"{name}\" names Task {number}, and {FILES[plan][0]} has none. "
                                "Change PROJECTS in this script.")
            for number in there[there.index(first):there.index(last) + 1]:
                where[f"{plan}/{number}"] = name
        for key, task in self.tasks.items():
            if key not in where:
                self.problems.append(f"{FILES[task.plan][0]}, line {task.line}: Task {task.number} is in no "
                                     "project. Change the first or last task in PROJECTS in scripts/bring-plans.py.")
        return where

    def names_are_there(self):
        for file, keys in (("done.md", self.done), ("issues.md", self.said)):
            for key in keys:
                if key not in self.tasks:
                    self.problems.append(f"{file} names {key}, and there is no such task. Take the line out, or "
                                         "give it the number that the plan has now.")

    def issue(self, task):
        said = self.said.get(task.key, Said())
        waits, unread = said.waits, []
        line = waits_line(task)
        waits = waits and [key for some in waits for key in self.between(some)]
        if waits is None and line is not None:
            waits, unread = waits_in(task, line, self.plans)
        if waits is None:
            self.notes.append(f"{FILES[task.plan][0]}, line {task.line}: Task {task.number} doesn't say what it "
                              "waits for. It is taken to wait for nothing.")
        for words in unread:
            self.problems.append(f"{FILES[task.plan][0]}, Task {task.number}: \"{words}\" in \"Waits for\" "
                                 f"can't be read. Say it in the row {task.key} of issues.md.")
        found = []
        for key in waits or []:
            if key not in self.tasks:
                self.problems.append(f"Task {task.number} of {FILES[task.plan][0]} waits for {key}, and there is "
                                     f"no such task. Mend the plan, or the row {task.key} of issues.md.")
            elif key != task.key and key not in found:
                found.append(key)
        state = self.done.get(task.key)
        begun = (state[1], state[2]) if state else None
        lines = said.lines or done_means(task)
        where = f"{FILES[task.plan][0]}, line {task.line}: \"Done means\" of Task {task.number}"
        by_hand = f"Write its lines with \"- Done: …\" under ### {task.key} in issues.md."
        # "The owner can …" says what the window does, and not what the owner did.
        if task.needs_the_owner and not any(re.match(r"The owner (?:has|went)\b", line) for line in lines):
            self.problems.append(f"{where} doesn't say what only the owner can do there. {by_hand} The owner's "
                                 "begins with \"The owner has\".")
        if begun and not said.lines:
            self.problems.append(f"{where} doesn't say what is still missing, and the task is begun. {by_hand}")
        for one in lines:
            why = wrong_with(one)
            if why:
                self.problems.append(f"{where}: \"{one[:80]}\" {why}. {by_hand}")
        if not lines:
            self.problems.append(f"{FILES[task.plan][0]}, line {task.line}: nothing says when Task {task.number} "
                                 f"is done. Add lines with \"- Done: …\" under ### {task.key} in issues.md.")
        return Issue(task, self.where[task.key], said.title or title_of(task), lines, found, said.questions,
                     begun, said.purpose)

    def between(self, words):
        """`9h/2 to 37` as the tasks between the two, in the order of the plan."""
        ends = re.fullmatch(r"([\w-]+)/(\w+) to (\w+)", words)
        if not ends or ends[1] not in self.plans:
            return [words]
        there = [task.number for task in self.plans[ends[1]][1]]
        return [f"{ends[1]}/{number}" for number in numbers_in(f"{ends[2]} to {ends[3]}", there)]

    def no_circles(self):
        """Puts the issues in an order in which each comes after what it waits for."""
        order, on_the_way = {}, []

        def go(key):
            if key in order:
                return
            if key in on_the_way:
                circle = on_the_way[on_the_way.index(key):] + [key]
                named = [f"{FILES[self.tasks[one].plan][0]}, line {self.tasks[one].line} (Task "
                         f"{self.tasks[one].number})" for one in circle]
                raise Wrong("Circular dependency between these tasks:\n  " + "\n  waits for ".join(named))
            on_the_way.append(key)
            for before in self.issues[key].waits:
                if before in self.issues:
                    go(before)
            on_the_way.pop()
            order[key] = self.issues[key]

        for key in self.issues:
            go(key)
        self.issues = order

    def different_titles(self):
        """Nonlinear refuses an issue whose title is close to that of another."""
        titles = [(key, telling(issue.title)) for key, issue in self.issues.items()]
        for place, (key, words) in enumerate(titles):
            for other, theirs in titles[:place]:
                if same_work(words, theirs):
                    self.problems.append(f"{other} and {key} have titles that Nonlinear takes for the same work: "
                                         f"\"{self.issues[other].title}\" and \"{self.issues[key].title}\". Give one "
                                         "of them another in issues.md.")

    def text(self, issue):
        return issue.text(self.goals[issue.project])


# ---- What stands at the end of a description ----


def short(*words):
    return hashlib.sha256("\0".join(words).encode()).hexdigest()[:8]


def number_of_text(title, text):
    """The same for the same words, wherever the task stands in its plan by now."""
    return short(title.strip(), re.sub(r", line \d+", "", text).strip())


def with_mark(key, title, text, rest):
    return f"{text}\n\n{ABOUT_THE_MARK} {MARK} {key.replace('/', ' ')} {number_of_text(title, text)} {rest}"


MARKED = re.compile(rf"{MARK} ([\w-]+) (\d+[a-z]?) ([0-9a-f]{{8}}) ([0-9a-f]{{8}})")


# At the end of a question's reason. The issue says which task it is, so the number is enough.
ASKED = re.compile(rf"{MARK} question (\d+)\b")


def was_asked(question, asks):
    """Whether a question is among those of its issue, however it is worded by now."""
    for one in asks:
        marked = ASKED.search(one["reason"] or "")
        # Without a mark an agent asked it by itself, and only the very same words are the same.
        if marked and marked[1] == question["number"] or not marked and one["question"] == question["question"]:
            return True
    return False


def halves(description):
    """What stands above the script's line, and all that somebody wrote behind it."""
    marked = MARKED.search(description)
    if not marked:
        return description, ""
    begins = description.rfind("\n", 0, marked.start()) + 1
    return description[:begins].rstrip("\n"), description[marked.end():]


# ---- The board ----


class Board:
    """Nonlinear, as `non` shows it."""

    def __init__(self, program):
        self.program = program

    def ask(self, *words):
        try:
            answer = subprocess.run([self.program, "--json", *words], capture_output=True, text=True,
                                    stdin=subprocess.DEVNULL, check=False)
        except OSError as error:
            raise Wrong(f"`{self.program}` can't be started: {error}. Specify its path with --non.") from None
        try:
            document = json.loads(answer.stdout)
        except ValueError:
            raise Wrong(f"`non {words[0]}` gave an answer that can't be read: "
                        f"{(answer.stderr or answer.stdout).strip()[:500]}") from None
        if document.get("more"):
            raise Wrong(f"`non {words[0]}` didn't show everything, so nobody can tell what is there already. "
                        "Nothing more was done.")
        # What the agent hasn't heard yet, such as an answer to its question. It counts as heard now,
        # so it must not get lost here.
        if document.get("notice"):
            print(f"for {os.environ.get('NONLINEAR_AGENT')}: {document['notice']['line']}", flush=True)
        if answer.returncode != 0:
            error = document["error"]
            raise No(f"`non {words[0]}` said no: {error['message']}", error)
        return document["ok"]

    def projects(self, names, team):
        """The number and the team of each project, by its exact name."""
        self.there = there = {}
        for one in self.ask("projects"):
            if team is None or one["team"] == team:
                there.setdefault(one["name"], []).append(one)
        missing = [name for name in names if name not in there]
        if missing:
            raise Wrong("Nothing was added. Only the owner can create these missing projects: "
                        "\"Add a project\" in the window takes the whole list that --projects prints.\n  " + "\n  ".join(missing))
        # Also those that aren't brought now: what is brought can wait for an issue of theirs.
        teams = {name: {one["team"] for one in there.get(name, [])} for name, *_ in PROJECTS}
        several = [name for name in teams if len(teams[name]) > 1]
        if several:
            both = ", ".join(sorted(teams[several[0]]))
            raise Wrong(f"There are projects called \"{several[0]}\" in several teams: {both}. Say which team with "
                        "--team.")
        for name in names:
            if len(there[name]) > 1:
                raise Wrong(f"There are {len(there[name])} projects called \"{name}\" in one team. Give one of "
                            "them another name.")
        return {name: there[name][0] for name in names}

    def brought(self, team):
        """What was brought before: the ID of each issue and its two numbers, by its task. Also
        what is finished by now, but nothing that is in the trash. With a team, only from there."""
        found = {}
        for hit in self.ask("search", "--limit=0", MARK):
            if hit["kind"] != "issue" or team is not None and hit["id"].rpartition("-")[0] != team:
                continue
            marked = MARKED.search(hit["snippet"])
            if not marked:
                marked = MARKED.search(self.ask("view", hit["id"])["description"])
            if not marked:
                continue
            key = f"{marked[1]}/{marked[2]}"
            if key in found:
                raise Wrong(f"{found[key][0]} and {hit['id']} both stand for the task {key}. Put one of them in "
                            "the trash, then run this again. If the owner took one out of the trash: its line "
                            "\"left out\" in done.md keeps a second one from coming.")
            found[key] = (hit["id"], marked[3], marked[4])
        return found


OVER = ("done", "canceled", "duplicate")  # The kinds of status in which an issue is finished.


class Bringing:
    """Compares the plans with the board, and makes the one like the other."""

    def __init__(self, all_of_it, board, names, team, really, asks="all"):
        self.all, self.board, self.really, self.asks = all_of_it, board, really, asks
        self.projects = board.projects(names, team)
        self.ids = board.brought(team)
        self.missing = set()  # Tasks that this run couldn't add, and what waits for them.
        self.refused = []
        self.open = {}
        self.issues = [issue for issue in all_of_it.issues.values() if issue.project in names]
        self.did = {"new": 0, "changed": 0, "asked": 0}

    def say(self, words):
        print(words, flush=True)

    def rest(self, issue):
        """A number for "Done means" and for what it waits for, as far as that has an issue."""
        # By the issue and not by the task: one that comes again after the trash is another issue.
        waits = sorted(self.ids[key][0] for key in issue.waits if key in self.ids)
        waits += sorted(f"without {key}" for key in issue.waits if key in self.missing)
        return short(*issue.lines, "waits for", *waits)

    def described(self, issue):
        return with_mark(issue.key, issue.title, self.all.text(issue), self.rest(issue))

    def run(self):
        before = [issue for issue in self.issues if issue.key in self.ids]
        try:
            self.bring(before)
        except Wrong:
            self.say("\nIt stopped before its end. What was done until then stays, and the next run goes on from "
                     "there.")
            self.count(before)
            raise
        self.count(before)
        if self.refused:
            raise Wrong(f"This isn't complete. Nonlinear refused to change {', '.join(self.refused)}, for the reasons "
                        "above. All else was done. Mend that, then run this again.")

    def count(self, before):
        did = self.did
        done = "" if self.really else " would be"
        self.say(f"\n{did['new']} issues{done or ' were'} added, {did['changed']}{done} changed, "
                 f"{did['asked']} questions{done} asked. {len(before)} were there before."
                 + (f" {len(self.missing)} couldn't be added yet: {', '.join(sorted(self.missing))}." if self.missing
                    else ""))

    def bring(self, before):
        self.elsewhere(before)
        traded = {issue.key: self.traded(issue) for issue in before}
        traded = {key: shown for key, shown in traded.items() if shown}
        for issue in self.issues:
            if issue.key in self.ids:
                continue
            # Without the link, somebody would be offered work that can't begin yet.
            waits = [key for key in issue.waits if key in self.missing]
            if (issue.task.plan, issue.task.shown) in [(key.split("/")[0], shown) for key, shown in traded.items()]:
                self.missing.add(issue.key)
                self.say(f"look     {issue.key} wasn't added, because an issue with its words is there already, "
                         "under another number.")
            elif waits:
                self.missing.add(issue.key)
                self.say(f"look     {issue.key} wasn't added, because it waits for {' and '.join(waits)}, which "
                         "couldn't be added. Once that is settled, the next run adds both.")
            else:
                self.make(issue)
        # Only now, because what is new can be what an older one waits for.
        for issue in before:
            if issue.key not in traded:
                self.compare(issue)
        for issue in self.all.issues.values():
            if issue.project not in self.projects and issue.key in self.ids:
                self.link(issue)

    def elsewhere(self, before):
        """Says which issues somebody has moved to another team than that of their project."""
        for issue in before:
            identity = self.ids[issue.key][0]
            if identity.rpartition("-")[0] != self.projects[issue.project]["team"]:
                self.say(f"look     {identity} is in another team than its project. It stands for {issue.key} there, "
                         "so nothing was added twice.")

    def traded(self, issue):
        """The heading that the issue was brought with, if that belongs to another task by now."""
        identity, text_then, _ = self.ids[issue.key]
        if number_of_text(issue.title, self.all.text(issue)) == text_then:
            return None
        view = self.board.ask("view", identity)
        above, _ = halves(view["description"])
        said = SHOWN.search(above)
        if view["status_kind"] in OVER or not said or said[1] == issue.task.shown:
            return None
        others = [task for task in self.all.plans[issue.task.plan][1]
                  if task.key != issue.key and task.shown == said[1]]
        rewritten = not alike(said[1], issue.task.shown, 0.5) and not alike(view["title"], issue.title, 0.5)
        if not others and not rewritten:
            return None
        whose = f"has these words as Task {others[0].number} now" if others else "has these words nowhere now"
        self.say(f"look     {identity} was brought for Task {issue.task.number}, {said[1]}. The plan "
                 f"{whose}, and Task {issue.task.number} is {issue.task.shown}. So nothing was changed there. A "
                 "number is never given to another task: put the old numbers back in the plan. If the new ones "
                 f"have to stay, write the right one behind \"{MARK}\" in that issue.")
        return said[1]

    def make(self, issue):
        waits = [self.ids[key][0] for key in issue.waits if key in self.ids]
        project = self.projects[issue.project]
        # Of a project that isn't brought now. The run that brings it links it.
        later = [key for key in issue.waits if key in self.all.issues and key not in self.ids]
        later = f"  Not linked yet, because it isn't there: {', '.join(later)}" if later else ""
        if not self.really:
            self.ids[issue.key] = (issue.key, "", "")
            self.say(f"new      {issue.key}  {issue.title}{later}")
        else:
            words = ["create", f"--team={project['team']}", f"--project={project['id']}",
                     f"--desc={self.described(issue)}"]
            words += [f"--blocked-by={one}" for one in waits]
            words += [f"--done-means={line}" for line in issue.lines]
            try:
                identity = self.board.ask(*words, "--", issue.title)
            except No as no:
                # Somebody has filed the same by hand. Anything else goes for all.
                if no.stand_down != "likely_duplicate":
                    raise
                self.missing.add(issue.key)
                # The first number is that of today's text, so that only a later change is told.
                text = number_of_text(issue.title, self.all.text(issue))
                mark = f"{MARK} {issue.key.replace('/', ' ')} {text} {'0' * 8}"
                self.say(f"look     {issue.key} wasn't added. {no}\n         If that one is the same work, whoever "
                         f"filed it or the owner writes this at the end of its description: {mark}\n         If it "
                         f"is other work, give {issue.key} another title in issues.md. Then run this again.")
                return
            self.ids[issue.key] = (identity, "", "")
            self.say(f"new      {identity}  {issue.title}  ({issue.key}){later}")
        self.open[self.ids[issue.key][0]] = True
        self.did["new"] += 1
        for question in issue.questions if self.is_time(issue) else []:
            self.question(issue, question)

    def is_time(self, issue, view=None):
        """Whether the owner is asked now what this issue needs."""
        if self.asks != "in turn":
            return self.asks == "all"
        # By the plan and not only by the links: one that was added a moment ago isn't in the view.
        waits = [key for key in issue.waits if key in self.all.issues]
        if any(key not in self.ids or self.is_open(self.ids[key][0]) for key in waits):
            return False
        return not (view and view["blocked_by"])

    def is_open(self, identity):
        """Whether an issue isn't finished. What this run made, or would make, isn't."""
        if identity not in self.open:
            self.open[identity] = self.board.ask("view", identity)["status_kind"] not in OVER
        return self.open[identity]

    def question(self, issue, question):
        if self.really:
            because = f"{question['because'] or ''}\n\n(For the script: {MARK} question {question['number']})".strip()
            words = ["ask"] + [f"--choice={choice}" for choice in question["choices"]]
            words += [f"--pick={question['pick']}"] if question["pick"] else []
            self.board.ask(*words, f"--reason={because}", "--", self.ids[issue.key][0], question["question"])
        self.did["asked"] += 1
        self.say(f"  asked  {question['question']}")

    def link(self, issue):
        """An issue of a project that isn't brought now can wait for one that is here by now. Nothing
        else is changed there. Its own next run finds the link, and writes the rest down."""
        identity, _, rest_then = self.ids[issue.key]
        waits = {self.ids[key][0]: key for key in issue.waits if key in self.ids}
        # Not only for what is new: a link that was refused is tried again.
        if not waits or self.rest(issue) == rest_then:
            return
        view = self.board.ask("view", identity)
        linked = {one["issue"] for one in view["links"] if one["kind"] == "blocked_by"} | set(view["blocked_by"])
        added = [one for one in waits if one not in linked]
        if view["status_kind"] not in OVER and added:
            self.edit(issue, view, [f"--blocked-by={one}" for one in added], [f"waits for {one} now" for one in added])

    def edit(self, issue, view, words, what):
        """Sends one change, and says what became of it."""
        identity = self.ids[issue.key][0]
        if self.really:
            try:
                self.board.ask("edit", *words, identity)
            except No as no:
                self.say(f"look     {identity} stays as it is for now. {no}")
                # While it waits for a check, nobody may change what was asked for.
                if not no.is_expected() and view["status_kind"] != "needs_check":
                    self.refused.append(identity)
                    self.say(f"         By the plan it {' and '.join(what)}. That is for the owner, or "
                             "for whoever has the issue.")
                return
        self.did["changed"] += 1
        self.say(f"changed  {identity}  {' and '.join(what)}  ({issue.key})")

    def compare(self, issue):
        identity, text_then, rest_then = self.ids[issue.key]
        text = self.all.text(issue)
        rest = self.rest(issue)
        same = (number_of_text(issue.title, text), rest) == (text_then, rest_then)
        if same and (not issue.questions or self.asks == "none"):
            return
        view = self.board.ask("view", identity)
        if view["status_kind"] in OVER:
            return  # It is over, whatever the plan says since.
        for question in issue.questions:
            if not was_asked(question, view["asks"]) and self.is_time(issue, view):
                self.question(issue, question)
        if same:
            return
        words = []
        linked = {one["issue"] for one in view["links"] if one["kind"] == "blocked_by"} | set(view["blocked_by"])
        waits = {self.ids[key][0]: key for key in issue.waits if key in self.ids}
        words += [f"--blocked-by={one}" for one in waits if one not in linked]
        added = [one for one in waits if one not in linked]
        lacks = [key for key in issue.waits if key in self.missing]
        differs = bool(lacks)
        if lacks:
            self.say(f"look     {identity} waits for {' and '.join(lacks)} too, which couldn't be added. So that isn't "
                     "linked yet.")
        ours = {one[0]: key for key, one in self.ids.items()}
        for one in sorted(linked - set(waits)):
            if one in ours:
                differs = True
                self.say(f"look     {identity} waits for {one}, and the plan doesn't say so any more. If it is "
                         f"over: non edit {identity} --no-blocked-by {one}")
        if [line["text"] for line in view["done_means"]] != issue.lines:
            differs = True
            self.say(f"look     {identity} has other lines under \"Done means\" than the plan. Only the owner can "
                     "change them. The plan says now:\n" + "\n".join(f"           {line}" for line in issue.lines))
        above, below = halves(view["description"])
        untouched = number_of_text(view["title"], above) == text_then
        # As long as only a person can mend it, the old number stays, so that the next run says it again.
        described = with_mark(issue.key, issue.title, text, rest_then if differs else rest) + below
        if not untouched:
            if number_of_text(issue.title, text) != text_then:
                self.say(f"look     {identity} was edited, so its text was kept. The plan now says: "
                         f"{issue.title}, in the project \"{issue.project}\"")
        elif (view["title"], view["description"]) != (issue.title, described):
            words += [f"--seen={view['seen']}", f"--title={issue.title}", f"--desc={described}"]
        said = SHOWN.search(above)
        goes = None
        if untouched and said and said[2] != issue.project:
            # Where the script had put it. If it stands elsewhere, somebody has moved it.
            stood = [one["id"] for one in self.board.there.get(said[2], [])]
            if view["project"] in stood:
                goes = self.projects[issue.project]
                words.append(f"--project={goes['id']}")
        if not words:
            return
        what = [f"waits for {one} now" for one in added]
        what += ["has the plan's text of today"] if any(word.startswith("--desc") for word in words) else []
        what += [f"goes to the project \"{issue.project}\""] if goes else []
        self.edit(issue, view, words, what)


def alike(one, other, share):
    """Whether one is only worded better than the other."""
    return difflib.SequenceMatcher(None, one.lower(), other.lower()).ratio() > share


# ---- Printing ----


def print_projects(all_of_it, names):
    for name in names:
        here = [issue for issue in all_of_it.issues.values() if issue.project == name]
        if here:
            # The page shows a goal as it is written, so marks of Markdown would stay in it.
            print(f"{name}\n{all_of_it.goals[name].replace(chr(96), '')}\n")


def print_issue(all_of_it, issue):
    print(f"[{issue.key}] {issue.title}")
    print(f"  Project: {issue.project}")
    for line in all_of_it.text(issue).split("\n"):
        print(f"  {line}".rstrip())
    print("  Done means:")
    for line in issue.lines:
        print(f"    - {line}")
    waits = [key for key in issue.waits if key in all_of_it.issues]
    for key in waits:
        print(f"  Blocked by: [{key}] {all_of_it.issues[key].title}")
    for question in issue.questions:
        print(f"  Question for the owner: {question['question']}")
        for choice in question["choices"]:
            print(f"    - {choice}{' (recommended)' if choice == question['pick'] else ''}")
        if question["because"]:
            print(f"    Because: {question['because']}")
    print()


def main(given):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    what = parser.add_mutually_exclusive_group()
    what.add_argument("--projects", action="store_true")
    what.add_argument("--check", action="store_true")
    what.add_argument("--look", action="store_true")
    what.add_argument("--do", action="store_true")
    parser.add_argument("--only", action="append", metavar="NAME")
    asks = parser.add_mutually_exclusive_group()
    asks.add_argument("--no-questions", action="store_const", const="none", dest="asks", default="all")
    asks.add_argument("--in-turn", action="store_const", const="in turn", dest="asks")
    parser.add_argument("--team", metavar="PREFIX")
    parser.add_argument("--non", default="non", metavar="PATH")
    parser.add_argument("--plans", default=str(HERE / PLANS), metavar="FOLDER")
    asked = parser.parse_args(given)
    try:
        all_of_it = Everything(asked.plans)
        names = [one[0] for one in PROJECTS]
        for name in asked.only or []:
            if name not in names:
                raise Wrong(f"Unknown project \"{name}\". Use --projects to list projects.")
        with_issues = {issue.project for issue in all_of_it.issues.values()}
        names = [name for name in names if name in with_issues and (not asked.only or name in asked.only)]
        if asked.projects:
            print_projects(all_of_it, names)
        elif asked.look or asked.do:
            if all_of_it.problems:
                raise Wrong("Fix these problems first. Nothing was added.\n  " + "\n  ".join(all_of_it.problems))
            if asked.do and not os.environ.get("NONLINEAR_AGENT"):
                raise Wrong("Set NONLINEAR_AGENT to the name of the crew member filing the issues. The agent must be "
                            "on shift. Nothing was added.")
            Bringing(all_of_it, Board(asked.non), names, asked.team, asked.do, asked.asks).run()
            return 0
        elif not asked.check:
            for issue in all_of_it.issues.values():
                if issue.project in names:
                    print_issue(all_of_it, issue)
        states = [one[0] for one in all_of_it.done.values()]
        print(f"{len(all_of_it.tasks)} tasks: {states.count('finished')} finished, {states.count('begun')} begun, "
              f"{len(all_of_it.issues) - states.count('begun')} open, {states.count('left out')} left out.",
              file=sys.stderr)
        for note in all_of_it.notes:
            print(f"note: {note}", file=sys.stderr)
        for problem in all_of_it.problems:
            print(f"wrong: {problem}", file=sys.stderr)
        return 1 if all_of_it.problems else 0
    except Wrong as wrong:
        print(wrong, file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
