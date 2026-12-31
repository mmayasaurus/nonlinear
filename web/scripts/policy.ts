/** What the page may load, and where from. These are the server's own rules, letter by
    letter (`POLICY` in crates/server/src/pages.rs), so that the tests look at the page under
    the rules that it gets.

    The checksum is that of the one `<style>` that React Aria puts into the page. It is the
    only way in which that is dealt with here. If an update of React Aria changes it, the
    page complains, and the tests notice. Then the new checksum goes here and to the server.
    Nothing else may bring styles along: a `style="…"` in text is refused. What React sets
    through the style object is fine. */
export const POLICY = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'sha256-38RhXrc7EdReTKsOm23ZPOCUgniTUUcjky8QOOrQx6o='",
  "img-src 'self' blob: data:",
  'media-src blob:',
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self'",
  "frame-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ')

/** The same for the empty page that a screen of a canvas is shown in (`FRAME_POLICY` there). */
export const FRAME_POLICY = [
  "default-src 'none'",
  "style-src 'unsafe-inline'",
  'img-src data:',
  'font-src data:',
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
].join('; ')
