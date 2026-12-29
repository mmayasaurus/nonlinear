use super::without_paths;

#[test]
fn a_path_is_only_its_last_name() {
    for (line, expected) in [
        (
            "error: /Volumes/a/b.gguf is corrupt",
            "error: …/b.gguf is corrupt",
        ),
        ("(\"/a/b\",'/c/d/')", "(\"…/b\",'…/d')"),
        ("--dir=/a/b,/c/d", "--dir=…/b,…/d"),
        ("~/a and ~/a/b", "~/a and …/b"),
        ("file:///Users/a/b", "file:…/b"),
        // No path of this Mac.
        ("see https://example.com/a/b", "see https://example.com/a/b"),
        (
            "GET /ready 200, 3/4 done, a / b",
            "GET /ready 200, 3/4 done, a / b",
        ),
        ("", ""),
    ] {
        assert_eq!(without_paths(line), expected);
    }
}
