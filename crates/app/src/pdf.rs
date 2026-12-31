//! The PDF reader is a separate invocation of the app, before any of the
//! window or data folder code runs. Its only input is the open attachment.
#![allow(unsafe_code)]

use std::io::{Read, Write};
use std::panic::AssertUnwindSafe;
use std::process::ExitCode;

use objc2::rc::{Allocated, Retained, autoreleasepool};
use objc2::runtime::{AnyClass, AnyObject};
use objc2::{exception, msg_send};
use objc2_foundation::{NSData, NSString};

#[link(name = "PDFKit", kind = "framework")]
unsafe extern "C" {}

fn text(bytes: &[u8]) -> Option<String> {
    let data = NSData::with_bytes(bytes);
    // SAFETY: PDFDocument.h declares initWithData: and string nullable,
    // and allowsCopying and isLocked return BOOL. Never try a password.
    unsafe {
        let allocated: Allocated<AnyObject> = msg_send![AnyClass::get(c"PDFDocument")?, alloc];
        let doc: Option<Retained<AnyObject>> = msg_send![allocated, initWithData: &*data];
        let doc = doc?;
        let locked: bool = msg_send![&doc, isLocked];
        let copies: bool = msg_send![&doc, allowsCopying];
        if locked || !copies {
            return None;
        }
        let words: Option<Retained<NSString>> = msg_send![&doc, string];
        Some(words?.to_string())
    }
}

pub fn read() -> ExitCode {
    let mut bytes = Vec::new();
    if std::io::stdin()
        .lock()
        .take(nonlinear_wire::MAX_FILE + 1)
        .read_to_end(&mut bytes)
        .is_err()
        || bytes.len() as u64 > nonlinear_wire::MAX_FILE
        || !bytes.starts_with(b"%PDF-")
    {
        return ExitCode::FAILURE;
    }
    let words = autoreleasepool(|_| exception::catch(AssertUnwindSafe(|| text(&bytes))));
    if let Ok(Some(words)) = words
        && std::io::stdout().lock().write_all(words.as_bytes()).is_ok()
    {
        return ExitCode::SUCCESS;
    }
    ExitCode::FAILURE
}

#[test]
fn the_linked_framework_reads_the_text_of_a_page() {
    // A one-line PDF. The byte offsets below count the line endings too.
    let bytes = b"%PDF-1.4
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [3 0 R] /Count 1 >>
endobj
3 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 160 100] /Resources << /Font << /F 4 0 R >> >> /Contents 5 0 R >>
endobj
4 0 obj
<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>
endobj
5 0 obj
<< /Length 37 >>
stream
BT /F 14 Tf 10 60 Td (Receipts) Tj ET
endstream
endobj
xref
0 6
0000000000 65535 f\r\n\
0000000009 00000 n\r\n\
0000000058 00000 n\r\n\
0000000115 00000 n\r\n\
0000000240 00000 n\r\n\
0000000310 00000 n\r\n\
trailer
<< /Size 6 /Root 1 0 R >>
startxref
397
%%EOF
";
    let words = autoreleasepool(|_| text(bytes));
    assert_eq!(words.as_deref().map(str::trim), Some("Receipts"));
}
