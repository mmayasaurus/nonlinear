//! Cuts out what stands in front in a picture. Apple's Vision does it on this Mac, as when somebody
//! chooses "Copy Subject" in Preview (`VNGenerateForegroundInstanceMaskRequest`, macOS 14 and later,
//! which this app needs anyway). Nothing is sent anywhere.
//!
//! No crate of the app knows Vision, so its few calls are written out here, as its headers have them.
#![allow(unsafe_code)]

use std::ffi::c_void;
use std::panic::AssertUnwindSafe;
use std::path::Path;
use std::ptr::{self, NonNull};

use objc2::encode::{Encoding, RefEncode};
use objc2::rc::{Allocated, Retained, autoreleasepool};
use objc2::runtime::{AnyClass, AnyObject};
use objc2::{exception, msg_send};
use objc2_core_foundation::{CFRetained, CFType};
use objc2_core_graphics::CGImage;
use objc2_foundation::{NSArray, NSData, NSDictionary, NSError, NSString, NSURL};

const NOTHING: &str =
    "Nothing in this picture stands out from its background, so nothing was removed.";
const FAILED: &str = "The Mac couldn’t remove the background of this picture. Try another one.";

// Only so that its classes are there.
#[link(name = "Vision", kind = "framework")]
unsafe extern "C" {}
#[link(name = "VideoToolbox", kind = "framework")]
unsafe extern "C" {
    fn VTCreateCGImageFromCVPixelBuffer(
        pixels: NonNull<Pixels>,
        options: *const c_void,
        image: *mut *mut CGImage,
    ) -> i32;
}

/// What Vision gives back: the pixels of a picture.
#[repr(C)]
struct Pixels {
    _of_the_mac: [u8; 0],
}
// SAFETY: this is how the Mac names the type behind `CVPixelBufferRef`.
unsafe impl RefEncode for Pixels {
    const ENCODING_REF: Encoding = Encoding::Pointer(&Encoding::Struct("__CVBuffer", &[]));
}

/// Only what stands in front, as a PNG of the same size. Not from the main thread: it takes a second.
pub fn cut_out(picture: &Path) -> Result<Vec<u8>, String> {
    let picture = picture.to_str().ok_or(FAILED)?;
    let done = autoreleasepool(|_| exception::catch(AssertUnwindSafe(|| cut(picture))));
    done.unwrap_or_else(|_| Err(FAILED.into()))
}

fn class(name: &std::ffi::CStr) -> Result<&'static AnyClass, String> {
    AnyClass::get(name).ok_or_else(|| FAILED.into())
}

fn cut(picture: &str) -> Result<Vec<u8>, String> {
    let options = NSDictionary::<NSString, AnyObject>::new();
    let failed = |_: Retained<NSError>| FAILED.to_owned();
    // SAFETY: each call has the types of the Mac's headers: VNRequestHandler.h, VNRequest.h
    // and VNObservation.h. A debug build of objc2 compares them.
    unsafe {
        // Whatever the Mac doesn't give is asked for as an `Option`: without it objc2 panics.
        let request: Option<Retained<AnyObject>> =
            msg_send![class(c"VNGenerateForegroundInstanceMaskRequest")?, new];
        let request = request.ok_or(FAILED)?;
        let handler: Allocated<AnyObject> = msg_send![class(c"VNImageRequestHandler")?, alloc];
        let address = NSURL::fileURLWithPath(&NSString::from_str(picture));
        let handler: Option<Retained<AnyObject>> =
            msg_send![handler, initWithURL: &*address, options: &*options];
        let handler = handler.ok_or(FAILED)?;
        let requests = NSArray::from_retained_slice(std::slice::from_ref(&request));
        let () = msg_send![&handler, performRequests: &*requests, error: _].map_err(failed)?;

        let found: Option<Retained<NSArray>> = msg_send![&request, results];
        let found = found.and_then(|all| all.firstObject()).ok_or(NOTHING)?;
        let all: Option<Retained<AnyObject>> = msg_send![&found, allInstances];
        let all = all.ok_or(NOTHING)?;
        let count: usize = msg_send![&all, count];
        if count == 0 {
            return Err(NOTHING.into());
        }
        let mut error: *mut NSError = ptr::null_mut();
        let pixels: *mut Pixels = msg_send![
            &found,
            generateMaskedImageOfInstances: &*all,
            fromRequestHandler: &*handler,
            croppedToInstancesExtent: false,
            error: &mut error,
        ];
        let pixels = NonNull::new(pixels).ok_or(FAILED)?;
        // It is ours from here on, and goes with this.
        let _ours = CFRetained::<CFType>::from_raw(pixels.cast());

        png_of(pixels)
    }
}

/// Without the graphics card, which isn't always to be had.
///
/// # Safety
/// They are the pixels of a picture, as the Mac gave them.
unsafe fn png_of(pixels: NonNull<Pixels>) -> Result<Vec<u8>, String> {
    // SAFETY: as in VTUtilities.h and NSBitmapImageRep.h. The picture that comes back is ours.
    unsafe {
        let mut image: *mut CGImage = ptr::null_mut();
        let status = VTCreateCGImageFromCVPixelBuffer(pixels, ptr::null(), &mut image);
        let image = NonNull::new(image).filter(|_| status == 0).ok_or(FAILED)?;
        let image = CFRetained::from_raw(image);
        let bitmap: Allocated<AnyObject> = msg_send![class(c"NSBitmapImageRep")?, alloc];
        let bitmap: Option<Retained<AnyObject>> = msg_send![bitmap, initWithCGImage: &*image];
        let bitmap = bitmap.ok_or(FAILED)?;
        let options = NSDictionary::<NSString, AnyObject>::new();
        const PNG: usize = 4;
        let png: Option<Retained<NSData>> =
            msg_send![&bitmap, representationUsingType: PNG, properties: &*options];
        png.map(|png| png.to_vec()).ok_or_else(|| FAILED.into())
    }
}

#[cfg(test)]
#[path = "cut_out_tests.rs"]
mod cut_out_tests;
