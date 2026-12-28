//! The binary messages of carry/1 over an HTTP upgrade (RFC 6455, sections 4 and 5).
//! Both ends use the same framing, even though one waits and one runs on Tokio.
use base64::{Engine, engine::general_purpose::STANDARD};
use rand::{TryRng, rngs::SysRng};
use std::io::{self, ErrorKind::InvalidData};

pub fn nonce() -> io::Result<String> {
    let mut bytes = [0; 16];
    SysRng
        .try_fill_bytes(&mut bytes)
        .map_err(io::Error::other)?;
    Ok(STANDARD.encode(bytes))
}

/// The WebSocket handshake requires SHA-1 of exactly 60 public bytes. This is
/// only a check that the other end speaks WebSocket. No door key goes into it.
pub fn accept(key: &str) -> Option<String> {
    if key.len() != 24 || STANDARD.decode(key).ok()?.len() != 16 {
        return None;
    }
    let mut input = [0; 128];
    input[..24].copy_from_slice(key.as_bytes());
    input[24..60].copy_from_slice(b"258EAFA5-E914-47DA-95CA-C5AB0DC85B11");
    input[60] = 128;
    input[120..].copy_from_slice(&480u64.to_be_bytes());
    let mut state = [
        0x67452301u32,
        0xefcdab89,
        0x98badcfe,
        0x10325476,
        0xc3d2e1f0,
    ];
    for block in input.as_chunks::<64>().0 {
        let mut w = [0u32; 80];
        for (word, bytes) in w.iter_mut().zip(block.as_chunks::<4>().0) {
            *word = u32::from_be_bytes(*bytes);
        }
        for i in 16..80 {
            w[i] = (w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]).rotate_left(1);
        }
        let [mut a, mut b, mut c, mut d, mut e] = state;
        for (i, word) in w.into_iter().enumerate() {
            let (f, k) = match i {
                0..20 => ((b & c) | (!b & d), 0x5a827999),
                20..40 => (b ^ c ^ d, 0x6ed9eba1),
                40..60 => ((b & c) | (b & d) | (c & d), 0x8f1bbcdc),
                _ => (b ^ c ^ d, 0xca62c1d6),
            };
            let next = a
                .rotate_left(5)
                .wrapping_add(f)
                .wrapping_add(e)
                .wrapping_add(k)
                .wrapping_add(word);
            (a, b, c, d, e) = (next, a, b.rotate_left(30), c, d);
        }
        for (s, x) in state.iter_mut().zip([a, b, c, d, e]) {
            *s = s.wrapping_add(x);
        }
    }
    Some(STANDARD.encode(state.map(u32::to_be_bytes).concat()))
}

fn mask(bytes: &mut [u8], key: &[u8]) {
    for (i, b) in bytes.iter_mut().enumerate() {
        *b ^= key[i % 4];
    }
}

pub fn packet(op: u8, data: &[u8], client: bool) -> io::Result<Vec<u8>> {
    let mut out = vec![128 | op];
    let bit = if client { 128 } else { 0 };
    match data.len() {
        n @ 0..=125 => out.push(bit | n as u8),
        n @ 126..=65535 => {
            out.push(bit | 126);
            out.extend((n as u16).to_be_bytes());
        }
        n => {
            out.push(bit | 127);
            out.extend((n as u64).to_be_bytes());
        }
    }
    if client {
        let mut key = [0; 4];
        SysRng.try_fill_bytes(&mut key).map_err(io::Error::other)?;
        out.extend(key);
        let start = out.len();
        out.extend(data);
        mask(&mut out[start..], &key);
    } else {
        out.extend(data);
    }
    Ok(out)
}

#[derive(Default)]
pub struct Reader {
    pub bytes: Vec<u8>,
    partial: Option<(u8, Vec<u8>)>,
}

impl Reader {
    /// A ping can come between two pieces. Check lengths before allocating.
    pub fn next(&mut self, client: bool, most: usize) -> io::Result<Option<(u8, Vec<u8>)>> {
        loop {
            let b = &self.bytes;
            if b.len() < 2 {
                return Ok(None);
            }
            let op = b[0] & 15;
            let end = b[0] & 128 != 0;
            let small = b[1] & 127;
            if b[0] & 112 != 0
                || (b[1] & 128 != 0) != client
                || !matches!(op,0..=2|8..=10)
                || (op >= 8 && (!end || small > 125 || (op == 8 && small == 1)))
                || (op < 8 && (op == 0) != self.partial.is_some())
            {
                return Err(InvalidData.into());
            }
            let header = match small {
                126 => 4,
                127 => 10,
                _ => 2,
            };
            if b.len() < header {
                return Ok(None);
            }
            let len = if header == 2 {
                small as u64
            } else {
                b[2..header]
                    .iter()
                    .fold(0u64, |n, &v| n * 256 + u64::from(v))
            };
            let so_far = self.partial.as_ref().map_or(0, |(_, v)| v.len());
            if (header == 4 && len < 126)
                || (header == 10 && !(65536..=i64::MAX as u64).contains(&len))
                || (op < 8 && len > most.saturating_sub(so_far) as u64)
            {
                return Err(InvalidData.into());
            }
            let start = header + if client { 4 } else { 0 };
            let Some(payload) = b.get(start..).and_then(|bytes| bytes.get(..len as usize)) else {
                return Ok(None);
            };
            let mut data = payload.to_vec();
            if client {
                mask(&mut data, &b[header..start]);
            }
            self.bytes.drain(..start + data.len());
            if op >= 8 {
                return Ok(Some((op, data)));
            }
            if let Some((_, prior)) = &mut self.partial {
                prior.extend(data);
            } else {
                self.partial = Some((op, data));
            }
            if end {
                return Ok(self.partial.take());
            }
        }
    }
}
