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
