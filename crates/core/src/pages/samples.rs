//! Pages as people really write them, each with something that is hard to cut.

pub(super) const SAMPLES: &[&str] = &[
    "",
    "\n",
    "\n\n\n",
    "One line without an end",
    "One paragraph.\n\nAnother one,\nover two lines.\n",
    // Properties.
    "---\ntitle: A page\ntags:\n  - one\n  - two\naliases: [a,\n  b]\n# a remark\nempty:\n---\n\n# Name\n",
    "---\ntext: |\n  first\n\n  second\nnext: 1\n---\nWords right below.\n",
    "---\n---\n\nEmpty properties.\n",
    "---\nnever: closed\n\nSo this is a rule and a heading?\n",
    "\u{feff}---\ntitle: with a mark at the start\n---\n\nText\n",
    // Headings.
    "# One\n## Two\n### Three ###\n\nUnderlined\n===\n\nAlso\nunderlined\n---\n\n#no heading\n",
    // Lists.
    "- one\n- two\n  - below two\n    - below that\n  - again\n- three\n",
    "1. one\n2. two\n   1. below\n   2. again\n10. ten\n",
    "- [ ] open\n- [x] done\n- [X] done too\n- [ ]\n- [/] half, as Obsidian writes it\n",
    "* a point\n\n  with a second paragraph\n\n      and code\n\n* another\n\n\n* far away\n",
    "- a step\n\n  ```sh\n  run\n\n  this\n  ```\n\n  and this\n  - a point below\n\n  words after it\n- next\n",
    "-\n- \n-\n\n  late words\n",
    "- - twice on one line\n  - below\n- # a heading in a point\n- > a quote in a point\n",
    "> - a list in a quote\n>   > - and a quote in it\n>   >   - with a list\n>\n> after\n",
    // Quotes and callouts.
    "> a quote\n> over two lines\n>\n> with two paragraphs\nand a lazy line\n",
    "> [!note] A title\n> The words of it.\n>\n> - a point\n> - another\n\n> [!warning]- Folded\n> inside\n",
    "> [!tip]\n>\n> ```\n> code\n>\n> more\n> ```\n",
    // Tables.
    "|a|b|\n|-|-|\n|one|two|three|\n|one|two|four|five|\n",
    "| a | b |\n|---|---|\n| 1 | 2 |\n| `x \\| y` | \\| |\n| only one |\n\nafter\n",
    "words right above\n| a | b |\n|:--|--:|\n| 1 | 2 |\nwords right below\n",
    "a | b\n--|--\n1 | 2\n",
    "- in a point\n\n  | a | b |\n  |---|---|\n  | 1 | 2 |\n\n  and after\n",
    "| no table |\n| because there is no line of dashes |\n",
    // Code.
    "```rust\nfn main() {}\n\n---\n# no heading\n| no | table |\n```\n\nafter\n",
    "~~~~\n```\n~~~~\n",
    "before\n\n```\nnever closed\n\n- no list\n\n---\n\n",
    "```\n\n\n",
    "text\n\n    indented code\n\n    goes on\n\ntext\n",
    "```issues\nlabel: claims\n```\n\n```mermaid\ngraph TD\n\n  A --> B\n```\n",
    // HTML.
    "<details>\n<summary>More</summary>\n\nInside, *with* words.\n\n</details>\n",
    "<div>\nnever closed\n\nstill a paragraph\n",
    "<!-- never closed\n\n- a\n\nb\n",
    "<script>\nlet a = 1;\n\nlet b = 2;\n</script>\nafter\n",
    "words <b>and\nmore</b> words <img src=x onerror=y>\n",
    // Links and notes.
    "See [[How claims work]] and ![[picture.png]] and [a][ref].\n\n[ref]: https://example.org 'Title'\n[two]: <a b>\n",
    "A note[^1] and one[^long].\n\n[^1]: Short.\n[^long]: Long\n\n    with more.\n[^unused]: Nobody.\n[^empty]:\n",
    "%%\na remark in Obsidian\n\nover two paragraphs\n%%\n\n==marked== ^block-id\n\n$$\nx = 1\n\ny\n$$\n",
    // Rules.
    "a\n\n---\n\nb\n***\nc\n\n- - -\n",
    // Line ends.
    "one\r\n\r\n- a\r\n- b\r\n\r\n```\r\ncode\r\n\r\n```\r\n",
    "half\r\n\r\nwith Windows ends\r\n\nand half\n\nwithout\n",
    "old\rMac\r\rends\r",
    "a\n\r\nb\r\n\rc",
    // Languages.
    "# 請求の仕組み\n\n請求は四十五分で終わります。\n\n- [ ] 確認する\n- [x] 終わった\n\n| 名前 | 値 |\n|---|---|\n| 一 | 二 |\n",
    "# كيف تعمل المطالبات\n\nتنتهي المطالبة بعد خمس وأربعين دقيقة.\n\n> [!note] ملاحظة\n> نص مع **تأكيد**\n",
    "👩‍👩‍👧‍👦 a family\n\n- 🏳️‍🌈 a flag\n- 🇦🇹\n\n👍🏽\n",
    "e\u{301} and \u{e9}\n\nzero\u{200b}width and\u{a0}hard blanks\u{3000}\n\n\u{2028}\n",
    // What isn't often seen.
    "tabs\n\n-\ta point\n\t- below\n\n\tcode\n",
    "\u{0}\n\na\u{0}b\n\n\u{c}\n\n\u{b}\n",
    "   \n\t\n>\n> >\n\n",
    "a\n>\nb\n> c\nd\n",
    "\\# no heading\n\\- no point\n\n&nbsp;\n\n&amp;\n",
];
