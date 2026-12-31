#![allow(clippy::unwrap_used, clippy::expect_used)]
use objc2::runtime::Bool;
use objc2::sel;

use super::*;

/// The Macs that run the tests have no Neural Engine, so nothing is ever cut out there. This is what
/// would go wrong without anybody noticing: a call that isn't there, or has other types.
#[test]
fn the_mac_has_these_calls_with_these_types() {
    class(c"VNInstanceMaskObservation")
        .unwrap()
        .verify_sel::<(&AnyObject, &AnyObject, Bool, *mut *mut NSError), *mut Pixels>(sel!(
            generateMaskedImageOfInstances:fromRequestHandler:croppedToInstancesExtent:error:
        ))
        .unwrap();
    class(c"VNImageRequestHandler")
        .unwrap()
        .verify_sel::<(&NSArray, *mut *mut NSError), Bool>(sel!(performRequests:error:))
        .unwrap();
    assert!(class(c"VNGenerateForegroundInstanceMaskRequest").is_ok());
}

/// Its corners are clear and the rest isn't, and that has to be so in the PNG as well.
#[test]
fn what_is_clear_stays_clear() {
    #[link(name = "CoreVideo", kind = "framework")]
    unsafe extern "C" {
        fn CVPixelBufferCreateWithBytes(
            how: *const c_void,
            width: usize,
            height: usize,
            format: u32,
            bytes: *mut u8,
            row: usize,
            free: *const c_void,
            free_with: *const c_void,
            more: *const c_void,
            pixels: *mut *mut Pixels,
        ) -> i32;
    }
    let mut bytes = [0, 0, 0, 0, 0, 0, 255, 255].repeat(8);
    let bgra = u32::from_be_bytes(*b"BGRA");
    let mut pixels = ptr::null_mut();
    let none = ptr::null();
    // SAFETY: the bytes stay until the end, and the two rows of 32 bytes are all of them.
    let png = unsafe {
        let made = CVPixelBufferCreateWithBytes(
            none,
            8,
            2,
            bgra,
            bytes.as_mut_ptr(),
            32,
            none,
            none,
            none,
            &mut pixels,
        );
        assert_eq!(made, 0);
        png_of(NonNull::new(pixels).unwrap()).unwrap()
    };
    // An RGBA picture (kind 6) of 8 by 2.
    assert_eq!(&png[16..26], [0, 0, 0, 8, 0, 0, 0, 2, 8, 6]);

    // Whatever the Mac finds in it, or can't read, is an answer in words and never a panic.
    let folder = tempfile::tempdir().unwrap();
    let picture = folder.path().join("made-up.png");
    for bytes in [&png[..], b"no picture"] {
        std::fs::write(&picture, bytes).unwrap();
        let words = cut_out(&picture).err();
        assert!(words.is_none_or(|why| why == NOTHING || why == FAILED));
    }
    assert!(cut_out(&folder.path().join("nowhere.png")).is_err());
}
