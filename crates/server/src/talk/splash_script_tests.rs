#![allow(clippy::unwrap_used)]

use super::*;

fn taken(text: &str) -> Script {
    read(text, Path::new("/home/a")).unwrap()
}

#[test]
fn a_script_in_the_usual_ways_of_writing() {
    let text = "#!/usr/bin/env bash\n# My model\n\n./splash serve \\\n  --model=x/y:Q4 \\\n  \
                --max-memory 28G --idle-release=30m\\\n --gpu-share 80\n";
    let script = taken(text);
    assert_eq!(script.model, ModelAt::Hub("x/y:Q4".into()));
    assert_eq!(script.name, "y:Q4");
    assert_eq!(script.left_out, [""; 0]);
    let expected = json!({
        "--max-memory": "28G", "--idle-release": "30m", MORE: "--gpu-share 80"
    });
    assert_eq!(json!(script.start), expected);
}

#[test]
fn nothing_of_a_shell_gets_into_a_setting() {
    for (text, says) in [
        (
            "splash serve --model x/y --max-memory $SIZE",
            "--max-memory",
        ),
        (
            "splash serve --model x/y --max-memory `size`",
            "--max-memory",
        ),
        ("splash serve --model x/y; echo hello", "behind"),
        ("splash serve --model x/y > /a", "behind"),
        ("splash serve --model x/y | tee /a", "behind"),
        ("A=1 splash serve --model x/y", "Line 1"),
        ("cd /a\nsplash serve --model x/y", "Line 1"),
        ("splash serve --model x/y\nsplash serve --model z", "Line 2"),
        ("splash serve --model x/y --draft-model z", "--draft-model"),
    ] {
        let script = taken(text);
        assert_eq!(script.model, ModelAt::Hub("x/y".into()), "{text}");
        assert_eq!(json!(script.start), json!({}), "{text}");
        assert!(
            script.left_out.join(" ").contains(says),
            "{text}: {:?}",
            script.left_out
        );
    }
}

#[test]
fn a_script_that_cant_be_used_says_why() {
    for text in [
        "",
        "echo splash",
        "splash serve",
        "splash serve words that are no option",
        "splash serve --model-dir /not/there/at/all --model x",
        "splash serve --model-dir somewhere --model x",
        "splash serve --model $NAME",
        "splash serve --model 'x",
    ] {
        assert!(read(text, Path::new("/home/a")).is_err(), "{text}");
    }
}

#[test]
fn the_home_folder_is_put_in_and_a_key_is_left_out() {
    let home = tempfile::TempDir::new().unwrap();
    std::fs::create_dir(home.path().join("small")).unwrap();
    std::fs::write(home.path().join("m.gguf"), "").unwrap();
    for way in ["~", "$HOME", "\"${HOME}\""] {
        let text = format!(
            "splash serve --model x --model-dir {way}/m.gguf --draft-model {way}/small \
             --api-key abc --port 9 --host 0.0.0.0 --offline"
        );
        let script = read(&text, home.path()).unwrap();
        assert_eq!(script.model, ModelAt::File(home.path().join("m.gguf")));
        assert_eq!(script.helper, Some(home.path().join("small")));
        assert_eq!(json!(script.start), json!({}));
        let left_out = script.left_out.join(" ");
        assert!(left_out.contains("--api-key") && !left_out.contains("abc"));
        assert!(left_out.contains("--port") && left_out.contains("--host"));
    }
}
