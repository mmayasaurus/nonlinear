#!/usr/bin/env python3
"""Tests how bring-plans.py reads the plans: made-up ones, and at the end those that are there.
No server and no `non`. The run against a real server is crates/proof/tests/own_plans.rs."""

import contextlib
import importlib.util
import io
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("bring_plans", HERE / "bring-plans.py")
bring = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bring)

FIRST = """# One plan

**Goal:** Somebody can do **one** thing, as [the design](design.md) says.

## What can run side by side

### Task 1: Core: the ground

- [ ] **Step 1: Write the failing tests:**
```rust
a_cup_is_kept()            // also after a restart
nobody_can_lose_it()
it_isnt_there_twice()
```
- [ ] **Step 2: Implement. Step 3: Commit.** `git commit -m "core: keep each cup"`

### Task 2: Web: the page *(second half)*
**Waits for:** Task 1, and 12a.

- [ ] **Step 1: Write the failing tests:** a cup shows within a second (not later; not sooner); it can be washed; it goes away with `Esc`.
- [ ] **Step 2: Commit.** `git commit -m "web: show the cups"`

```
### Task 9: this one only looks like a task
```

### Task 2b: Prove it
- [ ] **Step 1: A person drinks from it.** Then more.
- [ ] **Step 2 (owner):** Say yes to it.
- [ ] **Step 3: Commit.** `git commit -m "docs: record what the cups proved"`
"""

SECOND = """# Another plan

**Goal:** Tea.

### Tasks 1 and 2: Green, black
- [ ] **Step 1: Write the failing tests:** it is hot; it isn't bitter; it is there in time.

**Task 1: Green.** `git commit -m "Green tea: brew it"`
**Task 2: Black.** `git commit -m "Black tea: brew it"`
"""

DONE = "| 1b/1 | finished | #3 | |\n"
ISSUES = """
| 1b/2b | Prove that a cup holds | 1b/2 |
| 2/1 | | nothing |
| 2/2 | | 2/1, 1b/1 to 2b |

### 1b/2b
- For: Nobody burns their hand.
- Done: A person drank from it.
- Done: The owner has said yes to it.
- Question 1: Which color has the cup?
- Pick: Blue
- Choice: Red
- Because: It is there already.
"""

MADE_UP = {
    "FILES": {"1b": ("first.md", ()), "2": ("second.md", ()), "12": ("third.md", ())},
    "PROJECTS": [("Cups", "1b", "1-2b", "2b", ""), ("Tea", "2", "1-2", "2", "Hot tea."),
                 ("Talk", "12", "1-1", "1", "")],
    "PARTS": {"12a": "12/1"},
}
THIRD = "**Goal:** Talk.\n### Task 1: Talk\n**Waits for:** nothing\n- [ ] **Step 1:** Somebody says a word to somebody.\n"


class Reading(unittest.TestCase):
    def setUp(self):
        patched = mock.patch.multiple(bring, **MADE_UP)
        patched.start()
        self.addCleanup(patched.stop)
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)

    def read(self, first=FIRST, second=SECOND, third=THIRD, done=DONE, issues=ISSUES, **more):
        files = {"first": first, "second": second, "third": third, "done": done, "issues": issues, **more}
        for name, text in files.items():
            (self.folder / f"{name}.md").write_text(text, encoding="utf-8")
        return bring.Everything(self.folder)

    def test_a_finished_task_is_no_issue_and_the_rest_is_in_order(self):
        read = self.read()
        self.assertEqual(read.problems, [])
        self.assertEqual(list(read.issues), ["12/1", "1b/2", "1b/2b", "2/1", "2/2"])
        self.assertEqual(read.issues["1b/2"].project, "Cups")
        self.assertEqual(read.goals["Cups"], "Somebody can do one thing, as the design says.")

    def test_a_title_comes_from_the_commit_and_a_better_one_from_the_list(self):
        issues = self.read().issues
        self.assertEqual(issues["1b/2"].title, "Show the cups")
        self.assertEqual(issues["1b/2b"].title, "Prove that a cup holds")
        self.assertEqual(issues["2/2"].title, "Black tea: brew it")

    def test_done_means_comes_from_the_names_of_tests(self):
        task = self.read().tasks["1b/1"]
        self.assertEqual(bring.done_means(task),
                         ["A cup is kept.", "Nobody can lose it.", "It isn't there twice."])

    def test_done_means_comes_from_what_tests_look_at_and_a_bracket_stays_whole(self):
        self.assertEqual(self.read().issues["1b/2"].lines,
                         ["A cup shows within a second (not later; not sooner).", "It can be washed.",
                          "It goes away with Esc."])

    def test_names_of_tests_read_like_sentences(self):
        for name, words in (("stage_3s_pause_isnt_ended", "stage 3's pause isn't ended"),
                            ("somebody_elses_cup_stays", "somebody else's cup stays"),
                            ("ten_cups_on_a_mac", "ten cups on a Mac")):
            self.assertEqual(bring.spelled(name), words)
        self.assertEqual(bring.clean('"in Safari it only explains"'), "In Safari it only explains.")
        self.assertEqual(bring.clean('"No" ends it, and "Yes" too'), '"No" ends it, and "Yes" too.')

    def test_without_tests_done_means_comes_from_the_steps_but_for_the_commit(self):
        self.assertEqual(bring.done_means(self.read().tasks["1b/2b"]),
                         ["A person drinks from it.", "The owner: Say yes to it."])

    def test_a_step_with_its_tick_and_a_table_are_no_line(self):
        ticked = FIRST.replace("- [ ] **Step 1: A person", "- [x] **Step 1: A person")
        self.assertEqual(bring.done_means(self.read(first=ticked).tasks["1b/2b"]), ["The owner: Say yes to it."])
        table = FIRST.replace("not later; not sooner).", "not later; not sooner).\n| a table; with rows | and more |\n")
        self.assertNotIn("table", " ".join(self.read(first=table).issues["1b/2"].lines))

    def test_more_than_eight_lines_become_eight_that_dont_change_with_one_more(self):
        listed = "; ".join(f"the cup number {number} is there" for number in range(12))
        many = FIRST.replace("it can be washed", listed)
        lines = self.read(first=many).issues["1b/2"].lines
        self.assertEqual(len(lines), 8)
        more = self.read(first=many.replace(listed, listed + "; one more cup is there")).issues["1b/2"].lines
        self.assertEqual(lines, more)

    def test_a_test_whose_name_says_too_little_isnt_lost(self):
        short = FIRST.replace("nobody_can_lose_it()", "stays_forgotten()   // and `cups_stay`")
        self.assertEqual(bring.done_means(self.read(first=short).tasks["1b/1"]),
                         ["A cup is kept.", "It isn't there twice.", bring.ALL_TESTS])
        named = FIRST.replace("nobody_can_lose_it()", "a_cup_stays()\nonly_this_cup")
        self.assertEqual(bring.done_means(self.read(first=named).tasks["1b/1"])[-1], bring.ALL_TESTS)
        short = short.replace("stays_forgotten()", "a_cup_stays()\nit_stays_forgotten()\nonly_this_cup")
        self.assertEqual(bring.done_means(self.read(first=short).tasks["1b/1"])[-1], bring.ALL_TESTS)

    def wrong(self, *lines, done=DONE):
        said = "\n".join(f"- Done: {line}" for line in lines)
        return self.read(issues=f"{ISSUES}\n### 1b/2\n{said}\n", done=done).problems

    def test_a_line_that_nobody_can_answer_is_refused(self):
        for line, says in (("The cup " + "really " * 50 + "holds.", "letters"),
                           ("The cup holds water, milk …", "ends in the middle"),
                           ("It works without decision 7's yes.", "decision 7"),
                           ("It is as in Task 6.", "Task 6"),
                           ("The cups of stage 3 are there.", "stage 3"),
                           ("It goes there (11b).", "(11b)"),
                           ("The cup (the blue one holds.", "without its other half"),
                           ('It says "Here.', "without its other half")):
            with self.subTest(line):
                problems = self.wrong(line)
                self.assertEqual(len(problems), 1, problems)
                self.assertIn(says, problems[0])
                self.assertIn("first.md, line 17", problems[0])
        self.assertEqual(self.wrong('It says "Here" within 2 seconds (or 3).'), [])

    def test_what_only_the_owner_can_do_has_a_line(self):
        unsaid = ISSUES.replace("- Done: The owner has said yes to it.\n", "")
        problems = self.read(issues=unsaid).problems
        self.assertEqual(len(problems), 1, problems)
        self.assertIn("what only the owner can do", problems[0])
        for step in ("**Step 2: Draw first,** and get the owner's yes.", "**Step 2: Try once, on the owner's word.**",
                     "**Step 2: Run, implement, run. Step 2b (owner):** say yes.",
                     "**Step 2: Run it. Step 2b (owner's word, quiet Mac):** one try.",
                     "*The owner's yes,* on a page.", "Each part begins with the owner's yes to its drawing."):
            with self.subTest(step):
                asked = FIRST.replace("**Step 2 (owner):** Say yes to it.", step)
                self.assertEqual(self.read(first=asked, issues=unsaid).problems, problems)
        # What the owner can do in the window isn't what they did.
        can = ISSUES.replace("The owner has said yes to it.", "The owner can say yes to it.")
        self.assertEqual(self.read(issues=can).problems, problems)
        # A step that has its tick is done.
        ticked = FIRST.replace("- [ ] **Step 2 (owner)", "- [x] **Step 2 (owner)")
        self.assertEqual(self.read(first=ticked, issues=unsaid).problems, [])

    def test_a_task_that_is_begun_says_what_is_missing(self):
        begun = DONE + "| 1b/2 | begun | #7 | The handle. |\n"
        problems = self.read(done=begun).problems
        self.assertEqual(len(problems), 1, problems)
        self.assertIn("what is still missing", problems[0])
        self.assertEqual(self.wrong("It has a handle.", done=begun), [])

    def test_an_issue_begins_with_what_it_is_for(self):
        read = self.read()
        self.assertTrue(read.text(read.issues["1b/2b"]).startswith("Nobody burns their hand.\n"))
        self.assertTrue(read.text(read.issues["2/1"]).startswith("A part of this: Hot tea.\n"))

    def test_a_question_has_its_pick_first(self):
        self.assertEqual(self.read().issues["1b/2b"].questions,
                         [{"number": "1", "question": "Which color has the cup?", "choices": ["Blue", "Red"], "pick": "Blue",
                           "because": "It is there already."}])

    def test_the_text_names_the_plan_and_the_line_and_what_is_missing(self):
        read = self.read(done=DONE + "| 1b/2 | begun | #7 | The handle. |\n")
        text = read.text(read.issues["1b/2"])
        self.assertIn("`docs/superpowers/plans/first.md`, Task 2 (\"Web: the page\"), line 17, "
                      "in the project \"Cups\".", text)
        self.assertEqual(bring.SHOWN.search(text).groups(), ('"Web: the page"', "Cups"))
        self.assertIn("It is begun (#7). Still missing: The handle.", text)

    def test_only_what_is_said_counts_and_not_the_line(self):
        def number(read):
            issue = read.issues["1b/2"]
            return bring.number_of_text(issue.title, read.text(issue))
        before = number(self.read())
        self.assertEqual(before, number(self.read(first="\n\nOne more line.\n" + FIRST)))
        self.assertNotEqual(before, number(self.read(first=FIRST.replace("Web: the page", "Web: a page"))))

    def test_the_mark_is_found_again(self):
        described = bring.with_mark("9e/10b", "A title", "A text.", "0123abcd")
        self.assertEqual(bring.MARKED.search(described).groups(),
                         ("9e", "10b", bring.number_of_text("A title", "A text."), "0123abcd"))

    def test_what_stands_below_the_mark_is_told_from_the_text(self):
        described = bring.with_mark("9e/10b", "A title", "A text.\n\nMore.", "0123abcd")
        self.assertEqual(bring.halves(described), ("A text.\n\nMore.", ""))
        self.assertEqual(bring.halves(described + "\n\nMy own note."), ("A text.\n\nMore.", "\n\nMy own note."))

    def waits(self, words, number="2"):
        plans = {"1b": ("", [bring.Task("1b", str(one), "", 1) for one in (1, 2, "2b", 3, 4, 5, "5a")]),
                 "2": ("", [bring.Task("2", str(one), "", 1) for one in (1, 2)]), "9i": ("", [bring.Task("9i", str(one), "", 1) for one in (2, 6)]), "12": ("", [])}
        return bring.waits_in(bring.Task("1b", number, "", 1), words, plans)

    def test_what_a_task_waits_for(self):
        for words, found in (
            ("Task 1.", ["1b/1"]),
            ("4, and 5 for `Thing`", ["1b/4", "1b/5"]),
            ("Tasks 2b to 4 and 5a", ["1b/2b", "1b/3", "1b/4", "1b/5a"]),
            ("stage 2's Tasks 1 and 2, and 12a", ["2/1", "2/2", "12/1"]),
            ("Task 4 (as in Task 5), Task 1, Step 3", ["1b/4", "1b/1"]),
            ("Task 1, 9i's Task 6 (the look for keys), and stage 9i's Task 2", ["1b/1", "9i/6", "9i/2"]),
            ("Task 4, and stage 2, live", ["1b/4", "2/2"]),
            ("Task 4; its page for stage 2's Task 1", ["1b/4"]),
            ("nothing; its page for Task 4", []),
            ("Task 4. Nothing of 12a waits for it", ["1b/4"]),
            ("Task 4 and decision 2.", ["1b/4"]),
            ("Task 4. **Interfaces, consumes:** `Thing` of Task 5", ["1b/4"]),
        ):
            with self.subTest(words):
                self.assertEqual(self.waits(words), (found, []))

    def test_a_wait_that_isnt_there_is_named_with_the_way_to_mend_it(self):
        read = self.read(first=FIRST.replace("Task 1, and 12a", "Task 7"))
        self.assertEqual(read.problems, ["Task 2 of first.md waits for 1b/7, and there is no such task. Mend the "
                                         "plan, or the row 1b/2 of issues.md."])

    def test_a_circle_is_refused_and_names_its_lines(self):
        with self.assertRaises(bring.Wrong) as wrong:
            self.read(third=THIRD.replace("nothing", "stage 1b's Task 2"))
        self.assertIn("first.md, line 17 (Task 2)", str(wrong.exception))
        self.assertIn("waits for third.md, line 2 (Task 1)", str(wrong.exception))

    def test_a_plan_a_row_or_a_task_that_belongs_nowhere_is_named(self):
        read = self.read(done=DONE + "| 2/7 | finished | #1 | |\n", fourth="# A new plan\n",
                         first=FIRST + "\n### Task 3: Core: milk\n- [ ] **Step 1:** There is enough milk for all.\n")
        self.assertEqual(len(read.problems), 3, read.problems)
        self.assertIn("fourth.md isn't assigned to a project", read.problems[0])
        self.assertIn("Task 3 is in no project", read.problems[1])
        self.assertIn("done.md names 2/7", read.problems[2])

    def test_titles_that_nonlinear_would_refuse_are_named(self):
        for title, close in (("black tea: Brew it", True), ("Brew the black tea", True),
                             ("Brew black tea well", True), ("Brew coffee", False)):
            with self.subTest(title):
                read = self.read(issues=ISSUES.replace("| 2/1 | |", f"| 2/1 | {title} |"))
                self.assertEqual(["take" in one for one in read.problems], [True] * close)

    def test_two_titles_with_numbers_of_their_own_are_two_things(self):
        self.assertFalse(bring.same_work(bring.telling("Try cup 9"), bring.telling("Try cup 10")))
        self.assertTrue(bring.same_work(bring.telling("Try cup 9"), bring.telling("Try the cup 9")))

    def test_a_broken_row_says_its_line(self):
        for given, says in (({"done": "| 1b/1 | ready | #3 | |\n"}, "done.md, line 1"),
                            ({"done": DONE + DONE}, "done.md, line 2"),
                            ({"issues": "| 1b/2 | A title |\n"}, "issues.md, line 1"),
                            ({"issues": "- Pick: Blue\n"}, "issues.md, line 1")):
            with self.subTest(given), self.assertRaises(bring.Wrong) as wrong:
                self.read(**given)
            self.assertIn(says, str(wrong.exception))

    def test_a_question_is_known_by_its_number_and_not_by_its_words(self):
        asked = [{"question": "May agents read the folders?", "reason": f"It helps.\n\n(For the script: {bring.MARK} question 1)"},
                 {"question": "Is it blue?", "reason": None}]
        for number, words, was in (("1", "May agents read your folders?", True),
                                   ("2", "May agents write the folders?", False), ("2", "May agents read the folders?", False),
                                   ("11", "Is it red?", False), ("2", "Is it blue?", True)):
            with self.subTest(words):
                self.assertEqual(bring.was_asked({"number": number, "question": words}, asked), was)

    def test_two_tasks_with_one_number_are_named_with_both_lines(self):
        read = self.read(first=FIRST + "\n### Task 2: Core: milk\n- [ ] **Step 1:** There is enough milk for all.\n")
        self.assertEqual(read.problems, ["first.md, line 32: there is a Task 2 already, in line 17. Give the newer one "
                                         "a letter, such as 2b."])
        self.assertEqual(read.tasks["1b/2"].heading, "Web: the page")

    def test_a_line_under_a_task_that_cant_be_read_is_refused(self):
        asks = "- Pick: Yes\n- Choice: No\n"
        for more, says in ((f"- Qestion 2: May it be big?\n{asks}", "can't be read"), ("  and it goes on\n", "can't be read"),
                           (f"- Question: May it be big?\n{asks}", "a number of its own"),
                           (f"- Question 1: May it be big?\n{asks}", "a question 1 at this task already"),
                           ("- Done 2: It is big.\n", "nothing else has one")):
            with self.subTest(more), self.assertRaises(bring.Wrong) as wrong:
                self.read(issues=ISSUES + more)
            self.assertIn("issues.md, line 14: ", str(wrong.exception))
            self.assertIn(says, str(wrong.exception))
        self.assertEqual(len(self.read(issues=f"{ISSUES}- Question 2: May it be big?\n{asks}").issues["1b/2b"].questions), 2)


    def test_every_word_arrives_as_it_is(self):
        """No shell reads them, so nothing in a plan can start a program or become an option."""
        program = self.folder / "non"
        program.write_text(f"#!{sys.executable}\nimport json, sys\nprint(json.dumps({{'ok': sys.argv[1:]}}))\n")
        program.chmod(0o755)
        proof = self.folder / "proof"
        words = ["create", f"--desc=`touch {proof}`; touch {proof}", "--",
                 f"A \"title\" with 'quotes', $(touch {proof}), * and\na second line"]
        self.assertEqual(bring.Board(str(program)).ask(*words), ["--json", *words])
        self.assertFalse(proof.exists())

    def test_a_run_that_breaks_off_says_how_far_it_came(self):
        made = []

        class Breaks(bring.Board):
            """Files two issues, and then nobody answers."""

            def ask(self, *words):
                if words[0] == "projects":
                    return [{"id": 1, "team": "TST", "name": name} for name in ("Cups", "Tea", "Talk")]
                if words[0] == "search":
                    return []
                if words[0] == "create" and len(made) < 2:
                    made.append(words[-1])
                    return f"TST-{len(made)}"
                raise bring.No("`non create` said no: Nonlinear isn't running", {"stand_down": None})

        said = io.StringIO()
        with contextlib.redirect_stdout(said), self.assertRaises(bring.No):
            bring.Bringing(self.read(), Breaks("non"), ["Cups", "Tea", "Talk"], None, True).run()
        self.assertIn("It stopped before its end.", said.getvalue())
        self.assertIn("2 issues were added, 0 changed, 0 questions asked.", said.getvalue())


    def test_in_turn_a_question_waits_for_what_its_issue_waits_for(self):
        read = self.read()
        asked = []

        class There(bring.Board):
            """The issue with the question is there. What it waits for is new, open or done, and no link says so."""

            def ask(self, *words):
                there = {"TST-2": "1b/2b"} | ({"TST-1": "1b/2"} if before else {})
                if words[0] == "projects":
                    return [{"id": 1, "team": "TST", "name": "Cups"}]
                if words[0] == "search":
                    return [{"kind": "issue", "id": one, "snippet": bring.with_mark(key, "", "", "0" * 8)}
                            for one, key in there.items()]
                if words[0] == "view":
                    return {"title": "", "description": "", "status_kind": before if words[1] == "TST-1" else "todo",
                            "asks": [], "links": [], "blocked_by": [], "seen": 7, "project": 1, "done_means": []}
                if words[0] == "ask":
                    asked.append(words[-1])
                return "TST-1"

        for asks, before, times in (("in turn", None, 0), ("in turn", "todo", 0), ("in turn", "done", 1),
                                    ("all", "todo", 1), ("none", "done", 0)):
            for really in (True, False):
                said = io.StringIO()
                with self.subTest(asks=asks, before=before, really=really), contextlib.redirect_stdout(said):
                    asked.clear()
                    bring.Bringing(read, There("non"), ["Cups"], None, really, asks).run()
                    self.assertIn(f" {times} questions", said.getvalue())
                    self.assertEqual(len(asked), times if really else 0)

    def test_a_text_that_changed_a_moment_ago_is_no_failure(self):
        read = self.read()
        issue = read.issues["2/1"]

        class Changes(bring.Board):
            """One issue whose text is an older one, and an answer to each edit."""

            def __init__(self, error):
                super().__init__("non")
                self.error = error

            def ask(self, *words):
                if words[0] == "projects":
                    return [{"id": 1, "team": "TST", "name": "Tea"}]
                above = bring.with_mark("2/1", "An old title", "An old text.", "0" * 8)
                if words[0] == "search":
                    return [{"kind": "issue", "id": "TST-1", "snippet": above}]
                if words[0] == "view":
                    return {"id": "TST-1", "title": "An old title", "description": above, "status_kind": "todo",
                            "asks": [], "links": [], "blocked_by": [], "seen": 7, "project": 1,
                            "done_means": [{"text": line} for line in issue.lines]}
                raise bring.No("`non edit` said no: another text", self.error)

        read.issues = {"2/1": issue}
        for detail, fails in (({"seen": 8}, False), ({"field": "description"}, False), ({}, True), (None, True)):
            said = io.StringIO()
            with self.subTest(detail), contextlib.redirect_stdout(said):
                run = bring.Bringing(read, Changes({"stand_down": None, "detail": detail}), ["Tea"], None, True).run
                if fails:
                    self.assertRaisesRegex(bring.Wrong, "refused to change TST-1", run)
                else:
                    run()
            self.assertIn("TST-1 stays as it is for now.", said.getvalue())


class ThePlans(unittest.TestCase):
    """What a pull request that changes a plan can break. Each message says what to do."""

    def test_the_plans_fit_together(self):
        read = bring.Everything(HERE.parent / bring.PLANS)
        self.assertEqual(read.problems, [], "\n" + "\n".join(read.problems))
        for issue in read.issues.values():
            self.assertLessEqual(len(issue.title), 100, f"{issue.key}: give it a shorter title in issues.md")
            for question in issue.questions:
                self.assertTrue(question["pick"], f"{issue.key}: a question in issues.md has no \"- Pick:\"")


if __name__ == "__main__":
    unittest.main()
