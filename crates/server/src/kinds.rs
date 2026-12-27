//! Which files the owner can open from the window with one click.
//!
//! Agents and strangers can put files on an issue, so this goes by what the Mac would do
//! with one. It goes by the ending of the name: `.command` runs in Terminal, `.terminal`
//! brings its own command along, `.webloc` leads to any address, `.pkg` installs, and an
//! archive or a disk image holds any of those. The list of what is dangerous has no end, so
//! this is the short one of what isn't. Everything else can be shown in the Finder.
//!
//! What is in the file has to fit its ending too. And the copy that is opened gets its
//! ending from this list, so the Mac never sees one that isn't in it.

/// How much of a file has to be known to tell what it is.
pub(crate) const START: usize = 64 * 1024;

/// Everything that may be opened: the ending of a name, how the copy's name ends, and what
/// the file has to begin with. None gets longer: a name can already be as long as the disk
/// takes.
const OPENED: [(&[&str], &str, Begins); 22] = [
    // Pictures.
    (&["png"], "png", |b| b.starts_with(b"\x89PNG\r\n\x1a\n")),
    (&["jpg", "jpeg"], "jpg", |b| b.starts_with(b"\xff\xd8\xff")),
    (&["gif"], "gif", |b| {
        b.starts_with(b"GIF87a") || b.starts_with(b"GIF89a")
    }),
    (&["webp"], "webp", |b| is_in(b, b"RIFF", &[b"WEBP"])),
    (&["heic", "heif"], "heic", |b| {
        let brands: [&[u8]; 8] = [
            b"heic", b"heix", b"heim", b"heis", b"hevc", b"hevx", b"mif1", b"msf1",
        ];
        begins_with_a_brand(b) && brands.contains(&&b[8..12])
    }),
    (&["tif"], "tif", is_tiff),
    (&["tiff"], "tiff", is_tiff),
    (&["bmp"], "bmp", |b| b.starts_with(b"BM")),
    (&["pdf"], "pdf", |b| b.starts_with(b"%PDF-")),
    // Plain text.
    (&["txt"], "txt", is_plain_text),
    (&["text"], "text", is_plain_text),
    (&["log"], "log", is_plain_text),
    // Sound.
    (&["mp3"], "mp3", |b| {
        b.starts_with(b"ID3") || matches!(b, [0xff, next, ..] if next & 0xe6 == 0xe2)
    }),
    (&["m4a"], "m4a", begins_with_a_brand),
    (&["wav"], "wav", |b| is_in(b, b"RIFF", &[b"WAVE"])),
    (&["aif"], "aif", is_aiff),
    (&["aiff"], "aiff", is_aiff),
    (&["flac"], "flac", |b| b.starts_with(b"fLaC")),
    (
        &["aac"],
        "aac",
        |b| matches!(b, [0xff, next, ..] if next & 0xf6 == 0xf0),
    ),
    // Video.
    (&["mp4"], "mp4", begins_with_a_brand),
    (&["m4v"], "m4v", begins_with_a_brand),
    (&["mov"], "mov", |b| {
        let first: [&[u8]; 6] = [b"moov", b"mdat", b"wide", b"free", b"skip", b"pnot"];
        begins_with_a_brand(b) || b.len() >= 8 && first.contains(&&b[4..8])
    }),
];

type Begins = fn(&[u8]) -> bool;

/// How the name of a copy has to end that may be opened, or nothing if it may only be shown
/// in the Finder. `start` is the first `START` bytes of the file, or all of it.
pub(crate) fn opens_as(name: &str, start: &[u8]) -> Option<&'static str> {
    let (ending, begins) = by_its_name(name)?;
    (!start.starts_with(b"#!") && begins(start)).then_some(ending)
}

/// The same by the name alone, whatever is in the file.
pub(crate) fn could_open_as(name: &str) -> Option<&'static str> {
    by_its_name(name).map(|(ending, _)| ending)
}

fn by_its_name(name: &str) -> Option<(&'static str, Begins)> {
    let (before, ending) = name.rsplit_once('.')?;
    let ending = ending.to_ascii_lowercase();
    let (_, ending, begins) = OPENED
        .iter()
        .find(|(endings, _, _)| endings.contains(&ending.as_str()))?;
    (!before.is_empty()).then_some((*ending, *begins))
}

/// One container holds many kinds: four letters, a size, and four more.
fn is_in(start: &[u8], container: &[u8], kinds: &[&[u8]]) -> bool {
    start.len() >= 12 && start.starts_with(container) && kinds.contains(&&start[8..12])
}

/// The way that MP4 and its relatives begin.
fn begins_with_a_brand(start: &[u8]) -> bool {
    start.len() >= 12 && &start[4..8] == b"ftyp"
}

fn is_tiff(start: &[u8]) -> bool {
    start.starts_with(b"II*\0") || start.starts_with(b"MM\0*")
}

fn is_aiff(start: &[u8]) -> bool {
    is_in(start, b"FORM", &[b"AIFF", b"AIFC"])
}

fn is_plain_text(start: &[u8]) -> bool {
    let text = start.strip_prefix(b"\xef\xbb\xbf").unwrap_or(start);
    let whole = match str::from_utf8(text) {
        Ok(_) => true,
        // The last character may only be cut off.
        Err(error) => start.len() >= START && error.error_len().is_none(),
    };
    whole && !text.contains(&0) && !text.starts_with(b"#!")
}

#[cfg(test)]
#[path = "kinds_tests.rs"]
mod kinds_tests;
