use crate::look_through;

/// One newly added line without its line ending. Leave moved lines out,
/// keeping the line numbers in the new file. The text mustn't go into Debug.
pub struct AddedLine {
    pub path: String,
    pub line: u32,
    pub text: String,
}

#[derive(Debug, PartialEq, Eq)]
pub struct KeyHit {
    pub path: String,
    pub line: u32,
    pub form: &'static str,
}

/// Give lines in diff order. A gap or another file ends even an open key.
pub fn keys_in(added: &[AddedLine]) -> Vec<KeyHit> {
    let mut hits = Vec::new();
    for lines in added.chunk_by(|a, b| a.path == b.path && a.line.checked_add(1) == Some(b.line)) {
        let mut text = String::new();
        let mut starts = Vec::with_capacity(lines.len());
        for line in lines {
            if !starts.is_empty() {
                text.push('\n');
            }
            starts.push(text.len());
            text.push_str(&line.text);
        }
        for hit in look_through::matches(&text) {
            let line = &lines[starts.partition_point(|&at| at <= hit.from) - 1];
            hits.push(KeyHit {
                path: line.path.clone(),
                line: line.line,
                form: hit.form,
            });
        }
    }
    hits
}
