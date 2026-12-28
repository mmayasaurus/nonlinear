import runpy
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import cut
import pieces


class Cut(unittest.TestCase):
    def test_adjacent_declarations(self):
        for path, parts in [
            ("crates/lib.rs", ["    // Nothing to do.\n    fn take_away(&self, _: &[String]) {}",
                               "    enum Never {} // empty", "    fn next() {\n    }"]),
            ("web/src/list.ts", ["type Row = { label: string }", "type Label = string",
                                 "const name = (row: Row) => row.label",
                                 "function show({ label }: Row) {\n  return label\n}"]),
        ]:
            with self.subTest(path=path), patch.object(cut, "git", side_effect=[path, "\n".join(parts)]):
                self.assertEqual([p["text"] for p in cut.code(".")], parts)

    def test_multiline_signatures(self):
        for path, parts in [
            ("crates/lib.rs", ["fn run(\n    n: usize,\n) {\n    use_it(n);\n}",
                               "fn read(\n    n: usize,\n) -> usize {\n    n\n}",
                               "fn keep<T>(\n    t: T,\n) -> T\nwhere\n    T: Copy,\n{\n    t\n}",
                               "    fn declared(\n        &self,\n    );", "    fn next() {}"]),
            ("web/src/list.ts", ["function label(\n  n: number,\n): string {\n  return String(n)\n}",
                                 "function show({\n  text,\n}: {\n  text: string\n}) {\n  return text\n}",
                                 "const read = (\n  n: number,\n): number => {\n  return n\n}",
                                 "const next = () => 1"]),
        ]:
            for part in parts:
                with self.subTest(part=part), patch.object(cut, "git", side_effect=[path, part + "\n"]):
                    self.assertEqual([p["text"] for p in cut.code(".")], [part])

    def test_types_arrows_and_real_ends(self):
        parts = ["type Choice = {\n  id: number\n} & (\n  A | B\n)",
                 "type Other = A &\n  (\n    B | C\n  )",
                 "function choose(x: A): B", "function choose(x: A) {\n  return x.b\n}",
                 "const read = () =>\n  value",
                 "const list = () => [\n  1,\n]",
                 "const copy = rows.map((row) => [\n  row,\n])",
                 "const names = rows.map((row) =>\n  row.name,\n)",
                 "const next = () => 1"]
        source = "import {\n  type Row,\n} from './row'\n" + "\n".join(parts)
        with patch.object(cut, "git", side_effect=["web/src/list.ts", source]):
            self.assertEqual([p["text"] for p in cut.code(".")], parts)

    def test_generated_type_and_nested_arrow(self):
        alias = "export type Row = { \n/** A field. */\nid: number, };"
        jsx = "const view = (\n  <Part run={() => done()} />\n)"
        with patch.object(cut, "git", side_effect=["web/src/wire/Row.ts\nweb/src/view.tsx", alias, jsx]):
            self.assertEqual([p["text"] for p in cut.code(".")], [alias])

    def test_audit_names_each_broken_passage(self):
        rows = [{"page": "lib.rs", "name": "short", "text": "fn short(\n    n: usize,\n) -> usize {"},
                {"page": "lib.rs", "name": "long", "text": "fn long() {\n    fn nested() {}\n}\nfn next() {}"},
                {"page": "lib.rs", "name": "good", "text": "fn good() {\n    fn nested() {}\n}"}]
        rows.append({"page": "view.ts", "name": "lost", "text": "function lost() {\n  return show()"})
        problems = list(cut.problems(rows))
        self.assertEqual(len(problems), 3)
        self.assertIn("lib.rs:short", problems[0])
        self.assertIn("lib.rs:long", problems[1])
        self.assertIn("next", problems[1])
        self.assertIn("view.ts:lost", problems[2])

    def test_long_row_without_spaces(self):
        for row in ["日本語" * 450, "本" * 599 + " word 本本本本", "a\t" * 601]:
            parts = cut.pieces(row)
            self.assertTrue(all(cut.size(p) <= cut.MOST for p in parts))
            self.assertEqual("".join("".join(parts).split()), "".join(row.split()))

    def test_japanese_pieces_for_the_model(self):
        text = "本" * 601
        parts = pieces.split(text, True)
        self.assertEqual("".join(parts), text)
        self.assertLessEqual(max(map(len, parts)), 200)

    def test_odd_counts_add_up(self):
        text = "本" * 301 + "\n\n" + "日" * 301
        self.assertTrue(all(cut.size(p["text"]) <= cut.MOST for p in cut.passages("page", text)))

    def test_missing_answer_fails_the_command(self):
        # With no files from git, the shop is still there but the code answers are gone.
        with tempfile.TemporaryDirectory() as folder, patch("subprocess.run") as git, patch("builtins.print"):
            git.return_value.stdout = ""
            with patch.object(sys, "argv", ["cut.py", ".", Path(folder) / "lib", Path(folder) / "code"]):
                with self.assertRaises(SystemExit) as stopped:
                    runpy.run_path(str(cut.HERE / "cut.py"), run_name="__main__")
                self.assertEqual(stopped.exception.code, 1)


if __name__ == "__main__":
    unittest.main()
